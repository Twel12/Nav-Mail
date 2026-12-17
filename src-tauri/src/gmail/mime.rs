use base64::{Engine, engine::general_purpose::STANDARD};

use crate::model::{Draft, Person, Thread};

pub struct Outgoing<'a> {
    pub from: &'a Person,
    pub to: String,
    pub subject: String,
    pub body: &'a str,
    pub in_reply_to: Option<String>,
    pub references: Option<String>,
}

impl<'a> Outgoing<'a> {
    pub fn new(from: &'a Person, draft: &'a Draft) -> Self {
        Self {
            from,
            to: draft.to.clone(),
            subject: draft.subject.clone(),
            body: &draft.body,
            in_reply_to: None,
            references: None,
        }
    }

    pub fn reply(from: &'a Person, thread: &Thread, body: &'a str) -> Self {
        let first = &thread.messages[0];
        let last = &thread.messages[thread.messages.len() - 1];
        let recipient = thread
            .messages
            .iter()
            .map(|m| &m.from)
            .find(|person| person.email != from.email)
            .unwrap_or(&first.to[0]);
        let references = [last.references.as_deref(), last.rfc_message_id.as_deref()]
            .into_iter()
            .flatten()
            .collect::<Vec<_>>()
            .join(" ");
        Self {
            from,
            to: format!("{} <{}>", recipient.name, recipient.email),
            subject: reply_subject(&thread.subject),
            body,
            in_reply_to: last.rfc_message_id.clone(),
            references: (!references.is_empty()).then_some(references),
        }
    }

    pub fn build(&self) -> String {
        build(self)
    }
}

fn build(message: &Outgoing) -> String {
    let mut headers = vec![
        format!(
            "From: {} <{}>",
            encode_word(message.from.name.as_str()),
            clean(&message.from.email)
        ),
        format!("To: {}", clean(&message.to)),
        format!("Subject: {}", encode_word(&message.subject)),
        "MIME-Version: 1.0".to_string(),
        "Content-Type: text/plain; charset=UTF-8".to_string(),
        "Content-Transfer-Encoding: base64".to_string(),
    ];
    if let Some(id) = &message.in_reply_to {
        headers.push(format!("In-Reply-To: {}", clean(id)));
    }
    if let Some(references) = &message.references {
        headers.push(format!("References: {}", clean(references)));
    }
    let body = STANDARD.encode(message.body.as_bytes());
    let lines: Vec<&str> = body
        .as_bytes()
        .chunks(76)
        .map(|chunk| std::str::from_utf8(chunk).expect("base64 is ascii"))
        .collect();
    format!("{}\r\n\r\n{}\r\n", headers.join("\r\n"), lines.join("\r\n"))
}

fn reply_subject(subject: &str) -> String {
    if subject.to_lowercase().starts_with("re:") {
        subject.to_string()
    } else {
        format!("Re: {subject}")
    }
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

    fn person(name: &str, email: &str) -> Person {
        Person {
            name: name.into(),
            email: email.into(),
        }
    }

    fn draft(subject: &str) -> Draft {
        Draft {
            to: "maya@example.com".into(),
            subject: subject.into(),
            body: "Hello ✓".into(),
        }
    }

    fn message(from: Person, to: Person, id: &str, references: Option<&str>) -> Message {
        Message {
            id: id.into(),
            from,
            to: vec![to],
            date: 0,
            snippet: String::new(),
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
        let alex = person("Alex Morgan", "alex@example.com");
        let draft = draft("Hi");
        let raw = Outgoing::new(&alex, &draft).build();
        assert!(raw.contains("From: Alex Morgan <alex@example.com>\r\n"));
        assert!(raw.contains("To: maya@example.com\r\n"));
        assert!(raw.contains("Subject: Hi\r\n"));
        let body = raw.split("\r\n\r\n").nth(1).unwrap().replace("\r\n", "");
        assert_eq!(STANDARD.decode(body).unwrap(), "Hello ✓".as_bytes());
    }

    #[test]
    fn encodes_non_ascii_subjects() {
        let alex = person("Alex Morgan", "alex@example.com");
        let draft = draft("Café ☕");
        let raw = Outgoing::new(&alex, &draft).build();
        assert!(raw.contains("Subject: =?UTF-8?B?Q2Fmw6kg4piV?=\r\n"));
    }

    #[test]
    fn blocks_header_injection() {
        let alex = person("Alex Morgan", "alex@example.com");
        let draft = draft("Hi\r\nBcc: evil@example.com");
        let raw = Outgoing::new(&alex, &draft).build();
        assert!(!raw.contains("\r\nBcc:"));
    }

    #[test]
    fn replies_to_the_other_person_with_threading_headers() {
        let alex = person("Alex Morgan", "alex@example.com");
        let maya = person("Maya Chen", "maya@example.com");
        let thread = thread(vec![
            message(maya.clone(), alex.clone(), "m1", None),
            message(alex.clone(), maya.clone(), "m2", Some("<m1@x>")),
        ]);
        let reply = Outgoing::reply(&alex, &thread, "Sounds good");
        assert_eq!(reply.to, "Maya Chen <maya@example.com>");
        assert_eq!(reply.subject, "Re: Plans");
        assert_eq!(reply.in_reply_to.as_deref(), Some("<m2@x>"));
        assert_eq!(reply.references.as_deref(), Some("<m1@x> <m2@x>"));
        let raw = reply.build();
        assert!(raw.contains("In-Reply-To: <m2@x>\r\n"));
    }

    #[test]
    fn replies_to_the_recipient_on_a_thread_you_started() {
        let alex = person("Alex Morgan", "alex@example.com");
        let maya = person("Maya Chen", "maya@example.com");
        let thread = thread(vec![message(alex.clone(), maya, "m1", None)]);
        assert_eq!(
            Outgoing::reply(&alex, &thread, "").to,
            "Maya Chen <maya@example.com>"
        );
    }

    #[test]
    fn prefixes_reply_subjects_once() {
        assert_eq!(reply_subject("Plans"), "Re: Plans");
        assert_eq!(reply_subject("RE: Plans"), "RE: Plans");
    }
}
