use std::{sync::Arc, time::Duration};

use serde::Serialize;

use crate::{
    error::{Error, Result},
    gmail::{self, Gmail},
    imap::{self, Imap, Inbox, Login},
    mime::Outgoing,
    model::{
        Attachment, Category, Draft, Folder, Person, Reminder, SavedDraft, Signature, Thread,
        ThreadChange,
    },
    reminders::last_received,
    state::Mailbox,
};

pub const KEEP_UNOPENED: Duration = Duration::from_secs(90 * 24 * 60 * 60);
const GMAIL_IMAP: &str = "imap.gmail.com";
const IMAPS: u16 = 993;

pub enum Remote {
    Gmail(Arc<Gmail>),
    Imap(Imap),
}

pub struct NewMail {
    pub thread_id: String,
    pub from: Person,
    pub subject: String,
    pub snippet: String,
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", tag = "kind", content = "ids")]
pub enum Changes {
    Nothing,
    Threads(Vec<String>),
    All,
}

impl Changes {
    pub fn add(&mut self, id: &str) {
        match self {
            Changes::Nothing => *self = Changes::Threads(vec![id.to_string()]),
            Changes::Threads(ids) => ids.push(id.to_string()),
            Changes::All => {}
        }
    }
}

impl From<Vec<String>> for Changes {
    fn from(ids: Vec<String>) -> Self {
        if ids.is_empty() {
            Changes::Nothing
        } else {
            Changes::Threads(ids)
        }
    }
}

pub struct Synced {
    pub changes: Changes,
    pub new_mail: Vec<NewMail>,
}

pub async fn sync(mailbox: &Mailbox) -> Result<Synced> {
    let mut synced = match &mailbox.remote {
        Remote::Gmail(gmail) => gmail::sync(gmail, &mailbox.store).await?,
        Remote::Imap(imap) => imap::sync(imap, &mailbox.store, &mailbox.account.email).await?,
    };
    let muted = mailbox.store.muted_threads()?;
    synced
        .new_mail
        .retain(|mail| !muted.contains(&mail.thread_id));
    let archive = ThreadChange {
        folder: Some(Folder::Archive),
        ..Default::default()
    };
    for id in &muted {
        let Some(thread) = mailbox.store.thread_without_bodies(id)? else {
            continue;
        };
        if thread.folder == Folder::Inbox {
            apply(mailbox, id, &archive).await?;
            synced.changes.add(id);
        }
    }
    Ok(synced)
}

pub async fn backfill(mailbox: &Mailbox) -> Result<bool> {
    match &mailbox.remote {
        Remote::Gmail(gmail) => gmail::backfill(gmail, &mailbox.store).await,
        Remote::Imap(imap) => imap::backfill(imap, &mailbox.store).await,
    }
}

pub async fn wait_for_change(
    mailbox: &Mailbox,
    uid_next: Option<u32>,
    idle_for: Duration,
) -> Result<Inbox> {
    match &mailbox.remote {
        Remote::Gmail(gmail) => {
            let token = gmail.imap_token().await?;
            let login = Login::OAuth {
                user: gmail.account(),
                token: &token,
            };
            imap::wait_for_change(GMAIL_IMAP, IMAPS, login, uid_next, idle_for).await
        }
        Remote::Imap(imap) => imap.wait_for_change(uid_next, idle_for).await,
    }
}

pub async fn search(mailbox: &Mailbox, query: &str) -> Result<Vec<Thread>> {
    match &mailbox.remote {
        Remote::Gmail(gmail) => gmail::search(gmail, &mailbox.store, query).await,
        Remote::Imap(imap) => imap::search(imap, &mailbox.store, query).await,
    }
}

pub async fn load_thread(mailbox: &Mailbox, id: &str) -> Result<Thread> {
    match &mailbox.remote {
        Remote::Gmail(gmail) => gmail::load_full_thread(gmail, &mailbox.store, id).await,
        Remote::Imap(imap) => imap::load_thread(imap, &mailbox.store, id).await,
    }
}

pub async fn modify(mailbox: &Mailbox, id: &str, change: &ThreadChange) -> Result<()> {
    let _syncing = mailbox.sync_lock.lock().await;
    let thread = mailbox
        .store
        .thread_without_bodies(id)?
        .ok_or(Error::NotFound("Thread"))?;
    let change = change.beyond(&thread);
    if change == ThreadChange::default() {
        return Ok(());
    }
    apply(mailbox, id, &change).await
}

pub async fn mark(mailbox: &Mailbox, ids: &[&str], unread: bool) -> Result<()> {
    let _syncing = mailbox.sync_lock.lock().await;
    let mut threads = Vec::new();
    for id in ids {
        threads.extend(mailbox.store.thread_without_bodies(id)?);
    }
    threads.retain(|thread| thread.unread != unread);
    if threads.is_empty() {
        return Ok(());
    }
    match &mailbox.remote {
        Remote::Gmail(gmail) => gmail::mark(gmail, &mailbox.store, &threads, unread).await,
        Remote::Imap(imap) => {
            let ids: Vec<&str> = threads.iter().map(|thread| thread.id.as_str()).collect();
            imap::mark(imap, &mailbox.store, &ids, unread).await
        }
    }
}

async fn apply(mailbox: &Mailbox, id: &str, change: &ThreadChange) -> Result<()> {
    match &mailbox.remote {
        Remote::Gmail(gmail) => gmail::modify(gmail, &mailbox.store, id, change).await,
        Remote::Imap(imap) => {
            imap::modify(imap, &mailbox.store, &mailbox.account.email, id, change).await
        }
    }
}

fn outgoing<'a>(
    mailbox: &Mailbox,
    from: &'a Person,
    draft: &'a Draft,
    thread_id: Option<&str>,
) -> Result<Outgoing<'a>> {
    let outgoing = Outgoing::new(from, draft);
    let Some(id) = thread_id else {
        return Ok(outgoing);
    };
    let thread = mailbox
        .store
        .thread_without_bodies(id)?
        .ok_or(Error::NotFound("Thread"))?;
    Ok(outgoing.in_thread(&thread))
}

pub async fn send(
    mailbox: &Mailbox,
    draft: &Draft,
    thread_id: Option<&str>,
    draft_id: Option<&str>,
    remind_at: Option<i64>,
) -> Result<Option<Thread>> {
    let from = mailbox.sender()?;
    let outgoing = outgoing(mailbox, &from, draft, thread_id)?;
    let (sent_in, filed) = match &mailbox.remote {
        Remote::Gmail(gmail) => {
            let raw = outgoing.build()?;
            let sent = match draft_id {
                Some(id) => gmail.send_draft(id, &raw, thread_id).await?,
                None => gmail.send(&raw, thread_id).await?,
            };
            let filed = gmail::load_full_thread(gmail, &mailbox.store, &sent.thread_id).await;
            (Some(sent.thread_id), filed)
        }
        Remote::Imap(imap) => {
            let raw = imap::send(imap, &outgoing).await?;
            let id = imap::thread_id(&outgoing, &raw);
            let filed = imap::file_sent(imap, &mailbox.store, &outgoing, &raw, draft_id).await;
            (id, filed)
        }
    };
    if let Some(id) = sent_in
        && let Err(error) = follow_up(mailbox, id, remind_at)
    {
        eprintln!("sent, but could not update the reminder: {error:?}");
    }
    Ok(filed
        .inspect_err(|error| eprintln!("sent, but could not file the message: {error:?}"))
        .ok())
}

fn follow_up(mailbox: &Mailbox, thread_id: String, remind_at: Option<i64>) -> Result<()> {
    let Some(at) = remind_at else {
        return mailbox.store.settle_reminder(&thread_id, Folder::Archive);
    };
    let last_received = mailbox
        .store
        .thread_without_bodies(&thread_id)?
        .map_or(0, |thread| last_received(&thread, &mailbox.account.email));
    mailbox.store.set_reminder(&Reminder {
        thread_id,
        at,
        last_received,
        due: false,
    })
}

pub async fn save_draft(
    mailbox: &Mailbox,
    draft: &Draft,
    thread_id: Option<&str>,
    draft_id: Option<&str>,
) -> Result<String> {
    let from = mailbox.sender()?;
    let outgoing = outgoing(mailbox, &from, draft, thread_id)?;
    match &mailbox.remote {
        Remote::Gmail(gmail) => {
            gmail
                .save_draft(draft_id, &outgoing.build()?, thread_id)
                .await
        }
        Remote::Imap(imap) => imap::save_draft(imap, &mailbox.store, &outgoing, draft_id).await,
    }
}

pub async fn delete_draft(mailbox: &Mailbox, id: &str) -> Result<()> {
    match &mailbox.remote {
        Remote::Gmail(gmail) => gmail.delete_draft(id).await,
        Remote::Imap(imap) => imap::delete_draft(imap, &mailbox.store, id).await,
    }
}

pub async fn open_draft(mailbox: &Mailbox, message_id: &str) -> Result<SavedDraft> {
    match &mailbox.remote {
        Remote::Gmail(gmail) => gmail::open_draft(gmail, message_id).await,
        Remote::Imap(imap) => imap::open_draft(imap, &mailbox.store, message_id).await,
    }
}

pub async fn attachment(
    mailbox: &Mailbox,
    message_id: &str,
    attachment: &Attachment,
    on_progress: impl FnMut(u64),
) -> Result<Vec<u8>> {
    match &mailbox.remote {
        Remote::Gmail(gmail) => gmail.attachment(message_id, attachment, on_progress).await,
        Remote::Imap(imap) => imap::attachment(imap, &mailbox.store, message_id, attachment).await,
    }
}

fn gmail_only(mailbox: &Mailbox) -> Result<&Gmail> {
    match &mailbox.remote {
        Remote::Gmail(gmail) => Ok(gmail),
        Remote::Imap(_) => Err(Error::NotSupported),
    }
}

pub async fn signature(mailbox: &Mailbox) -> Result<Signature> {
    gmail_only(mailbox)?.signature().await
}

pub async fn categorize(mailbox: &Mailbox, email: &str, category: Category) -> Result<()> {
    let _syncing = mailbox.sync_lock.lock().await;
    match &mailbox.remote {
        Remote::Gmail(gmail) => gmail::categorize(gmail, &mailbox.store, email, category).await,
        Remote::Imap(_) => imap::categorize(&mailbox.store, email, category),
    }
}

pub async fn blocked(mailbox: &Mailbox) -> Result<Vec<String>> {
    match &mailbox.remote {
        Remote::Gmail(gmail) => gmail.blocked_senders().await,
        Remote::Imap(_) => mailbox.store.blocked_senders(),
    }
}

pub async fn block(mailbox: &Mailbox, email: &str) -> Result<()> {
    match &mailbox.remote {
        Remote::Gmail(gmail) => gmail.block_sender(email).await,
        Remote::Imap(_) => mailbox.store.block_sender(email),
    }
}

pub async fn unblock(mailbox: &Mailbox, email: &str) -> Result<()> {
    match &mailbox.remote {
        Remote::Gmail(gmail) => gmail.unblock_sender(email).await,
        Remote::Imap(_) => mailbox.store.unblock_sender(email),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn collects_changed_threads() {
        let mut changes = Changes::from(Vec::new());
        assert_eq!(changes, Changes::Nothing);
        changes.add("a");
        changes.add("b");
        assert_eq!(changes, Changes::Threads(vec!["a".into(), "b".into()]));
        let mut all = Changes::All;
        all.add("a");
        assert_eq!(all, Changes::All);
    }

    #[test]
    fn tells_the_window_which_threads_changed() {
        let json = |changes: Changes| serde_json::to_value(changes).unwrap();
        assert_eq!(
            json(Changes::Nothing),
            serde_json::json!({ "kind": "nothing" })
        );
        assert_eq!(
            json(Changes::Threads(vec!["a".into()])),
            serde_json::json!({ "kind": "threads", "ids": ["a"] })
        );
        assert_eq!(json(Changes::All), serde_json::json!({ "kind": "all" }));
    }
}
