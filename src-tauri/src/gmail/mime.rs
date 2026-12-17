use base64::{Engine, engine::general_purpose::STANDARD};

use crate::model::{Draft, Person, Thread};

pub struct Outgoing<'a> {
    pub from: &'a Person,
    pub draft: &'a Draft,
    pub in_reply_to: Option<String>,
    pub references: Option<String>,
}

impl<'a> Outgoing<'a> {
    pub fn new(from: &'a Person, draft: &'a Draft) -> Self {
        Self {
            from,
            draft,
            in_reply_to: None,
            references: None,
        }
    }

    pub fn in_thread(self, thread: &Thread) -> Self {
        let last = &thread.messages[thread.messages.len() - 1];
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

    pub fn build(&self) -> String {
        build(self)
    }
}

fn build(message: &Outgoing) -> String {
    let draft = message.draft;
    let mut headers = vec![format!(
        "From: {} <{}>",
        encode_word(message.from.name.as_str()),
        clean(&message.from.email)
    )];
    for (name, value) in [("To", &draft.to), ("Cc", &draft.cc), ("Bcc", &draft.bcc)] {
        if !value.trim().is_empty() {
            headers.push(format!("{name}: {}", clean(value)));
        }
    }
    headers.extend([
        format!("Subject: {}", encode_word(&draft.subject)),
        "MIME-Version: 1.0".to_string(),
        "Content-Type: text/plain; charset=UTF-8".to_string(),
        "Content-Transfer-Encoding: base64".to_string(),
    ]);
    if let Some(id) = &message.in_reply_to {
        headers.push(format!("In-Reply-To: {}", clean(id)));
    }
    if let Some(references) = &message.references {
        headers.push(format!("References: {}", clean(references)));
    }
    let body = STANDARD.encode(draft.body.as_bytes());
    let lines: Vec<&str> = body
        .as_bytes()
        .chunks(76)
        .map(|chunk| std::str::from_utf8(chunk).expect("base64 is ascii"))
        .collect();
    format!("{}\r\n\r\n{}\r\n", headers.join("\r\n"), lines.join("\r\n"))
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
            body: None,
            rfc_message_id: Some(format!("<{id}@x>")),
            references: references.map(str::to_string),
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
        let raw = Outgoing::new(&alex(), &draft("Hi")).build();
        assert!(raw.contains("From: Alex Morgan <alex@example.com>\r\n"));
        assert!(raw.contains("To: maya@example.com\r\n"));
        assert!(raw.contains("Subject: Hi\r\n"));
        assert!(!raw.contains("Cc:") && !raw.contains("Bcc:"));
        let body = raw.split("\r\n\r\n").nth(1).unwrap().replace("\r\n", "");
        assert_eq!(STANDARD.decode(body).unwrap(), "Hello ✓".as_bytes());
    }

    #[test]
    fn adds_cc_and_bcc() {
        let draft = Draft {
            cc: "Leo <leo@example.com>, sam@example.com".into(),
            bcc: "boss@example.com".into(),
            ..draft("Hi")
        };
        let raw = Outgoing::new(&alex(), &draft).build();
        assert!(raw.contains("Cc: Leo <leo@example.com>, sam@example.com\r\n"));
        assert!(raw.contains("Bcc: boss@example.com\r\n"));
    }

    #[test]
    fn encodes_non_ascii_subjects() {
        let raw = Outgoing::new(&alex(), &draft("Café ☕")).build();
        assert!(raw.contains("Subject: =?UTF-8?B?Q2Fmw6kg4piV?=\r\n"));
    }

    #[test]
    fn blocks_header_injection() {
        let draft = Draft {
            cc: "leo@example.com\r\nX-Evil: 1".into(),
            ..draft("Hi\r\nBcc: evil@example.com")
        };
        let raw = Outgoing::new(&alex(), &draft).build();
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
        assert!(reply.build().contains("In-Reply-To: <m2@x>\r\n"));
    }
}
