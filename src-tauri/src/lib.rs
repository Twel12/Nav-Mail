mod attachments;
mod auth;
mod background;
mod commands;
mod config;
mod error;
mod gmail;
mod model;
mod notifications;
mod session;
mod state;
mod store;
mod sync;

use std::fs;

use tauri::Manager;

use crate::{state::AppState, store::Store};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default().plugin(tauri_plugin_opener::init());
    #[cfg(not(target_os = "macos"))]
    let builder = builder.plugin(tauri_plugin_notification::init());
    builder
        .setup(|app| {
            let data_dir = app.path().app_data_dir()?;
            fs::create_dir_all(&data_dir)?;
            app.manage(AppState::new(Store::open(&data_dir.join("mail.sqlite"))?));
            match session::restore(&app.state::<AppState>()) {
                Ok(true) => background::start(app.handle()),
                Ok(false) => {}
                Err(error) => eprintln!("Could not restore the saved session: {error}"),
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_session,
            commands::sign_in,
            commands::sign_out,
            commands::list_labels,
            commands::list_threads,
            commands::sync_now,
            commands::load_thread,
            commands::modify_thread,
            commands::send_message,
            commands::save_attachment,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
