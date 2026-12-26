use base64::{Engine, engine::general_purpose::STANDARD};

use super::{Gmail, UNREAD, label_edit, to_saved_draft};
use crate::{
    error::{Error, Result},
    model::{Category, OutgoingAttachment, SavedDraft, Thread, ThreadChange},
    store::Store,
};

pub async fn modify(gmail: &Gmail, store: &Store, id: &str, change: &ThreadChange) -> Result<()> {
    let thread = store
        .thread_without_bodies(id)?
        .ok_or(Error::NotFound("Thread"))?;
    let edit = label_edit(thread.folder, change);
    if let Some(trashed) = edit.trash {
        gmail.set_trashed(id, trashed).await?;
    }
    if !edit.add.is_empty() || !edit.remove.is_empty() {
        gmail.modify_thread(id, &edit.add, &edit.remove).await?;
    }
    store.update_thread(id, change)
}

const MODIFY_LIMIT: usize = 1000;

pub async fn mark(gmail: &Gmail, store: &Store, threads: &[Thread], unread: bool) -> Result<()> {
    let messages: Vec<&str> = threads
        .iter()
        .flat_map(|thread| &thread.messages)
        .map(|message| message.id.as_str())
        .collect();
    let (add, remove): (&[&str], &[&str]) = if unread {
        (&[UNREAD], &[])
    } else {
        (&[], &[UNREAD])
    };
    for batch in messages.chunks(MODIFY_LIMIT) {
        gmail.modify_messages(batch, add, remove).await?;
    }
    let ids: Vec<&str> = threads.iter().map(|thread| thread.id.as_str()).collect();
    store.edit_threads(&ids, |thread| thread.unread = unread)
}

const CATEGORIZE_LIMIT: u32 = 100;

pub async fn categorize(
    gmail: &Gmail,
    store: &Store,
    email: &str,
    category: Category,
) -> Result<()> {
    gmail.categorize_sender(email, category).await?;
    let others: Vec<&str> = Category::ALL
        .into_iter()
        .filter(|other| *other != category)
        .map(Category::label)
        .collect();
    let query = format!("from:{email} in:inbox");
    for id in gmail.search_threads(&query, CATEGORIZE_LIMIT).await? {
        gmail
            .modify_thread(&id, &[category.label()], &others)
            .await?;
        if let Some(mut thread) = store.thread_without_bodies(&id)? {
            thread.categorize(category);
            store.upsert_threads(&[thread])?;
        }
    }
    Ok(())
}

pub async fn open_draft(gmail: &Gmail, message_id: &str) -> Result<SavedDraft> {
    let id = gmail
        .draft_for_message(message_id)
        .await?
        .ok_or(Error::NotFound("Draft"))?;
    let message = gmail.draft_message(&id).await?;
    let (mut draft, attachments) = to_saved_draft(id, &message);
    for attachment in attachments {
        let bytes = gmail.attachment(&message.id, &attachment, |_| {}).await?;
        draft.attachments.push(OutgoingAttachment {
            filename: attachment.filename,
            mime_type: attachment.mime_type,
            size: bytes.len() as u64,
            data: STANDARD.encode(bytes),
        });
    }
    Ok(draft)
}
