use std::collections::HashMap;

use async_imap::types::{Fetch, Flag, Name, NameAttribute};
use futures_util::TryStreamExt;

use super::{
    connection::Connection,
    folders::{Listed, Role, detect},
};
use crate::error::Result;

pub struct Fetched {
    pub uid: u32,
    pub seen: bool,
    pub flagged: bool,
    pub size: u32,
    pub received: i64,
    pub data: Vec<u8>,
}

pub fn uid_set(uids: &[u32]) -> String {
    let mut sorted = uids.to_vec();
    sorted.sort_unstable();
    sorted.dedup();
    let mut ranges: Vec<(u32, u32)> = Vec::new();
    for uid in sorted {
        match ranges.last_mut() {
            Some((_, end)) if *end + 1 == uid => *end = uid,
            _ => ranges.push((uid, uid)),
        }
    }
    ranges
        .iter()
        .map(|&(start, end)| {
            if start == end {
                start.to_string()
            } else {
                format!("{start}:{end}")
            }
        })
        .collect::<Vec<_>>()
        .join(",")
}

pub async fn list(session: &mut Connection) -> Result<Vec<Listed>> {
    let names: Vec<Name> = session
        .list(Some(""), Some("*"))
        .await?
        .try_collect()
        .await?;
    Ok(names
        .iter()
        .map(|name| Listed {
            name: name.name().to_string(),
            delimiter: name.delimiter().map(str::to_string),
            special_use: name.attributes().iter().find_map(special_use),
            selectable: !name.attributes().contains(&NameAttribute::NoSelect),
            aggregate: name
                .attributes()
                .iter()
                .any(|attribute| matches!(attribute, NameAttribute::All | NameAttribute::Flagged)),
        })
        .collect())
}

pub async fn roles(session: &mut Connection) -> Result<HashMap<Role, String>> {
    Ok(detect(&list(session).await?))
}

fn special_use(attribute: &NameAttribute) -> Option<Role> {
    match attribute {
        NameAttribute::Archive => Some(Role::Archive),
        NameAttribute::Drafts => Some(Role::Drafts),
        NameAttribute::Junk => Some(Role::Junk),
        NameAttribute::Sent => Some(Role::Sent),
        NameAttribute::Trash => Some(Role::Trash),
        _ => None,
    }
}

pub async fn fetch(session: &mut Connection, set: &str, items: &str) -> Result<Vec<Fetched>> {
    if set.is_empty() {
        return Ok(Vec::new());
    }
    let fetches: Vec<Fetch> = session.uid_fetch(set, items).await?.try_collect().await?;
    Ok(fetches
        .iter()
        .filter_map(|fetch| {
            Some(Fetched {
                uid: fetch.uid?,
                seen: fetch.flags().any(|flag| flag == Flag::Seen),
                flagged: fetch.flags().any(|flag| flag == Flag::Flagged),
                size: fetch.size.unwrap_or(0),
                received: fetch
                    .internal_date()
                    .map_or(0, |date| date.timestamp_millis()),
                data: fetch.body().or(fetch.header()).unwrap_or_default().to_vec(),
            })
        })
        .collect())
}

pub fn quoted(value: &str) -> String {
    format!("\"{}\"", value.replace('\\', "\\\\").replace('"', "\\\""))
}

pub async fn search(session: &mut Connection, query: &str) -> Result<Vec<u32>> {
    let mut uids: Vec<u32> = session.uid_search(query).await?.into_iter().collect();
    uids.sort_unstable();
    Ok(uids)
}

pub async fn set_flags(session: &mut Connection, set: &str, change: &str) -> Result<()> {
    if set.is_empty() {
        return Ok(());
    }
    Ok(session
        .run_command_and_check_ok(format!("UID STORE {set} {change}"))
        .await?)
}

pub async fn delete(session: &mut Connection, set: &str) -> Result<()> {
    if set.is_empty() {
        return Ok(());
    }
    set_flags(session, set, "+FLAGS.SILENT (\\Deleted)").await?;
    let _: Vec<u32> = session.expunge().await?.try_collect().await?;
    Ok(())
}

pub async fn move_to(
    session: &mut Connection,
    set: &str,
    mailbox: &str,
    can_move: bool,
) -> Result<()> {
    if can_move {
        return Ok(session.uid_mv(set, mailbox).await?);
    }
    session.uid_copy(set, mailbox).await?;
    delete(session, set).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn writes_compact_uid_sets() {
        assert_eq!(uid_set(&[7, 3, 4, 5, 9, 10, 4]), "3:5,7,9:10");
        assert_eq!(uid_set(&[42]), "42");
        assert_eq!(uid_set(&[]), "");
    }
}
