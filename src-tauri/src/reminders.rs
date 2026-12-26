use rusqlite::params;

use crate::{
    error::Result,
    model::{Folder, Reminder, Thread},
    state::Mailbox,
    store::Store,
};

impl Store {
    pub fn set_reminder(&self, reminder: &Reminder) -> Result<()> {
        self.with(|db| {
            db.execute(
                "INSERT OR REPLACE INTO reminders (thread_id, at, last_received, due)
                 VALUES (?1, ?2, ?3, ?4)",
                params![
                    reminder.thread_id,
                    reminder.at,
                    reminder.last_received,
                    reminder.due
                ],
            )
        })?;
        Ok(())
    }

    pub fn drop_reminder(&self, thread_id: &str) -> Result<()> {
        self.with(|db| db.execute("DELETE FROM reminders WHERE thread_id = ?1", [thread_id]))?;
        Ok(())
    }

    pub fn reminders(&self) -> Result<Vec<Reminder>> {
        self.with(|db| {
            db.prepare("SELECT thread_id, at, last_received, due FROM reminders ORDER BY at")?
                .query_map([], |row| {
                    Ok(Reminder {
                        thread_id: row.get(0)?,
                        at: row.get(1)?,
                        last_received: row.get(2)?,
                        due: row.get(3)?,
                    })
                })?
                .collect()
        })
    }

    pub fn settle_reminder(&self, thread_id: &str, moved_to: Folder) -> Result<()> {
        let gone = matches!(moved_to, Folder::Trash | Folder::Spam);
        self.with(|db| {
            db.execute(
                "DELETE FROM reminders WHERE thread_id = ?1 AND (due OR ?2)",
                params![thread_id, gone],
            )
        })?;
        Ok(())
    }
}

pub fn last_received(thread: &Thread, me: &str) -> i64 {
    thread
        .messages
        .iter()
        .filter(|message| !message.draft && !message.from.email.eq_ignore_ascii_case(me))
        .map(|message| message.date)
        .max()
        .unwrap_or(0)
}

#[derive(Debug, Default, PartialEq)]
pub struct Checked {
    pub due: Vec<String>,
    pub changed: bool,
}

pub fn check(mailbox: &Mailbox, now: i64) -> Result<Checked> {
    let store = &mailbox.store;
    let mut checked = Checked::default();
    for reminder in store.reminders()? {
        let thread = store.shown_thread(&reminder.thread_id)?;
        let waiting = match &thread {
            Some(thread) => {
                !matches!(thread.folder, Folder::Trash | Folder::Spam)
                    && last_received(thread, &mailbox.account.email) <= reminder.last_received
            }
            None => reminder.at > now,
        };
        if !waiting {
            store.drop_reminder(&reminder.thread_id)?;
            checked.changed = true;
        } else if let Some(thread) = thread
            && !reminder.due
            && reminder.at <= now
        {
            store.set_reminder(&Reminder {
                due: true,
                ..reminder
            })?;
            checked.due.push(thread.subject);
            checked.changed = true;
        }
    }
    Ok(checked)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        imap::Imap,
        model::{Account, AccountKind, Message, Person, Servers},
        remote::Remote,
    };

    const ME: &str = "alex@example.com";

    fn mailbox() -> Mailbox {
        let servers = Servers {
            imap_host: String::new(),
            imap_port: 993,
            smtp_host: String::new(),
            smtp_port: 465,
            username: String::new(),
        };
        let account = Account {
            id: "a1".into(),
            name: "Alex".into(),
            email: ME.into(),
            kind: AccountKind::Imap(servers.clone()),
        };
        Mailbox::new(
            account,
            Store::in_memory().unwrap(),
            Remote::Imap(Imap::new(servers, String::new())),
        )
    }

    fn message(from: &str, date: i64) -> Message {
        Message {
            id: format!("{from}-{date}"),
            from: Person {
                name: String::new(),
                email: from.into(),
            },
            to: vec![],
            cc: vec![],
            bcc: vec![],
            reply_to: vec![],
            date,
            snippet: String::new(),
            has_attachments: false,
            draft: false,
            body: None,
            rfc_message_id: None,
            references: None,
            unsubscribe: None,
        }
    }

    fn save(mailbox: &Mailbox, folder: Folder, messages: Vec<Message>) {
        mailbox
            .store
            .upsert_threads(&[Thread {
                id: "t".into(),
                subject: "Quote".into(),
                messages,
                labels: vec![],
                folder,
                unread: false,
                starred: false,
            }])
            .unwrap();
    }

    fn remind(mailbox: &Mailbox, at: i64, last_received: i64) {
        mailbox
            .store
            .set_reminder(&Reminder {
                thread_id: "t".into(),
                at,
                last_received,
                due: false,
            })
            .unwrap();
    }

    #[test]
    fn comes_due_once_when_nobody_replied() {
        let mailbox = mailbox();
        let sent = vec![message("maya@example.com", 5), message(ME, 10)];
        save(&mailbox, Folder::Archive, sent);
        remind(&mailbox, 100, 5);
        assert_eq!(check(&mailbox, 99).unwrap(), Checked::default());
        assert_eq!(check(&mailbox, 100).unwrap().due, ["Quote"]);
        assert_eq!(check(&mailbox, 101).unwrap(), Checked::default());
        assert!(mailbox.store.reminders().unwrap()[0].due);
    }

    #[test]
    fn stops_when_someone_replies_even_after_it_came_due() {
        let mailbox = mailbox();
        save(&mailbox, Folder::Archive, vec![message(ME, 10)]);
        remind(&mailbox, 100, 0);
        check(&mailbox, 100).unwrap();
        let replied = vec![message(ME, 10), message("maya@example.com", 150)];
        save(&mailbox, Folder::Inbox, replied);
        let checked = check(&mailbox, 160).unwrap();
        assert!(checked.changed && checked.due.is_empty());
        assert!(mailbox.store.reminders().unwrap().is_empty());
    }

    #[test]
    fn does_not_count_your_own_follow_up_as_a_reply() {
        let mailbox = mailbox();
        let sent = vec![message(ME, 10), message("Alex@Example.com", 20)];
        save(&mailbox, Folder::Archive, sent);
        remind(&mailbox, 100, 0);
        assert_eq!(check(&mailbox, 100).unwrap().due, ["Quote"]);
    }

    #[test]
    fn archiving_ends_a_due_reminder_but_not_a_waiting_one() {
        let store = &mailbox().store;
        let reminder = Reminder {
            thread_id: "t".into(),
            at: 100,
            last_received: 0,
            due: false,
        };
        store.set_reminder(&reminder).unwrap();
        store.settle_reminder("t", Folder::Archive).unwrap();
        assert_eq!(store.reminders().unwrap().len(), 1);
        store.settle_reminder("t", Folder::Trash).unwrap();
        assert!(store.reminders().unwrap().is_empty());
        store
            .set_reminder(&Reminder {
                due: true,
                ..reminder
            })
            .unwrap();
        store.settle_reminder("t", Folder::Archive).unwrap();
        assert!(store.reminders().unwrap().is_empty());
    }
}
