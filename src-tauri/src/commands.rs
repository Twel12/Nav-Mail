use base64::{Engine, engine::general_purpose::STANDARD};
use tauri::{AppHandle, Manager, State, ipc::Channel};
use tauri_plugin_opener::OpenerExt;

use crate::{
    attachments, background,
    error::{Error, Result},
    gmail::{self, Outgoing},
    model::{
        Account, Attachment, Draft, Label, OutgoingAttachment, SavedDraft, Session, Thread,
        ThreadChange,
    },
    session,
    settings::{Settings, SettingsStore},
    state::{AppState, Mailbox},
    sync,
};

type AppStateRef<'a> = State<'a, AppState>;

#[tauri::command]
pub fn get_session(state: AppStateRef) -> Session {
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
pub async fn sign_in(app: AppHandle, state: AppStateRef<'_>) -> Result<Account> {
    let mailbox = session::sign_in(&app, &state).await?;
    let account = mailbox.account.clone();
    background::start(&app, mailbox);
    Ok(account)
}

#[tauri::command]
pub fn remove_account(state: AppStateRef, account: String) -> Result<()> {
    session::remove(&state, &account)
}

#[tauri::command]
pub fn list_labels(state: AppStateRef, account: String) -> Result<Vec<Label>> {
    state.mailbox(&account)?.store.labels()
}

#[tauri::command]
pub fn list_threads(state: AppStateRef, account: String) -> Result<Vec<Thread>> {
    state.mailbox(&account)?.store.threads()
}

#[tauri::command]
pub async fn sync_now(app: AppHandle) -> Result<()> {
    background::sync_all(&app).await
}

#[tauri::command]
pub async fn load_thread(state: AppStateRef<'_>, account: String, id: String) -> Result<Thread> {
    let mailbox = state.mailbox(&account)?;
    match mailbox.store.thread(&id)? {
        Some(thread) if thread.has_bodies() => {
            mailbox.store.mark_opened(&id)?;
            Ok(thread)
        }
        _ => sync::load_full_thread(&mailbox.gmail, &mailbox.store, &id).await,
    }
}

#[tauri::command]
pub async fn modify_thread(
    state: AppStateRef<'_>,
    account: String,
    id: String,
    change: ThreadChange,
) -> Result<()> {
    let mailbox = state.mailbox(&account)?;
    let gmail = &mailbox.gmail;
    let thread = mailbox.store.thread(&id)?.ok_or(Error::Api {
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
    mailbox.store.update_thread(&id, &change)
}

fn raw_message(mailbox: &Mailbox, draft: &Draft, thread_id: Option<&str>) -> Result<String> {
    let from = mailbox.account.person();
    let mut outgoing = Outgoing::new(&from, draft);
    if let Some(id) = thread_id {
        let thread = mailbox.store.thread(id)?.ok_or(Error::Api {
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
    account: String,
    draft: Draft,
    thread_id: Option<String>,
    draft_id: Option<String>,
) -> Result<Thread> {
    let mailbox = state.mailbox(&account)?;
    let gmail = &mailbox.gmail;
    let thread_id = thread_id.as_deref();
    let raw = raw_message(&mailbox, &draft, thread_id)?;
    let sent = match draft_id {
        Some(id) => gmail.send_draft(&id, &raw, thread_id).await?,
        None => gmail.send(&raw, thread_id).await?,
    };
    sync::load_full_thread(gmail, &mailbox.store, &sent.thread_id).await
}

#[tauri::command]
pub async fn save_draft(
    state: AppStateRef<'_>,
    account: String,
    draft: Draft,
    thread_id: Option<String>,
    draft_id: Option<String>,
) -> Result<String> {
    let mailbox = state.mailbox(&account)?;
    let thread_id = thread_id.as_deref();
    let raw = raw_message(&mailbox, &draft, thread_id)?;
    mailbox
        .gmail
        .save_draft(draft_id.as_deref(), &raw, thread_id)
        .await
}

#[tauri::command]
pub async fn delete_draft(state: AppStateRef<'_>, account: String, id: String) -> Result<()> {
    state.mailbox(&account)?.gmail.delete_draft(&id).await
}

#[tauri::command]
pub async fn open_draft(
    state: AppStateRef<'_>,
    account: String,
    message_id: String,
) -> Result<SavedDraft> {
    let mailbox = state.mailbox(&account)?;
    let gmail = &mailbox.gmail;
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
    account: String,
    message_id: String,
    attachment: Attachment,
    on_progress: Channel<u64>,
) -> Result<()> {
    let mut percent = 0;
    let bytes = state
        .mailbox(&account)?
        .gmail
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
pub async fn list_blocked(state: AppStateRef<'_>, account: String) -> Result<Vec<String>> {
    state.mailbox(&account)?.gmail.blocked_senders().await
}

#[tauri::command]
pub async fn block_sender(state: AppStateRef<'_>, account: String, email: String) -> Result<()> {
    state.mailbox(&account)?.gmail.block_sender(&email).await
}

#[tauri::command]
pub async fn unblock_sender(state: AppStateRef<'_>, account: String, email: String) -> Result<()> {
    state.mailbox(&account)?.gmail.unblock_sender(&email).await
}
