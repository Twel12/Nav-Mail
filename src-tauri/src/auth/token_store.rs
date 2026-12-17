use keyring::Entry;

use super::Tokens;
use crate::error::Result;

const SERVICE: &str = "dev.shivansh.mail";

pub fn load(account: &str) -> Result<Option<Tokens>> {
    match Entry::new(SERVICE, account)?.get_password() {
        Ok(json) => Ok(Some(serde_json::from_str(&json)?)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(error) => Err(error.into()),
    }
}

pub fn save(account: &str, tokens: &Tokens) -> Result<()> {
    Ok(Entry::new(SERVICE, account)?.set_password(&serde_json::to_string(tokens)?)?)
}

pub fn delete(account: &str) -> Result<()> {
    match Entry::new(SERVICE, account)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(error) => Err(error.into()),
    }
}
