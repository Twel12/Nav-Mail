#![allow(dead_code, unused_imports)]

mod auth;
mod background;
mod config;
mod error;
mod gmail;
mod model;
mod state;
mod store;
mod sync;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
