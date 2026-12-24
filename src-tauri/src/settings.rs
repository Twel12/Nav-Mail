use std::{fs, path::PathBuf, sync::Mutex};

use serde::{Deserialize, Serialize};

use crate::error::Result;

#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Sound {
    #[default]
    Subtle,
    Chime,
    Mail,
    System,
    Off,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum AppIcon {
    #[default]
    Classic,
    Glance,
    Ginger,
    Buns,
    Minimal,
    Curls,
    Glasses,
    Night,
    Letter,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub close_to_tray: bool,
    pub notify: bool,
    pub sound: Sound,
    pub icon: AppIcon,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            close_to_tray: true,
            notify: true,
            sound: Sound::default(),
            icon: AppIcon::default(),
        }
    }
}

pub struct SettingsStore {
    path: PathBuf,
    current: Mutex<Settings>,
}

impl SettingsStore {
    pub fn open(path: PathBuf) -> Self {
        let current = fs::read(&path)
            .ok()
            .and_then(|bytes| serde_json::from_slice(&bytes).ok())
            .unwrap_or_default();
        Self {
            path,
            current: Mutex::new(current),
        }
    }

    pub fn get(&self) -> Settings {
        *self.current.lock().expect("settings lock poisoned")
    }

    pub fn set(&self, settings: Settings) -> Result<()> {
        let mut current = self.current.lock().expect("settings lock poisoned");
        fs::write(&self.path, serde_json::to_vec_pretty(&settings)?)?;
        *current = settings;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_path(name: &str) -> PathBuf {
        let path =
            std::env::temp_dir().join(format!("mail-settings-{name}-{}.json", std::process::id()));
        let _ = fs::remove_file(&path);
        path
    }

    #[test]
    fn closes_to_tray_by_default() {
        assert!(
            SettingsStore::open(temp_path("default"))
                .get()
                .close_to_tray
        );
    }

    #[test]
    fn remembers_changes_across_launches() {
        let path = temp_path("saved");
        SettingsStore::open(path.clone())
            .set(Settings {
                close_to_tray: false,
                notify: false,
                sound: Sound::Mail,
                icon: AppIcon::Night,
            })
            .unwrap();
        let saved = SettingsStore::open(path).get();
        assert!(!saved.close_to_tray);
        assert!(!saved.notify);
        assert_eq!(saved.sound, Sound::Mail);
        assert_eq!(saved.icon, AppIcon::Night);
    }

    #[test]
    fn notifies_when_an_older_file_does_not_say() {
        let path = temp_path("older");
        fs::write(&path, r#"{"closeToTray":false}"#).unwrap();
        let saved = SettingsStore::open(path).get();
        assert!(!saved.close_to_tray);
        assert!(saved.notify);
        assert_eq!(saved.sound, Sound::Subtle);
        assert_eq!(saved.icon, AppIcon::Classic);
    }

    #[test]
    fn falls_back_to_defaults_for_an_unreadable_file() {
        let path = temp_path("corrupt");
        fs::write(&path, "not json").unwrap();
        assert_eq!(SettingsStore::open(path).get(), Settings::default());
    }
}
