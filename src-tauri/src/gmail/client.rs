use std::time::Duration;

use base64::Engine;
use reqwest::{Client, RequestBuilder, Response, StatusCode, header::CONTENT_TYPE};
use serde::{Serialize, de::DeserializeOwned};
use serde_json::json;
use tokio::sync::Mutex;

use super::api::{
    AddedMessage, ApiDraft, ApiMessage, ApiThread, AttachmentData, DraftList, DraftRef, ErrorBody,
    Filter, FilterList, HistoryList, LabelList, Profile, SendAsList, SentMessage, ThreadList,
};
use super::convert::BASE64_URL;
use super::labels::{INBOX, SPAM, TRASH};
use crate::{
    auth::{self, Tokens, token_store},
    config::GoogleConfig,
    error::{Error, Result},
    model::{Attachment, Category, Signature},
};

#[cfg(not(test))]
const API: &str = "https://gmail.googleapis.com/gmail/v1/users/me";
#[cfg(test)]
const API: &str = "http://127.0.0.1:18099";
#[cfg(test)]
pub const FAKE_ADDRESS: &str = "127.0.0.1:18099";
const UPLOAD: &str = "https://gmail.googleapis.com/upload/gmail/v1/users/me";
const API_TIMEOUT: Duration = Duration::from_secs(60);
const METADATA_HEADERS: [&str; 11] = [
    "Subject",
    "From",
    "To",
    "Cc",
    "Bcc",
    "Reply-To",
    "Date",
    "Message-ID",
    "References",
    "List-Unsubscribe",
    "List-Unsubscribe-Post",
];
const FIRST_BACKOFF: Duration = Duration::from_secs(1);
const MAX_BACKOFF: Duration = Duration::from_secs(32);

pub struct Changes {
    pub thread_ids: Vec<String>,
    pub added: Vec<AddedMessage>,
}

pub struct ThreadPage {
    pub ids: Vec<String>,
    pub next_page_token: Option<String>,
}

pub enum Format {
    Metadata,
    Full,
}

pub struct Gmail {
    http: Client,
    config: GoogleConfig,
    account: String,
    tokens: Mutex<Tokens>,
}

impl Gmail {
    pub fn new(http: Client, config: GoogleConfig, account: String, tokens: Tokens) -> Self {
        Self {
            http,
            config,
            account,
            tokens: Mutex::new(tokens),
        }
    }

    pub fn account(&self) -> &str {
        &self.account
    }

    pub async fn imap_token(&self) -> Result<String> {
        if !self.tokens.lock().await.grants(auth::MAIL_SCOPE) {
            return Err(Error::MissingPermission);
        }
        self.access_token().await
    }

    pub async fn profile(&self) -> Result<Profile> {
        self.get("/profile", &()).await
    }

    pub async fn labels(&self) -> Result<LabelList> {
        self.get("/labels", &()).await
    }

    pub async fn thread_page(
        &self,
        label: Option<&str>,
        limit: u32,
        page_token: Option<&str>,
    ) -> Result<ThreadPage> {
        let mut query = vec![("maxResults", limit.to_string())];
        if let Some(label) = label {
            query.push(("labelIds", label.to_string()));
        }
        if let Some(token) = page_token {
            query.push(("pageToken", token.to_string()));
        }
        let list: ThreadList = self.get("/threads", &query).await?;
        Ok(ThreadPage {
            ids: list.threads.into_iter().map(|t| t.id).collect(),
            next_page_token: list.next_page_token,
        })
    }

    pub async fn search_threads(&self, query: &str, limit: u32) -> Result<Vec<String>> {
        let list: ThreadList = self
            .get(
                "/threads",
                &[("q", query.to_string()), ("maxResults", limit.to_string())],
            )
            .await?;
        Ok(list.threads.into_iter().map(|t| t.id).collect())
    }

    pub async fn thread(&self, id: &str, format: Format) -> Result<Option<ApiThread>> {
        let mut query = vec![(
            "format",
            match format {
                Format::Metadata => "metadata",
                Format::Full => "full",
            },
        )];
        if let Format::Metadata = format {
            query.extend(METADATA_HEADERS.map(|h| ("metadataHeaders", h)));
        }
        match self.get(&format!("/threads/{id}"), &query).await {
            Err(Error::Api { status: 404, .. }) => Ok(None),
            result => result.map(Some),
        }
    }

    pub async fn changes_since(&self, start_history_id: &str) -> Result<Changes> {
        let mut ids = Vec::new();
        let mut added = Vec::new();
        let mut page_token: Option<String> = None;
        loop {
            let mut query = vec![("startHistoryId", start_history_id.to_string())];
            if let Some(token) = page_token.take() {
                query.push(("pageToken", token));
            }
            let page: HistoryList = match self.get("/history", &query).await {
                Err(Error::Api { status: 404, .. }) => return Err(Error::HistoryExpired),
                result => result?,
            };
            for history in page.history {
                ids.extend(history.messages.into_iter().map(|m| m.thread_id));
                added.extend(history.messages_added.into_iter().map(|a| a.message));
            }
            match page.next_page_token {
                Some(token) => page_token = Some(token),
                None => break,
            }
        }
        ids.sort();
        ids.dedup();
        Ok(Changes {
            thread_ids: ids,
            added,
        })
    }

    pub async fn attachment(
        &self,
        message_id: &str,
        attachment: &Attachment,
        mut on_progress: impl FnMut(u64),
    ) -> Result<Vec<u8>> {
        let url = format!("{API}/messages/{message_id}/attachments/{}", attachment.id);
        let mut response = self.request(self.http.get(url)).await?;
        let mut json = Vec::new();
        while let Some(chunk) = response.chunk().await? {
            json.extend_from_slice(&chunk);
            on_progress((json.len() as u64 * 3 / 4).min(attachment.size));
        }
        let data: AttachmentData = serde_json::from_slice(&json)?;
        BASE64_URL
            .decode(data.data)
            .map_err(|_| Error::BadAttachment)
    }

    pub async fn modify_thread(&self, id: &str, add: &[&str], remove: &[&str]) -> Result<()> {
        let body = json!({ "addLabelIds": add, "removeLabelIds": remove });
        self.post::<serde_json::Value>(&format!("/threads/{id}/modify"), &body)
            .await
            .map(drop)
    }

    pub async fn modify_messages(&self, ids: &[&str], add: &[&str], remove: &[&str]) -> Result<()> {
        let body = json!({ "ids": ids, "addLabelIds": add, "removeLabelIds": remove });
        let request = self.http.post(format!("{API}/messages/batchModify"));
        self.request(request.json(&body).timeout(API_TIMEOUT))
            .await
            .map(drop)
    }

    pub async fn set_trashed(&self, id: &str, trashed: bool) -> Result<()> {
        let action = if trashed { "trash" } else { "untrash" };
        self.post::<serde_json::Value>(&format!("/threads/{id}/{action}"), &json!({}))
            .await
            .map(drop)
    }

    pub async fn send(&self, raw: &str, thread_id: Option<&str>) -> Result<SentMessage> {
        let request = self.http.post(format!("{UPLOAD}/messages/send"));
        self.upload(request, thread_meta(thread_id), raw).await
    }

    pub async fn send_draft(
        &self,
        id: &str,
        raw: &str,
        thread_id: Option<&str>,
    ) -> Result<SentMessage> {
        let request = self.http.post(format!("{UPLOAD}/drafts/send"));
        let metadata = json!({ "id": id, "message": thread_meta(thread_id) });
        match self.upload(request, metadata, raw).await {
            Err(Error::Api { status: 404, .. }) => self.send(raw, thread_id).await,
            result => result,
        }
    }

    pub async fn save_draft(
        &self,
        id: Option<&str>,
        raw: &str,
        thread_id: Option<&str>,
    ) -> Result<String> {
        let metadata = json!({ "message": thread_meta(thread_id) });
        if let Some(id) = id {
            let request = self.http.put(format!("{UPLOAD}/drafts/{id}"));
            match self
                .upload::<DraftRef>(request, metadata.clone(), raw)
                .await
            {
                Err(Error::Api { status: 404, .. }) => {}
                result => return result.map(|draft| draft.id),
            }
        }
        let request = self.http.post(format!("{UPLOAD}/drafts"));
        let draft: DraftRef = self.upload(request, metadata, raw).await?;
        Ok(draft.id)
    }

    pub async fn delete_draft(&self, id: &str) -> Result<()> {
        match self
            .request(self.http.delete(format!("{API}/drafts/{id}")))
            .await
        {
            Err(Error::Api { status: 404, .. }) => Ok(()),
            result => result.map(drop),
        }
    }

    pub async fn draft_for_message(&self, message_id: &str) -> Result<Option<String>> {
        let mut page_token: Option<String> = None;
        loop {
            let mut query = vec![("maxResults", "500".to_string())];
            if let Some(token) = page_token.take() {
                query.push(("pageToken", token));
            }
            let page: DraftList = self.get("/drafts", &query).await?;
            if let Some(draft) = page.drafts.into_iter().find(|d| d.message.id == message_id) {
                return Ok(Some(draft.id));
            }
            match page.next_page_token {
                Some(token) => page_token = Some(token),
                None => return Ok(None),
            }
        }
    }

    pub async fn draft_message(&self, id: &str) -> Result<ApiMessage> {
        let draft: ApiDraft = self
            .get(&format!("/drafts/{id}"), &[("format", "full")])
            .await?;
        Ok(draft.message)
    }

    pub async fn signature(&self) -> Result<Signature> {
        let list: SendAsList = self.get("/settings/sendAs", &()).await?;
        Ok(list.signature())
    }

    pub async fn blocked_senders(&self) -> Result<Vec<String>> {
        let list: FilterList = self.get("/settings/filters", &()).await?;
        Ok(list
            .filter
            .iter()
            .filter_map(|f| f.blocked_sender())
            .map(str::to_lowercase)
            .collect())
    }

    pub async fn block_sender(&self, email: &str) -> Result<()> {
        let filter = |label: &str| {
            json!({
                "criteria": { "from": email },
                "action": { "addLabelIds": [label], "removeLabelIds": [INBOX] },
            })
        };
        match self
            .post::<serde_json::Value>("/settings/filters", &filter(SPAM))
            .await
        {
            Err(Error::Api { status: 400, .. }) => {
                self.post::<serde_json::Value>("/settings/filters", &filter(TRASH))
                    .await
            }
            result => result,
        }
        .map(drop)
    }

    pub async fn unblock_sender(&self, email: &str) -> Result<()> {
        self.delete_filters(|f| f.blocked_sender(), email).await
    }

    pub async fn categorize_sender(&self, email: &str, category: Category) -> Result<()> {
        self.delete_filters(|f| f.categorized_sender(), email)
            .await?;
        let filter = json!({
            "criteria": { "from": email },
            "action": { "addLabelIds": [category.label()] },
        });
        self.post::<serde_json::Value>("/settings/filters", &filter)
            .await
            .map(drop)
    }

    async fn delete_filters(
        &self,
        sender: impl Fn(&Filter) -> Option<&str>,
        email: &str,
    ) -> Result<()> {
        let list: FilterList = self.get("/settings/filters", &()).await?;
        let matching = list
            .filter
            .iter()
            .filter(|f| sender(f).is_some_and(|from| from.eq_ignore_ascii_case(email)));
        for filter in matching {
            let url = format!("{API}/settings/filters/{}", filter.id);
            self.request(self.http.delete(url)).await?;
        }
        Ok(())
    }

    async fn upload<T: DeserializeOwned>(
        &self,
        request: RequestBuilder,
        metadata: serde_json::Value,
        raw: &str,
    ) -> Result<T> {
        let boundary = format!("mail-{:016x}", rand::random::<u64>());
        let body = format!(
            "--{boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{metadata}\r\n\
             --{boundary}\r\nContent-Type: message/rfc822\r\n\r\n{raw}\r\n--{boundary}--\r\n"
        );
        let request = request
            .query(&[("uploadType", "multipart")])
            .header(
                CONTENT_TYPE,
                format!("multipart/related; boundary={boundary}"),
            )
            .body(body);
        self.execute(request).await
    }

    async fn get<T: DeserializeOwned>(
        &self,
        path: &str,
        query: &(impl Serialize + ?Sized),
    ) -> Result<T> {
        self.execute(
            self.http
                .get(format!("{API}{path}"))
                .query(query)
                .timeout(API_TIMEOUT),
        )
        .await
    }

    async fn post<T: DeserializeOwned>(&self, path: &str, body: &serde_json::Value) -> Result<T> {
        self.execute(
            self.http
                .post(format!("{API}{path}"))
                .json(body)
                .timeout(API_TIMEOUT),
        )
        .await
    }

    async fn execute<T: DeserializeOwned>(&self, request: RequestBuilder) -> Result<T> {
        Ok(self.request(request).await?.json().await?)
    }

    async fn request(&self, request: RequestBuilder) -> Result<Response> {
        let mut backoff = FIRST_BACKOFF;
        loop {
            let response = request
                .try_clone()
                .expect("request bodies are in memory")
                .bearer_auth(self.access_token().await?)
                .send()
                .await?;
            let status = response.status();
            if status.is_success() {
                return Ok(response);
            }
            if status == StatusCode::UNAUTHORIZED {
                return Err(Error::Auth("Gmail rejected the saved sign-in".into()));
            }
            let message = response.text().await.unwrap_or_default();
            if status == StatusCode::FORBIDDEN && has_reason(&message, &["insufficientPermissions"])
            {
                return Err(Error::MissingPermission);
            }
            let limited = is_rate_limited(status, &message);
            if !limited || backoff > MAX_BACKOFF {
                let status = if limited {
                    StatusCode::TOO_MANY_REQUESTS
                } else {
                    status
                };
                return Err(Error::Api {
                    status: status.as_u16(),
                    message,
                });
            }
            let jitter = Duration::from_millis(rand::random_range(0..1000));
            tokio::time::sleep(backoff + jitter).await;
            backoff *= 2;
        }
    }

    async fn access_token(&self) -> Result<String> {
        let mut tokens = self.tokens.lock().await;
        if tokens.is_expired() {
            let fresh = auth::refresh(&self.http, &self.config, &tokens).await?;
            if fresh.refresh_token != tokens.refresh_token || fresh.scope != tokens.scope {
                token_store::save(&self.account, &fresh)?;
            }
            *tokens = fresh;
        }
        Ok(tokens.access_token.clone())
    }
}

fn thread_meta(thread_id: Option<&str>) -> serde_json::Value {
    match thread_id {
        Some(id) => json!({ "threadId": id }),
        None => json!({}),
    }
}

fn is_rate_limited(status: StatusCode, body: &str) -> bool {
    status == StatusCode::TOO_MANY_REQUESTS
        || status == StatusCode::FORBIDDEN
            && has_reason(body, &["rateLimitExceeded", "userRateLimitExceeded"])
}

fn has_reason(body: &str, reasons: &[&str]) -> bool {
    serde_json::from_str::<ErrorBody>(body).is_ok_and(|body| {
        body.error
            .errors
            .iter()
            .any(|e| reasons.contains(&e.reason.as_str()))
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn error(reason: &str) -> String {
        json!({ "error": { "code": 403, "errors": [{ "reason": reason }] } }).to_string()
    }

    #[test]
    fn retries_quota_errors() {
        assert!(is_rate_limited(StatusCode::TOO_MANY_REQUESTS, ""));
        assert!(is_rate_limited(
            StatusCode::FORBIDDEN,
            &error("rateLimitExceeded")
        ));
        assert!(is_rate_limited(
            StatusCode::FORBIDDEN,
            &error("userRateLimitExceeded")
        ));
    }

    #[test]
    fn does_not_retry_other_errors() {
        assert!(!is_rate_limited(
            StatusCode::FORBIDDEN,
            &error("insufficientPermissions")
        ));
        assert!(!is_rate_limited(StatusCode::FORBIDDEN, "not json"));
        assert!(!is_rate_limited(
            StatusCode::BAD_REQUEST,
            &error("rateLimitExceeded")
        ));
    }
}
