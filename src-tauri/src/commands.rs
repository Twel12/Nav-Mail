use tauri::{
    AppHandle, Manager, State, WebviewWindow,
    ipc::{Channel, Response},
};
use tauri_plugin_opener::OpenerExt;

use crate::{
    attachments, background, changes, default_app, discover,
    error::{Error, Result},
    mailto::PendingLinks,
    model::{
        Account, AccountDetails, Attachment, Category, Draft, Folder, Label, Reminder, SavedDraft,
        Scheduled, Servers, Session, Signature, Snooze, Thread, ThreadChange,
    },
    reminders, remote, session,
    settings::{Settings, SettingsStore},
    snooze,
    state::AppState,
    unsubscribe::{self, Unsubscribed},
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
pub fn set_settings(app: AppHandle, store: State<SettingsStore>, settings: Settings) -> Result<()> {
    store.set(settings)?;
    crate::app_icon::apply(&app, settings.icon)?;
    Ok(())
}

#[tauri::command]
pub async fn sign_in(
    app: AppHandle,
    state: AppStateRef<'_>,
    email: Option<String>,
) -> Result<Account> {
    state.sign_in_cancelled.notify_waiters();
    let signing_in = session::sign_in(&app, &state, email.as_deref());
    let mailbox = session::unless_cancelled(&state, signing_in).await?;
    crate::tray::show_window(&app);
    let account = mailbox.account.clone();
    background::start(&app, mailbox);
    Ok(account)
}

#[tauri::command]
pub async fn add_imap_account(
    app: AppHandle,
    state: AppStateRef<'_>,
    name: String,
    email: String,
    servers: Servers,
    password: String,
    on_signed_in: Channel<()>,
) -> Result<Account> {
    let adding = session::add_imap(&state, name, email, servers, password, || {
        on_signed_in.send(()).ok();
    });
    let mailbox = session::unless_cancelled(&state, adding).await?;
    let account = mailbox.account.clone();
    background::start(&app, mailbox);
    Ok(account)
}

#[tauri::command]
pub fn cancel_sign_in(state: AppStateRef) {
    state.sign_in_cancelled.notify_waiters();
}

#[tauri::command]
pub async fn mail_hosts(state: AppStateRef<'_>, email: String) -> Result<Vec<String>> {
    discover::mail_hosts(&state.http, &email).await
}

#[tauri::command]
pub async fn find_servers(
    state: AppStateRef<'_>,
    email: String,
    mail_hosts: Vec<String>,
) -> Result<Option<Servers>> {
    Ok(discover::servers(&state.http, &email, &mail_hosts).await)
}

#[tauri::command]
pub async fn account_details(state: AppStateRef<'_>, account: String) -> Result<AccountDetails> {
    session::details(&state, &account)
}

#[tauri::command]
pub fn update_account(
    state: AppStateRef,
    account: String,
    name: String,
    label: String,
    notify: bool,
) -> Result<()> {
    session::update(&state, &account, name, label, notify)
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
    let store = &state.mailbox(&account)?.store;
    store.with_queued(store.threads()?)
}

#[tauri::command]
pub fn list_threads_by_id(
    state: AppStateRef,
    account: String,
    ids: Vec<String>,
) -> Result<Vec<Thread>> {
    let store = &state.mailbox(&account)?.store;
    ids.iter()
        .filter_map(|id| store.shown_thread(id).transpose())
        .collect()
}

#[tauri::command]
pub async fn sync_now(app: AppHandle) -> Result<()> {
    background::sync_all(&app).await
}

#[tauri::command]
pub fn send_queued(state: AppStateRef) {
    for mailbox in state.mailboxes() {
        mailbox.woken.notify_waiters();
    }
}

#[tauri::command]
pub async fn search(state: AppStateRef<'_>, account: String, query: String) -> Result<Vec<Thread>> {
    let mailbox = state.mailbox(&account)?;
    let found = remote::search(&mailbox, &query).await?;
    mailbox.store.with_queued(found)
}

#[tauri::command]
pub async fn search_cached(
    state: AppStateRef<'_>,
    account: String,
    query: String,
) -> Result<Vec<String>> {
    state.mailbox(&account)?.store.search(&query)
}

#[tauri::command]
pub async fn load_thread(state: AppStateRef<'_>, account: String, id: String) -> Result<Thread> {
    let mailbox = state.mailbox(&account)?;
    let thread = match mailbox.store.thread(&id)? {
        Some(thread) if thread.has_bodies() => {
            mailbox.store.mark_opened(&id)?;
            thread
        }
        _ => remote::load_thread(&mailbox, &id).await?,
    };
    let mut shown = mailbox.store.with_queued(vec![thread])?;
    Ok(shown.remove(0))
}

#[tauri::command]
pub async fn modify_threads(
    state: AppStateRef<'_>,
    account: String,
    ids: Vec<String>,
    change: ThreadChange,
) -> Result<()> {
    let mailbox = state.mailbox(&account)?;
    let ids: Vec<&str> = ids.iter().map(String::as_str).collect();
    for id in &ids {
        if let Some(folder) = change.folder {
            mailbox.store.unsnooze(id)?;
            mailbox.store.settle_reminder(id, folder)?;
        }
        if change.folder == Some(Folder::Inbox) {
            mailbox.store.set_muted(id, false)?;
        }
    }
    changes::queue(&mailbox, &ids, &change)
}

#[tauri::command]
pub fn snooze_thread(state: AppStateRef, account: String, id: String, until: i64) -> Result<()> {
    let mailbox = state.mailbox(&account)?;
    mailbox.store.settle_reminder(&id, Folder::Archive)?;
    snooze::snooze(&mailbox, &id, until)
}

#[tauri::command]
pub fn schedule_send(
    state: AppStateRef,
    account: String,
    draft: Draft,
    thread_id: Option<String>,
    send_at: i64,
    remind_at: Option<i64>,
    cancel_on_reply: bool,
) -> Result<Scheduled> {
    let mailbox = state.mailbox(&account)?;
    let replying_to = match &thread_id {
        Some(id) if cancel_on_reply => mailbox.store.thread_without_bodies(id)?,
        _ => None,
    };
    let scheduled = Scheduled {
        id: format!("{:016x}", rand::random::<u64>()),
        thread_id,
        draft,
        send_at,
        remind_at,
        unless_after: replying_to
            .map(|thread| reminders::last_received(&thread, &mailbox.account.email)),
        held: false,
    };
    mailbox.store.schedule(&scheduled)?;
    Ok(scheduled)
}

#[tauri::command]
pub fn list_scheduled(state: AppStateRef, account: String) -> Result<Vec<Scheduled>> {
    state.mailbox(&account)?.store.scheduled()
}

#[tauri::command]
pub fn cancel_scheduled(state: AppStateRef, account: String, id: String) -> Result<Scheduled> {
    state
        .mailbox(&account)?
        .store
        .unschedule(&id)?
        .ok_or(Error::NotFound("Scheduled message"))
}

#[tauri::command]
pub fn mute_thread(state: AppStateRef, account: String, id: String, muted: bool) -> Result<()> {
    state.mailbox(&account)?.store.set_muted(&id, muted)
}

#[tauri::command]
pub fn list_muted(state: AppStateRef, account: String) -> Result<Vec<String>> {
    state.mailbox(&account)?.store.muted_threads()
}

#[tauri::command]
pub fn list_snoozes(state: AppStateRef, account: String) -> Result<Vec<Snooze>> {
    state.mailbox(&account)?.store.snoozes()
}

#[tauri::command]
pub fn list_reminders(state: AppStateRef, account: String) -> Result<Vec<Reminder>> {
    state.mailbox(&account)?.store.reminders()
}

#[tauri::command]
pub fn set_reminder(state: AppStateRef, account: String, reminder: Reminder) -> Result<()> {
    state.mailbox(&account)?.store.set_reminder(&reminder)
}

#[tauri::command]
pub fn drop_reminder(state: AppStateRef, account: String, id: String) -> Result<()> {
    state.mailbox(&account)?.store.drop_reminder(&id)
}

#[tauri::command]
pub async fn send_message(
    state: AppStateRef<'_>,
    account: String,
    draft: Draft,
    thread_id: Option<String>,
    draft_id: Option<String>,
    remind_at: Option<i64>,
) -> Result<Option<Thread>> {
    let mailbox = state.mailbox(&account)?;
    remote::send(
        &mailbox,
        &draft,
        thread_id.as_deref(),
        draft_id.as_deref(),
        remind_at,
    )
    .await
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
    remote::save_draft(&mailbox, &draft, thread_id.as_deref(), draft_id.as_deref()).await
}

#[tauri::command]
pub async fn delete_draft(state: AppStateRef<'_>, account: String, id: String) -> Result<()> {
    let mailbox = state.mailbox(&account)?;
    remote::delete_draft(&mailbox, &id).await
}

#[tauri::command]
pub async fn open_draft(
    state: AppStateRef<'_>,
    account: String,
    message_id: String,
) -> Result<SavedDraft> {
    let mailbox = state.mailbox(&account)?;
    remote::open_draft(&mailbox, &message_id).await
}

async fn download(
    state: &AppState,
    account: &str,
    message_id: &str,
    attachment: &Attachment,
    on_progress: Channel<u64>,
) -> Result<Vec<u8>> {
    let mut percent = 0;
    let mailbox = state.mailbox(account)?;
    remote::attachment(&mailbox, message_id, attachment, |downloaded| {
        let now = downloaded * 100 / attachment.size.max(1);
        if now > percent {
            percent = now;
            on_progress.send(downloaded).ok();
        }
    })
    .await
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
    let bytes = download(&state, &account, &message_id, &attachment, on_progress).await?;
    let path = attachments::save(&app.path().download_dir()?, &attachment.filename, &bytes)?;
    app.opener().reveal_item_in_dir(path)?;
    Ok(())
}

#[tauri::command]
pub async fn read_attachment(
    state: AppStateRef<'_>,
    account: String,
    message_id: String,
    attachment: Attachment,
    on_progress: Channel<u64>,
) -> Result<Response> {
    let bytes = download(&state, &account, &message_id, &attachment, on_progress).await?;
    Ok(Response::new(bytes))
}

#[tauri::command]
pub async fn gmail_signature(state: AppStateRef<'_>, account: String) -> Result<Signature> {
    let mailbox = state.mailbox(&account)?;
    remote::signature(&mailbox).await
}

#[tauri::command]
pub async fn list_blocked(state: AppStateRef<'_>, account: String) -> Result<Vec<String>> {
    let mailbox = state.mailbox(&account)?;
    remote::blocked(&mailbox).await
}

#[tauri::command]
pub async fn categorize_sender(
    state: AppStateRef<'_>,
    account: String,
    email: String,
    category: Category,
) -> Result<()> {
    let mailbox = state.mailbox(&account)?;
    remote::categorize(&mailbox, &email, category).await
}

#[tauri::command]
pub async fn print_page(window: WebviewWindow) -> Result<()> {
    Ok(window.print()?)
}

#[tauri::command]
pub async fn unsubscribe(
    state: AppStateRef<'_>,
    account: String,
    thread_id: String,
) -> Result<Unsubscribed> {
    let mailbox = state.mailbox(&account)?;
    unsubscribe::unsubscribe(&state.http, &mailbox, &thread_id).await
}

#[tauri::command]
pub async fn block_sender(state: AppStateRef<'_>, account: String, email: String) -> Result<()> {
    let mailbox = state.mailbox(&account)?;
    remote::block(&mailbox, &email).await
}

#[tauri::command]
pub async fn unblock_sender(state: AppStateRef<'_>, account: String, email: String) -> Result<()> {
    let mailbox = state.mailbox(&account)?;
    remote::unblock(&mailbox, &email).await
}

#[tauri::command]
pub fn take_mailto_links(links: State<'_, PendingLinks>) -> Vec<String> {
    links.take()
}

#[tauri::command]
pub fn default_mail_app(app: AppHandle) -> Option<bool> {
    default_app::is_default(&app)
}

#[tauri::command]
pub fn make_default_mail_app(app: AppHandle) -> Result<()> {
    default_app::make_default(&app)
}
