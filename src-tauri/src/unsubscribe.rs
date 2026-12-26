use reqwest::{Client, Url, header::CONTENT_TYPE};
use serde::Serialize;

use crate::{
    error::{Error, Result},
    model::Draft,
    remote,
    state::Mailbox,
};

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Unsubscribed {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub open: Option<String>,
}

pub async fn unsubscribe(
    http: &Client,
    mailbox: &Mailbox,
    thread_id: &str,
) -> Result<Unsubscribed> {
    let thread = mailbox
        .store
        .thread_without_bodies(thread_id)?
        .ok_or(Error::NotFound("Thread"))?;
    let way = thread
        .messages
        .iter()
        .rev()
        .find_map(|message| message.unsubscribe.clone())
        .ok_or(Error::NotFound("Unsubscribe link"))?;
    if let (true, Some(url)) = (way.one_click, &way.url) {
        http.post(url)
            .header(CONTENT_TYPE, "application/x-www-form-urlencoded")
            .body("List-Unsubscribe=One-Click")
            .send()
            .await?
            .error_for_status()?;
        return Ok(Unsubscribed { open: None });
    }
    if let Some(draft) = way.mailto.as_deref().and_then(unsubscribe_mail) {
        remote::send(mailbox, &draft, None, None, None).await?;
        return Ok(Unsubscribed { open: None });
    }
    match way.url {
        Some(url) => Ok(Unsubscribed { open: Some(url) }),
        None => Err(Error::NotFound("Unsubscribe link")),
    }
}

fn unsubscribe_mail(mailto: &str) -> Option<Draft> {
    let url = Url::parse(mailto).ok()?;
    let field = |name: &str| {
        url.query_pairs()
            .find(|(key, _)| key.eq_ignore_ascii_case(name))
            .map(|(_, value)| value.into_owned())
    };
    let to = url.path().to_string();
    (!to.is_empty()).then(|| Draft {
        to,
        cc: String::new(),
        bcc: String::new(),
        subject: field("subject").unwrap_or_else(|| "unsubscribe".into()),
        body: field("body").unwrap_or_else(|| "unsubscribe".into()),
        html: String::new(),
        attachments: Vec::new(),
        calendar: String::new(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn writes_the_unsubscribe_mail_from_the_mailto_link() {
        let draft =
            unsubscribe_mail("mailto:leave@news.example.com?subject=Stop%20please").unwrap();
        assert_eq!(draft.to, "leave@news.example.com");
        assert_eq!(draft.subject, "Stop please");
        assert_eq!(draft.body, "unsubscribe");
        assert!(unsubscribe_mail("mailto:").is_none());
    }
}
