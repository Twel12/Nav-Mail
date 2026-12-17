use std::{sync::Arc, time::Duration};

use async_imap::{Authenticator, Client, Session, extensions::idle::IdleResponse};
use rustls_platform_verifier::ConfigVerifierExt;
use tokio::{net::TcpStream, time::timeout};
use tokio_rustls::{
    TlsConnector,
    client::TlsStream,
    rustls::{ClientConfig, pki_types::ServerName},
};

use crate::error::{Error, Result};

pub const GMAIL: &str = "imap.gmail.com";
const PORT: u16 = 993;
const CONNECT_TIMEOUT: Duration = Duration::from_secs(30);

type Connection = Session<TlsStream<TcpStream>>;

struct XOAuth2<'a> {
    user: &'a str,
    token: &'a str,
}

impl Authenticator for XOAuth2<'_> {
    type Response = String;

    fn process(&mut self, _challenge: &[u8]) -> String {
        xoauth2(self.user, self.token)
    }
}

fn xoauth2(user: &str, token: &str) -> String {
    format!("user={user}\x01auth=Bearer {token}\x01\x01")
}

pub struct Inbox {
    pub changed: bool,
    pub uid_next: Option<u32>,
}

pub async fn wait_for_change(
    host: &str,
    user: &str,
    token: &str,
    seen_uid_next: Option<u32>,
    idle_for: Duration,
) -> Result<Inbox> {
    let (mut session, uid_next) = timeout(CONNECT_TIMEOUT, open_inbox(host, user, token))
        .await
        .map_err(|_| std::io::Error::from(std::io::ErrorKind::TimedOut))??;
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

async fn open_inbox(host: &str, user: &str, token: &str) -> Result<(Connection, Option<u32>)> {
    let tcp = TcpStream::connect((host, PORT)).await?;
    let config = ClientConfig::with_platform_verifier().map_err(std::io::Error::other)?;
    let name = ServerName::try_from(host.to_string()).map_err(std::io::Error::other)?;
    let tls = TlsConnector::from(Arc::new(config))
        .connect(name, tcp)
        .await?;
    let mut client = Client::new(tls);
    client.read_response().await?;
    let mut session = client
        .authenticate("XOAUTH2", XOAuth2 { user, token })
        .await
        .map_err(|(error, _)| Error::from(error))?;
    let uid_next = session.select("INBOX").await?.uid_next;
    Ok((session, uid_next))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_the_xoauth2_string() {
        assert_eq!(
            xoauth2("alex@example.com", "ya29.token"),
            "user=alex@example.com\x01auth=Bearer ya29.token\x01\x01"
        );
    }
}
