use super::api::ApiLabel;
use crate::model::{Folder, Label, ThreadChange};

pub const INBOX: &str = "INBOX";
pub const UNREAD: &str = "UNREAD";
pub const STARRED: &str = "STARRED";
pub const TRASH: &str = "TRASH";
pub const SPAM: &str = "SPAM";
pub const SENT: &str = "SENT";
pub const DRAFT: &str = "DRAFT";
pub const PERSONAL: &str = "CATEGORY_PERSONAL";

const COLORS: [&str; 8] = [
    "blue", "green", "orange", "purple", "pink", "yellow", "red", "brown",
];

pub fn user_labels(labels: Vec<ApiLabel>) -> Vec<Label> {
    let mut labels: Vec<Label> = labels
        .into_iter()
        .filter(|label| label.kind == "user")
        .map(|label| Label {
            color: label
                .color
                .and_then(|c| c.background_color)
                .and_then(|hex| color_for_hex(&hex))
                .unwrap_or_else(|| hashed_color(&label.id))
                .to_string(),
            id: label.id,
            name: label.name,
        })
        .collect();
    labels.sort_by_key(|label| label.name.to_lowercase());
    labels
}

fn hashed_color(id: &str) -> &'static str {
    let hash = id.bytes().fold(0usize, |hash, byte| {
        hash.wrapping_mul(31).wrapping_add(byte as usize)
    });
    COLORS[hash % COLORS.len()]
}

fn color_for_hex(hex: &str) -> Option<&'static str> {
    let hex = hex.trim_start_matches('#');
    let channel = |i: usize| {
        u8::from_str_radix(hex.get(i..i + 2)?, 16)
            .ok()
            .map(|v| v as f32 / 255.0)
    };
    let (r, g, b) = (channel(0)?, channel(2)?, channel(4)?);
    let max = r.max(g).max(b);
    let min = r.min(g).min(b);
    let delta = max - min;
    if delta < 0.12 {
        return Some("gray");
    }
    let hue = if max == r {
        60.0 * (((g - b) / delta).rem_euclid(6.0))
    } else if max == g {
        60.0 * ((b - r) / delta + 2.0)
    } else {
        60.0 * ((r - g) / delta + 4.0)
    };
    Some(match hue {
        h if h < 15.0 => "red",
        h if h < 40.0 => "orange",
        h if h < 70.0 => "yellow",
        h if h < 170.0 => "green",
        h if h < 255.0 => "blue",
        h if h < 290.0 => "purple",
        h if h < 345.0 => "pink",
        _ => "red",
    })
}

#[derive(Debug, Default, PartialEq)]
pub struct LabelEdit {
    pub add: Vec<&'static str>,
    pub remove: Vec<&'static str>,
    pub trash: Option<bool>,
}

pub fn label_edit(current: Folder, change: &ThreadChange) -> LabelEdit {
    let mut edit = LabelEdit::default();
    if let Some(folder) = change.folder {
        if folder == Folder::Trash {
            edit.trash = Some(true);
        } else if current == Folder::Trash {
            edit.trash = Some(false);
        }
        if folder == Folder::Spam {
            edit.add.push(SPAM);
        } else if current == Folder::Spam {
            edit.remove.push(SPAM);
        }
        match folder {
            Folder::Inbox => edit.add.push(INBOX),
            Folder::Archive | Folder::Spam => edit.remove.push(INBOX),
            Folder::Trash => {}
        }
    }
    let mut toggle = |flag: Option<bool>, label| match flag {
        Some(true) => edit.add.push(label),
        Some(false) => edit.remove.push(label),
        None => {}
    };
    toggle(change.unread, UNREAD);
    toggle(change.starred, STARRED);
    edit
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::gmail::api::ApiLabelColor;

    fn change(folder: Option<Folder>, unread: Option<bool>, starred: Option<bool>) -> ThreadChange {
        ThreadChange {
            folder,
            unread,
            starred,
        }
    }

    #[test]
    fn archives_by_removing_inbox() {
        let edit = label_edit(Folder::Inbox, &change(Some(Folder::Archive), None, None));
        assert_eq!(edit.remove, vec![INBOX]);
        assert_eq!(edit.trash, None);
    }

    #[test]
    fn restores_from_trash_into_the_inbox() {
        let edit = label_edit(Folder::Trash, &change(Some(Folder::Inbox), None, None));
        assert_eq!(edit.trash, Some(false));
        assert_eq!(edit.add, vec![INBOX]);
    }

    #[test]
    fn reports_spam_out_of_the_inbox() {
        let edit = label_edit(Folder::Inbox, &change(Some(Folder::Spam), None, None));
        assert_eq!(edit.add, vec![SPAM]);
        assert_eq!(edit.remove, vec![INBOX]);
    }

    #[test]
    fn marks_not_spam_back_into_the_inbox() {
        let edit = label_edit(Folder::Spam, &change(Some(Folder::Inbox), None, None));
        assert_eq!(edit.add, vec![INBOX]);
        assert_eq!(edit.remove, vec![SPAM]);
        assert_eq!(edit.trash, None);
    }

    #[test]
    fn clears_spam_when_trashing_it() {
        let edit = label_edit(Folder::Spam, &change(Some(Folder::Trash), None, None));
        assert_eq!(edit.trash, Some(true));
        assert_eq!(edit.remove, vec![SPAM]);
    }

    #[test]
    fn trashes_without_label_changes() {
        let edit = label_edit(Folder::Inbox, &change(Some(Folder::Trash), None, None));
        assert_eq!(
            edit,
            LabelEdit {
                trash: Some(true),
                ..Default::default()
            }
        );
    }

    #[test]
    fn maps_read_and_star_flags() {
        let edit = label_edit(Folder::Inbox, &change(None, Some(false), Some(true)));
        assert_eq!(edit.add, vec![STARRED]);
        assert_eq!(edit.remove, vec![UNREAD]);
    }

    #[test]
    fn maps_gmail_colors_to_the_palette() {
        assert_eq!(color_for_hex("#fb4c2f"), Some("red"));
        assert_eq!(color_for_hex("#16a766"), Some("green"));
        assert_eq!(color_for_hex("#4a86e8"), Some("blue"));
        assert_eq!(color_for_hex("#a479e2"), Some("purple"));
        assert_eq!(color_for_hex("#cccccc"), Some("gray"));
    }

    #[test]
    fn keeps_only_user_labels_sorted_by_name() {
        let label = |id: &str, name: &str, kind: &str| ApiLabel {
            id: id.into(),
            name: name.into(),
            kind: kind.into(),
            color: Some(ApiLabelColor {
                background_color: Some("#16a766".into()),
            }),
        };
        let labels = user_labels(vec![
            label("INBOX", "INBOX", "system"),
            label("L2", "work", "user"),
            label("L1", "Travel", "user"),
        ]);
        let names: Vec<_> = labels.iter().map(|l| l.name.as_str()).collect();
        assert_eq!(names, ["Travel", "work"]);
        assert_eq!(labels[0].color, "green");
    }
}
