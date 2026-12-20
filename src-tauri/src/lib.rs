mod accounts;
mod attachments;
mod auth;
mod background;
mod commands;
mod config;
mod error;
mod gmail;
mod imap;
#[cfg(target_os = "macos")]
mod menu;
mod mime;
mod model;
mod notifications;
mod remote;
mod scheduled;
mod sender_check;
mod session;
mod settings;
mod smtp;
mod snooze;
mod state;
mod store;
mod tray;
mod unsubscribe;

use std::fs;

use tauri::{Manager, WindowEvent};
#[cfg(desktop)]
use tauri_plugin_window_state::StateFlags;

use crate::{settings::SettingsStore, state::AppState};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();
    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, _, _| {
        tray::show_window(app)
    }));
    #[cfg(desktop)]
    let builder = builder.plugin(
        tauri_plugin_window_state::Builder::new()
            .with_state_flags(
                StateFlags::SIZE
                    | StateFlags::POSITION
                    | StateFlags::MAXIMIZED
                    | StateFlags::FULLSCREEN,
            )
            .build(),
    );
    let builder = builder.plugin(tauri_plugin_opener::init());
    #[cfg(not(target_os = "macos"))]
    let builder = builder.plugin(tauri_plugin_notification::init());
    let app = builder
        .setup(|app| {
            let data_dir = app.path().app_data_dir()?;
            fs::create_dir_all(data_dir.join("accounts"))?;
            app.manage(AppState::new(data_dir)?);
            let config_dir = app.path().app_config_dir()?;
            fs::create_dir_all(&config_dir)?;
            app.manage(SettingsStore::open(config_dir.join("settings.json")));
            tray::create(app)?;
            #[cfg(target_os = "macos")]
            menu::create(app)?;
            background::stay_awake();
            background::watch_for_wake(app.handle());
            match session::restore(&app.state::<AppState>()) {
                Ok(mailboxes) => {
                    for mailbox in mailboxes {
                        background::start(app.handle(), mailbox);
                    }
                    background::reopen_waiting(app.handle());
                }
                Err(error) => eprintln!("Could not restore the saved accounts: {error}"),
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event
                && window.state::<SettingsStore>().get().close_to_tray
            {
                api.prevent_close();
                if let Err(error) = window.hide() {
                    eprintln!("could not hide the window: {error}");
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::get_session,
            commands::get_settings,
            commands::set_settings,
            commands::sign_in,
            commands::add_imap_account,
            commands::remove_account,
            commands::list_labels,
            commands::list_threads,
            commands::sync_now,
            commands::search,
            commands::load_thread,
            commands::modify_thread,
            commands::send_message,
            commands::save_draft,
            commands::delete_draft,
            commands::open_draft,
            commands::save_attachment,
            commands::read_attachment,
            commands::gmail_signature,
            commands::snooze_thread,
            commands::list_snoozes,
            commands::mute_thread,
            commands::list_muted,
            commands::print_page,
            commands::send_queued,
            commands::schedule_send,
            commands::list_scheduled,
            commands::cancel_scheduled,
            commands::list_blocked,
            commands::block_sender,
            commands::categorize_sender,
            commands::unsubscribe,
            commands::unblock_sender,
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application");

    #[cfg(target_os = "macos")]
    app.run(|app, event| {
        if let tauri::RunEvent::Reopen { .. } = event {
            tray::show_window(app);
        }
    });
    #[cfg(not(target_os = "macos"))]
    app.run(|_, _| {});
}
