use super::{Tokens, keychain};
use crate::error::Result;

pub fn load(account: &str) -> Result<Option<Tokens>> {
    keychain::load(account)?
        .map(|json| Ok(serde_json::from_str(&json)?))
        .transpose()
}

pub fn save(account: &str, tokens: &Tokens) -> Result<()> {
    keychain::save(account, &serde_json::to_string(tokens)?)
}

pub fn delete(account: &str) -> Result<()> {
    keychain::delete(account)
}
