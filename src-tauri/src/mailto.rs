use std::sync::Mutex;

use tauri::{AppHandle, Emitter, Manager};

use crate::tray;

#[derive(Default)]
pub struct PendingLinks(Mutex<Vec<String>>);

impl PendingLinks {
    pub fn take(&self) -> Vec<String> {
        std::mem::take(&mut self.0.lock().expect("mailto lock poisoned"))
    }
}

pub fn open(app: &AppHandle, args: impl IntoIterator<Item = String>) {
    let links = mailto_links(args);
    if links.is_empty() {
        return;
    }
    app.state::<PendingLinks>()
        .0
        .lock()
        .expect("mailto lock poisoned")
        .extend(links);
    tray::show_window(app);
    app.emit("mailto", ()).ok();
}

fn mailto_links(args: impl IntoIterator<Item = String>) -> Vec<String> {
    args.into_iter()
        .filter(|arg| {
            arg.get(..7)
                .is_some_and(|scheme| scheme.eq_ignore_ascii_case("mailto:"))
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_only_mailto_links() {
        let args = [
            "C:\\Program Files\\Nav Mail\\mail.exe",
            "MAILTO:maya@example.com?subject=Hi",
            "--flag",
            "https://example.com",
        ]
        .map(String::from);
        assert_eq!(mailto_links(args), ["MAILTO:maya@example.com?subject=Hi"]);
    }
}
