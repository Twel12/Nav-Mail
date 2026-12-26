use std::time::{Duration, SystemTime, UNIX_EPOCH};

use reqwest::{Client, Url};
use serde::{Deserialize, Serialize};

use crate::{
    config::GoogleConfig,
    error::{Error, Result},
    model::Person,
};

const AUTH_URL: &str = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL: &str = "https://oauth2.googleapis.com/token";
const USERINFO_URL: &str = "https://openidconnect.googleapis.com/v1/userinfo";
pub const MAIL_SCOPE: &str = "https://mail.google.com/";
const SCOPES: &str = "openid email profile https://mail.google.com/ https://www.googleapis.com/auth/gmail.settings.basic";
const EXPIRY_MARGIN_SECS: i64 = 60;
const TIMEOUT: Duration = Duration::from_secs(30);

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Tokens {
    pub access_token: String,
    pub refresh_token: String,
    pub expires_at: i64,
    #[serde(default)]
    pub scope: String,
}

impl Tokens {
    pub fn is_expired(&self) -> bool {
        now() + EXPIRY_MARGIN_SECS >= self.expires_at
    }

    pub fn grants(&self, scope: &str) -> bool {
        self.scope.split(' ').any(|granted| granted == scope)
    }
}

#[derive(Deserialize)]
struct TokenResponse {
    access_token: String,
    expires_in: i64,
    refresh_token: Option<String>,
    scope: Option<String>,
}

#[derive(Deserialize)]
struct ErrorResponse {
    error: String,
    error_description: Option<String>,
}

#[derive(Deserialize)]
struct UserInfo {
    email: String,
    name: Option<String>,
}

pub fn authorize_url(
    config: &GoogleConfig,
    redirect_uri: &str,
    challenge: &str,
    state: &str,
    email: Option<&str>,
) -> Url {
    let mut url = Url::parse_with_params(
        AUTH_URL,
        [
            ("client_id", config.client_id),
            ("redirect_uri", redirect_uri),
            ("response_type", "code"),
            ("scope", SCOPES),
            ("code_challenge", challenge),
            ("code_challenge_method", "S256"),
            ("state", state),
            ("access_type", "offline"),
            ("prompt", "consent select_account"),
        ],
    )
    .expect("static auth url is valid");
    if let Some(email) = email {
        url.query_pairs_mut().append_pair("login_hint", email);
    }
    url
}

pub async fn exchange_code(
    http: &Client,
    config: &GoogleConfig,
    code: &str,
    verifier: &str,
    redirect_uri: &str,
) -> Result<Tokens> {
    let response = request_token(
        http,
        &[
            ("client_id", config.client_id),
            ("client_secret", config.client_secret),
            ("code", code),
            ("code_verifier", verifier),
            ("grant_type", "authorization_code"),
            ("redirect_uri", redirect_uri),
        ],
    )
    .await?;
    let refresh_token = response
        .refresh_token
        .ok_or_else(|| Error::Auth("Google did not return a refresh token".into()))?;
    Ok(Tokens {
        access_token: response.access_token,
        refresh_token,
        expires_at: now() + response.expires_in,
        scope: response.scope.unwrap_or_default(),
    })
}

pub async fn refresh(http: &Client, config: &GoogleConfig, tokens: &Tokens) -> Result<Tokens> {
    let response = request_token(
        http,
        &[
            ("client_id", config.client_id),
            ("client_secret", config.client_secret),
            ("refresh_token", &tokens.refresh_token),
            ("grant_type", "refresh_token"),
        ],
    )
    .await?;
    Ok(Tokens {
        access_token: response.access_token,
        refresh_token: response
            .refresh_token
            .unwrap_or_else(|| tokens.refresh_token.clone()),
        expires_at: now() + response.expires_in,
        scope: response.scope.unwrap_or_else(|| tokens.scope.clone()),
    })
}

pub async fn fetch_user(http: &Client, tokens: &Tokens) -> Result<Person> {
    let user: UserInfo = http
        .get(USERINFO_URL)
        .bearer_auth(&tokens.access_token)
        .timeout(TIMEOUT)
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;
    Ok(Person {
        name: user.name.unwrap_or_else(|| user.email.clone()),
        email: user.email,
    })
}

async fn request_token(http: &Client, form: &[(&str, &str)]) -> Result<TokenResponse> {
    let response = http
        .post(TOKEN_URL)
        .form(form)
        .timeout(TIMEOUT)
        .send()
        .await?;
    if response.status().is_success() {
        return Ok(response.json().await?);
    }
    let error: ErrorResponse = response.json().await?;
    Err(Error::Auth(error.error_description.unwrap_or(error.error)))
}

fn now() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .expect("clock is after 1970")
        .as_secs() as i64
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_an_offline_pkce_url() {
        let config = GoogleConfig {
            client_id: "id.apps.googleusercontent.com",
            client_secret: "secret",
        };
        let url = authorize_url(
            &config,
            "http://127.0.0.1:5000",
            "chal",
            "st",
            Some("a@b.c"),
        );
        let params: Vec<(String, String)> = url.query_pairs().into_owned().collect();
        let get = |key: &str| {
            params
                .iter()
                .find(|(k, _)| k == key)
                .map(|(_, v)| v.as_str())
        };
        assert_eq!(get("redirect_uri"), Some("http://127.0.0.1:5000"));
        assert_eq!(get("code_challenge_method"), Some("S256"));
        assert_eq!(get("access_type"), Some("offline"));
        assert_eq!(get("login_hint"), Some("a@b.c"));
        let scope = get("scope").unwrap();
        assert!(scope.contains(MAIL_SCOPE));
        assert!(scope.contains("gmail.settings.basic"));
        assert!(!scope.contains("gmail.modify"));
        assert!(!url.as_str().contains("secret"));
    }

    #[test]
    fn treats_tokens_near_expiry_as_expired() {
        let tokens = |expires_at| Tokens {
            access_token: String::new(),
            refresh_token: String::new(),
            expires_at,
            scope: String::new(),
        };
        assert!(tokens(now() + 30).is_expired());
        assert!(!tokens(now() + 3600).is_expired());
    }

    #[test]
    fn reads_granted_scopes_and_treats_old_tokens_as_lacking_them() {
        let tokens: Tokens =
            serde_json::from_str(r#"{"access_token":"a","refresh_token":"r","expires_at":0}"#)
                .unwrap();
        assert!(!tokens.grants(MAIL_SCOPE));
        let granted = Tokens {
            scope: format!("openid {MAIL_SCOPE} email"),
            ..tokens
        };
        assert!(granted.grants(MAIL_SCOPE));
        assert!(!granted.grants("https://mail.google.com"));
    }
}
