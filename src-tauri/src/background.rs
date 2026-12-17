use std::time::Duration;

use tauri::{AppHandle, Emitter, Manager};

use crate::{error::Result, state::AppState, sync};

const INTERVAL: Duration = Duration::from_secs(60);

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
        Ok(changed) => Ok(app.emit("sync-finished", changed)?),
        Err(error) => {
            eprintln!("sync failed: {error:?}");
            app.emit("sync-failed", &error)?;
            Err(error)
        }
    }
}
