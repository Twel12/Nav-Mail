use std::{sync::Arc, time::Duration};

use serde_json::json;
use tauri::{AppHandle, Emitter, Manager};
use tokio::task::JoinSet;

use crate::{
    error::{Error, Result},
    gmail::Gmail,
    imap, notifications,
    state::{AppState, Mailbox},
    sync::{self, NewMail},
};

const INTERVAL: Duration = Duration::from_secs(60);
const IDLE_FOR: Duration = Duration::from_secs(5 * 60);
const FIRST_RETRY: Duration = Duration::from_secs(5);
const MAX_RETRY: Duration = Duration::from_secs(5 * 60);
const SEPARATE_NOTIFICATIONS: usize = 3;

pub fn start(app: &AppHandle, mailbox: Arc<Mailbox>) {
    notifications::request_permission();
    let poller = app.clone();
    let polled = Arc::clone(&mailbox);
    tauri::async_runtime::spawn(async move {
        while polled.is_open() {
            sync_now(&poller, &polled).await.ok();
            tokio::time::sleep(INTERVAL).await;
        }
    });
    let watcher = app.clone();
    tauri::async_runtime::spawn(async move { watch_inbox(&watcher, &mailbox).await });
}

async fn watch_inbox(app: &AppHandle, mailbox: &Mailbox) {
    let mut uid_next = None;
    let mut retry = FIRST_RETRY;
    while mailbox.is_open() {
        match next_change(&mailbox.gmail, uid_next).await {
            Ok(inbox) => {
                retry = FIRST_RETRY;
                uid_next = inbox.uid_next;
                if inbox.changed && mailbox.is_open() {
                    sync_now(app, mailbox).await.ok();
                }
            }
            Err(Error::MissingPermission) => {
                failed(app, mailbox, &Error::MissingPermission);
                return;
            }
            Err(error) => {
                eprintln!("inbox watch failed for {}: {error:?}", mailbox.account.id);
                tokio::time::sleep(retry).await;
                retry = (retry * 2).min(MAX_RETRY);
            }
        }
    }
}

async fn next_change(gmail: &Gmail, uid_next: Option<u32>) -> Result<imap::Inbox> {
    let token = gmail.imap_token().await?;
    imap::wait_for_change(imap::GMAIL, gmail.account(), &token, uid_next, IDLE_FOR).await
}

pub async fn sync_all(app: &AppHandle) -> Result<()> {
    let mut tasks = JoinSet::new();
    for mailbox in app.state::<AppState>().mailboxes() {
        let app = app.clone();
        tasks.spawn(async move { sync_now(&app, &mailbox).await });
    }
    let mut result = Ok(());
    while let Some(done) = tasks.join_next().await {
        result = result.and(done.expect("sync task panicked"));
    }
    result
}

pub async fn sync_now(app: &AppHandle, mailbox: &Mailbox) -> Result<()> {
    let account = &mailbox.account.id;
    {
        let _running = mailbox.sync_lock.lock().await;
        app.emit("sync-started", account)?;
        match sync::sync(&mailbox.gmail, &mailbox.store).await {
            Ok(synced) => {
                if !synced.new_mail.is_empty() && !window_focused(app) {
                    notify(app, &synced.new_mail);
                }
                finished(app, mailbox, synced.changed)?;
            }
            Err(error) => {
                eprintln!("sync failed for {account}: {error:?}");
                failed(app, mailbox, &error);
                return Err(error);
            }
        }
    }
    let Ok(_backfilling) = mailbox.backfill_lock.try_lock() else {
        return Ok(());
    };
    match sync::backfill(&mailbox.gmail, &mailbox.store).await {
        Ok(true) => finished(app, mailbox, true)?,
        Ok(false) => {}
        Err(error) => eprintln!("backfill failed for {account}: {error:?}"),
    }
    Ok(())
}

fn finished(app: &AppHandle, mailbox: &Mailbox, changed: bool) -> tauri::Result<()> {
    app.emit(
        "sync-finished",
        json!({ "account": mailbox.account.id, "changed": changed }),
    )
}

fn failed(app: &AppHandle, mailbox: &Mailbox, error: &Error) {
    let payload = json!({ "account": mailbox.account.id, "error": error });
    if let Err(emit_error) = app.emit("sync-failed", payload) {
        eprintln!("could not report the sync failure: {emit_error}");
    }
}

#[cfg(target_os = "macos")]
pub fn stay_awake() {
    use objc2_foundation::{NSActivityOptions, NSProcessInfo, NSString};
    let activity = NSProcessInfo::processInfo().beginActivityWithOptions_reason(
        NSActivityOptions::UserInitiatedAllowingIdleSystemSleep,
        &NSString::from_str("Watching for new mail"),
    );
    std::mem::forget(activity);
}

#[cfg(not(target_os = "macos"))]
pub fn stay_awake() {}

fn window_focused(app: &AppHandle) -> bool {
    app.get_webview_window("main")
        .and_then(|window| window.is_focused().ok())
        .unwrap_or(false)
}

fn notify(app: &AppHandle, mail: &[NewMail]) {
    if mail.len() > SEPARATE_NOTIFICATIONS {
        let mut senders: Vec<&str> = Vec::new();
        for m in mail {
            if !senders.contains(&m.from.name.as_str()) {
                senders.push(&m.from.name);
            }
        }
        notifications::show(
            app,
            &format!("{} new emails", mail.len()),
            &senders.join(", "),
        );
        return;
    }
    for m in mail {
        notifications::show(app, &m.from.name, &format!("{}\n{}", m.subject, m.snippet));
    }
}
