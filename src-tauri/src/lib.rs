mod accounts;
#[cfg(any(target_os = "macos", windows))]
mod app_icon;
mod attachments;
mod auth;
mod background;
mod changes;
mod commands;
mod config;
mod default_app;
mod discover;
mod error;
mod gmail;
mod imap;
mod mailto;
#[cfg(target_os = "macos")]
mod menu;
mod mime;
mod model;
mod notifications;
mod reminders;
mod remote;
mod scheduled;
#[cfg(target_os = "macos")]
mod scroll_bars;
mod search;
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

use crate::{mailto::PendingLinks, settings::SettingsStore, state::AppState};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(target_os = "macos")]
    scroll_bars::show_when_scrolling();
    let builder = tauri::Builder::default().manage(PendingLinks::default());
    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, args, _| {
        tray::show_window(app);
        mailto::open(app, args);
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
            #[cfg(any(target_os = "macos", windows))]
            app_icon::apply(app.handle(), app.state::<SettingsStore>().get().icon)?;
            #[cfg(target_os = "macos")]
            menu::create(app)?;
            mailto::open(app.handle(), std::env::args());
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
            commands::cancel_sign_in,
            commands::mail_hosts,
            commands::find_servers,
            commands::account_details,
            commands::update_account,
            commands::remove_account,
            commands::list_labels,
            commands::list_threads,
            commands::list_threads_by_id,
            commands::sync_now,
            commands::search,
            commands::search_cached,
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
            commands::list_reminders,
            commands::set_reminder,
            commands::drop_reminder,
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
            commands::take_mailto_links,
            commands::default_mail_app,
            commands::make_default_mail_app,
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application");

    #[cfg(target_os = "macos")]
    app.run(|app, event| match event {
        tauri::RunEvent::Reopen { .. } => tray::show_window(app),
        tauri::RunEvent::Opened { urls } => mailto::open(app, urls.into_iter().map(String::from)),
        _ => {}
    });
    #[cfg(not(target_os = "macos"))]
    app.run(|_, _| {});
}
