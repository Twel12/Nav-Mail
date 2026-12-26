use std::collections::HashMap;

use rusqlite::params;

use crate::{
    error::{Error, Result},
    model::{Thread, ThreadChange},
    remote,
    state::Mailbox,
    store::Store,
};

const MARK_BATCH: usize = 500;

#[derive(Debug)]
pub struct Queued {
    pub thread_id: String,
    pub change: ThreadChange,
    revision: i64,
}

impl Store {
    pub fn queue_change(&self, thread_ids: &[&str], change: &ThreadChange) -> Result<()> {
        let change = serde_json::to_string(change)?;
        self.with(|db| {
            let tx = db.transaction()?;
            for id in thread_ids {
                tx.prepare_cached(
                    "INSERT INTO changes (thread_id, change, revision) VALUES (?1, ?2, 0)
                     ON CONFLICT (thread_id) DO UPDATE
                     SET change = json_patch(change, excluded.change), revision = revision + 1",
                )?
                .execute(params![id, change])?;
            }
            tx.commit()
        })
    }

    pub fn queued_changes(&self) -> Result<Vec<Queued>> {
        let rows: Vec<(String, String, i64)> = self.with(|db| {
            db.prepare("SELECT thread_id, change, revision FROM changes ORDER BY rowid")?
                .query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))?
                .collect()
        })?;
        rows.into_iter()
            .map(|(thread_id, change, revision)| {
                Ok(Queued {
                    thread_id,
                    change: serde_json::from_str(&change)?,
                    revision,
                })
            })
            .collect()
    }

    fn finish_changes(&self, done: &[Queued]) -> Result<()> {
        self.with(|db| {
            let tx = db.transaction()?;
            for queued in done {
                tx.prepare_cached("DELETE FROM changes WHERE thread_id = ?1 AND revision = ?2")?
                    .execute(params![queued.thread_id, queued.revision])?;
            }
            tx.commit()
        })
    }

    pub fn with_queued(&self, mut threads: Vec<Thread>) -> Result<Vec<Thread>> {
        let changes: HashMap<String, ThreadChange> = self
            .queued_changes()?
            .into_iter()
            .map(|queued| (queued.thread_id, queued.change))
            .collect();
        for thread in &mut threads {
            if let Some(change) = changes.get(&thread.id) {
                thread.apply(change);
            }
        }
        Ok(threads)
    }

    pub fn shown_thread(&self, id: &str) -> Result<Option<Thread>> {
        let stored = self.thread_without_bodies(id)?;
        Ok(self.with_queued(stored.into_iter().collect())?.pop())
    }
}

pub fn queue(mailbox: &Mailbox, thread_ids: &[&str], change: &ThreadChange) -> Result<()> {
    mailbox.store.queue_change(thread_ids, change)?;
    mailbox.queued.notify_one();
    Ok(())
}

async fn push_marks(mailbox: &Mailbox, unread: bool) -> Result<()> {
    let marks: Vec<Queued> = mailbox
        .store
        .queued_changes()?
        .into_iter()
        .filter(|queued| queued.change == ThreadChange::mark(unread))
        .collect();
    for batch in marks.chunks(MARK_BATCH) {
        let ids: Vec<&str> = batch
            .iter()
            .map(|queued| queued.thread_id.as_str())
            .collect();
        match remote::mark(mailbox, &ids, unread).await {
            Ok(()) => mailbox.store.finish_changes(batch)?,
            Err(error) if error.is_temporary() => return Err(error),
            Err(error) => eprintln!("could not mark mail together, will try each: {error:?}"),
        }
    }
    Ok(())
}

pub async fn push(mailbox: &Mailbox, mut refused: impl FnMut(&str, &Error)) -> Result<()> {
    push_marks(mailbox, false).await?;
    push_marks(mailbox, true).await?;
    for queued in mailbox.store.queued_changes()? {
        match remote::modify(mailbox, &queued.thread_id, &queued.change).await {
            Err(Error::Api { status, message }) if Error::is_busy(status) => {
                eprintln!("the server is busy, will retry: {status} {message}");
                continue;
            }
            Err(error) if error.is_temporary() => return Err(error),
            Err(error) if !matches!(error, Error::NotFound(_)) => {
                mailbox
                    .store
                    .finish_changes(std::slice::from_ref(&queued))?;
                refused(&queued.thread_id, &error);
            }
            _ => mailbox
                .store
                .finish_changes(std::slice::from_ref(&queued))?,
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        imap::Imap,
        model::{Account, AccountKind, Folder, Servers},
        remote::Remote,
    };

    fn thread(id: &str) -> Thread {
        Thread {
            id: id.into(),
            subject: "Plans".into(),
            messages: vec![],
            labels: vec![],
            folder: Folder::Inbox,
            unread: true,
            starred: false,
        }
    }

    fn to(folder: Folder) -> ThreadChange {
        ThreadChange {
            folder: Some(folder),
            ..Default::default()
        }
    }

    fn offline_mailbox() -> Mailbox {
        let servers = Servers {
            imap_host: "127.0.0.1".into(),
            imap_port: 1,
            smtp_host: "127.0.0.1".into(),
            smtp_port: 1,
            username: "alex".into(),
        };
        let account = Account::new(
            "a1".into(),
            "Alex".into(),
            "alex@example.com".into(),
            AccountKind::Imap(servers.clone()),
        );
        Mailbox::new(
            account,
            Store::in_memory().unwrap(),
            Remote::Imap(Imap::new(servers, String::new())),
        )
    }

    #[test]
    fn shows_queued_changes_over_what_the_server_last_said() {
        let store = Store::in_memory().unwrap();
        store.upsert_threads(&[thread("t")]).unwrap();
        store.queue_change(&["t"], &to(Folder::Trash)).unwrap();
        store
            .queue_change(&["t"], &ThreadChange::mark(false))
            .unwrap();
        store.queue_change(&["t"], &to(Folder::Archive)).unwrap();

        let shown = store.shown_thread("t").unwrap().unwrap();
        assert_eq!((shown.folder, shown.unread), (Folder::Archive, false));

        store.upsert_threads(&[thread("t")]).unwrap();
        let shown = store.shown_thread("t").unwrap().unwrap();
        assert_eq!((shown.folder, shown.unread), (Folder::Archive, false));
        let stored = store.thread_without_bodies("t").unwrap().unwrap();
        assert_eq!((stored.folder, stored.unread), (Folder::Inbox, true));
        assert_eq!(store.queued_changes().unwrap().len(), 1);
    }

    #[test]
    fn keeps_a_change_made_while_an_older_one_was_sent() {
        let store = Store::in_memory().unwrap();
        store.queue_change(&["t"], &to(Folder::Archive)).unwrap();
        let sending = store.queued_changes().unwrap().remove(0);
        store.queue_change(&["t"], &to(Folder::Inbox)).unwrap();
        store.finish_changes(&[sending]).unwrap();
        let left = store.queued_changes().unwrap().remove(0);
        assert_eq!(left.change.folder, Some(Folder::Inbox));
        store.finish_changes(&[left]).unwrap();
        assert!(store.queued_changes().unwrap().is_empty());
    }

    #[tokio::test]
    async fn keeps_changes_until_the_server_can_be_reached() {
        let mailbox = offline_mailbox();
        mailbox.store.upsert_threads(&[thread("t")]).unwrap();
        queue(&mailbox, &["t"], &to(Folder::Archive)).unwrap();
        let mut refused = 0;
        assert!(push(&mailbox, |_, _| refused += 1).await.is_err());
        assert_eq!(refused, 0);
        assert_eq!(mailbox.store.queued_changes().unwrap().len(), 1);
    }

    #[tokio::test]
    async fn forgets_changes_to_threads_that_are_gone() {
        let mailbox = offline_mailbox();
        queue(&mailbox, &["gone"], &to(Folder::Archive)).unwrap();
        let mut refused = 0;
        push(&mailbox, |_, _| refused += 1).await.unwrap();
        assert_eq!(refused, 0);
        assert!(mailbox.store.queued_changes().unwrap().is_empty());
    }
}
