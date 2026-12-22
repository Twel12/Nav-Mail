use std::{io, time::Duration};

use async_imap::extensions::idle::IdleResponse;
use tokio::time::timeout;

use super::connection::{Login, connect};
use crate::error::{Error, Result};

const RESPONSE_TIMEOUT: Duration = Duration::from_secs(60);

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
    timeout(
        idle_for + RESPONSE_TIMEOUT,
        watch(host, port, login, seen_uid_next, idle_for),
    )
    .await
    .map_err(|_| Error::Unreachable(io::ErrorKind::TimedOut.into()))?
}

async fn watch(
    host: &str,
    port: u16,
    login: Login<'_>,
    seen_uid_next: Option<u32>,
    idle_for: Duration,
) -> Result<Inbox> {
    let mut session = connect(host, port, login).await?;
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
        wait.await?
    };
    let mut session = idle.done().await?;
    let uid_next = session.select("INBOX").await?.uid_next;
    session.logout().await.ok();
    Ok(Inbox {
        changed: matches!(response, IdleResponse::NewData(_)),
        uid_next,
    })
}
