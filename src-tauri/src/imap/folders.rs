use std::collections::HashMap;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum Role {
    Inbox,
    Archive,
    Sent,
    Drafts,
    Junk,
    Trash,
}

pub const SYNCED: [Role; 6] = [
    Role::Inbox,
    Role::Sent,
    Role::Drafts,
    Role::Archive,
    Role::Junk,
    Role::Trash,
];

impl Role {
    pub fn as_str(self) -> &'static str {
        match self {
            Role::Inbox => "inbox",
            Role::Archive => "archive",
            Role::Sent => "sent",
            Role::Drafts => "drafts",
            Role::Junk => "junk",
            Role::Trash => "trash",
        }
    }

    pub fn parse(value: &str) -> Option<Role> {
        SYNCED.into_iter().find(|role| role.as_str() == value)
    }

    pub fn default_name(self) -> &'static str {
        match self {
            Role::Inbox => "INBOX",
            Role::Archive => "Archive",
            Role::Sent => "Sent",
            Role::Drafts => "Drafts",
            Role::Junk => "Junk",
            Role::Trash => "Trash",
        }
    }

    fn from_name(name: &str) -> Option<Role> {
        match name.to_lowercase().as_str() {
            "inbox" => Some(Role::Inbox),
            "archive" | "archives" => Some(Role::Archive),
            "sent" | "sent messages" | "sent items" | "sent mail" => Some(Role::Sent),
            "drafts" | "draft" => Some(Role::Drafts),
            "junk" | "spam" | "junk e-mail" | "junk email" | "bulk mail" => Some(Role::Junk),
            "trash" | "deleted messages" | "deleted items" | "bin" => Some(Role::Trash),
            _ => None,
        }
    }
}

pub struct Listed {
    pub name: String,
    pub delimiter: Option<String>,
    pub special_use: Option<Role>,
    pub selectable: bool,
}

pub fn detect(listed: &[Listed]) -> HashMap<Role, String> {
    let mut found = HashMap::new();
    for entry in listed.iter().filter(|entry| entry.selectable) {
        if let Some(role) = entry.special_use {
            found.insert(role, entry.name.clone());
        }
    }
    for entry in listed.iter().filter(|entry| entry.selectable) {
        let leaf = match &entry.delimiter {
            Some(delimiter) => entry.name.rsplit(delimiter.as_str()).next().unwrap_or(""),
            None => &entry.name,
        };
        if let Some(role) = Role::from_name(leaf) {
            found.entry(role).or_insert_with(|| entry.name.clone());
        }
    }
    found
}

#[cfg(test)]
mod tests {
    use super::*;

    fn listed(name: &str, special_use: Option<Role>) -> Listed {
        Listed {
            name: name.into(),
            delimiter: Some("/".into()),
            special_use,
            selectable: true,
        }
    }

    #[test]
    fn prefers_special_use_over_names() {
        let found = detect(&[
            listed("INBOX", None),
            listed("Sent", None),
            listed("Sent Messages", Some(Role::Sent)),
            listed("Deleted Messages", None),
        ]);
        assert_eq!(found[&Role::Inbox], "INBOX");
        assert_eq!(found[&Role::Sent], "Sent Messages");
        assert_eq!(found[&Role::Trash], "Deleted Messages");
        assert!(!found.contains_key(&Role::Archive));
    }

    #[test]
    fn matches_nested_names_and_skips_unselectable_ones() {
        let mut parent = listed("[Mail]", None);
        parent.selectable = false;
        let found = detect(&[
            parent,
            listed("INBOX.Junk", None),
            Listed {
                delimiter: Some(".".into()),
                ..listed("INBOX.Junk", None)
            },
        ]);
        assert_eq!(found[&Role::Junk], "INBOX.Junk");
    }

    #[test]
    fn round_trips_roles() {
        for role in SYNCED {
            assert_eq!(Role::parse(role.as_str()), Some(role));
        }
    }
}
