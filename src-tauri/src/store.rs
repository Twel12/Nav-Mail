use std::{
    collections::{HashMap, HashSet},
    path::Path,
    sync::{Mutex, MutexGuard},
    time::Duration,
};

use rusqlite::{Connection, OptionalExtension, Row, params};

use crate::{
    error::Result,
    model::{
        AccountDetails, Body, Category, Label, Person, Scheduled, Snooze, Thread, ThreadChange,
    },
    search,
};

const SCHEMA: &str = "
CREATE TABLE IF NOT EXISTS account (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    history_id TEXT
);
CREATE TABLE IF NOT EXISTS labels (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    color TEXT NOT NULL,
    position INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS threads (
    id TEXT PRIMARY KEY,
    last_date INTEGER NOT NULL,
    data TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS backfill (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    page_token TEXT,
    walked INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS imap_mailboxes (
    name TEXT PRIMARY KEY,
    role TEXT,
    uid_validity INTEGER NOT NULL,
    uid_next INTEGER NOT NULL,
    oldest_uid INTEGER NOT NULL,
    walked INTEGER NOT NULL,
    modseq INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS imap_messages (
    mailbox TEXT NOT NULL,
    uid INTEGER NOT NULL,
    message_id TEXT NOT NULL,
    thread_id TEXT NOT NULL,
    seen INTEGER NOT NULL,
    flagged INTEGER NOT NULL,
    PRIMARY KEY (mailbox, uid)
);
CREATE TABLE IF NOT EXISTS snoozes (
    thread_id TEXT PRIMARY KEY,
    until INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS scheduled (
    id TEXT PRIMARY KEY,
    thread_id TEXT,
    draft TEXT NOT NULL,
    send_at INTEGER NOT NULL,
    remind_at INTEGER,
    unless_after INTEGER,
    held INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS changes (
    thread_id TEXT PRIMARY KEY,
    change TEXT NOT NULL,
    revision INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS reminders (
    thread_id TEXT PRIMARY KEY,
    at INTEGER NOT NULL,
    last_received INTEGER NOT NULL,
    due INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS blocked (
    email TEXT PRIMARY KEY
);
CREATE TABLE IF NOT EXISTS muted (
    thread_id TEXT PRIMARY KEY
);
CREATE TABLE IF NOT EXISTS sender_categories (
    email TEXT PRIMARY KEY,
    category TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS bodies (
    message_id TEXT PRIMARY KEY,
    thread_id TEXT NOT NULL,
    text TEXT,
    html TEXT,
    attachments TEXT NOT NULL,
    calendar TEXT,
    unverified INTEGER NOT NULL,
    opened INTEGER NOT NULL
);
";

const INDEXES: &str = "
CREATE INDEX IF NOT EXISTS bodies_thread ON bodies (thread_id);
CREATE INDEX IF NOT EXISTS bodies_opened ON bodies (opened);
CREATE INDEX IF NOT EXISTS imap_messages_thread ON imap_messages (thread_id);
CREATE INDEX IF NOT EXISTS imap_messages_message ON imap_messages (message_id);
";

const ADDED_COLUMNS: [(&str, &str, &str); 5] = [
    ("account", "checked_at", "INTEGER"),
    ("imap_mailboxes", "modseq", "INTEGER NOT NULL DEFAULT 0"),
    ("scheduled", "remind_at", "INTEGER"),
    ("scheduled", "unless_after", "INTEGER"),
    ("scheduled", "held", "INTEGER NOT NULL DEFAULT 0"),
];

const CACHE_VERSION: i64 = 13;

const SCHEDULED: &str = "id, thread_id, draft, send_at, remind_at, unless_after, held";

fn scheduled_row(row: &Row) -> rusqlite::Result<Scheduled> {
    let draft: String = row.get(2)?;
    Ok(Scheduled {
        id: row.get(0)?,
        thread_id: row.get(1)?,
        draft: serde_json::from_str(&draft)
            .map_err(|error| rusqlite::Error::ToSqlConversionFailure(error.into()))?,
        send_at: row.get(3)?,
        remind_at: row.get(4)?,
        unless_after: row.get(5)?,
        held: row.get(6)?,
    })
}

fn json_error(error: serde_json::Error) -> rusqlite::Error {
    rusqlite::Error::ToSqlConversionFailure(error.into())
}

fn to_json(value: &impl serde::Serialize) -> rusqlite::Result<String> {
    serde_json::to_string(value).map_err(json_error)
}

fn read_thread(db: &Connection, id: &str) -> rusqlite::Result<Option<Thread>> {
    let data: Option<String> = db
        .prepare_cached("SELECT data FROM threads WHERE id = ?1")?
        .query_row([id], |row| row.get(0))
        .optional()?;
    data.map(|data| serde_json::from_str(&data).map_err(json_error))
        .transpose()
}

fn write_threads(db: &Connection, threads: &[Thread]) -> rusqlite::Result<()> {
    for thread in threads {
        let mut stripped = thread.clone();
        stripped.messages.iter_mut().for_each(|m| m.body = None);
        db.prepare_cached(
            "INSERT OR REPLACE INTO threads (id, last_date, data) VALUES (?1, ?2, ?3)",
        )?
        .execute(params![thread.id, thread.last_date(), to_json(&stripped)?])?;
        for message in &thread.messages {
            let Some(body) = &message.body else {
                continue;
            };
            db.prepare_cached(
                "INSERT OR REPLACE INTO bodies (message_id, thread_id, text, html, attachments, calendar, unverified, opened)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, unixepoch())",
            )?
            .execute(params![
                message.id,
                thread.id,
                body.text,
                body.html,
                to_json(&body.attachments)?,
                body.calendar,
                body.unverified
            ])?;
        }
        search::index(db, &thread.id)?;
    }
    Ok(())
}

pub struct Store {
    connection: Mutex<Connection>,
    filing: Mutex<()>,
}

impl Store {
    pub fn open(path: &Path) -> Result<Self> {
        Self::init(Connection::open(path)?)
    }

    #[cfg(test)]
    pub fn in_memory() -> Result<Self> {
        Self::init(Connection::open_in_memory()?)
    }

    fn init(mut connection: Connection) -> Result<Self> {
        connection.execute_batch(SCHEMA)?;
        for (table, column, kind) in ADDED_COLUMNS {
            if connection
                .prepare(&format!("SELECT {column} FROM {table}"))
                .is_err()
            {
                connection
                    .execute_batch(&format!("ALTER TABLE {table} ADD COLUMN {column} {kind}"))?;
            }
        }
        let version: i64 = connection.query_row("PRAGMA user_version", [], |row| row.get(0))?;
        if version != CACHE_VERSION {
            connection.execute_batch(&format!(
                "DROP TABLE bodies; DROP TABLE backfill; UPDATE account SET history_id = NULL; PRAGMA user_version = {CACHE_VERSION};"
            ))?;
            connection.execute_batch(SCHEMA)?;
        }
        connection.execute_batch(INDEXES)?;
        connection.execute_batch(search::SCHEMA)?;
        search::index_missing(&mut connection)?;
        Ok(Self {
            connection: Mutex::new(connection),
            filing: Mutex::new(()),
        })
    }

    pub(crate) fn with<T>(
        &self,
        f: impl FnOnce(&mut Connection) -> rusqlite::Result<T>,
    ) -> Result<T> {
        let mut connection = self.connection.lock().expect("store lock poisoned");
        Ok(f(&mut connection)?)
    }

    pub fn filing(&self) -> MutexGuard<'_, ()> {
        self.filing.lock().expect("filing lock poisoned")
    }

    pub fn account(&self) -> Result<Option<Person>> {
        self.with(|db| {
            db.query_row("SELECT name, email FROM account", [], |row| {
                Ok(Person {
                    name: row.get(0)?,
                    email: row.get(1)?,
                })
            })
            .optional()
        })
    }

    pub fn set_account(&self, person: &Person) -> Result<()> {
        self.with(|db| {
            db.execute(
                "INSERT INTO account (id, name, email) VALUES (1, ?1, ?2)
                 ON CONFLICT (id) DO UPDATE SET name = ?1, email = ?2",
                params![person.name, person.email],
            )
            .map(drop)
        })
    }

    pub fn set_checked(&self, at: i64) -> Result<()> {
        self.with(|db| {
            db.execute("UPDATE account SET checked_at = ?1", [at])
                .map(drop)
        })
    }

    pub fn details(&self) -> Result<AccountDetails> {
        self.with(|db| {
            db.query_row(
                "SELECT (SELECT count(*) FROM threads), (SELECT count(*) FROM scheduled),
                 (SELECT count(*) FROM changes), (SELECT checked_at FROM account)",
                [],
                |row| {
                    Ok(AccountDetails {
                        conversations: row.get(0)?,
                        scheduled: row.get(1)?,
                        queued: row.get(2)?,
                        checked_at: row.get(3)?,
                        size: 0,
                    })
                },
            )
        })
    }

    pub fn history_id(&self) -> Result<Option<String>> {
        self.with(|db| {
            db.query_row("SELECT history_id FROM account", [], |row| row.get(0))
                .optional()
                .map(Option::flatten)
        })
    }

    pub fn set_history_id(&self, history_id: &str) -> Result<()> {
        self.with(|db| {
            db.execute("UPDATE account SET history_id = ?1", [history_id])
                .map(drop)
        })
    }

    pub fn backfill(&self) -> Result<Option<(String, usize)>> {
        self.with(|db| {
            db.query_row(
                "SELECT page_token, walked FROM backfill WHERE page_token IS NOT NULL",
                [],
                |row| Ok((row.get(0)?, row.get::<_, i64>(1)? as usize)),
            )
            .optional()
        })
    }

    pub fn set_backfill(&self, token: Option<&str>, walked: usize) -> Result<()> {
        self.with(|db| {
            db.execute(
                "INSERT INTO backfill (id, page_token, walked) VALUES (1, ?1, ?2)
                 ON CONFLICT (id) DO UPDATE SET page_token = ?1, walked = ?2",
                params![token, walked as i64],
            )
            .map(drop)
        })
    }

    pub fn labels(&self) -> Result<Vec<Label>> {
        self.with(|db| {
            db.prepare("SELECT id, name, color FROM labels ORDER BY position")?
                .query_map([], |row| {
                    Ok(Label {
                        id: row.get(0)?,
                        name: row.get(1)?,
                        color: row.get(2)?,
                    })
                })?
                .collect()
        })
    }

    pub fn replace_labels(&self, labels: &[Label]) -> Result<()> {
        self.with(|db| {
            let tx = db.transaction()?;
            tx.execute("DELETE FROM labels", [])?;
            for (position, label) in labels.iter().enumerate() {
                tx.execute(
                    "INSERT INTO labels (id, name, color, position) VALUES (?1, ?2, ?3, ?4)",
                    params![label.id, label.name, label.color, position as i64],
                )?;
            }
            tx.commit()
        })
    }

    pub fn threads(&self) -> Result<Vec<Thread>> {
        let rows: Vec<String> = self.with(|db| {
            db.prepare("SELECT data FROM threads ORDER BY last_date DESC")?
                .query_map([], |row| row.get(0))?
                .collect()
        })?;
        rows.iter()
            .map(|data| Ok(serde_json::from_str(data)?))
            .collect()
    }

    pub fn thread_without_bodies(&self, id: &str) -> Result<Option<Thread>> {
        self.with(|db| read_thread(db, id))
    }

    pub fn thread(&self, id: &str) -> Result<Option<Thread>> {
        let Some(mut thread) = self.thread_without_bodies(id)? else {
            return Ok(None);
        };
        let rows: Vec<(String, String, Body)> = self.with(|db| {
            db.prepare(
                "SELECT message_id, attachments, text, html, calendar, unverified FROM bodies WHERE thread_id = ?1",
            )?
            .query_map([id], |row| {
                let body = Body {
                    text: row.get(2)?,
                    html: row.get(3)?,
                    attachments: Vec::new(),
                    calendar: row.get(4)?,
                    unverified: row.get(5)?,
                };
                Ok((row.get(0)?, row.get(1)?, body))
            })?
            .collect()
        })?;
        let mut bodies = HashMap::new();
        for (message_id, attachments, mut body) in rows {
            body.attachments = serde_json::from_str(&attachments)?;
            bodies.insert(message_id, body);
        }
        for message in &mut thread.messages {
            message.body = bodies.remove(&message.id);
        }
        Ok(Some(thread))
    }

    pub fn upsert_threads(&self, threads: &[Thread]) -> Result<()> {
        self.with(|db| {
            let tx = db.transaction()?;
            write_threads(&tx, threads)?;
            tx.commit()
        })
    }

    pub fn add_threads(&self, threads: &[Thread]) -> Result<()> {
        let rows = threads
            .iter()
            .map(|thread| Ok((thread, serde_json::to_string(thread)?)))
            .collect::<Result<Vec<_>>>()?;
        self.with(|db| {
            let tx = db.transaction()?;
            for (thread, data) in &rows {
                let added = tx.execute(
                    "INSERT OR IGNORE INTO threads (id, last_date, data) VALUES (?1, ?2, ?3)",
                    params![thread.id, thread.last_date(), data],
                )?;
                if added > 0 {
                    search::index(&tx, &thread.id)?;
                }
            }
            tx.commit()
        })
    }

    pub fn delete_threads(&self, ids: &[String]) -> Result<()> {
        self.with(|db| {
            let tx = db.transaction()?;
            for id in ids {
                tx.execute("DELETE FROM threads WHERE id = ?1", [id])?;
                tx.execute("DELETE FROM bodies WHERE thread_id = ?1", [id])?;
                search::forget(&tx, id)?;
            }
            tx.commit()
        })
    }

    pub fn mark_opened(&self, thread_id: &str) -> Result<()> {
        self.with(|db| {
            db.execute(
                "UPDATE bodies SET opened = unixepoch() WHERE thread_id = ?1",
                [thread_id],
            )
            .map(drop)
        })
    }

    pub fn prune_bodies(&self, unopened_for: Duration) -> Result<()> {
        self.with(|db| {
            let tx = db.transaction()?;
            tx.execute(
                "DELETE FROM bodies WHERE thread_id NOT IN (SELECT id FROM threads)",
                [],
            )?;
            let pruned: HashSet<String> = tx
                .prepare("DELETE FROM bodies WHERE opened < unixepoch() - ?1 RETURNING thread_id")?
                .query_map([unopened_for.as_secs() as i64], |row| row.get(0))?
                .collect::<rusqlite::Result<_>>()?;
            for id in &pruned {
                search::index(&tx, id)?;
            }
            tx.commit()
        })
    }

    pub fn update_thread(&self, id: &str, change: &ThreadChange) -> Result<()> {
        self.edit_threads(&[id], |thread| thread.apply(change))
    }

    pub fn edit_threads(&self, ids: &[&str], edit: impl Fn(&mut Thread)) -> Result<()> {
        self.with(|db| {
            let tx = db.transaction()?;
            for id in ids {
                let Some(mut thread) = read_thread(&tx, id)? else {
                    continue;
                };
                edit(&mut thread);
                tx.prepare_cached("UPDATE threads SET data = ?2 WHERE id = ?1")?
                    .execute(params![id, to_json(&thread)?])?;
            }
            tx.commit()
        })
    }

    pub fn save_loaded(&self, thread: &mut Thread) -> Result<()> {
        self.with(|db| {
            let tx = db.transaction()?;
            if let Some(stored) = read_thread(&tx, &thread.id)? {
                thread.folder = stored.folder;
                thread.unread = stored.unread;
                thread.starred = stored.starred;
            }
            write_threads(&tx, std::slice::from_ref(thread))?;
            tx.commit()
        })
    }

    pub fn snooze(&self, id: &str, until: i64) -> Result<()> {
        self.with(|db| {
            db.execute(
                "INSERT OR REPLACE INTO snoozes (thread_id, until) VALUES (?1, ?2)",
                params![id, until],
            )
        })?;
        Ok(())
    }

    pub fn unsnooze(&self, id: &str) -> Result<()> {
        self.with(|db| db.execute("DELETE FROM snoozes WHERE thread_id = ?1", [id]))?;
        Ok(())
    }

    pub fn snoozes(&self) -> Result<Vec<Snooze>> {
        self.with(|db| {
            db.prepare("SELECT thread_id, until FROM snoozes ORDER BY until")?
                .query_map([], |row| {
                    Ok(Snooze {
                        thread_id: row.get(0)?,
                        until: row.get(1)?,
                    })
                })?
                .collect()
        })
    }

    pub fn block_sender(&self, email: &str) -> Result<()> {
        self.with(|db| {
            db.execute(
                "INSERT OR IGNORE INTO blocked (email) VALUES (?1)",
                [email.to_lowercase()],
            )
        })?;
        Ok(())
    }

    pub fn unblock_sender(&self, email: &str) -> Result<()> {
        self.with(|db| {
            db.execute(
                "DELETE FROM blocked WHERE email = ?1",
                [email.to_lowercase()],
            )
        })?;
        Ok(())
    }

    pub fn blocked_senders(&self) -> Result<Vec<String>> {
        self.with(|db| {
            db.prepare("SELECT email FROM blocked ORDER BY email")?
                .query_map([], |row| row.get(0))?
                .collect()
        })
    }

    pub fn set_muted(&self, thread_id: &str, muted: bool) -> Result<()> {
        let sql = if muted {
            "INSERT OR IGNORE INTO muted (thread_id) VALUES (?1)"
        } else {
            "DELETE FROM muted WHERE thread_id = ?1"
        };
        self.with(|db| db.execute(sql, [thread_id]))?;
        Ok(())
    }

    pub fn muted_threads(&self) -> Result<Vec<String>> {
        self.with(|db| {
            db.prepare("SELECT thread_id FROM muted ORDER BY thread_id")?
                .query_map([], |row| row.get(0))?
                .collect()
        })
    }

    pub fn set_category(&self, email: &str, category: Category) -> Result<()> {
        self.with(|db| {
            db.execute(
                "INSERT OR REPLACE INTO sender_categories (email, category) VALUES (?1, ?2)",
                params![email.to_lowercase(), category.label()],
            )
        })?;
        Ok(())
    }

    pub fn sender_categories(&self) -> Result<HashMap<String, Category>> {
        let rows: Vec<(String, String)> = self.with(|db| {
            db.prepare("SELECT email, category FROM sender_categories")?
                .query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?
                .collect()
        })?;
        Ok(rows
            .into_iter()
            .filter_map(|(email, label)| Category::from_label(&label).map(|c| (email, c)))
            .collect())
    }

    pub fn schedule(&self, scheduled: &Scheduled) -> Result<()> {
        let draft = serde_json::to_string(&scheduled.draft)?;
        self.with(|db| {
            db.execute(
                "INSERT INTO scheduled (id, thread_id, draft, send_at, remind_at, unless_after, held)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                params![
                    scheduled.id,
                    scheduled.thread_id,
                    draft,
                    scheduled.send_at,
                    scheduled.remind_at,
                    scheduled.unless_after,
                    scheduled.held
                ],
            )
        })?;
        Ok(())
    }

    pub fn scheduled(&self) -> Result<Vec<Scheduled>> {
        self.with(|db| {
            db.prepare(&format!(
                "SELECT {SCHEDULED} FROM scheduled ORDER BY send_at"
            ))?
            .query_map([], scheduled_row)?
            .collect()
        })
    }

    pub fn unschedule(&self, id: &str) -> Result<Option<Scheduled>> {
        self.with(|db| {
            db.query_row(
                &format!("DELETE FROM scheduled WHERE id = ?1 RETURNING {SCHEDULED}"),
                [id],
                scheduled_row,
            )
            .optional()
        })
    }

    pub fn clear(&self) -> Result<()> {
        self.with(|db| {
            db.execute_batch(
                "DELETE FROM account; DELETE FROM labels; DELETE FROM threads; DELETE FROM bodies;
                 DELETE FROM backfill; DELETE FROM imap_mailboxes; DELETE FROM imap_messages;
                 DELETE FROM snoozes; DELETE FROM scheduled; DELETE FROM blocked;
                 DELETE FROM sender_categories; DELETE FROM muted; DELETE FROM changes;
                 DELETE FROM reminders; DELETE FROM search_docs;
                 INSERT INTO search_index (search_index) VALUES ('delete-all');",
            )
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::{Attachment, Draft, Folder, Message};

    #[test]
    fn keeps_scheduled_mail_in_send_order_until_taken() {
        let store = Store::in_memory().unwrap();
        let draft = |subject: &str| Draft {
            to: "maya@example.com".into(),
            cc: String::new(),
            bcc: String::new(),
            subject: subject.into(),
            body: "See you".into(),
            html: "<p>See you</p>".into(),
            attachments: Vec::new(),
            calendar: String::new(),
        };
        let later = Scheduled {
            id: "s1".into(),
            thread_id: Some("t1".into()),
            draft: draft("Later"),
            send_at: 2_000,
            remind_at: Some(9_000),
            unless_after: Some(500),
            held: true,
        };
        let sooner = Scheduled {
            id: "s2".into(),
            thread_id: None,
            draft: draft("Sooner"),
            send_at: 1_000,
            remind_at: None,
            unless_after: None,
            held: false,
        };
        store.schedule(&later).unwrap();
        store.schedule(&sooner).unwrap();
        let order: Vec<String> = store
            .scheduled()
            .unwrap()
            .into_iter()
            .map(|s| s.draft.subject)
            .collect();
        assert_eq!(order, ["Sooner", "Later"]);
        let taken = store.unschedule("s1").unwrap().unwrap();
        assert_eq!(taken.thread_id.as_deref(), Some("t1"));
        assert_eq!(taken.draft.html, "<p>See you</p>");
        assert_eq!(
            (taken.remind_at, taken.unless_after, taken.held),
            (Some(9_000), Some(500), true)
        );
        assert!(store.unschedule("s1").unwrap().is_none());
        store.clear().unwrap();
        assert!(store.scheduled().unwrap().is_empty());
    }

    #[test]
    fn keeps_the_latest_category_per_sender() {
        let store = Store::in_memory().unwrap();
        store
            .set_category("Shop@Example.com", Category::Updates)
            .unwrap();
        store
            .set_category("shop@example.com", Category::Promotions)
            .unwrap();
        assert_eq!(
            store.sender_categories().unwrap(),
            HashMap::from([("shop@example.com".to_string(), Category::Promotions)])
        );
        store.clear().unwrap();
        assert!(store.sender_categories().unwrap().is_empty());
    }

    #[test]
    fn mutes_and_unmutes_threads_until_cleared() {
        let store = Store::in_memory().unwrap();
        store.set_muted("b", true).unwrap();
        store.set_muted("a", true).unwrap();
        store.set_muted("a", true).unwrap();
        assert_eq!(store.muted_threads().unwrap(), ["a", "b"]);
        store.set_muted("a", false).unwrap();
        assert_eq!(store.muted_threads().unwrap(), ["b"]);
        store.clear().unwrap();
        assert!(store.muted_threads().unwrap().is_empty());
    }

    #[test]
    fn keeps_blocked_senders_once_each_until_cleared() {
        let store = Store::in_memory().unwrap();
        store.block_sender("Spam@Example.com").unwrap();
        store.block_sender("spam@example.com").unwrap();
        store.block_sender("ads@example.com").unwrap();
        assert_eq!(
            store.blocked_senders().unwrap(),
            ["ads@example.com", "spam@example.com"]
        );
        store.unblock_sender("SPAM@example.com").unwrap();
        assert_eq!(store.blocked_senders().unwrap(), ["ads@example.com"]);
        store.clear().unwrap();
        assert!(store.blocked_senders().unwrap().is_empty());
    }

    #[test]
    fn keeps_one_snooze_per_thread_until_cleared() {
        let store = Store::in_memory().unwrap();
        store.snooze("t1", 2_000).unwrap();
        store.snooze("t2", 1_000).unwrap();
        store.snooze("t1", 3_000).unwrap();
        let until = |store: &Store| -> Vec<(String, i64)> {
            store
                .snoozes()
                .unwrap()
                .into_iter()
                .map(|s| (s.thread_id, s.until))
                .collect()
        };
        assert_eq!(until(&store), [("t2".into(), 1_000), ("t1".into(), 3_000)]);
        store.unsnooze("t2").unwrap();
        assert_eq!(until(&store), [("t1".into(), 3_000)]);
        store.clear().unwrap();
        assert!(store.snoozes().unwrap().is_empty());
    }

    fn person(email: &str) -> Person {
        Person {
            name: email.into(),
            email: email.into(),
        }
    }

    fn thread(id: &str, date: i64, body: Option<&str>) -> Thread {
        Thread {
            id: id.into(),
            subject: format!("Subject {id}"),
            messages: vec![Message {
                id: format!("{id}-m"),
                from: person("maya@example.com"),
                to: vec![person("alex@example.com")],
                cc: vec![],
                bcc: vec![],
                reply_to: vec![],
                date,
                snippet: "snippet".into(),
                has_attachments: false,
                draft: false,
                body: body.map(|text| Body {
                    text: Some(text.into()),
                    html: None,
                    attachments: vec![],
                    calendar: None,
                    unverified: false,
                }),
                rfc_message_id: None,
                references: None,
                unsubscribe: None,
            }],
            labels: vec![],
            folder: Folder::Inbox,
            unread: true,
            starred: false,
        }
    }

    #[test]
    fn lists_threads_newest_first_without_bodies() {
        let store = Store::in_memory().unwrap();
        store
            .upsert_threads(&[thread("old", 1, Some("a")), thread("new", 2, None)])
            .unwrap();
        let threads = store.threads().unwrap();
        assert_eq!(
            threads.iter().map(|t| t.id.as_str()).collect::<Vec<_>>(),
            ["new", "old"]
        );
        assert!(threads.iter().all(|t| !t.has_bodies()));
    }

    #[test]
    fn keeps_changes_made_while_a_thread_was_loading() {
        let store = Store::in_memory().unwrap();
        store.upsert_threads(&[thread("t", 1, None)]).unwrap();
        let mut loading = store.thread("t").unwrap().unwrap();
        let read = ThreadChange {
            unread: Some(false),
            starred: Some(true),
            ..Default::default()
        };
        store.update_thread("t", &read).unwrap();
        loading.messages[0].body = thread("t", 1, Some("hello")).messages[0].body.clone();
        store.save_loaded(&mut loading).unwrap();
        let saved = store.thread("t").unwrap().unwrap();
        assert_eq!((saved.unread, saved.starred), (false, true));
        assert_eq!(loading, saved);
    }

    #[test]
    fn keeps_attachments_with_the_body() {
        let store = Store::in_memory().unwrap();
        let mut full = thread("t1", 1, Some("Hi"));
        let attachment = Attachment {
            id: "att1".into(),
            filename: "invoice.pdf".into(),
            mime_type: "application/pdf".into(),
            size: 48210,
        };
        full.messages[0].body.as_mut().unwrap().attachments = vec![attachment.clone()];
        store.upsert_threads(&[full]).unwrap();
        let loaded = store.thread("t1").unwrap().unwrap();
        assert_eq!(
            loaded.messages[0].body.as_ref().unwrap().attachments,
            [attachment]
        );
    }

    #[test]
    fn keeps_bodies_when_a_thread_is_refreshed_from_metadata() {
        let store = Store::in_memory().unwrap();
        store
            .upsert_threads(&[thread("t", 1, Some("hello"))])
            .unwrap();
        store.upsert_threads(&[thread("t", 1, None)]).unwrap();
        let loaded = store.thread("t").unwrap().unwrap();
        assert_eq!(
            loaded.messages[0].body.as_ref().unwrap().text.as_deref(),
            Some("hello")
        );
    }

    fn age_bodies(store: &Store, seconds: i64) {
        store
            .with(|db| db.execute("UPDATE bodies SET opened = opened - ?1", [seconds]))
            .unwrap();
    }

    #[test]
    fn prunes_bodies_left_unopened() {
        let store = Store::in_memory().unwrap();
        store
            .upsert_threads(&[thread("old", 1, Some("a")), thread("new", 2, Some("b"))])
            .unwrap();
        age_bodies(&store, 100);
        store.mark_opened("new").unwrap();
        store.prune_bodies(Duration::from_secs(50)).unwrap();
        assert!(!store.thread("old").unwrap().unwrap().has_bodies());
        assert!(store.thread("new").unwrap().unwrap().has_bodies());
    }

    #[test]
    fn drops_bodies_with_their_thread() {
        let store = Store::in_memory().unwrap();
        store
            .upsert_threads(&[thread("gone", 1, Some("a"))])
            .unwrap();
        store.delete_threads(&["gone".into()]).unwrap();
        store.upsert_threads(&[thread("gone", 1, None)]).unwrap();
        assert!(!store.thread("gone").unwrap().unwrap().has_bodies());
    }

    #[test]
    fn tracks_the_backfill_cursor() {
        let store = Store::in_memory().unwrap();
        assert!(store.backfill().unwrap().is_none());
        store.set_backfill(Some("page-2"), 100).unwrap();
        assert_eq!(store.backfill().unwrap(), Some(("page-2".into(), 100)));
        store.set_backfill(None, 200).unwrap();
        assert!(store.backfill().unwrap().is_none());
    }

    #[test]
    fn applies_local_changes() {
        let store = Store::in_memory().unwrap();
        store.upsert_threads(&[thread("t", 1, None)]).unwrap();
        let change = ThreadChange {
            folder: Some(Folder::Archive),
            unread: Some(false),
            starred: None,
        };
        store.update_thread("t", &change).unwrap();
        let updated = store.thread("t").unwrap().unwrap();
        assert_eq!(updated.folder, Folder::Archive);
        assert!(!updated.unread);
    }

    #[test]
    fn adding_threads_keeps_the_ones_already_stored() {
        let store = Store::in_memory().unwrap();
        store.upsert_threads(&[thread("t", 1, None)]).unwrap();
        let change = ThreadChange {
            folder: Some(Folder::Archive),
            ..Default::default()
        };
        store.update_thread("t", &change).unwrap();
        store
            .add_threads(&[thread("t", 1, None), thread("new", 2, None)])
            .unwrap();
        assert_eq!(store.thread("t").unwrap().unwrap().folder, Folder::Archive);
        assert!(store.thread("new").unwrap().is_some());
    }

    #[test]
    fn changing_a_thread_does_not_count_as_opening_it() {
        let store = Store::in_memory().unwrap();
        store.upsert_threads(&[thread("t", 1, Some("a"))]).unwrap();
        age_bodies(&store, 100);
        store.update_thread("t", &ThreadChange::default()).unwrap();
        store.prune_bodies(Duration::from_secs(50)).unwrap();
        assert!(!store.thread("t").unwrap().unwrap().has_bodies());
    }

    #[test]
    fn stores_account_history_and_labels_and_clears_them() {
        let store = Store::in_memory().unwrap();
        assert!(store.history_id().unwrap().is_none());
        store.set_account(&person("alex@example.com")).unwrap();
        store.set_history_id("42").unwrap();
        let label = Label {
            id: "L1".into(),
            name: "Work".into(),
            color: "blue".into(),
        };
        store.replace_labels(std::slice::from_ref(&label)).unwrap();
        assert_eq!(store.history_id().unwrap().as_deref(), Some("42"));
        assert_eq!(store.labels().unwrap(), vec![label]);
        store.clear().unwrap();
        assert!(store.account().unwrap().is_none());
        assert!(store.labels().unwrap().is_empty());
    }

    #[test]
    fn counts_what_it_holds() {
        let store = Store::in_memory().unwrap();
        assert_eq!(store.details().unwrap().checked_at, None);
        store.set_account(&person("alex@example.com")).unwrap();
        store
            .upsert_threads(&[thread("a", 1, None), thread("b", 2, None)])
            .unwrap();
        store.set_checked(7).unwrap();
        store.set_account(&person("alex@example.com")).unwrap();
        let details = store.details().unwrap();
        assert_eq!((details.conversations, details.scheduled), (2, 0));
        assert_eq!(details.checked_at, Some(7));
    }

    #[test]
    fn keeps_cached_mail_but_resyncs_after_a_cache_upgrade() {
        let store = Store::in_memory().unwrap();
        store.set_account(&person("alex@example.com")).unwrap();
        store.set_history_id("42").unwrap();
        store
            .upsert_threads(&[thread("t", 1, Some("hello"))])
            .unwrap();
        let connection = store.connection.into_inner().unwrap();
        connection.execute_batch("PRAGMA user_version = 0").unwrap();

        let store = Store::init(connection).unwrap();
        assert_eq!(store.threads().unwrap().len(), 1);
        assert!(store.history_id().unwrap().is_none());
        assert!(store.account().unwrap().is_some());
    }

    #[test]
    fn adds_the_change_counter_to_an_older_cache() {
        let connection = Connection::open_in_memory().unwrap();
        connection
            .execute_batch(
                "CREATE TABLE imap_mailboxes (name TEXT PRIMARY KEY, role TEXT, uid_validity INTEGER NOT NULL,
                 uid_next INTEGER NOT NULL, oldest_uid INTEGER NOT NULL, walked INTEGER NOT NULL);
                 INSERT INTO imap_mailboxes VALUES ('INBOX', 'inbox', 7, 120, 40, 80);",
            )
            .unwrap();
        let store = Store::init(connection).unwrap();
        assert_eq!(store.imap_mailbox("INBOX").unwrap().unwrap().modseq, 0);
    }

    #[test]
    fn keeps_mail_scheduled_by_an_older_version() {
        let connection = Connection::open_in_memory().unwrap();
        connection
            .execute_batch(
                r#"CREATE TABLE scheduled (id TEXT PRIMARY KEY, thread_id TEXT, draft TEXT NOT NULL, send_at INTEGER NOT NULL);
                   INSERT INTO scheduled VALUES ('s1', NULL, '{"to":"maya@example.com","cc":"","bcc":"","subject":"Hi","body":"Hi"}', 5);"#,
            )
            .unwrap();
        let store = Store::init(connection).unwrap();
        let item = store.scheduled().unwrap().remove(0);
        assert_eq!(item.draft.subject, "Hi");
        assert_eq!(
            (item.remind_at, item.unless_after, item.held),
            (None, None, false)
        );
    }

    #[test]
    fn refetches_bodies_cached_before_attachments() {
        let store = Store::in_memory().unwrap();
        store
            .upsert_threads(&[thread("t", 1, Some("hello"))])
            .unwrap();
        let connection = store.connection.into_inner().unwrap();
        connection
            .execute_batch(
                "DROP TABLE bodies;
                 CREATE TABLE bodies (message_id TEXT PRIMARY KEY, text TEXT, html TEXT);
                 INSERT INTO bodies VALUES ('t-m', 'hello', NULL);
                 PRAGMA user_version = 4;",
            )
            .unwrap();

        let store = Store::init(connection).unwrap();
        assert!(!store.thread("t").unwrap().unwrap().has_bodies());
        store
            .upsert_threads(&[thread("t", 1, Some("hello"))])
            .unwrap();
        assert!(store.thread("t").unwrap().unwrap().has_bodies());
    }

    #[test]
    fn stays_read_when_marked_while_its_text_is_saved() {
        let store = Store::in_memory().unwrap();
        let read = ThreadChange {
            unread: Some(false),
            ..Default::default()
        };
        for i in 0..500 {
            let id = format!("t{i}");
            store.upsert_threads(&[thread(&id, 1, None)]).unwrap();
            let mut loaded = thread(&id, 1, Some("hello"));
            std::thread::scope(|scope| {
                scope.spawn(|| store.save_loaded(&mut loaded).unwrap());
                scope.spawn(|| store.update_thread(&id, &read).unwrap());
            });
            let saved = store.thread(&id).unwrap().unwrap();
            assert!(!saved.unread, "{id} went back to unread");
            assert!(saved.has_bodies(), "{id} lost its text");
        }
    }
}
