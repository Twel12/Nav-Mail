use mail_parser::decoders::html::html_to_text;
use rusqlite::{Connection, OptionalExtension, params};

use crate::{
    error::Result,
    model::{Person, Thread},
    store::Store,
};

const LIMIT: i64 = 25;

pub const SCHEMA: &str = "
CREATE TABLE IF NOT EXISTS search_docs (
    id INTEGER PRIMARY KEY,
    thread_id TEXT NOT NULL UNIQUE
);
CREATE VIRTUAL TABLE IF NOT EXISTS search_index USING fts5 (
    subject, people, body,
    content = '', contentless_delete = 1,
    tokenize = 'unicode61 remove_diacritics 2', prefix = '2 3'
);
";

pub fn index_missing(db: &mut Connection) -> rusqlite::Result<()> {
    let tx = db.transaction()?;
    let missing: Vec<String> = tx
        .prepare("SELECT id FROM threads WHERE id NOT IN (SELECT thread_id FROM search_docs)")?
        .query_map([], |row| row.get(0))?
        .collect::<rusqlite::Result<_>>()?;
    for id in &missing {
        index(&tx, id)?;
    }
    tx.commit()
}

pub fn index(db: &Connection, thread_id: &str) -> rusqlite::Result<()> {
    let data: String = db
        .prepare_cached("SELECT data FROM threads WHERE id = ?1")?
        .query_row([thread_id], |row| row.get(0))?;
    let thread: Thread = serde_json::from_str(&data)
        .map_err(|error| rusqlite::Error::ToSqlConversionFailure(error.into()))?;
    let bodies: Vec<String> = db
        .prepare_cached("SELECT text, html FROM bodies WHERE thread_id = ?1")?
        .query_map([thread_id], |row| {
            let text: Option<String> = row.get(0)?;
            let html: Option<String> = row.get(1)?;
            Ok(text
                .filter(|text| !text.trim().is_empty())
                .or_else(|| html.map(|html| html_to_text(&html)))
                .unwrap_or_default())
        })?
        .collect::<rusqlite::Result<_>>()?;
    db.prepare_cached("INSERT OR IGNORE INTO search_docs (thread_id) VALUES (?1)")?
        .execute([thread_id])?;
    db.prepare_cached(
        "INSERT OR REPLACE INTO search_index (rowid, subject, people, body)
         SELECT id, ?2, ?3, ?4 FROM search_docs WHERE thread_id = ?1",
    )?
    .execute(params![
        thread_id,
        thread.subject,
        people(&thread),
        text(&thread, &bodies)
    ])?;
    Ok(())
}

pub fn forget(db: &Connection, thread_id: &str) -> rusqlite::Result<()> {
    let id: Option<i64> = db
        .prepare_cached("DELETE FROM search_docs WHERE thread_id = ?1 RETURNING id")?
        .query_row([thread_id], |row| row.get(0))
        .optional()?;
    if let Some(id) = id {
        db.prepare_cached("DELETE FROM search_index WHERE rowid = ?1")?
            .execute([id])?;
    }
    Ok(())
}

fn people(thread: &Thread) -> String {
    let mut found: Vec<&Person> = Vec::new();
    for message in &thread.messages {
        for person in std::iter::once(&message.from)
            .chain(&message.to)
            .chain(&message.cc)
            .chain(&message.bcc)
        {
            if !found.contains(&person) {
                found.push(person);
            }
        }
    }
    found
        .iter()
        .map(|person| format!("{} {}", person.name, person.email))
        .collect::<Vec<_>>()
        .join("\n")
}

fn text(thread: &Thread, bodies: &[String]) -> String {
    thread
        .messages
        .iter()
        .map(|message| message.snippet.as_str())
        .chain(bodies.iter().map(String::as_str))
        .collect::<Vec<_>>()
        .join("\n")
}

fn match_all(query: &str) -> Option<String> {
    let words: Vec<String> = query
        .split(|c: char| !c.is_alphanumeric())
        .filter(|word| !word.is_empty())
        .map(|word| format!("\"{word}\"*"))
        .collect();
    (!words.is_empty()).then(|| words.join(" "))
}

impl Store {
    pub fn search(&self, query: &str) -> Result<Vec<String>> {
        let Some(words) = match_all(query) else {
            return Ok(Vec::new());
        };
        self.with(|db| {
            db.prepare(
                "SELECT threads.id FROM search_index
                 JOIN search_docs ON search_docs.id = search_index.rowid
                 JOIN threads ON threads.id = search_docs.thread_id
                 WHERE search_index MATCH ?1 ORDER BY threads.last_date DESC LIMIT ?2",
            )?
            .query_map(params![words, LIMIT], |row| row.get(0))?
            .collect()
        })
    }
}

#[cfg(test)]
mod tests {
    use std::time::Duration;

    use super::*;
    use crate::model::{Body, Folder, Message, ThreadChange};

    fn thread(
        id: &str,
        date: i64,
        subject: &str,
        text: Option<&str>,
        html: Option<&str>,
    ) -> Thread {
        Thread {
            id: id.into(),
            subject: subject.into(),
            messages: vec![Message {
                id: format!("{id}-m"),
                from: Person {
                    name: "Zoë Müller".into(),
                    email: "zoe@harbor.example".into(),
                },
                to: vec![Person {
                    name: "Alex".into(),
                    email: "alex@example.com".into(),
                }],
                cc: vec![],
                bcc: vec![],
                reply_to: vec![],
                date,
                snippet: "See the notes".into(),
                has_attachments: false,
                draft: false,
                body: (text.is_some() || html.is_some()).then(|| Body {
                    text: text.map(str::to_string),
                    html: html.map(str::to_string),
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
    fn finds_words_in_the_subject_people_and_body_newest_first() {
        let store = Store::in_memory().unwrap();
        store
            .upsert_threads(&[
                thread(
                    "old",
                    1,
                    "Quarterly budget",
                    Some("The invoice is attached"),
                    None,
                ),
                thread("new", 2, "Lunch", Some("Bring the invoices"), None),
            ])
            .unwrap();
        assert_eq!(store.search("invoice").unwrap(), ["new", "old"]);
        assert_eq!(store.search("invo budg").unwrap(), ["old"]);
        assert_eq!(store.search("zoe muller").unwrap(), ["new", "old"]);
        assert_eq!(store.search("zoe@harbor").unwrap(), ["new", "old"]);
        assert!(store.search("holiday").unwrap().is_empty());
    }

    #[test]
    fn reads_the_text_of_html_mail_without_its_markup() {
        let store = Store::in_memory().unwrap();
        let html = "<html><head><style>.hero{color:red}</style></head>\
                    <body><p class=\"banner\">Your parcel arrived</p></body></html>";
        store
            .upsert_threads(&[thread("t", 1, "Delivery", None, Some(html))])
            .unwrap();
        assert_eq!(store.search("parcel").unwrap(), ["t"]);
        assert!(store.search("banner").unwrap().is_empty());
        assert!(store.search("hero").unwrap().is_empty());
    }

    #[test]
    fn treats_search_syntax_as_plain_words() {
        let store = Store::in_memory().unwrap();
        store
            .upsert_threads(&[thread("t", 1, "Plans", None, None)])
            .unwrap();
        for query in ["\"", "plans OR (", "body:*", "-", "NEAR(", "^"] {
            store.search(query).unwrap();
        }
        assert_eq!(store.search("\"plans\"").unwrap(), ["t"]);
    }

    #[test]
    fn follows_threads_as_they_change_and_go() {
        let store = Store::in_memory().unwrap();
        store
            .upsert_threads(&[thread("t", 1, "Plans", Some("walrus"), None)])
            .unwrap();
        store.update_thread("t", &ThreadChange::default()).unwrap();
        assert_eq!(store.search("walrus").unwrap(), ["t"]);

        store
            .with(|db| db.execute("UPDATE bodies SET opened = opened - 100", []))
            .unwrap();
        store.prune_bodies(Duration::from_secs(50)).unwrap();
        assert!(store.search("walrus").unwrap().is_empty());
        assert_eq!(store.search("plans").unwrap(), ["t"]);

        store.delete_threads(&["t".into()]).unwrap();
        assert!(store.search("plans").unwrap().is_empty());

        store
            .add_threads(&[thread("t2", 1, "Plans again", None, None)])
            .unwrap();
        assert_eq!(store.search("plans").unwrap(), ["t2"]);
        store.clear().unwrap();
        assert!(store.search("plans").unwrap().is_empty());
    }

    #[test]
    fn indexes_mail_cached_before_there_was_an_index() {
        let store = Store::in_memory().unwrap();
        store
            .upsert_threads(&[thread("t", 1, "Plans", Some("walrus"), None)])
            .unwrap();
        store
            .with(|db| {
                db.execute_batch("DROP TABLE search_docs; DROP TABLE search_index;")?;
                db.execute_batch(SCHEMA)?;
                index_missing(db)
            })
            .unwrap();
        assert_eq!(store.search("walrus").unwrap(), ["t"]);
    }
}
