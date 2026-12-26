use std::{
    pin::pin,
    sync::Arc,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use futures_util::future::{Either, select};
use serde_json::json;
use tauri::{AppHandle, Emitter, Manager};
use tokio::task::JoinSet;

use crate::{
    changes,
    error::{Error, Result},
    notifications, reminders,
    remote::{self, Changes, NewMail},
    scheduled, session,
    settings::SettingsStore,
    snooze,
    state::{AppState, Mailbox},
};

const INTERVAL: Duration = Duration::from_secs(60);
const IDLE_FOR: Duration = Duration::from_secs(5 * 60);
const FIRST_RETRY: Duration = Duration::from_secs(5);
const MAX_RETRY: Duration = Duration::from_secs(5 * 60);
const SEPARATE_NOTIFICATIONS: usize = 3;
const WAKE_CHECK: Duration = Duration::from_secs(15);
const SLEEP_GAP: Duration = Duration::from_secs(30);
const UNLOCK_RETRY: Duration = Duration::from_secs(5);

pub fn reopen_waiting(app: &AppHandle) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let state = app.state::<AppState>();
        while !state.waiting().is_empty() {
            tokio::time::sleep(UNLOCK_RETRY).await;
            let before = state.waiting();
            let mut still = Vec::new();
            for account in &before {
                match session::reopen(&state, account) {
                    Ok(Some(mailbox)) => start(&app, mailbox),
                    Ok(None) => {}
                    Err(_) => still.push(account.clone()),
                }
            }
            if still.len() != before.len() {
                state.set_waiting(still);
                app.emit("accounts-changed", ()).ok();
            }
        }
    });
}

pub fn start(app: &AppHandle, mailbox: Arc<Mailbox>) {
    notifications::request_permission();
    let poller = app.clone();
    let polled = Arc::clone(&mailbox);
    tauri::async_runtime::spawn(async move {
        while polled.is_open() {
            let now = now();
            send_scheduled(&poller, &polled, now, false).await;
            wake_snoozed(&poller, &polled, now);
            if sync_now(&poller, &polled).await.is_ok() {
                send_scheduled(&poller, &polled, now, true).await;
                check_reminders(&poller, &polled, now);
            }
            unless_woken(&polled, tokio::time::sleep(INTERVAL)).await;
        }
    });
    let pusher = app.clone();
    let pushed = Arc::clone(&mailbox);
    tauri::async_runtime::spawn(async move { push_changes(&pusher, &pushed).await });
    let watcher = app.clone();
    tauri::async_runtime::spawn(async move { watch_inbox(&watcher, &mailbox).await });
}

async fn push_changes(app: &AppHandle, mailbox: &Mailbox) {
    while mailbox.is_open() {
        let refused = |id: &str, error: &Error| {
            eprintln!("could not change {id}: {error:?}");
            let changes = Changes::Threads(vec![id.to_string()]);
            if let Err(emit_error) = finished(app, mailbox, &changes) {
                eprintln!("could not report the refused change: {emit_error}");
            }
            failed(app, mailbox, error);
        };
        if let Err(error) = changes::push(mailbox, refused).await {
            eprintln!("changes for {} are waiting: {error:?}", mailbox.account.id);
        }
        let queued = tokio::time::timeout(INTERVAL, mailbox.queued.notified());
        unless_woken(mailbox, queued).await;
    }
}

async fn watch_inbox(app: &AppHandle, mailbox: &Mailbox) {
    let mut uid_next = None;
    let mut retry = FIRST_RETRY;
    while mailbox.is_open() {
        let watched = unless_woken(
            mailbox,
            remote::wait_for_change(mailbox, uid_next, IDLE_FOR),
        );
        let Some(result) = watched.await else {
            retry = FIRST_RETRY;
            continue;
        };
        match result {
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
                retry = match unless_woken(mailbox, tokio::time::sleep(retry)).await {
                    Some(()) => (retry * 2).min(MAX_RETRY),
                    None => FIRST_RETRY,
                };
            }
        }
    }
}

async fn unless_woken<T>(mailbox: &Mailbox, work: impl Future<Output = T>) -> Option<T> {
    match select(pin!(work), pin!(mailbox.woken.notified())).await {
        Either::Left((value, _)) => Some(value),
        Either::Right(_) => None,
    }
}

pub fn watch_for_wake(app: &AppHandle) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        loop {
            let started = SystemTime::now();
            tokio::time::sleep(WAKE_CHECK).await;
            if slept(started.elapsed().unwrap_or_default()) {
                for mailbox in app.state::<AppState>().mailboxes() {
                    mailbox.woken.notify_waiters();
                }
            }
        }
    });
}

fn slept(elapsed: Duration) -> bool {
    elapsed > WAKE_CHECK + SLEEP_GAP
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
        match remote::sync(mailbox).await {
            Ok(synced) => {
                mailbox.store.set_checked(now())?;
                if !synced.new_mail.is_empty()
                    && app.state::<SettingsStore>().get().notify
                    && app
                        .state::<AppState>()
                        .accounts
                        .get(account)
                        .is_some_and(|account| account.notify)
                    && !window_focused(app)
                {
                    notify(app, &synced.new_mail);
                }
                finished(app, mailbox, &synced.changes)?;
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
    match remote::backfill(mailbox).await {
        Ok(true) => finished(app, mailbox, &Changes::All)?,
        Ok(false) => {}
        Err(error) => eprintln!("backfill failed for {account}: {error:?}"),
    }
    Ok(())
}

fn now() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .expect("clock is after 1970")
        .as_millis() as i64
}

async fn send_scheduled(app: &AppHandle, mailbox: &Mailbox, now: i64, synced: bool) {
    match scheduled::send_due(mailbox, now, synced).await {
        Ok(done) if done == scheduled::Sent::default() => {}
        Ok(done) => {
            if !done.held.is_empty() && app.state::<SettingsStore>().get().notify {
                let subjects = done.held.join("\n");
                notifications::show(app, "Not sent, they replied first", &subjects);
            }
            if let Err(error) = finished(app, mailbox, &Changes::All) {
                eprintln!("could not report scheduled mail: {error}");
            }
        }
        Err(error) => eprintln!(
            "could not read scheduled mail for {}: {error:?}",
            mailbox.account.id
        ),
    }
}

fn wake_snoozed(app: &AppHandle, mailbox: &Mailbox, now: i64) {
    match snooze::wake(mailbox, now) {
        Ok(woken) if woken.is_empty() => {}
        Ok(woken) => {
            if app.state::<SettingsStore>().get().notify {
                notifications::show(app, "Back from snooze", &woken.join("\n"));
            }
            if let Err(error) = finished(app, mailbox, &Changes::All) {
                eprintln!("could not report snoozed mail: {error}");
            }
        }
        Err(error) => eprintln!(
            "could not wake snoozed mail for {}: {error:?}",
            mailbox.account.id
        ),
    }
}

fn check_reminders(app: &AppHandle, mailbox: &Mailbox, now: i64) {
    match reminders::check(mailbox, now) {
        Ok(checked) => {
            if !checked.due.is_empty() && app.state::<SettingsStore>().get().notify {
                notifications::show(app, "No reply yet", &checked.due.join("\n"));
            }
            if checked.changed
                && let Err(error) = finished(app, mailbox, &Changes::All)
            {
                eprintln!("could not report reminders: {error}");
            }
        }
        Err(error) => eprintln!(
            "could not check reminders for {}: {error:?}",
            mailbox.account.id
        ),
    }
}

fn finished(app: &AppHandle, mailbox: &Mailbox, changes: &Changes) -> tauri::Result<()> {
    app.emit(
        "sync-finished",
        json!({ "account": mailbox.account.id, "changes": changes }),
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

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        imap::Imap,
        model::{Account, AccountKind, Servers},
        remote::Remote,
        store::Store,
    };

    #[test]
    fn a_wake_cuts_a_wait_short() {
        let servers = Servers {
            imap_host: "imap.example.com".into(),
            imap_port: 993,
            smtp_host: "smtp.example.com".into(),
            smtp_port: 465,
            username: "alex@example.com".into(),
        };
        let account = Account::new(
            "a1".into(),
            "Alex".into(),
            "alex@example.com".into(),
            AccountKind::Imap(servers.clone()),
        );
        let mailbox = Mailbox::new(
            account,
            Store::in_memory().unwrap(),
            Remote::Imap(Imap::new(servers, String::new())),
        );
        let runtime = tokio::runtime::Builder::new_current_thread()
            .enable_time()
            .build()
            .unwrap();
        let (waited, ()) = runtime.block_on(async {
            futures_util::future::join(
                unless_woken(&mailbox, tokio::time::sleep(Duration::from_secs(60))),
                async { mailbox.woken.notify_waiters() },
            )
            .await
        });
        assert_eq!(waited, None);
        let finished = runtime.block_on(unless_woken(&mailbox, async { 7 }));
        assert_eq!(finished, Some(7));
    }

    #[test]
    fn tells_a_sleep_from_a_slow_tick() {
        assert!(!slept(WAKE_CHECK));
        assert!(!slept(WAKE_CHECK + Duration::from_secs(5)));
        assert!(slept(WAKE_CHECK + Duration::from_secs(8 * 60 * 60)));
    }
}
