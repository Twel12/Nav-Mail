use std::time::Duration;

use tauri::{AppHandle, Emitter, Manager};

use crate::{
    error::{Error, Result},
    imap, notifications,
    state::AppState,
    sync::{self, NewMail},
};

const INTERVAL: Duration = Duration::from_secs(60);
const IDLE_FOR: Duration = Duration::from_secs(5 * 60);
const FIRST_RETRY: Duration = Duration::from_secs(5);
const MAX_RETRY: Duration = Duration::from_secs(5 * 60);
const SEPARATE_NOTIFICATIONS: usize = 3;

pub fn start(app: &AppHandle) {
    notifications::request_permission();
    let generation = app.state::<AppState>().next_generation();
    let poller = app.clone();
    tauri::async_runtime::spawn(async move {
        while poller.state::<AppState>().is_current(generation) {
            sync_now(&poller).await.ok();
            tokio::time::sleep(INTERVAL).await;
        }
    });
    let watcher = app.clone();
    tauri::async_runtime::spawn(async move { watch_inbox(&watcher, generation).await });
}

async fn watch_inbox(app: &AppHandle, generation: u64) {
    let state = app.state::<AppState>();
    let mut uid_next = None;
    let mut retry = FIRST_RETRY;
    while state.is_current(generation) {
        match next_change(&state, uid_next).await {
            Ok(inbox) => {
                retry = FIRST_RETRY;
                uid_next = inbox.uid_next;
                if inbox.changed && state.is_current(generation) {
                    sync_now(app).await.ok();
                }
            }
            Err(Error::MissingPermission) => {
                app.emit("sync-failed", &Error::MissingPermission).ok();
                return;
            }
            Err(error) => {
                eprintln!("inbox watch failed: {error:?}");
                tokio::time::sleep(retry).await;
                retry = (retry * 2).min(MAX_RETRY);
            }
        }
    }
}

async fn next_change(state: &AppState, uid_next: Option<u32>) -> Result<imap::Inbox> {
    let gmail = state.gmail()?;
    let token = gmail.imap_token().await?;
    imap::wait_for_change(imap::GMAIL, gmail.account(), &token, uid_next, IDLE_FOR).await
}

pub async fn sync_now(app: &AppHandle) -> Result<()> {
    let state = app.state::<AppState>();
    let gmail = state.gmail()?;
    {
        let _running = state.sync_lock.lock().await;
        app.emit("sync-started", ())?;
        match sync::sync(&gmail, &state.store).await {
            Ok(synced) => {
                if !synced.new_mail.is_empty() && !window_focused(app) {
                    notify(app, &synced.new_mail);
                }
                app.emit("sync-finished", synced.changed)?;
            }
            Err(error) => {
                eprintln!("sync failed: {error:?}");
                app.emit("sync-failed", &error)?;
                return Err(error);
            }
        }
    }
    let Ok(_backfilling) = state.backfill_lock.try_lock() else {
        return Ok(());
    };
    match sync::backfill(&gmail, &state.store).await {
        Ok(true) => app.emit("sync-finished", true)?,
        Ok(false) => {}
        Err(error) => eprintln!("backfill failed: {error:?}"),
    }
    Ok(())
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
