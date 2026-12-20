use std::time::{SystemTime, UNIX_EPOCH};

use base64::{Engine, engine::general_purpose::STANDARD};
use mail_parser::DateTime;

use crate::{
    error::{Error, Result},
    model::{Draft, OutgoingAttachment, Person, Thread},
};

pub struct Outgoing<'a> {
    pub from: &'a Person,
    pub draft: &'a Draft,
    pub message_id: String,
    pub in_reply_to: Option<String>,
    pub references: Option<String>,
}

impl<'a> Outgoing<'a> {
    pub fn new(from: &'a Person, draft: &'a Draft) -> Self {
        let domain = from.email.rsplit('@').next().unwrap_or("localhost");
        Self {
            from,
            draft,
            message_id: format!("<{:032x}@{}>", rand::random::<u128>(), clean(domain)),
            in_reply_to: None,
            references: None,
        }
    }

    pub fn in_thread(self, thread: &Thread) -> Self {
        let Some(last) = thread.messages.iter().rev().find(|m| !m.draft) else {
            return self;
        };
        let references = [last.references.as_deref(), last.rfc_message_id.as_deref()]
            .into_iter()
            .flatten()
            .collect::<Vec<_>>()
            .join(" ");
        Self {
            in_reply_to: last.rfc_message_id.clone(),
            references: (!references.is_empty()).then_some(references),
            ..self
        }
    }

    pub fn build(&self) -> Result<String> {
        build(self, true)
    }

    pub fn build_without_bcc(&self) -> Result<String> {
        build(self, false)
    }
}

pub fn references_image(html: &str, content_id: &str) -> bool {
    html.contains(&format!("cid:{content_id}"))
}

pub fn is_calendar_file(mime_type: &str, filename: &str) -> bool {
    mime_type.eq_ignore_ascii_case("text/calendar")
        || mime_type.eq_ignore_ascii_case("application/ics")
        || filename.to_ascii_lowercase().ends_with(".ics")
}

pub fn embed_image(html: &str, content_id: &str, mime_type: &str, bytes: &[u8]) -> String {
    html.replace(
        &format!("cid:{content_id}"),
        &format!("data:{mime_type};base64,{}", STANDARD.encode(bytes)),
    )
}

struct Part {
    headers: Vec<String>,
    body: String,
}

impl Part {
    fn render(&self) -> String {
        format!("{}\r\n\r\n{}", self.headers.join("\r\n"), self.body)
    }
}

fn build(message: &Outgoing, with_bcc: bool) -> Result<String> {
    let draft = message.draft;
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .expect("clock is after 1970")
        .as_secs() as i64;
    let mut headers = vec![
        format!(
            "From: {} <{}>",
            encode_word(message.from.name.as_str()),
            clean(&message.from.email)
        ),
        format!("Date: {}", DateTime::from_timestamp(now).to_rfc822()),
        format!("Message-ID: {}", message.message_id),
    ];
    let bcc = if with_bcc { draft.bcc.as_str() } else { "" };
    for (name, value) in [("To", draft.to.as_str()), ("Cc", &draft.cc), ("Bcc", bcc)] {
        if !value.trim().is_empty() {
            headers.push(format!("{name}: {}", clean(value)));
        }
    }
    headers.push(format!("Subject: {}", encode_word(&draft.subject)));
    if let Some(id) = &message.in_reply_to {
        headers.push(format!("In-Reply-To: {}", clean(id)));
    }
    if let Some(references) = &message.references {
        headers.push(format!("References: {}", clean(references)));
    }
    headers.push("MIME-Version: 1.0".to_string());

    let mut content = text_part("plain", &draft.body);
    if !draft.html.is_empty() {
        content = multipart("alternative", vec![content, text_part("html", &draft.html)]);
    }
    if !draft.calendar.is_empty() {
        content = multipart("alternative", vec![content, calendar_part(&draft.calendar)]);
    }
    if !draft.attachments.is_empty() {
        let mut parts = vec![content];
        for attachment in &draft.attachments {
            parts.push(attachment_part(attachment)?);
        }
        content = multipart("mixed", parts);
    }
    headers.extend(content.headers);
    Ok(format!(
        "{}\r\n\r\n{}\r\n",
        headers.join("\r\n"),
        content.body
    ))
}

fn text_part(subtype: &str, text: &str) -> Part {
    Part {
        headers: vec![
            format!("Content-Type: text/{subtype}; charset=UTF-8"),
            "Content-Transfer-Encoding: base64".to_string(),
        ],
        body: base64_lines(text.as_bytes()),
    }
}

fn calendar_part(calendar: &str) -> Part {
    let method = calendar
        .lines()
        .find_map(|line| line.strip_prefix("METHOD:"))
        .unwrap_or("PUBLISH")
        .trim();
    Part {
        headers: vec![
            format!(
                "Content-Type: text/calendar; charset=UTF-8; method={}",
                clean(method)
            ),
            "Content-Transfer-Encoding: base64".to_string(),
        ],
        body: base64_lines(calendar.as_bytes()),
    }
}

fn attachment_part(attachment: &OutgoingAttachment) -> Result<Part> {
    let bytes = STANDARD
        .decode(&attachment.data)
        .map_err(|_| Error::BadAttachment)?;
    let name = quoted(&attachment.filename);
    Ok(Part {
        headers: vec![
            format!(
                "Content-Type: {}; name=\"{name}\"",
                clean(&attachment.mime_type)
            ),
            format!("Content-Disposition: attachment; filename=\"{name}\""),
            "Content-Transfer-Encoding: base64".to_string(),
        ],
        body: base64_lines(&bytes),
    })
}

fn multipart(subtype: &str, parts: Vec<Part>) -> Part {
    let boundary = format!("mail-{:016x}", rand::random::<u64>());
    let body = parts
        .iter()
        .map(|part| format!("--{boundary}\r\n{}\r\n", part.render()))
        .collect::<String>();
    Part {
        headers: vec![format!(
            "Content-Type: multipart/{subtype}; boundary=\"{boundary}\""
        )],
        body: format!("{body}--{boundary}--"),
    }
}

fn base64_lines(bytes: &[u8]) -> String {
    STANDARD
        .encode(bytes)
        .as_bytes()
        .chunks(76)
        .map(|chunk| std::str::from_utf8(chunk).expect("base64 is ascii"))
        .collect::<Vec<_>>()
        .join("\r\n")
}

fn quoted(value: &str) -> String {
    encode_word(value).replace(['"', '\\'], "_")
}

fn clean(value: &str) -> String {
    value.replace(['\r', '\n'], " ")
}

fn encode_word(value: &str) -> String {
    let value = clean(value);
    if value.is_ascii() {
        value
    } else {
        format!("=?UTF-8?B?{}?=", STANDARD.encode(value))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::{Folder, Message};

    fn boundary(raw: &str, subtype: &str) -> String {
        let marker = format!("multipart/{subtype}; boundary=\"");
        let start = raw.find(&marker).unwrap() + marker.len();
        raw[start..].split('"').next().unwrap().to_string()
    }

    fn decoded(part: &str) -> Vec<u8> {
        let body = part.split("\r\n\r\n").nth(1).unwrap();
        STANDARD.decode(body.replace("\r\n", "")).unwrap()
    }

    fn alex() -> Person {
        Person {
            name: "Alex Morgan".into(),
            email: "alex@example.com".into(),
        }
    }

    fn draft(subject: &str) -> Draft {
        Draft {
            to: "maya@example.com".into(),
            cc: String::new(),
            bcc: String::new(),
            subject: subject.into(),
            body: "Hello ✓".into(),
            html: String::new(),
            attachments: vec![],
            calendar: String::new(),
        }
    }

    fn message(id: &str, references: Option<&str>) -> Message {
        Message {
            id: id.into(),
            from: alex(),
            to: vec![],
            cc: vec![],
            bcc: vec![],
            reply_to: vec![],
            date: 0,
            snippet: String::new(),
            has_attachments: false,
            draft: false,
            body: None,
            rfc_message_id: Some(format!("<{id}@x>")),
            references: references.map(str::to_string),
            unsubscribe: None,
        }
    }

    fn thread(messages: Vec<Message>) -> Thread {
        Thread {
            id: "t".into(),
            subject: "Plans".into(),
            messages,
            labels: vec![],
            folder: Folder::Inbox,
            unread: false,
            starred: false,
        }
    }

    #[test]
    fn builds_a_plain_text_message() {
        let raw = Outgoing::new(&alex(), &draft("Hi")).build().unwrap();
        assert!(raw.contains("From: Alex Morgan <alex@example.com>\r\n"));
        assert!(raw.contains("To: maya@example.com\r\n"));
        assert!(raw.contains("Subject: Hi\r\n"));
        assert!(!raw.contains("Cc:") && !raw.contains("Bcc:"));
        let body = raw.split("\r\n\r\n").nth(1).unwrap().replace("\r\n", "");
        assert_eq!(STANDARD.decode(body).unwrap(), "Hello ✓".as_bytes());
    }

    #[test]
    fn adds_a_calendar_reply() {
        let draft = Draft {
            calendar: "BEGIN:VCALENDAR\r\nMETHOD:REPLY\r\nEND:VCALENDAR\r\n".into(),
            ..draft("Accepted: Design crit")
        };
        let raw = Outgoing::new(&alex(), &draft).build().unwrap();
        assert!(raw.contains("Content-Type: multipart/alternative;"));
        assert!(raw.contains("Content-Type: text/plain; charset=UTF-8"));
        assert!(raw.contains("Content-Type: text/calendar; charset=UTF-8; method=REPLY"));
    }

    #[test]
    fn dates_and_identifies_each_message() {
        let (alex, draft) = (alex(), draft("Hi"));
        let outgoing = Outgoing::new(&alex, &draft);
        let raw = outgoing.build().unwrap();
        assert!(outgoing.message_id.ends_with("@example.com>"));
        assert!(raw.contains(&format!("Message-ID: {}\r\n", outgoing.message_id)));
        assert!(raw.contains("\r\nDate: "));
        assert_ne!(outgoing.message_id, Outgoing::new(&alex, &draft).message_id);
    }

    #[test]
    fn leaves_bcc_out_of_what_recipients_see() {
        let draft = Draft {
            bcc: "boss@example.com".into(),
            ..draft("Hi")
        };
        let alex = alex();
        let outgoing = Outgoing::new(&alex, &draft);
        assert!(outgoing.build().unwrap().contains("Bcc: boss@example.com"));
        assert!(!outgoing.build_without_bcc().unwrap().contains("Bcc:"));
    }

    #[test]
    fn adds_cc_and_bcc() {
        let draft = Draft {
            cc: "Leo <leo@example.com>, sam@example.com".into(),
            bcc: "boss@example.com".into(),
            ..draft("Hi")
        };
        let raw = Outgoing::new(&alex(), &draft).build().unwrap();
        assert!(raw.contains("Cc: Leo <leo@example.com>, sam@example.com\r\n"));
        assert!(raw.contains("Bcc: boss@example.com\r\n"));
    }

    #[test]
    fn encodes_non_ascii_subjects() {
        let raw = Outgoing::new(&alex(), &draft("Café ☕")).build().unwrap();
        assert!(raw.contains("Subject: =?UTF-8?B?Q2Fmw6kg4piV?=\r\n"));
    }

    #[test]
    fn blocks_header_injection() {
        let draft = Draft {
            cc: "leo@example.com\r\nX-Evil: 1".into(),
            ..draft("Hi\r\nBcc: evil@example.com")
        };
        let raw = Outgoing::new(&alex(), &draft).build().unwrap();
        assert!(!raw.contains("\r\nBcc:"));
        assert!(!raw.contains("\r\nX-Evil:"));
    }

    #[test]
    fn threads_onto_the_last_message() {
        let thread = thread(vec![message("m1", None), message("m2", Some("<m1@x>"))]);
        let (alex, draft) = (alex(), draft("Re: Plans"));
        let reply = Outgoing::new(&alex, &draft).in_thread(&thread);
        assert_eq!(reply.in_reply_to.as_deref(), Some("<m2@x>"));
        assert_eq!(reply.references.as_deref(), Some("<m1@x> <m2@x>"));
        assert!(reply.build().unwrap().contains("In-Reply-To: <m2@x>\r\n"));
    }

    #[test]
    fn threads_past_drafts() {
        let mut draft_reply = message("d1", Some("<m1@x>"));
        draft_reply.draft = true;
        let thread = thread(vec![message("m1", None), draft_reply]);
        let (alex, draft) = (alex(), draft("Re: Plans"));
        let reply = Outgoing::new(&alex, &draft).in_thread(&thread);
        assert_eq!(reply.in_reply_to.as_deref(), Some("<m1@x>"));
    }

    #[test]
    fn sends_html_alongside_plain_text() {
        let draft = Draft {
            html: "<h1>Hello</h1>".into(),
            ..draft("Hi")
        };
        let raw = Outgoing::new(&alex(), &draft).build().unwrap();
        let boundary = boundary(&raw, "alternative");
        let parts: Vec<&str> = raw.split(&format!("--{boundary}")).collect();
        assert_eq!(parts.len(), 4);
        assert!(parts[1].contains("Content-Type: text/plain; charset=UTF-8"));
        assert_eq!(decoded(parts[1].trim()), "Hello ✓".as_bytes());
        assert!(parts[2].contains("Content-Type: text/html; charset=UTF-8"));
        assert_eq!(decoded(parts[2].trim()), b"<h1>Hello</h1>");
        assert!(parts[3].starts_with("--"));
    }

    #[test]
    fn attaches_files() {
        let draft = Draft {
            html: "<p>See attached</p>".into(),
            attachments: vec![OutgoingAttachment {
                filename: "Résumé \"final\".pdf".into(),
                mime_type: "application/pdf\r\nX-Evil: 1".into(),
                size: 8,
                data: STANDARD.encode(b"%PDF-1.7"),
            }],
            ..draft("Hi")
        };
        let raw = Outgoing::new(&alex(), &draft).build().unwrap();
        let mixed = boundary(&raw, "mixed");
        let parts: Vec<&str> = raw.split(&format!("--{mixed}")).collect();
        assert_eq!(parts.len(), 4);
        assert!(parts[1].contains("multipart/alternative"));
        let file = parts[2].trim();
        assert!(file.contains("Content-Disposition: attachment; filename=\"=?UTF-8?B?"));
        assert!(!raw.contains("\r\nX-Evil:"));
        assert_eq!(decoded(file), b"%PDF-1.7");
    }

    #[test]
    fn embeds_images_the_html_refers_to() {
        let html = r#"<img src="cid:logo@acme.com">"#;
        assert!(references_image(html, "logo@acme.com"));
        assert!(!references_image(html, "other@acme.com"));
        assert_eq!(
            embed_image(html, "logo@acme.com", "image/png", b"Hello"),
            r#"<img src="data:image/png;base64,SGVsbG8=">"#
        );
    }

    #[test]
    fn rejects_attachments_that_are_not_base64() {
        let draft = Draft {
            attachments: vec![OutgoingAttachment {
                filename: "a.txt".into(),
                mime_type: "text/plain".into(),
                size: 0,
                data: "not base64!".into(),
            }],
            ..draft("Hi")
        };
        assert!(matches!(
            Outgoing::new(&alex(), &draft).build(),
            Err(Error::BadAttachment)
        ));
    }
}
