use std::sync::Arc;

use tokio::{sync::Semaphore, task::JoinSet};

use super::{
    AddedMessage, Format, Gmail, INBOX, InlineImage, PERSONAL, SENT, SPAM, TRASH, UNREAD,
    inline_images, to_thread, user_labels,
};
use crate::{
    error::{Error, Result},
    mime::{embed_image, is_calendar_file, references_image},
    model::{Attachment, Body, Folder, Thread},
    remote::{Changes, KEEP_UNOPENED, NewMail, Synced},
    store::Store,
};

const RECENT_LIMIT: u32 = 150;
const INBOX_LIMIT: u32 = 100;
const TRASH_LIMIT: u32 = 25;
const SPAM_LIMIT: u32 = 25;
const BACKFILL_PAGE: u32 = 100;
const BACKFILL_LIMIT: usize = 2000;
const SEARCH_LIMIT: u32 = 25;
const CONCURRENT_REQUESTS: usize = 4;

pub async fn sync(gmail: &Arc<Gmail>, store: &Store) -> Result<Synced> {
    let profile = gmail.profile().await?;
    store.replace_labels(&user_labels(gmail.labels().await?.labels))?;
    let mut new_mail = Vec::new();
    let changes = match store.history_id()? {
        Some(start) => match gmail.changes_since(&start).await {
            Ok(changes) => {
                let threads = refresh(gmail, store, changes.thread_ids.clone()).await?;
                new_mail = notable(&changes.added, &threads);
                Changes::from(changes.thread_ids)
            }
            Err(Error::HistoryExpired) => {
                full_sync(gmail, store).await?;
                Changes::All
            }
            Err(error) => return Err(error),
        },
        None => {
            full_sync(gmail, store).await?;
            Changes::All
        }
    };
    store.set_history_id(&profile.history_id)?;
    store.prune_bodies(KEEP_UNOPENED)?;
    Ok(Synced { changes, new_mail })
}

fn notable(added: &[AddedMessage], threads: &[Thread]) -> Vec<NewMail> {
    added
        .iter()
        .filter(|added| {
            let has = |label| added.label_ids.iter().any(|l| l == label);
            has(INBOX) && has(UNREAD) && has(PERSONAL) && !has(SENT)
        })
        .filter_map(|added| {
            let thread = threads
                .iter()
                .find(|t| t.id == added.thread_id && t.folder == Folder::Inbox && t.unread)?;
            let message = thread.messages.iter().find(|m| m.id == added.id)?;
            Some(NewMail {
                thread_id: thread.id.clone(),
                from: message.from.clone(),
                subject: thread.subject.clone(),
                snippet: message.snippet.clone(),
            })
        })
        .collect()
}

pub async fn load_full_thread(gmail: &Gmail, store: &Store, id: &str) -> Result<Thread> {
    let api = gmail
        .thread(id, Format::Full)
        .await?
        .ok_or(Error::NotFound("Thread"))?;
    let images = inline_images(&api);
    let mut thread = to_thread(api, true);
    embed_inline_images(gmail, &mut thread, images).await?;
    read_attached_invites(gmail, &mut thread).await?;
    store.save_loaded(&mut thread)?;
    Ok(thread)
}

async fn embed_inline_images(
    gmail: &Gmail,
    thread: &mut Thread,
    images: Vec<InlineImage>,
) -> Result<()> {
    for image in images {
        let Some(message) = thread
            .messages
            .iter_mut()
            .find(|m| m.id == image.message_id)
        else {
            continue;
        };
        let Some(body) = &mut message.body else {
            continue;
        };
        let Some(html) = &body.html else {
            continue;
        };
        if !references_image(html, &image.content_id) {
            continue;
        }
        let bytes = gmail
            .attachment(&image.message_id, &image.attachment, |_| {})
            .await?;
        let mime_type = &image.attachment.mime_type;
        body.html = Some(embed_image(html, &image.content_id, mime_type, &bytes));
        body.attachments.retain(|a| a.id != image.attachment.id);
        message.has_attachments = !body.attachments.is_empty();
    }
    Ok(())
}

fn attached_invite(body: &Body) -> Option<&Attachment> {
    if body.calendar.is_some() {
        return None;
    }
    body.attachments
        .iter()
        .find(|file| is_calendar_file(&file.mime_type, &file.filename))
}

async fn read_attached_invites(gmail: &Gmail, thread: &mut Thread) -> Result<()> {
    for message in &mut thread.messages {
        let Some(body) = &mut message.body else {
            continue;
        };
        let Some(file) = attached_invite(body) else {
            continue;
        };
        let bytes = gmail.attachment(&message.id, file, |_| {}).await?;
        body.calendar = Some(String::from_utf8_lossy(&bytes).into_owned());
    }
    Ok(())
}

pub async fn search(gmail: &Arc<Gmail>, store: &Store, query: &str) -> Result<Vec<Thread>> {
    let ids = gmail.search_threads(query, SEARCH_LIMIT).await?;
    let found: Vec<Thread> = fetch(gmail, ids)
        .await?
        .into_iter()
        .flat_map(|(_, thread)| thread)
        .collect();
    store.add_threads(&found)?;
    let mut threads = Vec::new();
    for thread in &found {
        threads.extend(store.thread_without_bodies(&thread.id)?);
    }
    threads.sort_by_key(|thread| std::cmp::Reverse(thread.last_date()));
    Ok(threads)
}

async fn full_sync(gmail: &Arc<Gmail>, store: &Store) -> Result<()> {
    let recent = gmail.thread_page(None, RECENT_LIMIT, None).await?;
    let mut ids = recent.ids;
    ids.extend(
        gmail
            .thread_page(Some("INBOX"), INBOX_LIMIT, None)
            .await?
            .ids,
    );
    ids.extend(gmail.thread_page(Some(TRASH), TRASH_LIMIT, None).await?.ids);
    ids.extend(gmail.thread_page(Some(SPAM), SPAM_LIMIT, None).await?.ids);
    ids.sort();
    ids.dedup();
    let threads = fetch(gmail, ids)
        .await?
        .into_iter()
        .flat_map(|(_, t)| t)
        .collect::<Vec<_>>();
    store.upsert_threads(&threads)?;
    store.set_backfill(recent.next_page_token.as_deref(), 0)
}

pub async fn backfill(gmail: &Arc<Gmail>, store: &Store) -> Result<bool> {
    let Some((token, walked)) = store.backfill()? else {
        return Ok(false);
    };
    let page = gmail.thread_page(None, BACKFILL_PAGE, Some(&token)).await?;
    let walked = walked + page.ids.len();
    let threads = fetch(gmail, page.ids)
        .await?
        .into_iter()
        .flat_map(|(_, t)| t)
        .collect::<Vec<_>>();
    store.add_threads(&threads)?;
    let next = page.next_page_token.filter(|_| walked < BACKFILL_LIMIT);
    store.set_backfill(next.as_deref(), walked)?;
    Ok(!threads.is_empty())
}

async fn refresh(gmail: &Arc<Gmail>, store: &Store, ids: Vec<String>) -> Result<Vec<Thread>> {
    let mut updated = Vec::new();
    let mut removed = Vec::new();
    for (id, thread) in fetch(gmail, ids).await? {
        match thread {
            Some(thread) => updated.push(thread),
            None => removed.push(id),
        }
    }
    store.upsert_threads(&updated)?;
    store.delete_threads(&removed)?;
    Ok(updated)
}

async fn fetch(gmail: &Arc<Gmail>, ids: Vec<String>) -> Result<Vec<(String, Option<Thread>)>> {
    let limit = Arc::new(Semaphore::new(CONCURRENT_REQUESTS));
    let mut tasks = JoinSet::new();
    for id in ids {
        let gmail = Arc::clone(gmail);
        let permit = Arc::clone(&limit)
            .acquire_owned()
            .await
            .expect("semaphore is never closed");
        tasks.spawn(async move {
            let _permit = permit;
            let thread = gmail
                .thread(&id, Format::Metadata)
                .await?
                .map(|api| to_thread(api, false));
            Ok::<_, Error>((id, thread))
        });
    }
    let mut results = Vec::new();
    while let Some(result) = tasks.join_next().await {
        results.push(result.expect("sync task panicked")?);
    }
    Ok(results)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::{Message, Person};

    fn added(id: &str, labels: &[&str]) -> AddedMessage {
        AddedMessage {
            id: id.into(),
            thread_id: "t".into(),
            label_ids: labels.iter().map(|l| l.to_string()).collect(),
        }
    }

    fn thread(folder: Folder, unread: bool) -> Thread {
        let maya = Person {
            name: "Maya".into(),
            email: "maya@example.com".into(),
        };
        Thread {
            id: "t".into(),
            subject: "Plans".into(),
            messages: vec![Message {
                id: "m1".into(),
                from: maya,
                to: vec![],
                cc: vec![],
                bcc: vec![],
                reply_to: vec![],
                date: 0,
                snippet: "Are we on?".into(),
                has_attachments: false,
                draft: false,
                body: None,
                rfc_message_id: None,
                references: None,
                unsubscribe: None,
            }],
            labels: vec![],
            folder,
            unread,
            starred: false,
        }
    }

    const PERSONAL_INBOX: [&str; 3] = [INBOX, UNREAD, PERSONAL];

    fn body(attachments: &[(&str, &str)], calendar: Option<&str>) -> Body {
        Body {
            text: None,
            html: None,
            attachments: attachments
                .iter()
                .map(|(filename, mime_type)| Attachment {
                    id: filename.to_string(),
                    filename: filename.to_string(),
                    mime_type: mime_type.to_string(),
                    size: 1,
                })
                .collect(),
            calendar: calendar.map(str::to_string),
            unverified: false,
        }
    }

    #[test]
    fn reads_an_invite_attached_as_a_file() {
        let files = [
            ("plan.pdf", "application/pdf"),
            ("Invite.ICS", "application/octet-stream"),
        ];
        assert_eq!(
            attached_invite(&body(&files, None)).unwrap().id,
            "Invite.ICS"
        );
        assert!(attached_invite(&body(&[("event", "text/calendar")], None)).is_some());
        assert!(attached_invite(&body(&files, Some("BEGIN:VCALENDAR"))).is_none());
        assert!(attached_invite(&body(&[("plan.pdf", "application/pdf")], None)).is_none());
    }

    #[test]
    fn notifies_for_new_unread_personal_mail() {
        let mail = notable(
            &[added("m1", &PERSONAL_INBOX)],
            &[thread(Folder::Inbox, true)],
        );
        assert_eq!(mail.len(), 1);
        assert_eq!(mail[0].from.name, "Maya");
        assert_eq!(mail[0].subject, "Plans");
        assert_eq!(mail[0].snippet, "Are we on?");
    }

    #[test]
    fn skips_other_categories_and_your_own_mail() {
        let threads = [thread(Folder::Inbox, true)];
        assert!(
            notable(
                &[added("m1", &[INBOX, UNREAD, "CATEGORY_UPDATES"])],
                &threads
            )
            .is_empty()
        );
        assert!(notable(&[added("m1", &[INBOX, UNREAD, PERSONAL, SENT])], &threads).is_empty());
        assert!(notable(&[added("m1", &[INBOX, PERSONAL])], &threads).is_empty());
    }

    #[test]
    fn skips_mail_already_read_or_moved_elsewhere() {
        let added = [added("m1", &PERSONAL_INBOX)];
        assert!(notable(&added, &[thread(Folder::Inbox, false)]).is_empty());
        assert!(notable(&added, &[thread(Folder::Archive, true)]).is_empty());
        assert!(notable(&added, &[]).is_empty());
    }
}
