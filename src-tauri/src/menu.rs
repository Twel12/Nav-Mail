use tauri::{
    App, AppHandle, Emitter,
    menu::{AboutMetadata, Menu, MenuEvent, MenuItem, PredefinedMenuItem, Submenu},
};

use crate::tray;

pub fn create(app: &App) -> tauri::Result<()> {
    let separator = || PredefinedMenuItem::separator(app);
    let command = |id: &str, text: &str, shortcut: &str| {
        MenuItem::with_id(app, id, text, true, Some(shortcut))
    };

    let mail = Submenu::with_items(
        app,
        "Nav Mail",
        true,
        &[
            &PredefinedMenuItem::about(
                app,
                Some("About Nav Mail"),
                Some(AboutMetadata::default()),
            )?,
            &separator()?,
            &command("settings", "Settings…", "CmdOrCtrl+,")?,
            &separator()?,
            &PredefinedMenuItem::services(app, None)?,
            &separator()?,
            &PredefinedMenuItem::hide(app, Some("Hide Nav Mail"))?,
            &PredefinedMenuItem::hide_others(app, None)?,
            &PredefinedMenuItem::show_all(app, None)?,
            &separator()?,
            &PredefinedMenuItem::quit(app, Some("Quit Nav Mail"))?,
        ],
    )?;
    let file = Submenu::with_items(
        app,
        "File",
        true,
        &[
            &command("compose", "New Message", "CmdOrCtrl+N")?,
            &command("sync", "Sync Now", "CmdOrCtrl+Shift+N")?,
            &separator()?,
            &PredefinedMenuItem::close_window(app, None)?,
        ],
    )?;
    let edit = Submenu::with_items(
        app,
        "Edit",
        true,
        &[
            &PredefinedMenuItem::undo(app, None)?,
            &PredefinedMenuItem::redo(app, None)?,
            &separator()?,
            &PredefinedMenuItem::cut(app, None)?,
            &PredefinedMenuItem::copy(app, None)?,
            &PredefinedMenuItem::paste(app, None)?,
            &PredefinedMenuItem::select_all(app, None)?,
        ],
    )?;
    let view = Submenu::with_items(
        app,
        "View",
        true,
        &[
            &command("search", "Search", "CmdOrCtrl+K")?,
            &separator()?,
            &PredefinedMenuItem::fullscreen(app, None)?,
        ],
    )?;
    let window = Submenu::with_items(
        app,
        "Window",
        true,
        &[
            &PredefinedMenuItem::minimize(app, None)?,
            &PredefinedMenuItem::maximize(app, Some("Zoom"))?,
        ],
    )?;
    window.set_as_windows_menu_for_nsapp()?;

    app.set_menu(Menu::with_items(
        app,
        &[&mail, &file, &edit, &view, &window],
    )?)?;
    app.on_menu_event(forward);
    Ok(())
}

fn forward(app: &AppHandle, event: MenuEvent) {
    let id = event.id().as_ref();
    if !matches!(id, "settings" | "compose" | "sync" | "search") {
        return;
    }
    tray::show_window(app);
    if let Err(error) = app.emit("menu", id) {
        eprintln!("could not send the menu command: {error}");
    }
}
