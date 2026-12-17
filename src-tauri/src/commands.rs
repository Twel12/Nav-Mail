use base64::{Engine, engine::general_purpose::STANDARD};
use tauri::{AppHandle, Manager, State, ipc::Channel};
use tauri_plugin_opener::OpenerExt;

use crate::{
    attachments, background,
    error::{Error, Result},
    gmail::{self, Outgoing},
    model::{
        Attachment, Draft, Label, OutgoingAttachment, Person, SavedDraft, Session, Thread,
        ThreadChange,
    },
    session,
    settings::{Settings, SettingsStore},
    state::AppState,
    sync,
};

type AppStateRef<'a> = State<'a, AppState>;

#[tauri::command]
pub fn get_session(state: AppStateRef) -> Result<Session> {
    session::current(&state)
}

#[tauri::command]
pub fn get_settings(settings: State<SettingsStore>) -> Settings {
    settings.get()
}

#[tauri::command]
pub fn set_settings(store: State<SettingsStore>, settings: Settings) -> Result<()> {
    store.set(settings)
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
        Some(thread) if thread.has_bodies() => {
            state.store.mark_opened(&id)?;
            Ok(thread)
        }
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

fn raw_message(state: &AppState, draft: &Draft, thread_id: Option<&str>) -> Result<String> {
    let account = state.store.account()?.ok_or(Error::NotSignedIn)?;
    let mut outgoing = Outgoing::new(&account, draft);
    if let Some(id) = thread_id {
        let thread = state.store.thread(id)?.ok_or(Error::Api {
            status: 404,
            message: "Thread not found".into(),
        })?;
        outgoing = outgoing.in_thread(&thread);
    }
    outgoing.build()
}

#[tauri::command]
pub async fn send_message(
    state: AppStateRef<'_>,
    draft: Draft,
    thread_id: Option<String>,
    draft_id: Option<String>,
) -> Result<Thread> {
    let gmail = state.gmail()?;
    let thread_id = thread_id.as_deref();
    let raw = raw_message(&state, &draft, thread_id)?;
    let sent = match draft_id {
        Some(id) => gmail.send_draft(&id, &raw, thread_id).await?,
        None => gmail.send(&raw, thread_id).await?,
    };
    sync::load_full_thread(&gmail, &state.store, &sent.thread_id).await
}

#[tauri::command]
pub async fn save_draft(
    state: AppStateRef<'_>,
    draft: Draft,
    thread_id: Option<String>,
    draft_id: Option<String>,
) -> Result<String> {
    let gmail = state.gmail()?;
    let thread_id = thread_id.as_deref();
    let raw = raw_message(&state, &draft, thread_id)?;
    gmail.save_draft(draft_id.as_deref(), &raw, thread_id).await
}

#[tauri::command]
pub async fn delete_draft(state: AppStateRef<'_>, id: String) -> Result<()> {
    state.gmail()?.delete_draft(&id).await
}

#[tauri::command]
pub async fn open_draft(state: AppStateRef<'_>, message_id: String) -> Result<SavedDraft> {
    let gmail = state.gmail()?;
    let id = gmail
        .draft_for_message(&message_id)
        .await?
        .ok_or(Error::Api {
            status: 404,
            message: "Draft not found".into(),
        })?;
    let message = gmail.draft_message(&id).await?;
    let (mut draft, attachments) = gmail::to_saved_draft(id, &message);
    for attachment in attachments {
        let bytes = gmail.attachment(&message.id, &attachment, |_| {}).await?;
        draft.attachments.push(OutgoingAttachment {
            filename: attachment.filename,
            mime_type: attachment.mime_type,
            size: bytes.len() as u64,
            data: STANDARD.encode(bytes),
        });
    }
    Ok(draft)
}

#[tauri::command]
pub async fn save_attachment(
    app: AppHandle,
    state: AppStateRef<'_>,
    message_id: String,
    attachment: Attachment,
    on_progress: Channel<u64>,
) -> Result<()> {
    let mut percent = 0;
    let bytes = state
        .gmail()?
        .attachment(&message_id, &attachment, |downloaded| {
            let now = downloaded * 100 / attachment.size.max(1);
            if now > percent {
                percent = now;
                on_progress.send(downloaded).ok();
            }
        })
        .await?;
    let path = attachments::save(&app.path().download_dir()?, &attachment.filename, &bytes)?;
    app.opener().reveal_item_in_dir(path)?;
    Ok(())
}

#[tauri::command]
pub async fn list_blocked(state: AppStateRef<'_>) -> Result<Vec<String>> {
    state.gmail()?.blocked_senders().await
}

#[tauri::command]
pub async fn block_sender(state: AppStateRef<'_>, email: String) -> Result<()> {
    state.gmail()?.block_sender(&email).await
}

#[tauri::command]
pub async fn unblock_sender(state: AppStateRef<'_>, email: String) -> Result<()> {
    state.gmail()?.unblock_sender(&email).await
}
