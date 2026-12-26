use std::time::Duration;

use super::{
    connection::{Connection, Login, RESPONSE_TIMEOUT, connect},
    watch::{Inbox, wait_for_change},
};
use crate::{error::Result, model::Servers, smtp};

pub struct Imap {
    pub servers: Servers,
    password: String,
}

impl Imap {
    pub fn new(servers: Servers, password: String) -> Self {
        Self { servers, password }
    }

    fn login(&self) -> Login<'_> {
        Login::Password {
            user: &self.servers.username,
            password: &self.password,
        }
    }

    pub async fn connect(&self) -> Result<Connection> {
        connect(
            &self.servers.imap_host,
            self.servers.imap_port,
            self.login(),
            RESPONSE_TIMEOUT,
        )
        .await
    }

    pub async fn verify_incoming(&self) -> Result<()> {
        let mut session = self.connect().await?;
        session.logout().await.ok();
        Ok(())
    }

    pub async fn verify_outgoing(&self) -> Result<()> {
        smtp::verify(&self.servers, &self.password).await
    }

    pub async fn send(&self, from: &str, recipients: Vec<String>, raw: &[u8]) -> Result<()> {
        smtp::send(&self.servers, &self.password, from, recipients, raw).await
    }

    pub async fn wait_for_change(
        &self,
        uid_next: Option<u32>,
        idle_for: Duration,
    ) -> Result<Inbox> {
        wait_for_change(
            &self.servers.imap_host,
            self.servers.imap_port,
            self.login(),
            uid_next,
            idle_for,
        )
        .await
    }
}
