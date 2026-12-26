mod actions;
mod client;
mod connection;
mod folders;
#[cfg(test)]
mod greenmail;
mod ops;
mod parse;
mod store;
mod sync;
mod threads;
mod watch;

pub use actions::{
    attachment, delete_draft, file_sent, load_thread, mark, modify, open_draft, save_draft, send,
    thread_id,
};
pub use client::Imap;
pub use connection::Login;
pub use sync::{backfill, categorize, search, sync};
pub use watch::{Inbox, wait_for_change};
