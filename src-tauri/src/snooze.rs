use crate::{
    changes,
    error::Result,
    model::{Folder, ThreadChange},
    state::Mailbox,
};

pub fn snooze(mailbox: &Mailbox, id: &str, until: i64) -> Result<()> {
    let archive = ThreadChange {
        folder: Some(Folder::Archive),
        ..Default::default()
    };
    changes::queue(mailbox, &[id], &archive)?;
    mailbox.store.snooze(id, until)
}

pub fn wake(mailbox: &Mailbox, now: i64) -> Result<Vec<String>> {
    let mut woken = Vec::new();
    for snooze in mailbox.store.snoozes()? {
        let Some(thread) = mailbox.store.shown_thread(&snooze.thread_id)? else {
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
        changes::queue(mailbox, &[&thread.id], &back)?;
        mailbox.store.unsnooze(&thread.id)?;
        woken.push(thread.subject);
    }
    Ok(woken)
}
