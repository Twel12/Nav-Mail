use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Person {
    pub name: String,
    pub email: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Label {
    pub id: String,
    pub name: String,
    pub color: String,
}

const LABEL_COLORS: [&str; 8] = [
    "blue", "green", "orange", "purple", "pink", "yellow", "red", "brown",
];

impl Label {
    pub fn color_for(id: &str) -> &'static str {
        let hash = id.bytes().fold(0usize, |hash, byte| {
            hash.wrapping_mul(31).wrapping_add(byte as usize)
        });
        LABEL_COLORS[hash % LABEL_COLORS.len()]
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Folder {
    Inbox,
    Archive,
    Spam,
    Trash,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Body {
    pub text: Option<String>,
    pub html: Option<String>,
    pub attachments: Vec<Attachment>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub calendar: Option<String>,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub unverified: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Attachment {
    pub id: String,
    pub filename: String,
    pub mime_type: String,
    pub size: u64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Message {
    pub id: String,
    pub from: Person,
    pub to: Vec<Person>,
    pub cc: Vec<Person>,
    pub bcc: Vec<Person>,
    pub reply_to: Vec<Person>,
    pub date: i64,
    pub snippet: String,
    #[serde(default)]
    pub has_attachments: bool,
    #[serde(default)]
    pub draft: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub body: Option<Body>,
    pub rfc_message_id: Option<String>,
    pub references: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub unsubscribe: Option<Unsubscribe>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Unsubscribe {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub url: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub mailto: Option<String>,
    pub one_click: bool,
}

impl Unsubscribe {
    pub fn parse(list: &str, post: Option<&str>) -> Option<Self> {
        let targets = list
            .split('<')
            .skip(1)
            .filter_map(|part| part.split_once('>'))
            .map(|(target, _)| target.trim());
        let (mut url, mut mailto) = (None, None);
        for target in targets {
            let lower = target.to_ascii_lowercase();
            if lower.starts_with("https://") {
                url.get_or_insert_with(|| target.to_string());
            } else if lower.starts_with("mailto:") {
                mailto.get_or_insert_with(|| target.to_string());
            }
        }
        let one_click = url.is_some()
            && post.is_some_and(|post| {
                post.trim()
                    .eq_ignore_ascii_case("List-Unsubscribe=One-Click")
            });
        (url.is_some() || mailto.is_some()).then_some(Self {
            url,
            mailto,
            one_click,
        })
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Thread {
    pub id: String,
    pub subject: String,
    pub messages: Vec<Message>,
    pub labels: Vec<String>,
    pub folder: Folder,
    pub unread: bool,
    pub starred: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Scheduled {
    pub id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub thread_id: Option<String>,
    pub draft: Draft,
    pub send_at: i64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub remind_at: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub unless_after: Option<i64>,
    pub held: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Reminder {
    pub thread_id: String,
    pub at: i64,
    pub last_received: i64,
    pub due: bool,
}

#[derive(Debug, PartialEq, Serialize)]
pub struct Signature {
    pub text: String,
    pub html: String,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Snooze {
    pub thread_id: String,
    pub until: i64,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct ThreadChange {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub folder: Option<Folder>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub unread: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub starred: Option<bool>,
}

impl ThreadChange {
    pub fn mark(unread: bool) -> Self {
        Self {
            unread: Some(unread),
            ..Default::default()
        }
    }

    pub fn beyond(&self, thread: &Thread) -> Self {
        Self {
            folder: self.folder.filter(|folder| *folder != thread.folder),
            unread: self.unread.filter(|unread| *unread != thread.unread),
            starred: self.starred.filter(|starred| *starred != thread.starred),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Draft {
    pub to: String,
    pub cc: String,
    pub bcc: String,
    pub subject: String,
    pub body: String,
    #[serde(default)]
    pub html: String,
    #[serde(default)]
    pub attachments: Vec<OutgoingAttachment>,
    #[serde(default)]
    pub calendar: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OutgoingAttachment {
    pub filename: String,
    pub mime_type: String,
    #[serde(default)]
    pub size: u64,
    pub data: String,
}

#[derive(Debug, Serialize)]
pub struct SavedDraft {
    pub id: String,
    pub to: Vec<Person>,
    pub cc: Vec<Person>,
    pub bcc: Vec<Person>,
    pub subject: String,
    pub text: String,
    pub attachments: Vec<OutgoingAttachment>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Account {
    pub id: String,
    pub name: String,
    pub email: String,
    #[serde(default)]
    pub kind: AccountKind,
    #[serde(default)]
    pub label: String,
    #[serde(default = "notify_by_default")]
    pub notify: bool,
}

fn notify_by_default() -> bool {
    true
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountDetails {
    pub conversations: i64,
    pub scheduled: i64,
    pub queued: i64,
    pub checked_at: Option<i64>,
    pub size: u64,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum AccountKind {
    #[default]
    Gmail,
    Imap(Servers),
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Servers {
    pub imap_host: String,
    pub imap_port: u16,
    pub smtp_host: String,
    pub smtp_port: u16,
    pub username: String,
}

impl Account {
    pub fn new(id: String, name: String, email: String, kind: AccountKind) -> Self {
        Self {
            id,
            name,
            email,
            kind,
            label: String::new(),
            notify: true,
        }
    }

    pub fn person(&self) -> Person {
        Person {
            name: self.name.clone(),
            email: self.email.clone(),
        }
    }
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Session {
    pub configured: bool,
    pub accounts: Vec<Account>,
    pub signed_out: Vec<Account>,
    pub waiting: Vec<Account>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Category {
    Personal,
    Updates,
    Promotions,
    Social,
    Forums,
}

impl Category {
    pub const ALL: [Category; 5] = [
        Self::Personal,
        Self::Updates,
        Self::Promotions,
        Self::Social,
        Self::Forums,
    ];

    pub fn label(self) -> &'static str {
        match self {
            Self::Personal => "CATEGORY_PERSONAL",
            Self::Updates => "CATEGORY_UPDATES",
            Self::Promotions => "CATEGORY_PROMOTIONS",
            Self::Social => "CATEGORY_SOCIAL",
            Self::Forums => "CATEGORY_FORUMS",
        }
    }

    pub fn from_label(label: &str) -> Option<Self> {
        Self::ALL
            .into_iter()
            .find(|category| category.label() == label)
    }
}

impl Thread {
    pub fn categorize(&mut self, category: Category) {
        self.labels
            .retain(|label| Category::from_label(label).is_none());
        self.labels.push(category.label().to_string());
    }

    pub fn last_date(&self) -> i64 {
        self.messages.last().map_or(0, |m| m.date)
    }

    pub fn has_bodies(&self) -> bool {
        self.messages.iter().all(|m| m.body.is_some())
    }

    pub fn apply(&mut self, change: &ThreadChange) {
        if let Some(folder) = change.folder {
            self.folder = folder;
        }
        if let Some(unread) = change.unread {
            self.unread = unread;
        }
        if let Some(starred) = change.starred {
            self.starred = starred;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn leaves_out_changes_the_thread_already_has() {
        let thread = Thread {
            id: "t".into(),
            subject: "Sale".into(),
            messages: vec![],
            labels: vec![],
            folder: Folder::Inbox,
            unread: true,
            starred: false,
        };
        let change = ThreadChange {
            folder: Some(Folder::Inbox),
            unread: Some(false),
            starred: Some(false),
        };
        assert_eq!(
            change.beyond(&thread),
            ThreadChange {
                unread: Some(false),
                ..Default::default()
            }
        );
    }

    #[test]
    fn swaps_the_category_and_keeps_other_labels() {
        let mut thread = Thread {
            id: "t".into(),
            subject: "Sale".into(),
            messages: vec![],
            labels: vec!["CATEGORY_UPDATES".into(), "Label_7".into()],
            folder: Folder::Inbox,
            unread: true,
            starred: false,
        };
        thread.categorize(Category::Promotions);
        assert_eq!(thread.labels, ["Label_7", "CATEGORY_PROMOTIONS"]);
        assert_eq!(
            Category::from_label("CATEGORY_SOCIAL"),
            Some(Category::Social)
        );
        assert_eq!(Category::from_label("Label_7"), None);
    }

    #[test]
    fn reads_unsubscribe_targets_from_the_header() {
        let both = Unsubscribe::parse(
            "<mailto:leave@news.example.com?subject=stop>,\r\n <https://news.example.com/u/42>",
            Some("List-Unsubscribe=One-Click"),
        )
        .unwrap();
        assert_eq!(both.url.as_deref(), Some("https://news.example.com/u/42"));
        assert_eq!(
            both.mailto.as_deref(),
            Some("mailto:leave@news.example.com?subject=stop")
        );
        assert!(both.one_click);

        let page = Unsubscribe::parse("<https://news.example.com/u/42>", None).unwrap();
        assert!(!page.one_click);
        assert_eq!(
            Unsubscribe::parse("<http://news.example.com/u>", None),
            None
        );
        assert_eq!(Unsubscribe::parse("not a link", None), None);
    }
}
