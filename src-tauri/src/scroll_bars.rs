use objc2::{rc::Retained, runtime::AnyObject};
use objc2_foundation::{NSDictionary, NSString, NSUserDefaults};

pub fn show_when_scrolling() {
    let key = NSString::from_str("AppleShowScrollBars");
    let value: Retained<AnyObject> = NSString::from_str("WhenScrolling").into();
    let defaults = NSDictionary::from_retained_objects(&[&*key], &[value]);
    unsafe { NSUserDefaults::standardUserDefaults().registerDefaults(&defaults) };
}
