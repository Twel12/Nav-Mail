use std::{io, sync::Arc, time::Duration};

use async_imap::{Authenticator, Client, Session};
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
        .map_err(|_| Error::Unreachable(io::ErrorKind::TimedOut.into()))?
}

async fn open(host: &str, port: u16, login: Login<'_>) -> Result<Connection> {
    let tcp = TcpStream::connect((host, port))
        .await
        .map_err(Error::Unreachable)?;
    let config = tls_config()?;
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

#[cfg(not(test))]
fn tls_config() -> io::Result<ClientConfig> {
    use rustls_platform_verifier::ConfigVerifierExt;
    ClientConfig::with_platform_verifier().map_err(io::Error::other)
}

#[cfg(test)]
fn tls_config() -> io::Result<ClientConfig> {
    use tokio_rustls::rustls::crypto::aws_lc_rs;
    Ok(
        ClientConfig::builder_with_provider(Arc::new(aws_lc_rs::default_provider()))
            .with_safe_default_protocol_versions()
            .map_err(io::Error::other)?
            .dangerous()
            .with_custom_certificate_verifier(Arc::new(test_server::AnyCertificate))
            .with_no_client_auth(),
    )
}

#[cfg(test)]
mod test_server {
    use tokio_rustls::rustls::{
        DigitallySignedStruct, Error, SignatureScheme,
        client::danger::{HandshakeSignatureValid, ServerCertVerified, ServerCertVerifier},
        crypto::aws_lc_rs,
        pki_types::{CertificateDer, ServerName, UnixTime},
    };

    #[derive(Debug)]
    pub struct AnyCertificate;

    impl ServerCertVerifier for AnyCertificate {
        fn verify_server_cert(
            &self,
            _: &CertificateDer<'_>,
            _: &[CertificateDer<'_>],
            _: &ServerName<'_>,
            _: &[u8],
            _: UnixTime,
        ) -> Result<ServerCertVerified, Error> {
            Ok(ServerCertVerified::assertion())
        }

        fn verify_tls12_signature(
            &self,
            _: &[u8],
            _: &CertificateDer<'_>,
            _: &DigitallySignedStruct,
        ) -> Result<HandshakeSignatureValid, Error> {
            Ok(HandshakeSignatureValid::assertion())
        }

        fn verify_tls13_signature(
            &self,
            _: &[u8],
            _: &CertificateDer<'_>,
            _: &DigitallySignedStruct,
        ) -> Result<HandshakeSignatureValid, Error> {
            Ok(HandshakeSignatureValid::assertion())
        }

        fn supported_verify_schemes(&self) -> Vec<SignatureScheme> {
            aws_lc_rs::default_provider()
                .signature_verification_algorithms
                .supported_schemes()
        }
    }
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
