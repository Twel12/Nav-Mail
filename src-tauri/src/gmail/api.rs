use mail_parser::decoders::html::html_to_text;
use serde::Deserialize;

use super::labels::{SPAM, TRASH};
use crate::model::{Category, Signature};

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Profile {
    pub history_id: String,
}

#[derive(Debug, Deserialize)]
pub struct LabelList {
    #[serde(default)]
    pub labels: Vec<ApiLabel>,
}

#[derive(Debug, Deserialize)]
pub struct ApiLabel {
    pub id: String,
    pub name: String,
    #[serde(rename = "type")]
    pub kind: String,
    pub color: Option<ApiLabelColor>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ApiLabelColor {
    pub background_color: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ThreadList {
    #[serde(default)]
    pub threads: Vec<ThreadRef>,
    pub next_page_token: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct ThreadRef {
    pub id: String,
}

#[derive(Debug, Deserialize)]
pub struct ApiThread {
    pub id: String,
    #[serde(default)]
    pub messages: Vec<ApiMessage>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ApiMessage {
    pub id: String,
    #[serde(default)]
    pub label_ids: Vec<String>,
    #[serde(default)]
    pub snippet: String,
    pub internal_date: String,
    pub payload: Part,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Part {
    #[serde(default)]
    pub mime_type: String,
    #[serde(default)]
    pub filename: String,
    #[serde(default)]
    pub headers: Vec<Header>,
    pub body: Option<PartBody>,
    #[serde(default)]
    pub parts: Vec<Part>,
}

#[derive(Debug, Deserialize)]
pub struct Header {
    pub name: String,
    pub value: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PartBody {
    pub data: Option<String>,
    pub attachment_id: Option<String>,
    #[serde(default)]
    pub size: u64,
}

#[derive(Debug, Deserialize)]
pub struct AttachmentData {
    pub data: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryList {
    #[serde(default)]
    pub history: Vec<History>,
    pub next_page_token: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct History {
    #[serde(default)]
    pub messages: Vec<MessageRef>,
    #[serde(default)]
    pub messages_added: Vec<MessageAdded>,
}

#[derive(Debug, Deserialize)]
pub struct MessageAdded {
    pub message: AddedMessage,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AddedMessage {
    pub id: String,
    pub thread_id: String,
    #[serde(default)]
    pub label_ids: Vec<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MessageRef {
    pub thread_id: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SentMessage {
    pub thread_id: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DraftList {
    #[serde(default)]
    pub drafts: Vec<DraftRef>,
    pub next_page_token: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct DraftRef {
    pub id: String,
    pub message: DraftMessageRef,
}

#[derive(Debug, Deserialize)]
pub struct DraftMessageRef {
    pub id: String,
}

#[derive(Debug, Deserialize)]
pub struct ApiDraft {
    pub message: ApiMessage,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SendAsList {
    #[serde(default)]
    pub send_as: Vec<SendAs>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SendAs {
    #[serde(default)]
    pub signature: String,
    #[serde(default)]
    pub is_primary: bool,
}

impl SendAsList {
    pub fn signature(&self) -> Signature {
        let html = self
            .send_as
            .iter()
            .find(|send_as| send_as.is_primary)
            .map(|send_as| send_as.signature.trim().to_string())
            .unwrap_or_default();
        Signature {
            text: html_to_text(&html).trim().to_string(),
            html,
        }
    }
}

#[derive(Debug, Deserialize)]
pub struct FilterList {
    #[serde(default)]
    pub filter: Vec<Filter>,
}

#[derive(Debug, Deserialize)]
pub struct Filter {
    pub id: String,
    #[serde(default)]
    pub criteria: FilterCriteria,
    #[serde(default)]
    pub action: FilterAction,
}

#[derive(Debug, Default, Deserialize)]
pub struct FilterCriteria {
    pub from: Option<String>,
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FilterAction {
    #[serde(default)]
    pub add_label_ids: Vec<String>,
}

impl Filter {
    pub fn categorized_sender(&self) -> Option<&str> {
        let files = self
            .action
            .add_label_ids
            .iter()
            .any(|id| Category::from_label(id).is_some());
        self.criteria.from.as_deref().filter(|_| files)
    }

    pub fn blocked_sender(&self) -> Option<&str> {
        let blocks = self
            .action
            .add_label_ids
            .iter()
            .any(|id| id == SPAM || id == TRASH);
        self.criteria.from.as_deref().filter(|_| blocks)
    }
}

#[derive(Debug, Deserialize)]
pub struct ErrorBody {
    pub error: ErrorDetail,
}

#[derive(Debug, Deserialize)]
pub struct ErrorDetail {
    #[serde(default)]
    pub errors: Vec<ErrorReason>,
}

#[derive(Debug, Deserialize)]
pub struct ErrorReason {
    pub reason: String,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_primary_signature() {
        let list: SendAsList = serde_json::from_str(
            r#"{"sendAs":[
                {"sendAsEmail":"alias@example.com","signature":"<b>Alias</b>"},
                {"sendAsEmail":"alex@example.com","isPrimary":true,"signature":"<div dir=\"ltr\">Alex Morgan<div>Designer, <b>Example</b></div></div>"}
            ]}"#,
        )
        .unwrap();
        assert_eq!(
            list.signature(),
            Signature {
                text: "Alex Morgan\nDesigner, Example".into(),
                html: "<div dir=\"ltr\">Alex Morgan<div>Designer, <b>Example</b></div></div>"
                    .into(),
            }
        );
    }

    #[test]
    fn has_no_signature_when_gmail_has_none() {
        let list: SendAsList = serde_json::from_str(r#"{"sendAs":[{"isPrimary":true}]}"#).unwrap();
        assert_eq!(
            list.signature(),
            Signature {
                text: String::new(),
                html: String::new()
            }
        );
    }

    fn filter(json: &str) -> Filter {
        serde_json::from_str(json).unwrap()
    }

    #[test]
    fn treats_a_from_filter_into_spam_as_a_block() {
        let block = filter(
            r#"{"id":"f1","criteria":{"from":"spam@example.com"},"action":{"addLabelIds":["SPAM"],"removeLabelIds":["INBOX"]}}"#,
        );
        assert_eq!(block.blocked_sender(), Some("spam@example.com"));
    }

    #[test]
    fn treats_a_from_filter_into_trash_as_a_block() {
        let block = filter(
            r#"{"id":"f1","criteria":{"from":"spam@example.com"},"action":{"addLabelIds":["TRASH"]}}"#,
        );
        assert_eq!(block.blocked_sender(), Some("spam@example.com"));
    }

    #[test]
    fn treats_a_from_filter_into_a_category_as_filing() {
        let filing = filter(
            r#"{"id":"f4","criteria":{"from":"shop@example.com"},"action":{"addLabelIds":["CATEGORY_PROMOTIONS"]}}"#,
        );
        assert_eq!(filing.categorized_sender(), Some("shop@example.com"));
        assert_eq!(filing.blocked_sender(), None);
    }

    #[test]
    fn ignores_other_filters() {
        let label = filter(
            r#"{"id":"f2","criteria":{"from":"boss@example.com"},"action":{"addLabelIds":["Label_1"]}}"#,
        );
        let subject = filter(
            r#"{"id":"f3","criteria":{"subject":"sale"},"action":{"addLabelIds":["SPAM"]}}"#,
        );
        assert_eq!(label.blocked_sender(), None);
        assert_eq!(subject.blocked_sender(), None);
    }
}
