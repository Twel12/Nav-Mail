use std::time::Duration;

use futures_util::future::{join, join_all, join4};
use reqwest::{Client, Url};
use serde::Deserialize;
use tokio::{net::TcpStream, time::timeout};

use crate::{error::Result, model::Servers};

const DNS: &str = "https://cloudflare-dns.com/dns-query";
const DIRECTORY: &str = "https://autoconfig.thunderbird.net/v1.1";
const TIMEOUT: Duration = Duration::from_secs(5);
const IMAP_PORT: u16 = 993;
const SMTP_PORTS: [u16; 2] = [465, 587];
const MX: u16 = 15;

#[derive(Deserialize)]
struct DnsReply {
    #[serde(rename = "Answer", default)]
    answers: Vec<DnsAnswer>,
}

#[derive(Deserialize)]
struct DnsAnswer {
    #[serde(rename = "type")]
    kind: u16,
    data: String,
}

pub async fn mail_hosts(http: &Client, email: &str) -> Result<Vec<String>> {
    let Some((_, domain)) = split(email) else {
        return Ok(Vec::new());
    };
    let reply: DnsReply = http
        .get(DNS)
        .query(&[("name", domain.as_str()), ("type", "MX")])
        .header("accept", "application/dns-json")
        .timeout(TIMEOUT)
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;
    Ok(hosts_by_priority(reply))
}

fn hosts_by_priority(reply: DnsReply) -> Vec<String> {
    let mut hosts: Vec<(u16, String)> = reply
        .answers
        .iter()
        .filter(|answer| answer.kind == MX)
        .filter_map(|answer| {
            let (priority, host) = answer.data.split_once(' ')?;
            let host = host.trim_end_matches('.').to_lowercase();
            (!host.is_empty()).then_some((priority.parse().ok()?, host))
        })
        .collect();
    hosts.sort();
    hosts.into_iter().map(|(_, host)| host).collect()
}

pub async fn servers(http: &Client, email: &str, mail_hosts: &[String]) -> Option<Servers> {
    let (local, domain) = split(email)?;
    let own = format!("https://autoconfig.{domain}/mail/config-v1.1.xml");
    let well_known = format!("https://{domain}/.well-known/autoconfig/mail/config-v1.1.xml");
    let listed = format!("{DIRECTORY}/{domain}");
    let hosted = mail_hosts
        .first()
        .and_then(|host| parent_domain(host))
        .filter(|host| *host != domain)
        .map(|host| format!("{DIRECTORY}/{host}"));

    let published = join_all(
        [Some(own), Some(well_known), Some(listed), hosted]
            .map(|url| async move { fetch(http, &url?).await }),
    );
    let (published, guessed) = join(published, probe(&domain)).await;
    published
        .iter()
        .flatten()
        .find_map(|xml| parse(xml, &local, &domain))
        .or_else(|| {
            guessed.map(|(imap_host, smtp_host, smtp_port)| Servers {
                imap_host,
                imap_port: IMAP_PORT,
                smtp_host,
                smtp_port,
                username: format!("{local}@{domain}"),
            })
        })
}

fn split(email: &str) -> Option<(String, String)> {
    let (local, domain) = email.trim().rsplit_once('@')?;
    let domain = domain.to_lowercase();
    let host = Url::parse(&format!("https://{domain}")).ok()?;
    let plain = domain
        .chars()
        .all(|c| c.is_alphanumeric() || matches!(c, '-' | '.'));
    (plain && domain.contains('.') && host.domain().is_some()).then(|| {
        (
            local.to_string(),
            host.host_str().unwrap_or_default().into(),
        )
    })
}

fn parent_domain(host: &str) -> Option<String> {
    let labels: Vec<&str> = host.split('.').collect();
    (labels.len() >= 2).then(|| labels[labels.len() - 2..].join("."))
}

async fn fetch(http: &Client, url: &str) -> Option<String> {
    let response = http.get(url).timeout(TIMEOUT).send().await.ok()?;
    response.error_for_status().ok()?.text().await.ok()
}

async fn probe(domain: &str) -> Option<(String, String, u16)> {
    let imap = format!("imap.{domain}");
    let smtp = format!("smtp.{domain}");
    let mail = format!("mail.{domain}");
    let (own_imap, mail_imap, own_smtp, mail_smtp) = join4(
        answers(&imap, IMAP_PORT),
        answers(&mail, IMAP_PORT),
        smtp_port(&smtp),
        smtp_port(&mail),
    )
    .await;
    let imap_host = if own_imap {
        imap
    } else if mail_imap {
        mail.clone()
    } else {
        return None;
    };
    own_smtp
        .map(|port| (smtp, port))
        .or(mail_smtp.map(|port| (mail, port)))
        .map(|(host, port)| (imap_host, host, port))
}

async fn smtp_port(host: &str) -> Option<u16> {
    let open = join_all(SMTP_PORTS.map(|port| answers(host, port))).await;
    let index = open.into_iter().position(|open| open)?;
    Some(SMTP_PORTS[index])
}

async fn answers(host: &str, port: u16) -> bool {
    matches!(
        timeout(TIMEOUT, TcpStream::connect((host, port))).await,
        Ok(Ok(_))
    )
}

struct Server {
    host: String,
    port: u16,
    socket: String,
    username: String,
}

fn parse(xml: &str, local: &str, domain: &str) -> Option<Servers> {
    let filled = |text: &str| {
        text.replace("%EMAILADDRESS%", &format!("{local}@{domain}"))
            .replace("%EMAILLOCALPART%", local)
            .replace("%EMAILDOMAIN%", domain)
    };
    let find = |tag: &str, kind: &str, usable: fn(&Server) -> bool| {
        blocks(xml, tag, kind)
            .into_iter()
            .filter_map(server)
            .find(usable)
    };
    let incoming = find("incomingServer", "imap", |server| server.socket == "SSL")?;
    let outgoing = find("outgoingServer", "smtp", |server| {
        match server.socket.as_str() {
            "SSL" => server.port == 465,
            "STARTTLS" => server.port != 465,
            _ => false,
        }
    })?;
    Some(Servers {
        imap_host: filled(&incoming.host),
        imap_port: incoming.port,
        smtp_host: filled(&outgoing.host),
        smtp_port: outgoing.port,
        username: filled(&incoming.username),
    })
}

fn blocks<'a>(xml: &'a str, tag: &str, kind: &str) -> Vec<&'a str> {
    let end = format!("</{tag}>");
    let kind = format!("type=\"{kind}\"");
    xml.split(&format!("<{tag}"))
        .skip(1)
        .filter_map(move |rest| {
            let block = &rest[..rest.find(&end)?];
            let (attributes, content) = block.split_once('>')?;
            attributes.contains(&kind).then_some(content)
        })
        .collect()
}

fn server(block: &str) -> Option<Server> {
    let takes_passwords = values(block, "authentication")
        .iter()
        .any(|method| matches!(*method, "password-cleartext" | "plain"));
    if !takes_passwords {
        return None;
    }
    let value = |tag| values(block, tag).first().map(|value| value.to_string());
    Some(Server {
        host: value("hostname")?,
        port: value("port")?.parse().ok()?,
        socket: value("socketType")?,
        username: value("username").unwrap_or_else(|| "%EMAILADDRESS%".into()),
    })
}

fn values<'a>(block: &'a str, tag: &str) -> Vec<&'a str> {
    let (start, end) = (format!("<{tag}>"), format!("</{tag}>"));
    block
        .split(&start)
        .skip(1)
        .filter_map(|rest| Some(rest[..rest.find(&end)?].trim()))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(kind: &str, tag: &str, host: &str, port: u16, socket: &str, auth: &str) -> String {
        format!(
            "<{tag} type=\"{kind}\"><hostname>{host}</hostname><port>{port}</port>\
             <socketType>{socket}</socketType><username>%EMAILLOCALPART%</username>\
             <authentication>{auth}</authentication></{tag}>"
        )
    }

    const PASSWORD: &str = "password-cleartext";

    #[test]
    fn reads_the_first_servers_it_can_use() {
        let xml = [
            entry("pop3", "incomingServer", "pop.x", 995, "SSL", PASSWORD),
            entry("imap", "incomingServer", "oauth.x", 993, "SSL", "OAuth2"),
            entry("imap", "incomingServer", "old.x", 143, "STARTTLS", PASSWORD),
            entry(
                "imap",
                "incomingServer",
                "imap.%EMAILDOMAIN%",
                993,
                "SSL",
                PASSWORD,
            ),
            entry("smtp", "outgoingServer", "open.x", 25, "plain", PASSWORD),
            entry(
                "smtp",
                "outgoingServer",
                "smtp.x",
                587,
                "STARTTLS",
                PASSWORD,
            ),
        ]
        .concat();
        assert_eq!(
            parse(&xml, "alex", "example.com"),
            Some(Servers {
                imap_host: "imap.example.com".into(),
                imap_port: 993,
                smtp_host: "smtp.x".into(),
                smtp_port: 587,
                username: "alex".into(),
            })
        );
    }

    #[test]
    fn ignores_pages_that_are_not_a_mail_configuration() {
        assert_eq!(parse("<html>Welcome</html>", "alex", "example.com"), None);
        let truncated = "<incomingServer type=\"imap\"><hostname>imap.x";
        assert_eq!(parse(truncated, "alex", "example.com"), None);
        let imap_only = entry("imap", "incomingServer", "imap.x", 993, "SSL", PASSWORD);
        assert_eq!(parse(&imap_only, "alex", "example.com"), None);
    }

    #[test]
    fn splits_only_real_addresses() {
        assert_eq!(
            split(" Alex@Example.com "),
            Some(("Alex".into(), "example.com".into()))
        );
        for bad in [
            "alex",
            "alex@localhost",
            "alex@example.com/path",
            "alex@user:pw@",
            "alex@10.0.0.1",
            "alex@example.com:80",
        ] {
            assert_eq!(split(bad), None, "{bad}");
        }
    }

    #[test]
    fn orders_mail_hosts_by_priority() {
        let reply = r#"{"Status":0,"Answer":[
            {"name":"example.com","type":15,"TTL":60,"data":"10 ALT.example.net."},
            {"name":"example.com","type":15,"TTL":60,"data":"1 mx.example.net."},
            {"name":"example.com","type":5,"TTL":60,"data":"other.example.net."},
            {"name":"example.com","type":15,"TTL":60,"data":"0 ."}]}"#;
        assert_eq!(
            hosts_by_priority(serde_json::from_str(reply).unwrap()),
            ["mx.example.net", "alt.example.net"]
        );
        let none = serde_json::from_str(r#"{"Status":3}"#).unwrap();
        assert!(hosts_by_priority(none).is_empty());
    }

    #[test]
    fn finds_the_domain_of_a_mail_host() {
        assert_eq!(
            parent_domain("mx1.mail.example.net").as_deref(),
            Some("example.net")
        );
        assert_eq!(parent_domain("localhost"), None);
    }

    #[tokio::test]
    #[ignore = "asks real services"]
    async fn finds_real_servers() {
        let http = Client::new();
        let hosts = mail_hosts(&http, "someone@mozilla.org").await.unwrap();
        assert!(hosts[0].ends_with("google.com"), "{hosts:?}");
        let found = servers(&http, "someone@gmx.com", &[]).await.unwrap();
        assert_eq!(found.imap_host, "imap.gmx.com");
        let unknown = servers(&http, "someone@example.invalid", &[]).await;
        assert_eq!(unknown, None);
    }
}
