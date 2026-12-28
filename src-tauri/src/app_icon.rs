#[cfg(target_os = "macos")]
pub use macos::apply;
#[cfg(not(any(target_os = "macos", windows)))]
pub use unsupported::apply;
#[cfg(windows)]
pub use windows::apply;

#[cfg(not(any(target_os = "macos", windows)))]
mod unsupported {
    use tauri::AppHandle;

    use crate::{error::Result, settings::AppIcon};

    pub fn apply(_app: &AppHandle, _icon: AppIcon) -> Result<()> {
        Ok(())
    }
}

#[cfg(target_os = "macos")]
mod macos {
    use objc2::{AllocAnyThread, MainThreadMarker};
    use objc2_app_kit::{NSApplication, NSImage, NSWorkspace, NSWorkspaceIconCreationOptions};
    use objc2_foundation::{NSBundle, NSData};
    use tauri::AppHandle;

    use crate::{error::Result, settings::AppIcon};

    pub fn apply(app: &AppHandle, icon: AppIcon) -> Result<()> {
        Ok(app.run_on_main_thread(move || {
            let main = MainThreadMarker::new().expect("runs on the main thread");
            let image = png(icon).and_then(|bytes| {
                NSImage::initWithData(NSImage::alloc(), &NSData::with_bytes(bytes))
            });
            unsafe {
                NSApplication::sharedApplication(main).setApplicationIconImage(image.as_deref())
            };
            let bundle = NSBundle::mainBundle().bundlePath();
            if bundle.to_string().ends_with(".app")
                && !NSWorkspace::sharedWorkspace().setIcon_forFile_options(
                    image.as_deref(),
                    &bundle,
                    NSWorkspaceIconCreationOptions::empty(),
                )
            {
                eprintln!("could not change the icon of the app file");
            }
        })?)
    }

    fn png(icon: AppIcon) -> Option<&'static [u8]> {
        Some(match icon {
            AppIcon::Classic => return None,
            AppIcon::Glance => include_bytes!("../icons/macos/glance.png"),
            AppIcon::Ginger => include_bytes!("../icons/macos/ginger.png"),
            AppIcon::Buns => include_bytes!("../icons/macos/buns.png"),
            AppIcon::Minimal => include_bytes!("../icons/macos/minimal.png"),
            AppIcon::Curls => include_bytes!("../icons/macos/curls.png"),
            AppIcon::Glasses => include_bytes!("../icons/macos/glasses.png"),
            AppIcon::Night => include_bytes!("../icons/macos/night.png"),
            AppIcon::Letter => include_bytes!("../icons/macos/letter.png"),
        })
    }
}

#[cfg(windows)]
mod windows {
    use tauri::{AppHandle, Manager, image::Image, include_image};

    use crate::{error::Result, settings::AppIcon};

    pub fn apply(app: &AppHandle, icon: AppIcon) -> Result<()> {
        let image = image(icon);
        if let Some(window) = app.get_webview_window("main") {
            window.set_icon(image.clone())?;
        }
        if let Some(tray) = app.tray_by_id("main") {
            tray.set_icon(Some(image))?;
        }
        Ok(())
    }

    fn image(icon: AppIcon) -> Image<'static> {
        match icon {
            AppIcon::Classic => include_image!("icons/windows/classic.png"),
            AppIcon::Glance => include_image!("icons/windows/glance.png"),
            AppIcon::Ginger => include_image!("icons/windows/ginger.png"),
            AppIcon::Buns => include_image!("icons/windows/buns.png"),
            AppIcon::Minimal => include_image!("icons/windows/minimal.png"),
            AppIcon::Curls => include_image!("icons/windows/curls.png"),
            AppIcon::Glasses => include_image!("icons/windows/glasses.png"),
            AppIcon::Night => include_image!("icons/windows/night.png"),
            AppIcon::Letter => include_image!("icons/windows/letter.png"),
        }
    }
}
