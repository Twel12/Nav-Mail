use std::time::Duration;

use lettre::{
    AsyncSmtpTransport, AsyncTransport, Tokio1Executor,
    address::Envelope,
    transport::smtp::{AsyncSmtpTransportBuilder, authentication::Credentials},
};

use crate::{
    error::{Error, Result},
    model::Servers,
};

const TIMEOUT: Duration = Duration::from_secs(30);

type Transport = AsyncSmtpTransport<Tokio1Executor>;

fn failed(error: impl ToString) -> Error {
    Error::Send(error.to_string())
}

#[cfg(not(test))]
fn relay(servers: &Servers) -> Result<AsyncSmtpTransportBuilder> {
    if servers.smtp_port == 465 {
        Transport::relay(&servers.smtp_host)
    } else {
        Transport::starttls_relay(&servers.smtp_host)
    }
    .map_err(failed)
}

#[cfg(test)]
fn relay(servers: &Servers) -> Result<AsyncSmtpTransportBuilder> {
    Ok(Transport::builder_dangerous(&servers.smtp_host))
}

fn transport(servers: &Servers, password: &str) -> Result<Transport> {
    Ok(relay(servers)?
        .port(servers.smtp_port)
        .credentials(Credentials::new(
            servers.username.clone(),
            password.to_string(),
        ))
        .timeout(Some(TIMEOUT))
        .build())
}

pub async fn send(
    servers: &Servers,
    password: &str,
    from: &str,
    recipients: Vec<String>,
    raw: &[u8],
) -> Result<()> {
    let to = recipients
        .iter()
        .map(|address| address.parse())
        .collect::<Result<Vec<_>, _>>()
        .map_err(failed)?;
    let envelope = Envelope::new(Some(from.parse().map_err(failed)?), to).map_err(failed)?;
    transport(servers, password)?
        .send_raw(&envelope, raw)
        .await
        .map_err(failed)?;
    Ok(())
}

pub async fn verify(servers: &Servers, password: &str) -> Result<()> {
    match transport(servers, password)?.test_connection().await {
        Ok(true) => Ok(()),
        Ok(false) => Err(Error::Send(format!("{} did not answer", servers.smtp_host))),
        Err(error) if error.is_permanent() => Err(Error::Auth(error.to_string())),
        Err(error) => Err(failed(error)),
    }
}
