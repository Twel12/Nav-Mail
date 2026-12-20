use base64::{
    Engine,
    alphabet::URL_SAFE,
    engine::{DecodePaddingMode, GeneralPurpose, GeneralPurposeConfig},
};

use super::{
    address::{parse_address, parse_address_list},
    api::{ApiMessage, ApiThread, Part},
    labels::{DRAFT, INBOX, SPAM, STARRED, TRASH, UNREAD},
};
use crate::{
    model::{Attachment, Body, Folder, Message, SavedDraft, Thread, Unsubscribe},
    sender_check,
};

pub(super) const BASE64_URL: GeneralPurpose = GeneralPurpose::new(
    &URL_SAFE,
    GeneralPurposeConfig::new().with_decode_padding_mode(DecodePaddingMode::Indifferent),
);

pub fn to_thread(api: ApiThread, with_bodies: bool) -> Thread {
    let mut labels: Vec<String> = api
        .messages
        .iter()
        .flat_map(|m| m.label_ids.iter().cloned())
        .collect();
    labels.sort();
    labels.dedup();
    let has = |label: &str| labels.iter().any(|l| l == label);

    let folder = if has(TRASH) {
        Folder::Trash
    } else if has(SPAM) {
        Folder::Spam
    } else if has(INBOX) {
        Folder::Inbox
    } else {
        Folder::Archive
    };
    let unread = has(UNREAD);
    let starred = has(STARRED);
    let subject = api
        .messages
        .first()
        .and_then(|m| header(&m.payload, "Subject"))
        .filter(|s| !s.trim().is_empty())
        .unwrap_or("(no subject)")
        .to_string();
    labels.retain(|l| ![INBOX, SPAM, TRASH, UNREAD, STARRED].contains(&l.as_str()));

    Thread {
        id: api.id,
        subject,
        messages: api
            .messages
            .into_iter()
            .map(|m| to_message(m, with_bodies))
            .collect(),
        labels,
        folder,
        unread,
        starred,
    }
}

fn to_message(api: ApiMessage, with_bodies: bool) -> Message {
    let payload = &api.payload;
    let body = with_bodies.then(|| extract_body(payload));
    let has_attachments = match &body {
        Some(body) => !body.attachments.is_empty(),
        None => payload.mime_type == "multipart/mixed",
    };
    Message {
        from: parse_address(header(payload, "From").unwrap_or_default()),
        to: parse_address_list(header(payload, "To").unwrap_or_default()),
        cc: parse_address_list(header(payload, "Cc").unwrap_or_default()),
        bcc: parse_address_list(header(payload, "Bcc").unwrap_or_default()),
        reply_to: parse_address_list(header(payload, "Reply-To").unwrap_or_default()),
        date: api.internal_date.parse().unwrap_or_default(),
        snippet: clean_snippet(&decode_entities(&api.snippet)),
        has_attachments,
        draft: api.label_ids.iter().any(|l| l == DRAFT),
        body,
        rfc_message_id: header(payload, "Message-ID").map(str::to_string),
        references: header(payload, "References").map(str::to_string),
        unsubscribe: header(payload, "List-Unsubscribe")
            .and_then(|list| Unsubscribe::parse(list, header(payload, "List-Unsubscribe-Post"))),
        id: api.id,
    }
}

pub fn to_saved_draft(id: String, api: &ApiMessage) -> (SavedDraft, Vec<Attachment>) {
    let payload = &api.payload;
    let body = extract_body(payload);
    let list = |name| parse_address_list(header(payload, name).unwrap_or_default());
    let draft = SavedDraft {
        id,
        to: list("To"),
        cc: list("Cc"),
        bcc: list("Bcc"),
        subject: header(payload, "Subject").unwrap_or_default().to_string(),
        text: body.text.unwrap_or_default(),
        attachments: Vec::new(),
    };
    (draft, body.attachments)
}

pub struct InlineImage {
    pub message_id: String,
    pub content_id: String,
    pub attachment: Attachment,
}

pub fn inline_images(api: &ApiThread) -> Vec<InlineImage> {
    let mut found = Vec::new();
    for message in &api.messages {
        collect_inline(&message.id, &message.payload, &mut found);
    }
    found
}

fn collect_inline(message_id: &str, part: &Part, found: &mut Vec<InlineImage>) {
    if let Some(content_id) = header(part, "Content-ID")
        && let Some(body) = &part.body
        && let Some(id) = &body.attachment_id
    {
        found.push(InlineImage {
            message_id: message_id.to_string(),
            content_id: content_id.trim().trim_matches(['<', '>']).to_string(),
            attachment: Attachment {
                id: id.clone(),
                filename: part.filename.clone(),
                mime_type: part.mime_type.clone(),
                size: body.size,
            },
        });
    }
    for child in &part.parts {
        collect_inline(message_id, child, found);
    }
}

fn header<'a>(part: &'a Part, name: &str) -> Option<&'a str> {
    part.headers
        .iter()
        .find(|h| h.name.eq_ignore_ascii_case(name))
        .map(|h| h.value.as_str())
}

fn extract_body(part: &Part) -> Body {
    let mut body = Body {
        text: None,
        html: None,
        attachments: Vec::new(),
        calendar: None,
        unverified: header(part, "Authentication-Results").is_some_and(sender_check::fails),
    };
    collect_parts(part, &mut body);
    body
}

fn collect_parts(part: &Part, body: &mut Body) {
    if !part.filename.is_empty() {
        if let Some(part_body) = &part.body
            && let Some(id) = &part_body.attachment_id
        {
            body.attachments.push(Attachment {
                id: id.clone(),
                filename: part.filename.clone(),
                mime_type: part.mime_type.clone(),
                size: part_body.size,
            });
        }
        return;
    }
    let slot = match part.mime_type.as_str() {
        "text/plain" => Some(&mut body.text),
        "text/html" => Some(&mut body.html),
        "text/calendar" => Some(&mut body.calendar),
        _ => None,
    };
    if let Some(slot) = slot.filter(|slot| slot.is_none()) {
        *slot = part
            .body
            .as_ref()
            .and_then(|b| b.data.as_deref())
            .and_then(|data| BASE64_URL.decode(data).ok())
            .map(|bytes| String::from_utf8_lossy(&bytes).into_owned());
    }
    for child in &part.parts {
        collect_parts(child, body);
    }
}

fn is_invisible(c: char) -> bool {
    matches!(
        c,
        '\u{00AD}'
            | '\u{034F}'
            | '\u{200B}'
            | '\u{200C}'
            | '\u{200E}'
            | '\u{200F}'
            | '\u{2060}'
            | '\u{FEFF}'
    )
}

fn clean_snippet(text: &str) -> String {
    let chars: Vec<char> = text.chars().filter(|&c| !is_invisible(c)).collect();
    let mut out = String::with_capacity(text.len());
    for (i, &c) in chars.iter().enumerate() {
        if c == '\u{200D}' {
            let joins_emoji = i > 0
                && chars.get(i + 1).is_some_and(|next| !next.is_whitespace())
                && !chars[i - 1].is_whitespace();
            if joins_emoji {
                out.push(c);
            }
        } else if !c.is_whitespace() {
            out.push(c);
        } else if !out.is_empty() && !out.ends_with(' ') {
            out.push(' ');
        }
    }
    out.trim_end().to_string()
}

fn decode_entities(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(start) = rest.find('&') {
        out.push_str(&rest[..start]);
        rest = &rest[start..];
        let decoded = rest.find(';').and_then(|end| {
            let entity = &rest[1..end];
            let char = match entity {
                "amp" => Some('&'),
                "lt" => Some('<'),
                "gt" => Some('>'),
                "quot" => Some('"'),
                "apos" => Some('\''),
                "nbsp" => Some(' '),
                _ => entity
                    .strip_prefix("#x")
                    .and_then(|hex| u32::from_str_radix(hex, 16).ok())
                    .or_else(|| entity.strip_prefix('#').and_then(|n| n.parse().ok()))
                    .and_then(char::from_u32),
            }?;
            Some((char, end + 1))
        });
        match decoded {
            Some((char, length)) => {
                out.push(char);
                rest = &rest[length..];
            }
            None => {
                out.push('&');
                rest = &rest[1..];
            }
        }
    }
    out.push_str(rest);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn thread_json(messages: &str) -> ApiThread {
        serde_json::from_str(&format!(r#"{{"id":"t1","messages":[{messages}]}}"#)).unwrap()
    }

    const MESSAGE: &str = r#"{
        "id": "m1",
        "labelIds": ["INBOX", "UNREAD", "CATEGORY_UPDATES", "Label_7"],
        "snippet": "Hi Alex, it&#39;s ready &amp; waiting",
        "internalDate": "1765980000000",
        "payload": {
            "mimeType": "multipart/alternative",
            "headers": [
                {"name": "Subject", "value": "Invoice ready"},
                {"name": "From", "value": "Acme Billing <billing@acme.com>"},
                {"name": "To", "value": "Alex <alex@example.com>"},
                {"name": "Cc", "value": "Maya <maya@example.com>, leo@example.com"},
                {"name": "Reply-To", "value": "support@acme.com"},
                {"name": "Message-Id", "value": "<abc@acme.com>"}
            ],
            "parts": [
                {"mimeType": "text/plain", "body": {"data": "SGVsbG8gd29ybGQ"}},
                {"mimeType": "text/html", "body": {"data": "PGI-SGk8L2I-"}},
                {"mimeType": "text/plain", "filename": "notes.txt", "body": {"data": "eA"}},
                {"mimeType": "application/pdf", "filename": "invoice.pdf", "body": {"attachmentId": "att1", "size": 48210}}
            ]
        }
    }"#;

    #[test]
    fn converts_headers_and_flags() {
        let thread = to_thread(thread_json(MESSAGE), false);
        assert_eq!(thread.subject, "Invoice ready");
        assert_eq!(thread.folder, Folder::Inbox);
        assert!(thread.unread && !thread.starred);
        assert_eq!(thread.labels, ["CATEGORY_UPDATES", "Label_7"]);
        let message = &thread.messages[0];
        assert_eq!(message.from.name, "Acme Billing");
        assert_eq!(message.to[0].email, "alex@example.com");
        let cc: Vec<_> = message.cc.iter().map(|p| p.email.as_str()).collect();
        assert_eq!(cc, ["maya@example.com", "leo@example.com"]);
        assert!(message.bcc.is_empty());
        assert_eq!(message.reply_to[0].email, "support@acme.com");
        assert_eq!(message.date, 1_765_980_000_000);
        assert_eq!(message.snippet, "Hi Alex, it's ready & waiting");
        assert_eq!(message.rfc_message_id.as_deref(), Some("<abc@acme.com>"));
        assert!(message.body.is_none());
        assert!(!message.has_attachments);
    }

    #[test]
    fn flags_mail_that_fails_the_sender_check() {
        let json = MESSAGE.replace(
            r#"{"name": "Subject", "value": "Invoice ready"},"#,
            r#"{"name": "Authentication-Results", "value": "mx.google.com; dmarc=fail header.from=acme.com"},
                {"name": "Authentication-Results", "value": "mx.google.com; dmarc=pass header.from=acme.com"},
                {"name": "Subject", "value": "Invoice ready"},"#,
        );
        let thread = to_thread(thread_json(&json), true);
        assert!(thread.messages[0].body.as_ref().unwrap().unverified);
        let thread = to_thread(thread_json(MESSAGE), true);
        assert!(!thread.messages[0].body.as_ref().unwrap().unverified);
    }

    #[test]
    fn keeps_the_calendar_invite() {
        let json = MESSAGE.replace(
            r#"{"mimeType": "text/html", "body": {"data": "PGI-SGk8L2I-"}},"#,
            r#"{"mimeType": "text/html", "body": {"data": "PGI-SGk8L2I-"}},
                {"mimeType": "text/calendar", "body": {"data": "QkVHSU46VkNBTEVOREFSDQpNRVRIT0Q6UkVRVUVTVA0KRU5EOlZDQUxFTkRBUg"}},"#,
        );
        let thread = to_thread(thread_json(&json), true);
        let body = thread.messages[0].body.as_ref().unwrap();
        assert!(body.calendar.as_deref().unwrap().contains("METHOD:REQUEST"));
    }

    #[test]
    fn guesses_attachments_from_a_mixed_message() {
        let json = MESSAGE.replace("multipart/alternative", "multipart/mixed");
        assert!(to_thread(thread_json(&json), false).messages[0].has_attachments);
    }

    #[test]
    fn keeps_attachments_out_of_the_text_and_html() {
        let thread = to_thread(thread_json(MESSAGE), true);
        assert!(thread.messages[0].has_attachments);
        let body = thread.messages[0].body.as_ref().unwrap();
        assert_eq!(body.text.as_deref(), Some("Hello world"));
        assert_eq!(body.html.as_deref(), Some("<b>Hi</b>"));
        assert_eq!(
            body.attachments,
            [Attachment {
                id: "att1".into(),
                filename: "invoice.pdf".into(),
                mime_type: "application/pdf".into(),
                size: 48210,
            }]
        );
    }

    #[test]
    fn finds_images_the_html_shows_inline() {
        let json = MESSAGE.replace(
            r#"{"mimeType": "text/plain", "filename": "notes.txt""#,
            r#"{"mimeType": "image/png", "filename": "logo.png", "headers": [{"name": "Content-ID", "value": " <logo@acme.com>"}], "body": {"attachmentId": "img1", "size": 512}},
                {"mimeType": "text/plain", "filename": "notes.txt""#,
        );
        let images = inline_images(&thread_json(&json));
        let [image] = images.as_slice() else {
            panic!("expected one inline image");
        };
        assert_eq!(image.message_id, "m1");
        assert_eq!(image.content_id, "logo@acme.com");
        assert_eq!(image.attachment.id, "img1");
        assert_eq!(image.attachment.mime_type, "image/png");
    }

    #[test]
    fn marks_drafts() {
        let json = MESSAGE.replace("\"INBOX\", ", "\"DRAFT\", ");
        let thread = to_thread(thread_json(&json), false);
        assert!(thread.messages[0].draft);
        assert!(thread.labels.iter().any(|l| l == DRAFT));
        assert!(!to_thread(thread_json(MESSAGE), false).messages[0].draft);
    }

    #[test]
    fn reads_a_saved_draft() {
        let thread: ApiThread = thread_json(MESSAGE);
        let (draft, attachments) = to_saved_draft("r1".into(), &thread.messages[0]);
        assert_eq!(draft.id, "r1");
        assert_eq!(draft.subject, "Invoice ready");
        assert_eq!(draft.to[0].email, "alex@example.com");
        assert_eq!(draft.cc.len(), 2);
        assert!(draft.bcc.is_empty());
        assert_eq!(draft.text, "Hello world");
        assert_eq!(attachments[0].id, "att1");
    }

    #[test]
    fn puts_trash_before_inbox() {
        let json = MESSAGE.replace("\"INBOX\"", "\"INBOX\", \"TRASH\"");
        assert_eq!(to_thread(thread_json(&json), false).folder, Folder::Trash);
    }

    #[test]
    fn files_spam_before_inbox() {
        let json = MESSAGE.replace("\"INBOX\"", "\"INBOX\", \"SPAM\"");
        let thread = to_thread(thread_json(&json), false);
        assert_eq!(thread.folder, Folder::Spam);
        assert!(!thread.labels.iter().any(|l| l == SPAM));
    }

    #[test]
    fn archives_threads_without_inbox() {
        let json = MESSAGE.replace("\"INBOX\", ", "");
        assert_eq!(to_thread(thread_json(&json), false).folder, Folder::Archive);
    }

    #[test]
    fn falls_back_to_no_subject() {
        let json = MESSAGE.replace("Invoice ready", " ");
        assert_eq!(to_thread(thread_json(&json), false).subject, "(no subject)");
    }

    #[test]
    fn strips_invisible_preheader_padding_from_snippets() {
        let padded = "Dear Customer, \u{034F} \u{200C} \u{034F} \u{200C}\u{00A0}\u{200D} \u{FEFF}\u{200B}Rs.140 debited";
        assert_eq!(clean_snippet(padded), "Dear Customer, Rs.140 debited");
    }

    #[test]
    fn keeps_joined_emoji_in_snippets() {
        let family = "Family \u{1F468}\u{200D}\u{1F469}\u{200D}\u{1F467} trip";
        assert_eq!(clean_snippet(family), family);
    }

    #[test]
    fn decodes_entities_and_keeps_stray_ampersands() {
        assert_eq!(
            decode_entities("a &lt;b&gt; &#x1F600; & c &bogus;"),
            "a <b> 😀 & c &bogus;"
        );
    }
}
