use keyring::Entry;

use crate::error::Result;

const SERVICE: &str = "dev.shivansh.mail";

pub fn load(key: &str) -> Result<Option<String>> {
    match Entry::new(SERVICE, key)?.get_password() {
        Ok(value) => Ok(Some(value)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(error) => Err(error.into()),
    }
}

pub fn save(key: &str, value: &str) -> Result<()> {
    Ok(Entry::new(SERVICE, key)?.set_password(value)?)
}

pub fn delete(key: &str) -> Result<()> {
    match Entry::new(SERVICE, key)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(error) => Err(error.into()),
    }
}
