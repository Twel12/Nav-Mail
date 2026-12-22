use std::{sync::Arc, time::Duration};

use crate::{
    error::{Error, Result},
    gmail::{self, Gmail},
    imap::{self, Imap, Inbox, Login},
    mime::Outgoing,
    model::{
        Attachment, Category, Draft, Folder, Person, SavedDraft, Signature, Thread, ThreadChange,
    },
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

pub struct Synced {
    pub changed: bool,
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
            synced.changed = true;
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
    apply(mailbox, id, change).await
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
) -> Result<Option<Thread>> {
    let from = mailbox.account.person();
    let outgoing = outgoing(mailbox, &from, draft, thread_id)?;
    let filed = match &mailbox.remote {
        Remote::Gmail(gmail) => {
            let raw = outgoing.build()?;
            let sent = match draft_id {
                Some(id) => gmail.send_draft(id, &raw, thread_id).await?,
                None => gmail.send(&raw, thread_id).await?,
            };
            gmail::load_full_thread(gmail, &mailbox.store, &sent.thread_id).await
        }
        Remote::Imap(imap) => {
            let raw = imap::send(imap, &outgoing).await?;
            imap::file_sent(imap, &mailbox.store, &outgoing, &raw, draft_id).await
        }
    };
    Ok(filed
        .inspect_err(|error| eprintln!("sent, but could not file the message: {error:?}"))
        .ok())
}

pub async fn save_draft(
    mailbox: &Mailbox,
    draft: &Draft,
    thread_id: Option<&str>,
    draft_id: Option<&str>,
) -> Result<String> {
    let from = mailbox.account.person();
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
