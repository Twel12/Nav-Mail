use std::collections::HashMap;

use rusqlite::{OptionalExtension, Row as SqlRow, params};

use super::folders::Role;
use crate::{error::Result, store::Store};

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct MailboxState {
    pub uid_validity: u32,
    pub uid_next: u32,
    pub oldest_uid: u32,
    pub walked: u32,
    pub modseq: u64,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Row {
    pub mailbox: String,
    pub uid: u32,
    pub message_id: String,
    pub thread_id: String,
    pub seen: bool,
    pub flagged: bool,
}

fn row(sql: &SqlRow) -> rusqlite::Result<Row> {
    Ok(Row {
        mailbox: sql.get(0)?,
        uid: sql.get(1)?,
        message_id: sql.get(2)?,
        thread_id: sql.get(3)?,
        seen: sql.get(4)?,
        flagged: sql.get(5)?,
    })
}

const ROW: &str = "SELECT mailbox, uid, message_id, thread_id, seen, flagged FROM imap_messages";

impl Store {
    pub fn imap_mailbox(&self, name: &str) -> Result<Option<MailboxState>> {
        self.with(|db| {
            db.query_row(
                "SELECT uid_validity, uid_next, oldest_uid, walked, modseq FROM imap_mailboxes WHERE name = ?1",
                [name],
                |row| {
                    Ok(MailboxState {
                        uid_validity: row.get(0)?,
                        uid_next: row.get(1)?,
                        oldest_uid: row.get(2)?,
                        walked: row.get(3)?,
                        modseq: row.get::<_, i64>(4)? as u64,
                    })
                },
            )
            .optional()
        })
    }

    pub fn imap_save_mailbox(
        &self,
        name: &str,
        role: Option<Role>,
        state: MailboxState,
    ) -> Result<()> {
        self.with(|db| {
            db.execute(
                "INSERT OR REPLACE INTO imap_mailboxes (name, role, uid_validity, uid_next, oldest_uid, walked, modseq)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                params![
                    name,
                    role.map(Role::as_str),
                    state.uid_validity,
                    state.uid_next,
                    state.oldest_uid,
                    state.walked,
                    state.modseq as i64
                ],
            )
            .map(drop)
        })
    }

    pub fn imap_roles(&self) -> Result<HashMap<String, Role>> {
        let pairs: Vec<(String, String)> = self.with(|db| {
            db.prepare("SELECT name, role FROM imap_mailboxes WHERE role IS NOT NULL")?
                .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?
                .collect()
        })?;
        Ok(pairs
            .into_iter()
            .filter_map(|(name, role)| Some((name, Role::parse(&role)?)))
            .collect())
    }

    pub fn imap_mailbox_names(&self) -> Result<Vec<String>> {
        self.with(|db| {
            db.prepare("SELECT name FROM imap_mailboxes")?
                .query_map([], |row| row.get(0))?
                .collect()
        })
    }

    pub fn imap_forget_mailbox(&self, name: &str) -> Result<Vec<String>> {
        let threads = self
            .imap_rows(name)?
            .into_iter()
            .map(|row| row.thread_id)
            .collect();
        self.with(|db| {
            db.execute("DELETE FROM imap_messages WHERE mailbox = ?1", [name])?;
            db.execute("DELETE FROM imap_mailboxes WHERE name = ?1", [name])
                .map(drop)
        })?;
        Ok(threads)
    }

    pub fn imap_rows(&self, mailbox: &str) -> Result<Vec<Row>> {
        self.imap_query(&format!("{ROW} WHERE mailbox = ?1 ORDER BY uid"), mailbox)
    }

    pub fn imap_thread_rows(&self, thread_id: &str) -> Result<Vec<Row>> {
        self.imap_query(&format!("{ROW} WHERE thread_id = ?1"), thread_id)
    }

    pub fn imap_misfiled(&self) -> Result<Vec<String>> {
        self.with(|db| {
            db.prepare(
                "SELECT id FROM threads WHERE EXISTS (
                     SELECT 1 FROM json_each(threads.data, '$.labels') AS label
                     JOIN imap_mailboxes ON imap_mailboxes.name = label.value
                     WHERE imap_mailboxes.role IS NOT NULL)",
            )?
            .query_map([], |row| row.get(0))?
            .collect()
        })
    }

    pub fn imap_message_rows(&self, message_id: &str) -> Result<Vec<Row>> {
        self.imap_query(&format!("{ROW} WHERE message_id = ?1"), message_id)
    }

    fn imap_query(&self, sql: &str, value: &str) -> Result<Vec<Row>> {
        self.with(|db| db.prepare(sql)?.query_map([value], row)?.collect())
    }

    pub fn imap_save_rows(&self, rows: &[Row]) -> Result<()> {
        self.write_rows("INSERT OR REPLACE", rows)
    }

    pub fn imap_add_rows(&self, rows: &[Row]) -> Result<()> {
        self.write_rows("INSERT OR IGNORE", rows)
    }

    fn write_rows(&self, insert: &str, rows: &[Row]) -> Result<()> {
        self.with(|db| {
            let tx = db.transaction()?;
            for row in rows {
                tx.execute(
                    &format!(
                        "{insert} INTO imap_messages (mailbox, uid, message_id, thread_id, seen, flagged)
                         VALUES (?1, ?2, ?3, ?4, ?5, ?6)"
                    ),
                    params![row.mailbox, row.uid, row.message_id, row.thread_id, row.seen, row.flagged],
                )?;
            }
            tx.commit()
        })
    }

    pub fn imap_remove_rows(&self, rows: &[Row]) -> Result<()> {
        self.with(|db| {
            let tx = db.transaction()?;
            for row in rows {
                tx.execute(
                    "DELETE FROM imap_messages WHERE mailbox = ?1 AND uid = ?2",
                    params![row.mailbox, row.uid],
                )?;
            }
            tx.commit()
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn row(mailbox: &str, uid: u32, thread: &str) -> Row {
        Row {
            mailbox: mailbox.into(),
            uid,
            message_id: format!("m{uid}"),
            thread_id: thread.into(),
            seen: false,
            flagged: false,
        }
    }

    #[test]
    fn tracks_where_each_message_lives() {
        let store = Store::in_memory().unwrap();
        store
            .imap_save_rows(&[
                row("INBOX", 1, "t1"),
                row("INBOX", 2, "t2"),
                row("Sent", 9, "t1"),
            ])
            .unwrap();
        assert_eq!(store.imap_thread_rows("t1").unwrap().len(), 2);
        assert_eq!(store.imap_message_rows("m9").unwrap()[0].mailbox, "Sent");
        store.imap_remove_rows(&[row("INBOX", 1, "t1")]).unwrap();
        assert_eq!(store.imap_rows("INBOX").unwrap(), [row("INBOX", 2, "t2")]);
        assert_eq!(store.imap_forget_mailbox("INBOX").unwrap(), ["t2"]);
        assert!(store.imap_rows("INBOX").unwrap().is_empty());
    }

    #[test]
    fn keeps_the_read_state_of_mail_fetched_again() {
        let store = Store::in_memory().unwrap();
        let read = Row {
            seen: true,
            ..row("INBOX", 1, "t1")
        };
        store.imap_save_rows(std::slice::from_ref(&read)).unwrap();
        store
            .imap_add_rows(&[row("INBOX", 1, "t1"), row("INBOX", 2, "t2")])
            .unwrap();
        assert_eq!(
            store.imap_rows("INBOX").unwrap(),
            [read, row("INBOX", 2, "t2")]
        );
    }

    #[test]
    fn remembers_mailbox_progress_and_roles() {
        let store = Store::in_memory().unwrap();
        let state = MailboxState {
            uid_validity: 7,
            uid_next: 120,
            oldest_uid: 40,
            walked: 80,
            modseq: 9_006_011_520_554_535,
        };
        store
            .imap_save_mailbox("Sent Messages", Some(Role::Sent), state)
            .unwrap();
        assert_eq!(store.imap_mailbox("Sent Messages").unwrap(), Some(state));
        assert_eq!(store.imap_roles().unwrap()["Sent Messages"], Role::Sent);
        assert!(store.imap_mailbox("INBOX").unwrap().is_none());
    }
}
