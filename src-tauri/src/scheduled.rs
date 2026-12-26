use crate::{error::Result, model::Scheduled, reminders, remote, state::Mailbox};

#[derive(Debug, Default, PartialEq)]
pub struct Sent {
    pub sent: usize,
    pub held: Vec<String>,
}

pub async fn send_due(mailbox: &Mailbox, now: i64, synced: bool) -> Result<Sent> {
    let mut done = Sent::default();
    for due in mailbox.store.scheduled()? {
        if due.send_at > now {
            break;
        }
        if due.held || (due.unless_after.is_some() && !synced) {
            continue;
        }
        let Some(mut item) = mailbox.store.unschedule(&due.id)? else {
            continue;
        };
        if replied(mailbox, &item)? {
            item.held = true;
            mailbox.store.schedule(&item)?;
            done.held.push(item.draft.subject);
            continue;
        }
        let thread_id = item.thread_id.as_deref();
        match remote::send(mailbox, &item.draft, thread_id, None, item.remind_at).await {
            Ok(_) => done.sent += 1,
            Err(error) => {
                eprintln!(
                    "scheduled send failed for {}: {error:?}",
                    mailbox.account.id
                );
                mailbox.store.schedule(&item)?;
            }
        }
    }
    Ok(done)
}

fn replied(mailbox: &Mailbox, item: &Scheduled) -> Result<bool> {
    let (Some(after), Some(id)) = (item.unless_after, &item.thread_id) else {
        return Ok(false);
    };
    Ok(mailbox
        .store
        .thread_without_bodies(id)?
        .is_some_and(|thread| reminders::last_received(&thread, &mailbox.account.email) > after))
}
