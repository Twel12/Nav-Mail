use std::{path::Path, sync::Mutex};

use rusqlite::{Connection, OptionalExtension, params};

use crate::{
    error::Result,
    model::{Body, Label, Person, Thread, ThreadChange},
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
    page_token TEXT
);
CREATE TABLE IF NOT EXISTS bodies (
    message_id TEXT PRIMARY KEY,
    text TEXT,
    html TEXT
);
";

const CACHE_VERSION: i64 = 4;

pub struct Store {
    connection: Mutex<Connection>,
}

impl Store {
    pub fn open(path: &Path) -> Result<Self> {
        Self::init(Connection::open(path)?)
    }

    #[cfg(test)]
    pub fn in_memory() -> Result<Self> {
        Self::init(Connection::open_in_memory()?)
    }

    fn init(connection: Connection) -> Result<Self> {
        connection.execute_batch(SCHEMA)?;
        let version: i64 = connection.query_row("PRAGMA user_version", [], |row| row.get(0))?;
        if version != CACHE_VERSION {
            connection.execute_batch(&format!(
                "UPDATE account SET history_id = NULL; PRAGMA user_version = {CACHE_VERSION};"
            ))?;
        }
        Ok(Self {
            connection: Mutex::new(connection),
        })
    }

    fn with<T>(&self, f: impl FnOnce(&mut Connection) -> rusqlite::Result<T>) -> Result<T> {
        let mut connection = self.connection.lock().expect("store lock poisoned");
        Ok(f(&mut connection)?)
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

    pub fn backfill_token(&self) -> Result<Option<String>> {
        self.with(|db| {
            db.query_row("SELECT page_token FROM backfill", [], |row| row.get(0))
                .optional()
                .map(Option::flatten)
        })
    }

    pub fn set_backfill_token(&self, token: Option<&str>) -> Result<()> {
        self.with(|db| {
            db.execute(
                "INSERT INTO backfill (id, page_token) VALUES (1, ?1)
                 ON CONFLICT (id) DO UPDATE SET page_token = ?1",
                [token],
            )
            .map(drop)
        })
    }

    pub fn thread_count(&self) -> Result<usize> {
        self.with(|db| {
            db.query_row("SELECT COUNT(*) FROM threads", [], |row| {
                row.get::<_, i64>(0).map(|count| count as usize)
            })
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

    pub fn thread(&self, id: &str) -> Result<Option<Thread>> {
        let data: Option<String> = self.with(|db| {
            db.query_row("SELECT data FROM threads WHERE id = ?1", [id], |row| {
                row.get(0)
            })
            .optional()
        })?;
        let Some(data) = data else {
            return Ok(None);
        };
        let mut thread: Thread = serde_json::from_str(&data)?;
        for message in &mut thread.messages {
            message.body = self.with(|db| {
                db.query_row(
                    "SELECT text, html FROM bodies WHERE message_id = ?1",
                    [&message.id],
                    |row| {
                        Ok(Body {
                            text: row.get(0)?,
                            html: row.get(1)?,
                        })
                    },
                )
                .optional()
            })?;
        }
        Ok(Some(thread))
    }

    pub fn upsert_threads(&self, threads: &[Thread]) -> Result<()> {
        let rows = threads
            .iter()
            .map(|thread| {
                let mut stripped = thread.clone();
                stripped.messages.iter_mut().for_each(|m| m.body = None);
                Ok((thread, serde_json::to_string(&stripped)?))
            })
            .collect::<Result<Vec<_>>>()?;
        self.with(|db| {
            let tx = db.transaction()?;
            for (thread, data) in &rows {
                tx.execute(
                    "INSERT OR REPLACE INTO threads (id, last_date, data) VALUES (?1, ?2, ?3)",
                    params![thread.id, thread.last_date(), data],
                )?;
                for message in &thread.messages {
                    if let Some(body) = &message.body {
                        tx.execute(
                            "INSERT OR REPLACE INTO bodies (message_id, text, html) VALUES (?1, ?2, ?3)",
                            params![message.id, body.text, body.html],
                        )?;
                    }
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
            }
            tx.commit()
        })
    }

    pub fn update_thread(&self, id: &str, change: &ThreadChange) -> Result<()> {
        if let Some(mut thread) = self.thread(id)? {
            thread.apply(change);
            self.upsert_threads(&[thread])?;
        }
        Ok(())
    }

    pub fn clear(&self) -> Result<()> {
        self.with(|db| {
            db.execute_batch(
                "DELETE FROM account; DELETE FROM labels; DELETE FROM threads; DELETE FROM bodies;
                 DELETE FROM backfill;",
            )
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::{Folder, Message};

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
                body: body.map(|text| Body {
                    text: Some(text.into()),
                    html: None,
                }),
                rfc_message_id: None,
                references: None,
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

    #[test]
    fn tracks_the_backfill_cursor_and_thread_count() {
        let store = Store::in_memory().unwrap();
        assert!(store.backfill_token().unwrap().is_none());
        store.set_backfill_token(Some("page-2")).unwrap();
        assert_eq!(store.backfill_token().unwrap().as_deref(), Some("page-2"));
        store.set_backfill_token(None).unwrap();
        assert!(store.backfill_token().unwrap().is_none());
        store
            .upsert_threads(&[thread("a", 1, None), thread("b", 2, None)])
            .unwrap();
        assert_eq!(store.thread_count().unwrap(), 2);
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
}
