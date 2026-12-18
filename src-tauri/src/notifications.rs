#[cfg(target_os = "macos")]
pub use macos::{request_permission, show};
#[cfg(not(target_os = "macos"))]
pub use plugin::{request_permission, show};

#[cfg(target_os = "macos")]
mod macos {
    use block2::RcBlock;
    use objc2::{rc::Retained, runtime::Bool};
    use objc2_foundation::{NSBundle, NSError, NSString, NSUUID};
    use objc2_user_notifications::{
        UNAuthorizationOptions, UNMutableNotificationContent, UNNotificationRequest,
        UNNotificationSound, UNUserNotificationCenter,
    };
    use tauri::AppHandle;

    pub fn request_permission() {
        let Some(center) = center() else { return };
        let done = RcBlock::new(|_granted: Bool, error: *mut NSError| log_error(error));
        center.requestAuthorizationWithOptions_completionHandler(
            UNAuthorizationOptions::Alert | UNAuthorizationOptions::Sound,
            &done,
        );
    }

    pub fn show(_app: &AppHandle, title: &str, body: &str) {
        let Some(center) = center() else { return };
        let content = UNMutableNotificationContent::new();
        content.setTitle(&NSString::from_str(title));
        content.setBody(&NSString::from_str(body));
        content.setSound(Some(&UNNotificationSound::defaultSound()));
        let request = UNNotificationRequest::requestWithIdentifier_content_trigger(
            &NSUUID::UUID().UUIDString(),
            &content,
            None,
        );
        let done = RcBlock::new(|error: *mut NSError| log_error(error));
        center.addNotificationRequest_withCompletionHandler(&request, Some(&done));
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
    use tauri::AppHandle;
    use tauri_plugin_notification::NotificationExt;

    #[cfg(windows)]
    const SOUND: &str = "Mail";
    #[cfg(not(windows))]
    const SOUND: &str = "message-new-email";

    pub fn request_permission() {}

    pub fn show(app: &AppHandle, title: &str, body: &str) {
        let notification = app.notification().builder().title(title).body(body);
        if let Err(error) = notification.sound(SOUND).show() {
            eprintln!("notification failed: {error:?}");
        }
    }
}
