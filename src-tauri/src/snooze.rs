use std::time::{SystemTime, UNIX_EPOCH};

use crate::{
    error::Result,
    model::{Folder, ThreadChange},
    remote,
    state::Mailbox,
};

pub async fn snooze(mailbox: &Mailbox, id: &str, until: i64) -> Result<()> {
    let archive = ThreadChange {
        folder: Some(Folder::Archive),
        ..Default::default()
    };
    remote::modify(mailbox, id, &archive).await?;
    mailbox.store.snooze(id, until)
}

pub async fn wake(mailbox: &Mailbox) -> Result<Vec<String>> {
    let now = now();
    let mut woken = Vec::new();
    for snooze in mailbox.store.snoozes()? {
        let Some(thread) = mailbox.store.thread_without_bodies(&snooze.thread_id)? else {
            mailbox.store.unsnooze(&snooze.thread_id)?;
            continue;
        };
        if thread.folder == Folder::Inbox {
            mailbox.store.unsnooze(&thread.id)?;
            continue;
        }
        if snooze.until > now {
            continue;
        }
        let back = ThreadChange {
            folder: Some(Folder::Inbox),
            unread: Some(true),
            starred: None,
        };
        remote::modify(mailbox, &thread.id, &back).await?;
        mailbox.store.unsnooze(&thread.id)?;
        woken.push(thread.subject);
    }
    Ok(woken)
}

fn now() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .expect("clock is after 1970")
        .as_millis() as i64
}
