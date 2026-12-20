use std::borrow::Cow;

use base64::{Engine, engine::general_purpose::STANDARD};
use mail_parser::{AddressList, MessageParser, MessagePart};
use sha2::{Digest, Sha256};

use crate::{
    mime::{embed_image, is_calendar_file, references_image},
    model::{Attachment, Body, Message, OutgoingAttachment, Person, SavedDraft, Unsubscribe},
    sender_check,
};

const SNIPPET_LENGTH: usize = 200;

pub struct Incoming {
    pub thread_id: String,
    pub subject: String,
    pub message: Message,
}

pub fn key(value: &str) -> String {
    Sha256::digest(value.as_bytes())
        .iter()
        .take(8)
        .map(|byte| format!("{byte:02x}"))
        .collect()
}

pub fn read(raw: &[u8], fallback_id: &str, received: i64, with_body: bool) -> Option<Incoming> {
    let parser = MessageParser::new();
    let parsed = if with_body {
        parser.parse(raw)?
    } else {
        parser.parse_headers(raw)?
    };
    let rfc_id = parsed.message_id().map(|id| format!("<{id}>"));
    let root = parsed
        .references()
        .and_then(|ids| ids.first().map(|id| format!("<{id}>")))
        .or_else(|| {
            parsed
                .in_reply_to()
                .and_then(|ids| ids.first().map(|id| format!("<{id}>")))
        })
        .or_else(|| rfc_id.clone())
        .unwrap_or_else(|| fallback_id.to_string());
    let references = parsed.references().map(|ids| {
        ids.iter()
            .map(|id| format!("<{id}>"))
            .collect::<Vec<_>>()
            .join(" ")
    });
    let body = with_body.then(|| {
        let html = parsed
            .html_body()
            .find(|part| part.is_content_type("text", "html"))
            .and_then(|part| part.text())
            .map(Cow::into_owned);
        let (html, embedded) = match html {
            Some(html) => {
                let (html, embedded) = embed_inline_images(&parsed, html);
                (Some(html), embedded)
            }
            None => (None, Vec::new()),
        };
        Body {
            text: plain_text(&parsed).map(Cow::into_owned),
            html,
            attachments: parsed
                .attachments()
                .enumerate()
                .filter(|(index, part)| !embedded.contains(index) && !is_inline_invite(part))
                .map(|(index, part)| attachment(index, &part))
                .collect(),
            calendar: parsed
                .parts()
                .find(|part| {
                    is_calendar_file(&mime_type(part), part.attachment_name().unwrap_or_default())
                })
                .map(|part| match part.text() {
                    Some(text) => text.into_owned(),
                    None => String::from_utf8_lossy(&part.decoded()).into_owned(),
                }),
            unverified: parsed
                .headers()
                .all("Authentication-Results")
                .next()
                .and_then(|header| std::str::from_utf8(header.raw_value()).ok())
                .is_some_and(sender_check::fails),
        }
    });
    let snippet = if with_body {
        parsed
            .body_preview(SNIPPET_LENGTH)
            .map(|preview| preview.split_whitespace().collect::<Vec<_>>().join(" "))
            .unwrap_or_default()
    } else {
        String::new()
    };
    let has_attachments = match &body {
        Some(body) => !body.attachments.is_empty(),
        None => parsed.is_content_type("multipart", "mixed"),
    };
    Some(Incoming {
        thread_id: key(&root),
        subject: parsed.subject().unwrap_or("(no subject)").to_string(),
        message: Message {
            id: key(rfc_id.as_deref().unwrap_or(fallback_id)),
            from: people(parsed.from())
                .into_iter()
                .next()
                .unwrap_or_else(|| Person {
                    name: "Unknown sender".into(),
                    email: String::new(),
                }),
            to: people(parsed.to()),
            cc: people(parsed.cc()),
            bcc: people(parsed.bcc()),
            reply_to: people(parsed.reply_to()),
            date: parsed
                .date()
                .map_or(received, |date| date.to_timestamp() * 1000),
            snippet,
            has_attachments,
            draft: false,
            body,
            rfc_message_id: rfc_id,
            references,
            unsubscribe: raw_header(&parsed, "List-Unsubscribe").and_then(|list| {
                Unsubscribe::parse(list, raw_header(&parsed, "List-Unsubscribe-Post"))
            }),
        },
    })
}

fn raw_header<'a>(parsed: &'a mail_parser::Message, name: &str) -> Option<&'a str> {
    let header = parsed.headers().get(name)?;
    std::str::from_utf8(header.raw_value()).ok()
}

pub fn saved_draft(raw: &[u8]) -> Option<SavedDraft> {
    let parsed = MessageParser::new().parse(raw)?;
    Some(SavedDraft {
        id: format!("<{}>", parsed.message_id()?),
        to: people(parsed.to()),
        cc: people(parsed.cc()),
        bcc: people(parsed.bcc()),
        subject: parsed.subject().unwrap_or_default().to_string(),
        text: plain_text(&parsed).map(Cow::into_owned).unwrap_or_default(),
        attachments: parsed
            .attachments()
            .map(|part| {
                let bytes = part.decoded();
                OutgoingAttachment {
                    filename: part.attachment_name().unwrap_or("attachment").to_string(),
                    mime_type: mime_type(&part),
                    size: bytes.len() as u64,
                    data: STANDARD.encode(&bytes),
                }
            })
            .collect(),
    })
}

pub fn recipients(raw: &[u8]) -> Vec<String> {
    let Some(parsed) = MessageParser::new().parse_headers(raw) else {
        return Vec::new();
    };
    [parsed.to(), parsed.cc(), parsed.bcc()]
        .into_iter()
        .flat_map(people)
        .map(|person| person.email)
        .collect()
}

pub fn attachment_bytes(raw: &[u8], id: &str) -> Option<Vec<u8>> {
    let index: usize = id.parse().ok()?;
    let parsed = MessageParser::new().parse(raw)?;
    let part = parsed.attachments().nth(index)?;
    Some(part.decoded().into_owned())
}

fn embed_inline_images(parsed: &mail_parser::Message, mut html: String) -> (String, Vec<usize>) {
    let mut embedded = Vec::new();
    for (index, part) in parsed.attachments().enumerate() {
        let Some(id) = part.content_id() else {
            continue;
        };
        if !references_image(&html, id) {
            continue;
        }
        html = embed_image(&html, id, &mime_type(&part), &part.decoded());
        embedded.push(index);
    }
    (html, embedded)
}

fn plain_text<'m>(parsed: &'m mail_parser::Message<'m>) -> Option<Cow<'m, str>> {
    parsed
        .text_body()
        .find(|part| !part.is_content_type("text", "html"))
        .and_then(|part| part.text())
}

fn is_inline_invite(part: &MessagePart) -> bool {
    part.is_content_type("text", "calendar") && part.attachment_name().is_none()
}

fn attachment(index: usize, part: &MessagePart) -> Attachment {
    Attachment {
        id: index.to_string(),
        filename: part.attachment_name().unwrap_or("attachment").to_string(),
        mime_type: mime_type(part),
        size: part.decoded_len() as u64,
    }
}

fn mime_type(part: &MessagePart) -> String {
    match part.content_type() {
        Some(content_type) => match content_type.subtype() {
            Some(subtype) => format!("{}/{subtype}", content_type.ctype()),
            None => content_type.ctype().to_string(),
        }
        .to_lowercase(),
        None => "application/octet-stream".into(),
    }
}

fn people(list: Option<AddressList>) -> Vec<Person> {
    let Some(list) = list else {
        return Vec::new();
    };
    list.mailboxes()
        .filter_map(|mailbox| {
            let email = mailbox.address()?.to_string();
            let name = mailbox.name().unwrap_or(&email).to_string();
            Some(Person { name, email })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    const REPLY: &[u8] = b"From: Maya Chen <maya@example.com>\r\n\
To: Alex Morgan <alex@example.com>, leo@example.com\r\n\
Subject: Re: Plans\r\n\
Date: Tue, 15 Dec 2026 10:00:00 +0000\r\n\
Message-ID: <reply@example.com>\r\n\
In-Reply-To: <second@example.com>\r\n\
References: <first@example.com> <second@example.com>\r\n\
MIME-Version: 1.0\r\n\
Content-Type: multipart/mixed; boundary=\"b\"\r\n\
\r\n\
--b\r\n\
Content-Type: text/plain; charset=utf-8\r\n\
\r\n\
Sounds   good,\r\nsee you there.\r\n\
--b\r\n\
Content-Type: application/pdf; name=\"plan.pdf\"\r\n\
Content-Disposition: attachment; filename=\"plan.pdf\"\r\n\
Content-Transfer-Encoding: base64\r\n\
\r\n\
SGVsbG8=\r\n\
--b--\r\n";

    #[test]
    fn reads_a_reply_into_its_thread() {
        let incoming = read(REPLY, "fallback", 0, true).unwrap();
        let message = &incoming.message;
        assert_eq!(incoming.thread_id, key("<first@example.com>"));
        assert_eq!(incoming.subject, "Re: Plans");
        assert_eq!(message.id, key("<reply@example.com>"));
        assert_eq!(message.from.name, "Maya Chen");
        assert_eq!(message.to[1].name, "leo@example.com");
        assert_eq!(message.date, 1_797_328_800_000);
        assert_eq!(message.snippet, "Sounds good, see you there.");
        assert_eq!(
            message.references.as_deref(),
            Some("<first@example.com> <second@example.com>")
        );
        let body = message.body.as_ref().unwrap();
        assert!(body.text.as_deref().unwrap().starts_with("Sounds"));
        assert_eq!(body.html, None);
        assert_eq!(body.attachments[0].filename, "plan.pdf");
        assert_eq!(body.attachments[0].mime_type, "application/pdf");
        assert_eq!(body.attachments[0].size, 5);
        assert_eq!(attachment_bytes(REPLY, "0").unwrap(), b"Hello");
        assert_eq!(recipients(REPLY), ["alex@example.com", "leo@example.com"]);
    }

    const INVITE: &[u8] = b"From: Maya <maya@example.com>\r\n\
To: alex@example.com\r\n\
Subject: Invitation: Design crit\r\n\
Message-ID: <invite@example.com>\r\n\
MIME-Version: 1.0\r\n\
Content-Type: multipart/mixed; boundary=\"m\"\r\n\
\r\n\
--m\r\n\
Content-Type: multipart/alternative; boundary=\"a\"\r\n\
\r\n\
--a\r\n\
Content-Type: text/plain; charset=utf-8\r\n\
\r\n\
You have been invited.\r\n\
--a\r\n\
Content-Type: text/calendar; charset=utf-8; method=REQUEST\r\n\
\r\n\
BEGIN:VCALENDAR\r\nMETHOD:REQUEST\r\nEND:VCALENDAR\r\n\
--a--\r\n\
--m\r\n\
Content-Type: application/ics; name=\"invite.ics\"\r\n\
Content-Disposition: attachment; filename=\"invite.ics\"\r\n\
\r\n\
BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n\
--m--\r\n";

    #[test]
    fn keeps_the_calendar_invite() {
        let incoming = read(INVITE, "fallback", 0, true).unwrap();
        let body = incoming.message.body.unwrap();
        assert!(body.text.unwrap().starts_with("You have been invited."));
        assert!(body.calendar.unwrap().contains("METHOD:REQUEST"));
        assert_eq!(body.attachments.len(), 1);
        assert_eq!(body.attachments[0].filename, "invite.ics");
    }

    #[test]
    fn trusts_only_the_topmost_sender_check() {
        let raw = b"Authentication-Results: mail.example.com; dmarc=fail header.from=acme.com\r\n\
Authentication-Results: mail.example.com; dmarc=pass header.from=acme.com\r\n\
From: billing@acme.com\r\n\
Message-ID: <spoof@example.com>\r\n\
\r\n\
Pay now\r\n";
        let body = read(raw, "fallback", 0, true)
            .unwrap()
            .message
            .body
            .unwrap();
        assert!(body.unverified);
        assert!(
            !read(REPLY, "fallback", 0, true)
                .unwrap()
                .message
                .body
                .unwrap()
                .unverified
        );
    }

    #[test]
    fn reads_an_invite_sent_only_as_an_ics_file() {
        let raw = b"From: Maya <maya@example.com>\r\n\
Message-ID: <ics@example.com>\r\n\
MIME-Version: 1.0\r\n\
Content-Type: multipart/mixed; boundary=\"m\"\r\n\
\r\n\
--m\r\n\
Content-Type: text/plain; charset=utf-8\r\n\
\r\n\
See the attached invite.\r\n\
--m\r\n\
Content-Type: application/ics; name=\"invite.ics\"\r\n\
Content-Disposition: attachment; filename=\"invite.ics\"\r\n\
Content-Transfer-Encoding: base64\r\n\
\r\n\
QkVHSU46VkNBTEVOREFSDQpNRVRIT0Q6UkVRVUVTVA0KRU5EOlZDQUxFTkRBUg0K\r\n\
--m--\r\n";
        let body = read(raw, "fallback", 0, true)
            .unwrap()
            .message
            .body
            .unwrap();
        assert!(body.calendar.unwrap().contains("METHOD:REQUEST"));
        assert_eq!(body.attachments[0].filename, "invite.ics");
    }

    #[test]
    fn reads_headers_alone() {
        let header_end = REPLY.windows(4).position(|w| w == b"\r\n\r\n").unwrap() + 4;
        let incoming = read(&REPLY[..header_end], "fallback", 0, false).unwrap();
        assert!(incoming.message.body.is_none());
        assert!(incoming.message.has_attachments);
        assert_eq!(incoming.message.snippet, "");
    }

    #[test]
    fn reads_the_unsubscribe_headers_without_the_body() {
        let raw = b"From: news@example.com\r\nMessage-ID: <n1@example.com>\r\nList-Unsubscribe: <mailto:out@example.com>,\r\n <https://example.com/u/1>\r\nList-Unsubscribe-Post: List-Unsubscribe=One-Click\r\n\r\nHi\r\n";
        let unsubscribe = read(raw, "fallback", 0, false)
            .unwrap()
            .message
            .unsubscribe
            .unwrap();
        assert_eq!(unsubscribe.url.as_deref(), Some("https://example.com/u/1"));
        assert_eq!(
            unsubscribe.mailto.as_deref(),
            Some("mailto:out@example.com")
        );
        assert!(unsubscribe.one_click);
    }

    #[test]
    fn starts_a_thread_from_a_message_without_references() {
        let raw = b"From: a@example.com\r\nMessage-ID: <solo@example.com>\r\n\r\nHi\r\n";
        let incoming = read(raw, "fallback", 42, true).unwrap();
        assert_eq!(incoming.thread_id, key("<solo@example.com>"));
        assert_eq!(incoming.message.id, incoming.thread_id);
        assert_eq!(incoming.message.date, 42);
        assert_eq!(incoming.subject, "(no subject)");
    }

    #[test]
    fn falls_back_without_a_message_id() {
        let raw = b"From: a@example.com\r\n\r\nHi\r\n";
        let incoming = read(raw, "INBOX/7/12", 0, true).unwrap();
        assert_eq!(incoming.message.id, key("INBOX/7/12"));
        assert_eq!(incoming.message.rfc_message_id, None);
    }

    #[test]
    fn shows_inline_images_inside_the_message() {
        let raw = b"From: a@example.com\r\n\
Message-ID: <logo@example.com>\r\n\
Content-Type: multipart/related; boundary=\"r\"\r\n\
\r\n\
--r\r\n\
Content-Type: text/html; charset=utf-8\r\n\
\r\n\
<img src=\"cid:logo@example.com\"><p>Hi</p>\r\n\
--r\r\n\
Content-Type: image/png; name=\"logo.png\"\r\n\
Content-ID: <logo@example.com>\r\n\
Content-Disposition: inline; filename=\"logo.png\"\r\n\
Content-Transfer-Encoding: base64\r\n\
\r\n\
SGVsbG8=\r\n\
--r\r\n\
Content-Type: application/pdf; name=\"plan.pdf\"\r\n\
Content-Disposition: attachment; filename=\"plan.pdf\"\r\n\
Content-Transfer-Encoding: base64\r\n\
\r\n\
SGVsbG8=\r\n\
--r--\r\n";
        let body = read(raw, "fallback", 0, true)
            .unwrap()
            .message
            .body
            .unwrap();
        assert!(
            body.html
                .unwrap()
                .contains("<img src=\"data:image/png;base64,SGVsbG8=\">")
        );
        assert_eq!(body.attachments.len(), 1);
        assert_eq!(body.attachments[0].filename, "plan.pdf");
        assert_eq!(
            attachment_bytes(raw, &body.attachments[0].id).unwrap(),
            b"Hello"
        );
    }

    #[test]
    fn reopens_a_saved_draft() {
        let draft = saved_draft(REPLY).unwrap();
        assert_eq!(draft.id, "<reply@example.com>");
        assert_eq!(draft.to.len(), 2);
        assert_eq!(draft.attachments[0].data, "SGVsbG8=");
    }
}
