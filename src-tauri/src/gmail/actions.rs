use base64::{Engine, engine::general_purpose::STANDARD};

use super::{Gmail, label_edit, to_saved_draft};
use crate::{
    error::{Error, Result},
    model::{OutgoingAttachment, SavedDraft, ThreadChange},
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
