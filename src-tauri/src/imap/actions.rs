use std::collections::{BTreeMap, HashMap};

use super::{
    Imap, connection::Connection, folders::Role, ops, parse, store::Row, sync::build, threads::Copy,
};
use crate::{
    error::{Error, Result},
    mime::Outgoing,
    model::{Attachment, Folder, SavedDraft, Thread, ThreadChange},
    store::Store,
};

pub async fn load_thread(imap: &Imap, store: &Store, id: &str) -> Result<Thread> {
    let mut thread = store.thread(id)?.ok_or(Error::NotFound("Thread"))?;
    let mut session = imap.connect().await?;
    for message in thread.messages.iter_mut().filter(|m| m.body.is_none()) {
        let Some(raw) = raw_message(&mut session, store, &message.id).await? else {
            continue;
        };
        if let Some(full) = parse::read(&raw, &message.id, message.date, true) {
            message.snippet = full.message.snippet;
            message.body = full.message.body;
            message.unsubscribe = full.message.unsubscribe;
        }
    }
    session.logout().await.ok();
    store.save_loaded(&mut thread)?;
    Ok(thread)
}

pub async fn attachment(
    imap: &Imap,
    store: &Store,
    message_id: &str,
    attachment: &Attachment,
) -> Result<Vec<u8>> {
    let raw = fetch_raw(imap, store, message_id).await?;
    parse::attachment_bytes(&raw, &attachment.id).ok_or(Error::BadAttachment)
}

pub async fn open_draft(imap: &Imap, store: &Store, message_id: &str) -> Result<SavedDraft> {
    let raw = fetch_raw(imap, store, message_id).await?;
    parse::saved_draft(&raw).ok_or(Error::NotFound("Draft"))
}

async fn fetch_raw(imap: &Imap, store: &Store, message_id: &str) -> Result<Vec<u8>> {
    let mut session = imap.connect().await?;
    let raw = raw_message(&mut session, store, message_id).await?;
    session.logout().await.ok();
    raw.ok_or(Error::NotFound("Message"))
}

async fn raw_message(
    session: &mut Connection,
    store: &Store,
    message_id: &str,
) -> Result<Option<Vec<u8>>> {
    let Some(row) = store.imap_message_rows(message_id)?.into_iter().next() else {
        return Ok(None);
    };
    session.select(&row.mailbox).await?;
    let fetched = ops::fetch(session, &row.uid.to_string(), "(UID BODY.PEEK[])").await?;
    Ok(fetched.into_iter().next().map(|fetched| fetched.data))
}

pub async fn modify(
    imap: &Imap,
    store: &Store,
    me: &str,
    id: &str,
    change: &ThreadChange,
) -> Result<()> {
    let thread = store
        .thread_without_bodies(id)?
        .ok_or(Error::NotFound("Thread"))?;
    let roles = store.imap_roles()?;
    let role_of = |row: &Row| roles.get(&row.mailbox).copied();
    let mut rows = store.imap_thread_rows(id)?;
    let mut session = imap.connect().await?;
    if let Some(unread) = change.unread {
        set_unread(&mut session, &roles, &mut rows, unread).await?;
    }
    if let Some(starred) = change.starred {
        let last = thread
            .messages
            .iter()
            .rev()
            .find(|message| rows.iter().any(|row| row.message_id == message.id))
            .map(|message| message.id.clone());
        let marked: Vec<&mut Row> = rows
            .iter_mut()
            .filter(|row| !starred || Some(&row.message_id) == last.as_ref())
            .collect();
        let sign = if starred { '+' } else { '-' };
        set_flags(
            &mut session,
            &marked,
            &format!("{sign}FLAGS.SILENT (\\Flagged)"),
        )
        .await?;
        marked.into_iter().for_each(|row| row.flagged = starred);
    }
    store.imap_save_rows(&rows)?;
    let mut left = Vec::new();
    if let Some(folder) = change.folder {
        let mine: Vec<&str> = thread
            .messages
            .iter()
            .filter(|message| message.from.email.eq_ignore_ascii_case(me))
            .map(|message| message.id.as_str())
            .collect();
        let mut moves: HashMap<(String, Role), Vec<&Row>> = HashMap::new();
        for row in &rows {
            let moves_out = match role_of(row) {
                Some(from) => sources(folder).contains(&from),
                None => folder != Folder::Archive,
            };
            if !moves_out {
                continue;
            }
            let to = match folder {
                Folder::Inbox if mine.contains(&row.message_id.as_str()) => Role::Sent,
                Folder::Inbox => Role::Inbox,
                Folder::Archive => Role::Archive,
                Folder::Spam => Role::Junk,
                Folder::Trash => Role::Trash,
            };
            moves
                .entry((row.mailbox.clone(), to))
                .or_default()
                .push(row);
        }
        let can_move = session.capabilities().await?.has_str("MOVE");
        let mut arrived = Vec::new();
        for ((mailbox, to), moved) in &moves {
            let target = ensure(&mut session, &roles, *to).await?;
            session.select(mailbox).await?;
            let uids: Vec<u32> = moved.iter().map(|row| row.uid).collect();
            ops::move_to(&mut session, &ops::uid_set(&uids), &target, can_move).await?;
            arrived.extend(relocate(&mut session, &thread, &target, moved).await?);
        }
        let moved: Vec<Row> = moves.into_values().flatten().cloned().collect();
        left = moved
            .iter()
            .filter(|row| role_of(row).is_none())
            .map(|row| row.mailbox.clone())
            .collect();
        store.imap_remove_rows(&moved)?;
        store.imap_save_rows(&arrived)?;
    }
    session.logout().await.ok();
    let _filing = store.filing();
    store.edit_threads(&[id], |thread| {
        thread.apply(change);
        thread.labels.retain(|label| !left.contains(label));
    })
}

pub async fn mark(imap: &Imap, store: &Store, ids: &[&str], unread: bool) -> Result<()> {
    let roles = store.imap_roles()?;
    let mut rows = Vec::new();
    for id in ids {
        rows.extend(store.imap_thread_rows(id)?);
    }
    let mut session = imap.connect().await?;
    set_unread(&mut session, &roles, &mut rows, unread).await?;
    session.logout().await.ok();
    let _filing = store.filing();
    store.imap_save_rows(&rows)?;
    store.edit_threads(ids, |thread| thread.unread = unread)
}

async fn set_unread(
    session: &mut Connection,
    roles: &HashMap<String, Role>,
    rows: &mut [Row],
    unread: bool,
) -> Result<()> {
    let received: Vec<&mut Row> = rows
        .iter_mut()
        .filter(|row| !matches!(roles.get(&row.mailbox), Some(Role::Sent | Role::Drafts)))
        .collect();
    let sign = if unread { '-' } else { '+' };
    set_flags(session, &received, &format!("{sign}FLAGS.SILENT (\\Seen)")).await?;
    received.into_iter().for_each(|row| row.seen = !unread);
    Ok(())
}

async fn relocate(
    session: &mut Connection,
    thread: &Thread,
    target: &str,
    moved: &[&Row],
) -> Result<Vec<Row>> {
    let mut arrived = Vec::new();
    for row in moved {
        let Some(rfc_id) = thread
            .messages
            .iter()
            .find(|message| message.id == row.message_id)
            .and_then(|message| message.rfc_message_id.as_deref())
        else {
            continue;
        };
        if let Some(&uid) = find(session, target, rfc_id).await?.last() {
            arrived.push(Row {
                mailbox: target.to_string(),
                uid,
                ..(*row).clone()
            });
        }
    }
    Ok(arrived)
}

fn sources(target: Folder) -> &'static [Role] {
    match target {
        Folder::Inbox => &[Role::Archive, Role::Junk, Role::Trash],
        Folder::Archive => &[Role::Inbox, Role::Junk, Role::Trash],
        Folder::Spam => &[Role::Inbox, Role::Archive, Role::Trash],
        Folder::Trash => &[Role::Inbox, Role::Archive, Role::Junk, Role::Sent],
    }
}

async fn set_flags(session: &mut Connection, rows: &[&mut Row], change: &str) -> Result<()> {
    let mut by_mailbox: BTreeMap<&str, Vec<u32>> = BTreeMap::new();
    for row in rows {
        by_mailbox.entry(&row.mailbox).or_default().push(row.uid);
    }
    for (mailbox, uids) in by_mailbox {
        session.select(mailbox).await?;
        ops::set_flags(session, &ops::uid_set(&uids), change).await?;
    }
    Ok(())
}

fn named(roles: &HashMap<String, Role>, role: Role) -> Option<String> {
    roles
        .iter()
        .find(|(_, found)| **found == role)
        .map(|(name, _)| name.clone())
}

async fn ensure(
    session: &mut Connection,
    roles: &HashMap<String, Role>,
    role: Role,
) -> Result<String> {
    if let Some(name) = named(roles, role) {
        return Ok(name);
    }
    if let Some(name) = ops::roles(session).await?.remove(&role) {
        return Ok(name);
    }
    session.create(role.default_name()).await?;
    Ok(role.default_name().to_string())
}

async fn find(session: &mut Connection, mailbox: &str, rfc_id: &str) -> Result<Vec<u32>> {
    session.select(mailbox).await?;
    ops::search(
        session,
        &format!("HEADER Message-ID {}", ops::quoted(rfc_id)),
    )
    .await
}

async fn delete_by_id(session: &mut Connection, mailbox: &str, rfc_id: &str) -> Result<()> {
    let uids = find(session, mailbox, rfc_id).await?;
    ops::delete(session, &ops::uid_set(&uids)).await
}

pub async fn save_draft(
    imap: &Imap,
    store: &Store,
    outgoing: &Outgoing<'_>,
    replaces: Option<&str>,
) -> Result<String> {
    let roles = store.imap_roles()?;
    let mut session = imap.connect().await?;
    let drafts = ensure(&mut session, &roles, Role::Drafts).await?;
    session
        .append(&drafts, Some("(\\Draft \\Seen)"), None, outgoing.build()?)
        .await?;
    if let Some(old) = replaces {
        delete_by_id(&mut session, &drafts, old).await?;
    }
    session.logout().await.ok();
    Ok(outgoing.message_id.clone())
}

pub async fn delete_draft(imap: &Imap, store: &Store, id: &str) -> Result<()> {
    let Some(drafts) = named(&store.imap_roles()?, Role::Drafts) else {
        return Ok(());
    };
    let mut session = imap.connect().await?;
    delete_by_id(&mut session, &drafts, id).await?;
    session.logout().await.ok();
    Ok(())
}

pub async fn send(imap: &Imap, outgoing: &Outgoing<'_>) -> Result<String> {
    let raw = outgoing.build()?;
    imap.send(
        &outgoing.from.email,
        parse::recipients(raw.as_bytes()),
        outgoing.build_without_bcc()?.as_bytes(),
    )
    .await?;
    Ok(raw)
}

pub fn thread_id(outgoing: &Outgoing<'_>, raw: &str) -> Option<String> {
    parse::read(raw.as_bytes(), &outgoing.message_id, 0, false).map(|sent| sent.thread_id)
}

pub async fn file_sent(
    imap: &Imap,
    store: &Store,
    outgoing: &Outgoing<'_>,
    raw: &str,
    draft: Option<&str>,
) -> Result<Thread> {
    let roles = store.imap_roles()?;
    let mut session = imap.connect().await?;
    let sent = ensure(&mut session, &roles, Role::Sent).await?;
    if find(&mut session, &sent, &outgoing.message_id)
        .await?
        .is_empty()
    {
        session.append(&sent, Some("(\\Seen)"), None, raw).await?;
    }
    if let (Some(old), Some(drafts)) = (draft, named(&roles, Role::Drafts)) {
        delete_by_id(&mut session, &drafts, old).await?;
    }
    session.logout().await.ok();
    let incoming = parse::read(raw.as_bytes(), &outgoing.message_id, 0, true)
        .ok_or(Error::NotFound("Message"))?;
    let copy = Copy {
        message_id: incoming.message.id.clone(),
        mailbox: sent,
        role: Some(Role::Sent),
        seen: true,
        flagged: false,
    };
    let id = incoming.thread_id.clone();
    let _filing = store.filing();
    let thread =
        build(store, &roles, &id, &[incoming], vec![copy])?.ok_or(Error::NotFound("Thread"))?;
    store.upsert_threads(std::slice::from_ref(&thread))?;
    Ok(thread)
}
