use std::time::Duration;

use async_imap::extensions::idle::IdleResponse;
use tokio::time::timeout;

use super::connection::{Login, RESPONSE_TIMEOUT, connect};
use crate::error::Result;

pub struct Inbox {
    pub changed: bool,
    pub uid_next: Option<u32>,
}

pub async fn wait_for_change(
    host: &str,
    port: u16,
    login: Login<'_>,
    seen_uid_next: Option<u32>,
    idle_for: Duration,
) -> Result<Inbox> {
    let mut session = connect(host, port, login, idle_for + RESPONSE_TIMEOUT).await?;
    let uid_next = session.select("INBOX").await?.uid_next;
    if seen_uid_next.is_some() && seen_uid_next != uid_next {
        session.logout().await.ok();
        return Ok(Inbox {
            changed: true,
            uid_next,
        });
    }
    let mut idle = session.idle();
    idle.init().await?;
    let response = {
        let (wait, _stop) = idle.wait_with_timeout(idle_for);
        timeout(idle_for, wait)
            .await
            .unwrap_or(Ok(IdleResponse::Timeout))?
    };
    let mut session = idle.done().await?;
    let uid_next = session.select("INBOX").await?.uid_next;
    session.logout().await.ok();
    Ok(Inbox {
        changed: matches!(response, IdleResponse::NewData(_)),
        uid_next,
    })
}
