use tauri::{
    App, AppHandle, Manager,
    image::Image,
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
};

pub fn create(app: &App) -> tauri::Result<()> {
    let menu = Menu::with_items(
        app,
        &[
            &MenuItem::with_id(app, "open", "Open Nav Mail", true, None::<&str>)?,
            &PredefinedMenuItem::separator(app)?,
            &MenuItem::with_id(app, "quit", "Quit Nav Mail", true, None::<&str>)?,
        ],
    )?;

    TrayIconBuilder::with_id("main")
        .icon_templated(icon(app))
        .tooltip("Nav Mail")
        .menu(&menu)
        .show_menu_on_left_click(cfg!(target_os = "macos"))
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => show_window(app),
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

#[cfg(target_os = "macos")]
fn icon(_app: &App) -> Image<'static> {
    tauri::include_image!("icons/tray.png")
}

#[cfg(not(target_os = "macos"))]
fn icon(app: &App) -> Image<'static> {
    app.default_window_icon()
        .expect("the bundle sets an app icon")
        .clone()
        .to_owned()
}
