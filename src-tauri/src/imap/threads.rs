use super::folders::Role;
use crate::model::{Folder, Message, Thread};

pub struct Copy {
    pub message_id: String,
    pub mailbox: String,
    pub role: Option<Role>,
    pub seen: bool,
    pub flagged: bool,
}

pub fn assemble(
    id: &str,
    subject: &str,
    messages: Vec<Message>,
    copies: &[Copy],
) -> Option<Thread> {
    let mut kept: Vec<Message> = Vec::new();
    for mut message in messages {
        let placed: Vec<&Copy> = copies
            .iter()
            .filter(|copy| copy.message_id == message.id)
            .collect();
        if placed.is_empty() || kept.iter().any(|m| m.id == message.id) {
            continue;
        }
        message.draft = placed.iter().all(|copy| copy.role == Some(Role::Drafts));
        kept.push(message);
    }
    if kept.is_empty() {
        return None;
    }
    kept.sort_by_key(|message| message.date);
    let has = |role| copies.iter().any(|copy| copy.role == Some(role));
    let folder = if has(Role::Inbox) {
        Folder::Inbox
    } else if copies
        .iter()
        .any(|copy| !matches!(copy.role, Some(Role::Junk | Role::Trash)))
    {
        Folder::Archive
    } else if has(Role::Junk) {
        Folder::Spam
    } else {
        Folder::Trash
    };
    let mut labels: Vec<String> = [(Role::Sent, "SENT"), (Role::Drafts, "DRAFT")]
        .into_iter()
        .filter(|(role, _)| has(*role))
        .map(|(_, label)| label.to_string())
        .collect();
    for copy in copies.iter().filter(|copy| copy.role.is_none()) {
        if !labels.contains(&copy.mailbox) {
            labels.push(copy.mailbox.clone());
        }
    }
    Some(Thread {
        id: id.to_string(),
        subject: subject.to_string(),
        messages: kept,
        labels,
        folder,
        unread: copies
            .iter()
            .any(|copy| !copy.seen && !matches!(copy.role, Some(Role::Sent | Role::Drafts))),
        starred: copies.iter().any(|copy| copy.flagged),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::Person;

    fn message(id: &str, date: i64) -> Message {
        Message {
            id: id.into(),
            from: Person {
                name: "Maya".into(),
                email: "maya@example.com".into(),
            },
            to: vec![],
            cc: vec![],
            bcc: vec![],
            reply_to: vec![],
            date,
            snippet: String::new(),
            has_attachments: false,
            draft: false,
            body: None,
            rfc_message_id: None,
            references: None,
            unsubscribe: None,
        }
    }

    fn copy(message_id: &str, role: Role, seen: bool) -> Copy {
        Copy {
            message_id: message_id.into(),
            mailbox: role.default_name().into(),
            role: Some(role),
            seen,
            flagged: false,
        }
    }

    #[test]
    fn orders_messages_and_reads_state_from_their_copies() {
        let thread = assemble(
            "t",
            "Plans",
            vec![message("b", 2), message("a", 1), message("a", 1)],
            &[
                copy("a", Role::Inbox, false),
                copy("b", Role::Sent, false),
                copy("b", Role::Inbox, true),
            ],
        )
        .unwrap();
        assert_eq!(
            thread
                .messages
                .iter()
                .map(|m| m.id.as_str())
                .collect::<Vec<_>>(),
            ["a", "b"]
        );
        assert_eq!(thread.folder, Folder::Inbox);
        assert!(thread.unread);
        assert_eq!(thread.labels, ["SENT"]);
    }

    #[test]
    fn files_threads_by_where_their_copies_live() {
        let folder = |copies: &[Copy]| {
            assemble("t", "s", vec![message("a", 1)], copies)
                .unwrap()
                .folder
        };
        assert_eq!(folder(&[copy("a", Role::Archive, true)]), Folder::Archive);
        assert_eq!(folder(&[copy("a", Role::Sent, true)]), Folder::Archive);
        assert_eq!(folder(&[copy("a", Role::Junk, true)]), Folder::Spam);
        assert_eq!(
            folder(&[copy("a", Role::Trash, true), copy("a", Role::Junk, true)]),
            Folder::Spam
        );
        assert_eq!(folder(&[copy("a", Role::Trash, true)]), Folder::Trash);
    }

    #[test]
    fn marks_drafts_and_ignores_unread_sent_mail() {
        let thread = assemble(
            "t",
            "s",
            vec![message("a", 1), message("d", 2)],
            &[copy("a", Role::Sent, false), copy("d", Role::Drafts, false)],
        )
        .unwrap();
        assert!(!thread.unread);
        assert!(thread.messages[1].draft);
        assert!(!thread.messages[0].draft);
        assert_eq!(thread.labels, ["SENT", "DRAFT"]);
    }

    #[test]
    fn labels_threads_with_the_custom_folders_they_sit_in() {
        let filed = Copy {
            message_id: "a".into(),
            mailbox: "Receipts".into(),
            role: None,
            seen: true,
            flagged: false,
        };
        let thread = assemble(
            "t",
            "s",
            vec![message("a", 1), message("b", 2)],
            &[filed, copy("b", Role::Inbox, true)],
        )
        .unwrap();
        assert_eq!(thread.folder, Folder::Inbox);
        assert_eq!(thread.labels, ["Receipts"]);
    }

    #[test]
    fn drops_messages_without_copies() {
        assert!(assemble("t", "s", vec![message("a", 1)], &[]).is_none());
    }
}
