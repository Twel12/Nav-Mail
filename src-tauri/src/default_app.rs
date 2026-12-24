#[cfg(target_os = "linux")]
pub use linux::{is_default, make_default};
#[cfg(target_os = "macos")]
pub use macos::{is_default, make_default};
#[cfg(windows)]
pub use windows::{is_default, make_default};

#[cfg(target_os = "macos")]
mod macos {
    use objc2::{runtime::NSObjectProtocol, sel};
    use objc2_app_kit::NSWorkspace;
    use objc2_foundation::{NSBundle, NSURL, ns_string};
    use tauri::AppHandle;

    use crate::error::Result;

    pub fn is_default(_app: &AppHandle) -> Option<bool> {
        let workspace = NSWorkspace::sharedWorkspace();
        if !workspace.respondsToSelector(sel!(
            setDefaultApplicationAtURL:toOpenURLsWithScheme:completionHandler:
        )) {
            return None;
        }
        let mailto = NSURL::URLWithString(ns_string!("mailto:"))?;
        let ours = NSBundle::mainBundle().bundleURL().path();
        Some(
            workspace
                .URLForApplicationToOpenURL(&mailto)
                .is_some_and(|handler| handler.path() == ours),
        )
    }

    pub fn make_default(_app: &AppHandle) -> Result<()> {
        NSWorkspace::sharedWorkspace()
            .setDefaultApplicationAtURL_toOpenURLsWithScheme_completionHandler(
                &NSBundle::mainBundle().bundleURL(),
                ns_string!("mailto"),
                None,
            );
        Ok(())
    }
}

#[cfg(windows)]
mod windows {
    use std::{os::windows::process::CommandExt, process::Command};

    use tauri::AppHandle;
    use tauri_plugin_opener::OpenerExt;

    use crate::error::Result;

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    pub fn is_default(app: &AppHandle) -> Option<bool> {
        let output = Command::new("reg")
            .args([
                "query",
                r"HKCU\Software\Microsoft\Windows\Shell\Associations\UrlAssociations\mailto\UserChoice",
                "/v",
                "ProgId",
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .ok()?;
        let prog_id = format!("{}.mailto", app.config().identifier);
        Some(String::from_utf8_lossy(&output.stdout).contains(&prog_id))
    }

    pub fn make_default(app: &AppHandle) -> Result<()> {
        let page = format!(
            "ms-settings:defaultapps?registeredAppUser={}",
            app.config().identifier
        );
        Ok(app.opener().open_url(page, None::<&str>)?)
    }
}

#[cfg(target_os = "linux")]
mod linux {
    use std::{io, process::Command};

    use tauri::AppHandle;

    use crate::error::Result;

    const DESKTOP_FILE: &str = "Nav Mail.desktop";
    const MAILTO: &str = "x-scheme-handler/mailto";

    fn installed() -> bool {
        std::env::var_os("APPIMAGE").is_none()
    }

    pub fn is_default(_app: &AppHandle) -> Option<bool> {
        if !installed() {
            return None;
        }
        let output = Command::new("xdg-mime")
            .args(["query", "default", MAILTO])
            .output()
            .ok()?;
        Some(String::from_utf8_lossy(&output.stdout).trim() == DESKTOP_FILE)
    }

    pub fn make_default(_app: &AppHandle) -> Result<()> {
        let status = Command::new("xdg-mime")
            .args(["default", DESKTOP_FILE, MAILTO])
            .status()?;
        if !status.success() {
            return Err(io::Error::other("xdg-mime could not change the default email app").into());
        }
        Ok(())
    }
}
