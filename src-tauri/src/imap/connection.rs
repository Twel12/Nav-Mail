use std::{io, sync::Arc, time::Duration};

use async_imap::{Authenticator, Client, Session};
use rustls_platform_verifier::ConfigVerifierExt;
use tokio::{net::TcpStream, time::timeout};
use tokio_rustls::{
    TlsConnector,
    client::TlsStream,
    rustls::{ClientConfig, pki_types::ServerName},
};

use crate::error::{Error, Result};

const CONNECT_TIMEOUT: Duration = Duration::from_secs(30);

pub type Connection = Session<TlsStream<TcpStream>>;

pub enum Login<'a> {
    OAuth { user: &'a str, token: &'a str },
    Password { user: &'a str, password: &'a str },
}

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

pub async fn connect(host: &str, port: u16, login: Login<'_>) -> Result<Connection> {
    timeout(CONNECT_TIMEOUT, open(host, port, login))
        .await
        .map_err(|_| io::Error::from(io::ErrorKind::TimedOut))?
}

async fn open(host: &str, port: u16, login: Login<'_>) -> Result<Connection> {
    let tcp = TcpStream::connect((host, port)).await?;
    let config = ClientConfig::with_platform_verifier().map_err(io::Error::other)?;
    let name = ServerName::try_from(host.to_string()).map_err(io::Error::other)?;
    let tls = TlsConnector::from(Arc::new(config))
        .connect(name, tcp)
        .await?;
    let mut client = Client::new(tls);
    client.read_response().await?;
    let session = match login {
        Login::OAuth { user, token } => {
            client
                .authenticate("XOAUTH2", XOAuth2 { user, token })
                .await
        }
        Login::Password { user, password } => client.login(user, password).await,
    };
    session.map_err(|(error, _)| match error {
        async_imap::error::Error::No(message) => Error::Auth(message),
        error => error.into(),
    })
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
