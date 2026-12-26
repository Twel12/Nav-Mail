mod actions;
mod address;
mod api;
mod client;
mod convert;
#[cfg(test)]
mod fake_server;
mod labels;
mod sync;

pub use actions::{categorize, mark, modify, open_draft};
pub use api::AddedMessage;
pub use client::{Format, Gmail};
pub use convert::{InlineImage, inline_images, to_saved_draft, to_thread};
pub use labels::{INBOX, PERSONAL, SENT, SPAM, TRASH, UNREAD, label_edit, user_labels};
pub use sync::{backfill, load_full_thread, search, sync};
