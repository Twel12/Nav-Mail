use crate::{error::Result, remote, state::Mailbox};

pub async fn send_due(mailbox: &Mailbox, now: i64) -> Result<usize> {
    let mut sent = 0;
    for due in mailbox.store.scheduled()? {
        if due.send_at > now {
            break;
        }
        let Some(item) = mailbox.store.unschedule(&due.id)? else {
            continue;
        };
        match remote::send(mailbox, &item.draft, item.thread_id.as_deref(), None).await {
            Ok(_) => sent += 1,
            Err(error) => {
                eprintln!(
                    "scheduled send failed for {}: {error:?}",
                    mailbox.account.id
                );
                mailbox.store.schedule(&item)?;
            }
        }
    }
    Ok(sent)
}
