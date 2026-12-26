use std::collections::{HashMap, HashSet};

use super::{
    Imap, actions,
    connection::Connection,
    folders::{self, Role, SYNCED},
    ops::{self, Fetched},
    parse::{self, Incoming},
    store::{MailboxState, Row},
    threads::{Copy, assemble},
};
use crate::{
    error::Result,
    model::{Category, Folder, Message, Thread, ThreadChange},
    remote::{Changes, KEEP_UNOPENED, NewMail, Synced},
    store::Store,
};

const BATCH: usize = 50;
const FLAG_BATCH: usize = 500;
const BODY_LIMIT: u32 = 1_000_000;
const BACKFILL_PAGE: usize = 100;
const BACKFILL_LIMIT: u32 = 1000;
const BACKFILLED: [Role; 3] = [Role::Inbox, Role::Sent, Role::Archive];
const SEARCH_LIMIT: usize = 25;

fn first_take(role: Option<Role>) -> usize {
    match role {
        Some(Role::Inbox) => 200,
        Some(Role::Sent | Role::Archive) => 100,
        Some(Role::Drafts) | None => 50,
        Some(Role::Junk | Role::Trash) => 25,
    }
}

#[derive(Default)]
struct Pass {
    touched: HashSet<String>,
    fetched: HashMap<String, Vec<Incoming>>,
    new_inbox: Vec<String>,
    walked: Vec<(String, Option<Role>, MailboxState)>,
}

pub async fn sync(imap: &Imap, store: &Store, me: &str) -> Result<Synced> {
    let mut pass = Pass::default();
    pass.touched.extend(store.imap_misfiled()?);
    let walked = walk(imap, store, &mut pass).await;
    let threads = finish(store, &pass)?;
    walked?;
    let changes = Changes::from(pass.touched.iter().cloned().collect::<Vec<_>>());
    let junk = from_blocked(&pass.new_inbox, &threads, &store.blocked_senders()?);
    let to_spam = ThreadChange {
        folder: Some(Folder::Spam),
        ..Default::default()
    };
    for id in &junk {
        actions::modify(imap, store, me, id, &to_spam).await?;
    }
    let wanted: Vec<Thread> = threads
        .into_iter()
        .filter(|thread| !junk.contains(&thread.id))
        .collect();
    let new_mail = notable(&pass.new_inbox, &wanted, me);
    store.prune_bodies(KEEP_UNOPENED)?;
    Ok(Synced { changes, new_mail })
}

async fn walk(imap: &Imap, store: &Store, pass: &mut Pass) -> Result<()> {
    let mut session = imap.connect().await?;
    let listed = ops::list(&mut session).await?;
    let condstore = session.capabilities().await?.has_str("CONDSTORE");
    let roles = folders::detect(&listed);
    let custom = folders::custom(&listed, &roles);
    let kept = roles.values().chain(custom.iter().map(|label| &label.id));
    for name in store.imap_mailbox_names()? {
        if !kept.clone().any(|listed| *listed == name) {
            pass.touched.extend(store.imap_forget_mailbox(&name)?);
        }
    }
    for role in SYNCED {
        if let Some(name) = roles.get(&role) {
            sync_mailbox(&mut session, store, Some(role), name, condstore, pass).await?;
        }
    }
    for label in &custom {
        sync_mailbox(&mut session, store, None, &label.id, condstore, pass).await?;
    }
    store.replace_labels(&custom)?;
    session.logout().await.ok();
    Ok(())
}

fn finish(store: &Store, pass: &Pass) -> Result<Vec<Thread>> {
    let threads = rebuild(store, pass)?;
    for (name, role, state) in &pass.walked {
        store.imap_save_mailbox(name, *role, *state)?;
    }
    Ok(threads)
}

async fn sync_mailbox(
    session: &mut Connection,
    store: &Store,
    role: Option<Role>,
    name: &str,
    condstore: bool,
    pass: &mut Pass,
) -> Result<()> {
    let selected = if condstore {
        session.select_condstore(name).await?
    } else {
        session.select(name).await?
    };
    let validity = selected.uid_validity.unwrap_or(0);
    let known = match store.imap_mailbox(name)? {
        Some(state) if state.uid_validity == validity => Some(state),
        Some(_) => {
            pass.touched.extend(store.imap_forget_mailbox(name)?);
            None
        }
        None => None,
    };
    let state = match known {
        Some(state) => {
            let since = (condstore && state.modseq > 0).then_some(state.modseq);
            refresh_flags(session, store, name, since, pass).await?;
            let uids: Vec<u32> = ops::search(session, &format!("UID {}:*", state.uid_next))
                .await?
                .into_iter()
                .filter(|uid| *uid >= state.uid_next)
                .collect();
            let fresh = ingest(session, store, name, validity, &uids, pass).await?;
            if role == Some(Role::Inbox) {
                pass.new_inbox.extend(fresh);
            }
            state
        }
        None => {
            let all = ops::search(session, "ALL").await?;
            let take = first_take(role);
            let uids = &all[all.len().saturating_sub(take)..];
            ingest(session, store, name, validity, uids, pass).await?;
            MailboxState {
                uid_validity: validity,
                uid_next: 0,
                oldest_uid: if all.len() > take { uids[0] } else { 1 },
                walked: uids.len() as u32,
                modseq: 0,
            }
        }
    };
    let highest = store
        .imap_rows(name)?
        .iter()
        .map(|row| row.uid)
        .max()
        .unwrap_or(0);
    let state = MailboxState {
        uid_next: selected.uid_next.unwrap_or(0).max(highest + 1),
        modseq: selected.highest_modseq.unwrap_or(0),
        ..state
    };
    pass.walked.push((name.to_string(), role, state));
    Ok(())
}

async fn refresh_flags(
    session: &mut Connection,
    store: &Store,
    name: &str,
    since: Option<u64>,
    pass: &mut Pass,
) -> Result<()> {
    let rows = store.imap_rows(name)?;
    let uids: Vec<u32> = rows.iter().map(|row| row.uid).collect();
    let mut present = HashSet::new();
    let mut current: HashMap<u32, Fetched> = HashMap::new();
    for chunk in uids.chunks(FLAG_BATCH) {
        let set = ops::uid_set(chunk);
        let fetched = match since {
            Some(modseq) => {
                present.extend(ops::search(session, &format!("UID {set}")).await?);
                ops::fetch(
                    session,
                    &set,
                    &format!("(UID FLAGS) (CHANGEDSINCE {modseq})"),
                )
                .await?
            }
            None => {
                let fetched = ops::fetch(session, &set, "(UID FLAGS)").await?;
                present.extend(fetched.iter().map(|fetched| fetched.uid));
                fetched
            }
        };
        current.extend(fetched.into_iter().map(|fetched| (fetched.uid, fetched)));
    }
    let mut gone = Vec::new();
    let mut changed = Vec::new();
    for row in rows {
        if !present.contains(&row.uid) {
            gone.push(row);
            continue;
        }
        if let Some(now) = current.get(&row.uid)
            && (now.seen != row.seen || now.flagged != row.flagged)
        {
            changed.push(Row {
                seen: now.seen,
                flagged: now.flagged,
                ..row
            });
        }
    }
    pass.touched
        .extend(gone.iter().chain(&changed).map(|row| row.thread_id.clone()));
    store.imap_remove_rows(&gone)?;
    store.imap_save_rows(&changed)
}

async fn ingest(
    session: &mut Connection,
    store: &Store,
    name: &str,
    validity: u32,
    uids: &[u32],
    pass: &mut Pass,
) -> Result<Vec<String>> {
    let mut fresh = Vec::new();
    for batch in uids.chunks(BATCH) {
        let headers = ops::fetch(
            session,
            &ops::uid_set(batch),
            "(UID FLAGS RFC822.SIZE INTERNALDATE BODY.PEEK[HEADER])",
        )
        .await?;
        let mut rows = Vec::new();
        let mut wanted = Vec::new();
        for fetched in &headers {
            let fallback = format!("{name}/{validity}/{}", fetched.uid);
            let Some(incoming) = parse::read(&fetched.data, &fallback, fetched.received, false)
            else {
                continue;
            };
            rows.push(Row {
                mailbox: name.to_string(),
                uid: fetched.uid,
                message_id: incoming.message.id.clone(),
                thread_id: incoming.thread_id.clone(),
                seen: fetched.seen,
                flagged: fetched.flagged,
            });
            if known(store, pass, &incoming)? {
                continue;
            }
            fresh.push(incoming.message.id.clone());
            if fetched.size <= BODY_LIMIT {
                wanted.push(fetched.uid);
            } else {
                keep(pass, incoming);
            }
        }
        for fetched in ops::fetch(
            session,
            &ops::uid_set(&wanted),
            "(UID INTERNALDATE BODY.PEEK[])",
        )
        .await?
        {
            let fallback = format!("{name}/{validity}/{}", fetched.uid);
            if let Some(incoming) = parse::read(&fetched.data, &fallback, fetched.received, true) {
                keep(pass, incoming);
            }
        }
        pass.touched
            .extend(rows.iter().map(|row| row.thread_id.clone()));
        store.imap_add_rows(&rows)?;
    }
    Ok(fresh)
}

fn known(store: &Store, pass: &Pass, incoming: &Incoming) -> Result<bool> {
    let id = &incoming.message.id;
    if pass
        .fetched
        .get(&incoming.thread_id)
        .is_some_and(|messages| messages.iter().any(|m| m.message.id == *id))
    {
        return Ok(true);
    }
    Ok(store
        .thread_without_bodies(&incoming.thread_id)?
        .is_some_and(|thread| thread.messages.iter().any(|m| m.id == *id)))
}

fn keep(pass: &mut Pass, incoming: Incoming) {
    pass.fetched
        .entry(incoming.thread_id.clone())
        .or_default()
        .push(incoming);
}

pub fn categorize(store: &Store, email: &str, category: Category) -> Result<()> {
    store.set_category(email, category)?;
    let mut threads: Vec<Thread> = store
        .threads()?
        .into_iter()
        .filter(|thread| {
            thread
                .messages
                .iter()
                .any(|message| message.from.email.eq_ignore_ascii_case(email))
        })
        .collect();
    file(&mut threads, &store.sender_categories()?);
    store.upsert_threads(&threads)
}

fn file(threads: &mut [Thread], categories: &HashMap<String, Category>) {
    for thread in threads {
        let chosen = thread
            .messages
            .iter()
            .rev()
            .find_map(|message| categories.get(&message.from.email.to_lowercase()))
            .copied();
        if let Some(category) = chosen {
            thread.categorize(category);
        }
    }
}

fn rebuild(store: &Store, pass: &Pass) -> Result<Vec<Thread>> {
    let _filing = store.filing();
    let mut roles = store.imap_roles()?;
    for (name, role, _) in &pass.walked {
        if let Some(role) = role {
            roles.insert(name.clone(), *role);
        }
    }
    let mut threads = Vec::new();
    let mut removed = Vec::new();
    for id in &pass.touched {
        let fetched = pass.fetched.get(id).map(Vec::as_slice).unwrap_or_default();
        match build(store, &roles, id, fetched, Vec::new())? {
            Some(thread) => threads.push(thread),
            None => removed.push(id.clone()),
        }
    }
    file(&mut threads, &store.sender_categories()?);
    store.upsert_threads(&threads)?;
    store.delete_threads(&removed)?;
    Ok(threads)
}

pub fn build(
    store: &Store,
    roles: &HashMap<String, Role>,
    id: &str,
    fetched: &[Incoming],
    mut copies: Vec<Copy>,
) -> Result<Option<Thread>> {
    copies.extend(store.imap_thread_rows(id)?.into_iter().map(|row| Copy {
        role: roles.get(&row.mailbox).copied(),
        mailbox: row.mailbox,
        message_id: row.message_id,
        seen: row.seen,
        flagged: row.flagged,
    }));
    let stored = store.thread_without_bodies(id)?;
    let mut messages: Vec<Message> = fetched
        .iter()
        .map(|incoming| incoming.message.clone())
        .collect();
    let subject = match &stored {
        Some(thread) => thread.subject.clone(),
        None => fetched
            .iter()
            .min_by_key(|incoming| incoming.message.date)
            .map_or_else(String::new, |incoming| incoming.subject.clone()),
    };
    if let Some(thread) = stored {
        messages.extend(thread.messages);
    }
    Ok(assemble(id, &subject, messages, &copies))
}

fn from_blocked(fresh: &[String], threads: &[Thread], blocked: &[String]) -> Vec<String> {
    threads
        .iter()
        .filter(|thread| thread.folder == Folder::Inbox)
        .filter(|thread| {
            thread.messages.iter().any(|message| {
                fresh.contains(&message.id)
                    && blocked
                        .iter()
                        .any(|email| message.from.email.eq_ignore_ascii_case(email))
            })
        })
        .map(|thread| thread.id.clone())
        .collect()
}

fn notable(fresh: &[String], threads: &[Thread], me: &str) -> Vec<NewMail> {
    threads
        .iter()
        .filter(|thread| thread.unread)
        .flat_map(|thread| {
            thread
                .messages
                .iter()
                .filter(|message| fresh.contains(&message.id))
                .filter(|message| !message.from.email.eq_ignore_ascii_case(me))
                .map(|message| NewMail {
                    thread_id: thread.id.clone(),
                    from: message.from.clone(),
                    subject: thread.subject.clone(),
                    snippet: message.snippet.clone(),
                })
        })
        .collect()
}

pub async fn backfill(imap: &Imap, store: &Store) -> Result<bool> {
    let mut pending = Vec::new();
    for (name, role) in store.imap_roles()? {
        if let Some(state) = store.imap_mailbox(&name)?
            && BACKFILLED.contains(&role)
            && state.oldest_uid > 1
            && state.walked < BACKFILL_LIMIT
        {
            pending.push((name, role, state));
        }
    }
    if pending.is_empty() {
        return Ok(false);
    }
    let mut pass = Pass::default();
    let walked = walk_back(imap, store, pending, &mut pass).await;
    finish(store, &pass)?;
    walked?;
    Ok(!pass.touched.is_empty())
}

async fn walk_back(
    imap: &Imap,
    store: &Store,
    pending: Vec<(String, Role, MailboxState)>,
    pass: &mut Pass,
) -> Result<()> {
    let mut session = imap.connect().await?;
    for (name, role, state) in pending {
        let selected = session.select(&name).await?;
        if selected.uid_validity != Some(state.uid_validity) {
            continue;
        }
        let older = ops::search(&mut session, &format!("UID 1:{}", state.oldest_uid - 1)).await?;
        let uids = &older[older.len().saturating_sub(BACKFILL_PAGE)..];
        ingest(&mut session, store, &name, state.uid_validity, uids, pass).await?;
        let state = MailboxState {
            oldest_uid: if older.len() > BACKFILL_PAGE {
                uids[0]
            } else {
                1
            },
            walked: state.walked + uids.len() as u32,
            ..state
        };
        pass.walked.push((name, Some(role), state));
    }
    session.logout().await.ok();
    Ok(())
}

fn text_search(query: &str, literal: bool) -> String {
    if query.is_ascii() {
        format!("TEXT {}", ops::quoted(query))
    } else if literal {
        format!("CHARSET UTF-8 TEXT {{{}+}}\r\n{query}", query.len())
    } else {
        format!("CHARSET UTF-8 TEXT {}", ops::quoted(query))
    }
}

pub async fn search(imap: &Imap, store: &Store, query: &str) -> Result<Vec<Thread>> {
    let mut pass = Pass::default();
    let mut found = HashSet::new();
    let searched = search_mailboxes(imap, store, query, &mut pass, &mut found).await;
    rebuild(store, &pass)?;
    searched?;
    let mut threads = Vec::new();
    for id in found {
        threads.extend(store.thread_without_bodies(&id)?);
    }
    threads.sort_by_key(|thread| std::cmp::Reverse(thread.last_date()));
    Ok(threads)
}

async fn search_mailboxes(
    imap: &Imap,
    store: &Store,
    query: &str,
    pass: &mut Pass,
    found: &mut HashSet<String>,
) -> Result<()> {
    let mut session = imap.connect().await?;
    let capabilities = session.capabilities().await?;
    let literal = capabilities.has_str("LITERAL+") || capabilities.has_str("LITERAL-");
    let criteria = text_search(query, literal);
    for (name, role) in store.imap_roles()? {
        let Some(state) = store.imap_mailbox(&name)? else {
            continue;
        };
        if !BACKFILLED.contains(&role) {
            continue;
        }
        let selected = session.select(&name).await?;
        if selected.uid_validity != Some(state.uid_validity) {
            continue;
        }
        let matches = ops::search(&mut session, &criteria).await?;
        let newest = &matches[matches.len().saturating_sub(SEARCH_LIMIT)..];
        let known: HashSet<u32> = store.imap_rows(&name)?.iter().map(|row| row.uid).collect();
        let missing: Vec<u32> = newest
            .iter()
            .copied()
            .filter(|uid| !known.contains(uid))
            .collect();
        ingest(
            &mut session,
            store,
            &name,
            state.uid_validity,
            &missing,
            pass,
        )
        .await?;
        found.extend(
            store
                .imap_rows(&name)?
                .into_iter()
                .filter(|row| newest.contains(&row.uid))
                .map(|row| row.thread_id),
        );
    }
    session.logout().await.ok();
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::Person;

    #[test]
    fn sends_non_ascii_search_as_a_literal_when_the_server_allows() {
        assert_eq!(text_search("say \"hi\"", true), "TEXT \"say \\\"hi\\\"\"");
        assert_eq!(text_search("café", true), "CHARSET UTF-8 TEXT {5+}\r\ncafé");
        assert_eq!(text_search("café", false), "CHARSET UTF-8 TEXT \"café\"");
    }

    fn arrived(id: &str, folder: Folder, from: &str) -> Thread {
        Thread {
            id: id.into(),
            subject: format!("Subject {id}"),
            messages: vec![Message {
                id: format!("{id}-m"),
                from: Person {
                    name: String::new(),
                    email: from.into(),
                },
                to: vec![],
                cc: vec![],
                bcc: vec![],
                reply_to: vec![],
                date: 1,
                snippet: String::new(),
                has_attachments: false,
                draft: false,
                body: None,
                rfc_message_id: None,
                references: None,
                unsubscribe: None,
            }],
            labels: vec![],
            folder,
            unread: true,
            starred: false,
        }
    }

    #[test]
    fn files_threads_by_their_latest_categorized_sender() {
        let mut threads = [
            arrived("shop", Folder::Inbox, "Shop@Example.com"),
            arrived("friend", Folder::Inbox, "maya@example.com"),
        ];
        threads[0].messages.push(Message {
            id: "shop-reply".into(),
            from: Person {
                name: String::new(),
                email: "news@example.com".into(),
            },
            ..threads[0].messages[0].clone()
        });
        let categories = HashMap::from([
            ("shop@example.com".to_string(), Category::Promotions),
            ("news@example.com".to_string(), Category::Updates),
        ]);
        file(&mut threads, &categories);
        assert_eq!(threads[0].labels, ["CATEGORY_UPDATES"]);
        assert!(threads[1].labels.is_empty());
    }

    #[test]
    fn files_mail_from_a_mailbox_seen_for_the_first_time() {
        let store = Store::in_memory().unwrap();
        let raw = b"From: maya@example.com\r\nMessage-ID: <first@example.com>\r\n\r\nHi";
        let incoming = parse::read(raw, "fallback", 1, true).unwrap();
        store
            .imap_save_rows(&[Row {
                mailbox: "INBOX".into(),
                uid: 1,
                message_id: incoming.message.id.clone(),
                thread_id: incoming.thread_id.clone(),
                seen: false,
                flagged: false,
            }])
            .unwrap();
        let state = MailboxState {
            uid_validity: 1,
            uid_next: 2,
            oldest_uid: 1,
            walked: 1,
            modseq: 0,
        };
        let mut pass = Pass::default();
        pass.touched.insert(incoming.thread_id.clone());
        pass.walked.push(("INBOX".into(), Some(Role::Inbox), state));
        keep(&mut pass, incoming);
        let threads = finish(&store, &pass).unwrap();
        assert_eq!(threads[0].folder, Folder::Inbox);
        assert!(threads[0].labels.is_empty());
    }

    #[test]
    fn refiles_threads_that_carry_a_mailbox_as_a_label() {
        let store = Store::in_memory().unwrap();
        let mut thread = arrived("t", Folder::Archive, "maya@example.com");
        thread.labels = vec!["INBOX".into()];
        let mut labeled = arrived("work", Folder::Archive, "maya@example.com");
        labeled.labels = vec!["Work".into()];
        store.upsert_threads(&[thread, labeled]).unwrap();
        store
            .imap_save_rows(&[Row {
                mailbox: "INBOX".into(),
                uid: 1,
                message_id: "t-m".into(),
                thread_id: "t".into(),
                seen: false,
                flagged: false,
            }])
            .unwrap();
        let state = MailboxState {
            uid_validity: 1,
            uid_next: 2,
            oldest_uid: 1,
            walked: 1,
            modseq: 0,
        };
        store
            .imap_save_mailbox("INBOX", Some(Role::Inbox), state)
            .unwrap();
        store.imap_save_mailbox("Work", None, state).unwrap();
        assert_eq!(store.imap_misfiled().unwrap(), ["t"]);

        let mut pass = Pass::default();
        pass.touched.extend(store.imap_misfiled().unwrap());
        let fixed = finish(&store, &pass).unwrap();
        assert_eq!(fixed[0].folder, Folder::Inbox);
        assert_eq!(fixed[0].messages.len(), 1);
        assert!(store.imap_misfiled().unwrap().is_empty());
    }

    #[test]
    fn picks_new_inbox_mail_from_blocked_senders() {
        let threads = [
            arrived("spam", Folder::Inbox, "Ads@Example.com"),
            arrived("friend", Folder::Inbox, "maya@example.com"),
            arrived("old", Folder::Inbox, "ads@example.com"),
            arrived("archived", Folder::Archive, "ads@example.com"),
        ];
        let fresh = ["spam-m", "friend-m", "archived-m"].map(String::from);
        let blocked = ["ads@example.com".to_string()];
        assert_eq!(from_blocked(&fresh, &threads, &blocked), ["spam"]);
    }
}
