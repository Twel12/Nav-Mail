use tauri::{AppHandle, State};

use crate::{
    background,
    error::{Error, Result},
    gmail::{self, Outgoing},
    model::{Draft, Label, Person, Session, Thread, ThreadChange},
    session,
    state::AppState,
    sync,
};

type AppStateRef<'a> = State<'a, AppState>;

#[tauri::command]
pub fn get_session(state: AppStateRef) -> Result<Session> {
    session::current(&state)
}

#[tauri::command]
pub async fn sign_in(app: AppHandle, state: AppStateRef<'_>) -> Result<Person> {
    let person = session::sign_in(&app, &state).await?;
    background::start(&app);
    Ok(person)
}

#[tauri::command]
pub fn sign_out(state: AppStateRef) -> Result<()> {
    session::sign_out(&state)
}

#[tauri::command]
pub fn list_labels(state: AppStateRef) -> Result<Vec<Label>> {
    state.store.labels()
}

#[tauri::command]
pub fn list_threads(state: AppStateRef) -> Result<Vec<Thread>> {
    state.store.threads()
}

#[tauri::command]
pub async fn sync_now(app: AppHandle) -> Result<()> {
    background::sync_now(&app).await
}

#[tauri::command]
pub async fn load_thread(state: AppStateRef<'_>, id: String) -> Result<Thread> {
    match state.store.thread(&id)? {
        Some(thread) if thread.has_bodies() => Ok(thread),
        _ => sync::load_full_thread(&*state.gmail()?, &state.store, &id).await,
    }
}

#[tauri::command]
pub async fn modify_thread(state: AppStateRef<'_>, id: String, change: ThreadChange) -> Result<()> {
    let gmail = state.gmail()?;
    let thread = state.store.thread(&id)?.ok_or(Error::Api {
        status: 404,
        message: "Thread not found".into(),
    })?;
    let edit = gmail::label_edit(thread.folder, &change);
    if let Some(trashed) = edit.trash {
        gmail.set_trashed(&id, trashed).await?;
    }
    if !edit.add.is_empty() || !edit.remove.is_empty() {
        gmail.modify_thread(&id, &edit.add, &edit.remove).await?;
    }
    state.store.update_thread(&id, &change)
}

#[tauri::command]
pub async fn send_message(state: AppStateRef<'_>, draft: Draft) -> Result<Thread> {
    let gmail = state.gmail()?;
    let account = state.store.account()?.ok_or(Error::NotSignedIn)?;
    let sent = gmail
        .send(&Outgoing::new(&account, &draft).build(), None)
        .await?;
    sync::load_full_thread(&gmail, &state.store, &sent.thread_id).await
}

#[tauri::command]
pub async fn reply(state: AppStateRef<'_>, thread_id: String, body: String) -> Result<Thread> {
    let gmail = state.gmail()?;
    let account = state.store.account()?.ok_or(Error::NotSignedIn)?;
    let thread = state.store.thread(&thread_id)?.ok_or(Error::Api {
        status: 404,
        message: "Thread not found".into(),
    })?;
    let raw = Outgoing::reply(&account, &thread, &body).build();
    gmail.send(&raw, Some(&thread_id)).await?;
    sync::load_full_thread(&gmail, &state.store, &thread_id).await
}
