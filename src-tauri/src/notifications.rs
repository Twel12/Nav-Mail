#[cfg(target_os = "macos")]
pub use macos::{request_permission, show};
#[cfg(not(target_os = "macos"))]
pub use plugin::{request_permission, show};

#[cfg(target_os = "macos")]
mod macos {
    use std::cell::RefCell;

    use block2::RcBlock;
    use objc2::{
        class, msg_send,
        rc::{Allocated, Retained},
        runtime::{AnyObject, Bool},
    };
    use objc2_foundation::{NSBundle, NSError, NSString, NSUUID};
    use objc2_user_notifications::{
        UNAuthorizationOptions, UNMutableNotificationContent, UNNotificationRequest,
        UNNotificationSound, UNUserNotificationCenter,
    };
    use tauri::{AppHandle, Manager};

    use crate::settings::{SettingsStore, Sound};

    thread_local! {
        static PLAYING: RefCell<Option<Retained<AnyObject>>> = const { RefCell::new(None) };
    }

    pub fn request_permission() {
        let Some(center) = center() else { return };
        let done = RcBlock::new(|_granted: Bool, error: *mut NSError| log_error(error));
        center.requestAuthorizationWithOptions_completionHandler(
            UNAuthorizationOptions::Alert | UNAuthorizationOptions::Sound,
            &done,
        );
    }

    pub fn show(app: &AppHandle, title: &str, body: &str) {
        let Some(center) = center() else { return };
        let content = UNMutableNotificationContent::new();
        content.setTitle(&NSString::from_str(title));
        content.setBody(&NSString::from_str(body));
        match app.state::<SettingsStore>().get().sound {
            Sound::Subtle => play(app, "subtle"),
            Sound::Chime => play(app, "chime"),
            Sound::Mail => play(app, "mail"),
            Sound::System => content.setSound(Some(&UNNotificationSound::defaultSound())),
            Sound::Off => {}
        }
        let request = UNNotificationRequest::requestWithIdentifier_content_trigger(
            &NSUUID::UUID().UUIDString(),
            &content,
            None,
        );
        let done = RcBlock::new(|error: *mut NSError| log_error(error));
        center.addNotificationRequest_withCompletionHandler(&request, Some(&done));
    }

    fn play(app: &AppHandle, name: &'static str) {
        let played = app.run_on_main_thread(move || {
            let Some(path) = NSBundle::mainBundle().pathForResource_ofType(
                Some(&NSString::from_str(name)),
                Some(&NSString::from_str("wav")),
            ) else {
                return;
            };
            let sound: Option<Retained<AnyObject>> = unsafe {
                let allocated: Allocated<AnyObject> = msg_send![class!(NSSound), alloc];
                msg_send![allocated, initWithContentsOfFile: &*path, byReference: Bool::YES]
            };
            if let Some(sound) = sound {
                let _: Bool = unsafe { msg_send![&sound, play] };
                PLAYING.set(Some(sound));
            }
        });
        if let Err(error) = played {
            eprintln!("could not play the notification sound: {error}");
        }
    }

    fn center() -> Option<Retained<UNUserNotificationCenter>> {
        let bundled = NSBundle::mainBundle()
            .bundlePath()
            .to_string()
            .ends_with(".app");
        bundled.then(UNUserNotificationCenter::currentNotificationCenter)
    }

    fn log_error(error: *mut NSError) {
        if let Some(error) = unsafe { error.as_ref() } {
            eprintln!("notification failed: {}", error.localizedDescription());
        }
    }
}

#[cfg(not(target_os = "macos"))]
mod plugin {
    use tauri::{AppHandle, Manager};
    use tauri_plugin_notification::NotificationExt;

    use crate::settings::{SettingsStore, Sound};

    #[cfg(windows)]
    fn system_sound(sound: Sound) -> &'static str {
        match sound {
            Sound::Subtle => "IM",
            Sound::Chime => "Reminder",
            Sound::Mail | Sound::System | Sound::Off => "Mail",
        }
    }

    #[cfg(not(windows))]
    fn system_sound(sound: Sound) -> &'static str {
        match sound {
            Sound::Subtle => "message-new-instant",
            Sound::Chime => "complete",
            Sound::Mail | Sound::System | Sound::Off => "message-new-email",
        }
    }

    pub fn request_permission() {}

    pub fn show(app: &AppHandle, title: &str, body: &str) {
        let sound = app.state::<SettingsStore>().get().sound;
        let mut notification = app.notification().builder().title(title).body(body);
        if sound != Sound::Off {
            notification = notification.sound(system_sound(sound));
        }
        if let Err(error) = notification.show() {
            eprintln!("notification failed: {error:?}");
        }
    }
}
