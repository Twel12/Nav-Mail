use std::time::Duration;

use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_notification::NotificationExt;

use crate::{
    error::Result,
    state::AppState,
    sync::{self, NewMail},
};

const INTERVAL: Duration = Duration::from_secs(60);
const SEPARATE_NOTIFICATIONS: usize = 3;

pub fn start(app: &AppHandle) {
    let generation = app.state::<AppState>().next_generation();
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        while app.state::<AppState>().is_current(generation) {
            sync_now(&app).await.ok();
            tokio::time::sleep(INTERVAL).await;
        }
    });
}

pub async fn sync_now(app: &AppHandle) -> Result<()> {
    let state = app.state::<AppState>();
    let gmail = state.gmail()?;
    let _running = state.sync_lock.lock().await;
    app.emit("sync-started", ())?;
    match sync::sync(&gmail, &state.store).await {
        Ok(synced) => {
            if !synced.new_mail.is_empty() && !window_focused(app) {
                notify(app, &synced.new_mail);
            }
            Ok(app.emit("sync-finished", synced.changed)?)
        }
        Err(error) => {
            eprintln!("sync failed: {error:?}");
            app.emit("sync-failed", &error)?;
            Err(error)
        }
    }
}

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
        show(
            app,
            &format!("{} new emails", mail.len()),
            &senders.join(", "),
        );
        return;
    }
    for m in mail {
        show(app, &m.from.name, &format!("{}\n{}", m.subject, m.snippet));
    }
}

fn show(app: &AppHandle, title: &str, body: &str) {
    if let Err(error) = app.notification().builder().title(title).body(body).show() {
        eprintln!("notification failed: {error:?}");
    }
}
