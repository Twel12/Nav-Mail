use std::time::Duration;

use reqwest::Url;
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::TcpListener,
    time::timeout,
};

use crate::error::{Error, Result};

const SIGN_IN_TIMEOUT: Duration = Duration::from_secs(300);

const NOT_FOUND: &str = "HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\n\r\n";

enum Callback {
    Ignored,
    Code(String),
}

pub struct Loopback {
    listener: TcpListener,
    pub redirect_uri: String,
}

impl Loopback {
    pub async fn bind() -> Result<Self> {
        let listener = TcpListener::bind("127.0.0.1:0").await?;
        let port = listener.local_addr()?.port();
        Ok(Self {
            listener,
            redirect_uri: format!("http://127.0.0.1:{port}"),
        })
    }

    pub async fn wait_for_code(self, state: &str) -> Result<String> {
        timeout(SIGN_IN_TIMEOUT, self.accept_code(state))
            .await
            .map_err(|_| Error::Auth("timed out waiting for the browser".into()))?
    }

    async fn accept_code(&self, state: &str) -> Result<String> {
        loop {
            let (mut stream, _) = self.listener.accept().await?;
            let mut buffer = [0; 4096];
            let read = stream.read(&mut buffer).await?;
            let request = String::from_utf8_lossy(&buffer[..read]);
            let (response, result) = match parse_callback(&request, state) {
                Ok(Callback::Ignored) => {
                    stream.write_all(NOT_FOUND.as_bytes()).await?;
                    continue;
                }
                Ok(Callback::Code(code)) => (page("You're signed in"), Ok(code)),
                Err(error) => (page("Sign-in didn't finish"), Err(error)),
            };
            stream.write_all(response.as_bytes()).await?;
            return result;
        }
    }
}

fn page(title: &str) -> String {
    let html = format!(
        "<!doctype html><meta charset=utf-8><title>Nav Mail</title>\
         <body style=\"font-family:-apple-system,sans-serif;display:grid;place-items:center;height:90vh;color:#37352f\">\
         <div style=\"text-align:center\"><h2>{title}</h2><p>You can close this tab and go back to Nav Mail.</p></div>"
    );
    format!(
        "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{html}",
        html.len()
    )
}

fn parse_callback(request: &str, state: &str) -> Result<Callback> {
    let target = request
        .lines()
        .next()
        .and_then(|line| line.split_whitespace().nth(1))
        .unwrap_or_default();
    let url =
        Url::parse(&format!("http://127.0.0.1{target}")).map_err(|e| Error::Auth(e.to_string()))?;
    if url.path() != "/" {
        return Ok(Callback::Ignored);
    }
    let param = |name: &str| {
        url.query_pairs()
            .find(|(key, _)| key == name)
            .map(|(_, value)| value.into_owned())
    };
    if let Some(error) = param("error") {
        return Err(Error::Auth(error));
    }
    if param("state").as_deref() != Some(state) {
        return Err(Error::Auth("state mismatch".into()));
    }
    param("code")
        .map(Callback::Code)
        .ok_or_else(|| Error::Auth("missing authorization code".into()))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn get(target: &str) -> String {
        format!("GET {target} HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n")
    }

    #[test]
    fn extracts_the_code() {
        let callback = parse_callback(&get("/?state=abc&code=4%2F0xyz&scope=x"), "abc").unwrap();
        assert!(matches!(callback, Callback::Code(code) if code == "4/0xyz"));
    }

    #[test]
    fn ignores_other_paths() {
        let callback = parse_callback(&get("/favicon.ico"), "abc").unwrap();
        assert!(matches!(callback, Callback::Ignored));
    }

    #[test]
    fn rejects_a_wrong_state() {
        assert!(parse_callback(&get("/?state=evil&code=x"), "abc").is_err());
    }

    #[test]
    fn surfaces_a_denied_consent() {
        let error = parse_callback(&get("/?error=access_denied&state=abc"), "abc")
            .err()
            .unwrap();
        assert!(error.to_string().contains("access_denied"));
    }
}
