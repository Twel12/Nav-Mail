use super::keychain;
use crate::error::Result;

fn key(account: &str) -> String {
    format!("password:{account}")
}

pub fn load(account: &str) -> Result<Option<String>> {
    keychain::load(&key(account))
}

pub fn save(account: &str, password: &str) -> Result<()> {
    keychain::save(&key(account), password)
}

pub fn delete(account: &str) -> Result<()> {
    keychain::delete(&key(account))
}
