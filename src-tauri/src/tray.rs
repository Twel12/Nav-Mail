use tauri::{
    App, AppHandle, Manager, Wry,
    image::Image,
    menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
};

use crate::{error::Result, settings::SettingsStore};

pub fn create(app: &App) -> tauri::Result<()> {
    let close_to_tray = app.state::<SettingsStore>().get().close_to_tray;
    let keep_running = CheckMenuItem::with_id(
        app,
        "keep-running",
        "Keep running when closed",
        true,
        close_to_tray,
        None::<&str>,
    )?;
    let menu = Menu::with_items(
        app,
        &[
            &MenuItem::with_id(app, "open", "Open Mail", true, None::<&str>)?,
            &PredefinedMenuItem::separator(app)?,
            &keep_running,
            &PredefinedMenuItem::separator(app)?,
            &MenuItem::with_id(app, "quit", "Quit Mail", true, None::<&str>)?,
        ],
    )?;

    TrayIconBuilder::with_id("main")
        .icon_templated(icon(app))
        .tooltip("Mail")
        .menu(&menu)
        .show_menu_on_left_click(cfg!(target_os = "macos"))
        .on_menu_event(move |app, event| match event.id().as_ref() {
            "open" => show_window(app),
            "keep-running" => {
                if let Err(error) = save_keep_running(app, &keep_running) {
                    eprintln!("could not save the setting: {error}");
                }
            }
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_window(tray.app_handle());
            }
        })
        .build(app)?;
    Ok(())
}

pub fn show_window(app: &AppHandle) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    let shown = window
        .show()
        .and_then(|_| window.unminimize())
        .and_then(|_| window.set_focus());
    if let Err(error) = shown {
        eprintln!("could not show the window: {error}");
    }
}

fn save_keep_running(app: &AppHandle, item: &CheckMenuItem<Wry>) -> Result<()> {
    app.state::<SettingsStore>()
        .set_close_to_tray(item.is_checked()?)
}

#[cfg(target_os = "macos")]
fn icon(_app: &App) -> Image<'static> {
    tauri::include_image!("icons/tray.png")
}

#[cfg(not(target_os = "macos"))]
fn icon(app: &App) -> Image<'static> {
    app.default_window_icon()
        .expect("the bundle sets an app icon")
        .clone()
}
