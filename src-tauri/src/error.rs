use serde::{Serialize, Serializer, ser::SerializeStruct};

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("Gmail is not configured. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to .env")]
    NotConfigured,
    #[error("Not signed in")]
    NotSignedIn,
    #[error("Sign-in failed: {0}")]
    Auth(String),
    #[error("Gmail returned {status}: {message}")]
    Api { status: u16, message: String },
    #[error("Gmail history is too old to sync incrementally")]
    HistoryExpired,
    #[error("Sign in again to give Nav Mail the Gmail access it needs")]
    MissingPermission,
    #[error("The attachment could not be decoded")]
    BadAttachment,
    #[error("{0} not found")]
    NotFound(&'static str),
    #[error("Could not send: {0}")]
    Send(String),
    #[error("Blocking senders needs a Google account")]
    NotSupported,
    #[error("Network error: {0}")]
    Http(#[from] reqwest::Error),
    #[error("Mail server error: {0}")]
    Imap(#[from] async_imap::error::Error),
    #[error("Can't reach the mail server: {0}")]
    Unreachable(std::io::Error),
    #[error("Database error: {0}")]
    Database(#[from] rusqlite::Error),
    #[error("Keychain error: {0}")]
    Keychain(#[from] keyring::Error),
    #[error(transparent)]
    Io(#[from] std::io::Error),
    #[error(transparent)]
    Json(#[from] serde_json::Error),
    #[error(transparent)]
    Tauri(#[from] tauri::Error),
    #[error("Could not show the file: {0}")]
    Opener(#[from] tauri_plugin_opener::Error),
}

impl Error {
    fn kind(&self) -> &'static str {
        match self {
            Error::NotConfigured => "notConfigured",
            Error::NotSignedIn | Error::Auth(_) => "auth",
            Error::Http(_)
            | Error::Unreachable(_)
            | Error::Imap(async_imap::error::Error::Io(_)) => "network",
            Error::MissingPermission => "permission",
            _ => "other",
        }
    }
}

impl Serialize for Error {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        let mut state = serializer.serialize_struct("Error", 2)?;
        state.serialize_field("kind", self.kind())?;
        state.serialize_field("message", &self.to_string())?;
        state.end()
    }
}

pub type Result<T, E = Error> = std::result::Result<T, E>;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reports_unreachable_servers_as_network_errors() {
        let unreachable = Error::Unreachable(std::io::ErrorKind::TimedOut.into());
        let dropped = Error::Imap(async_imap::error::Error::Io(
            std::io::ErrorKind::ConnectionReset.into(),
        ));
        assert_eq!(unreachable.kind(), "network");
        assert_eq!(dropped.kind(), "network");
        assert_eq!(Error::NotSignedIn.kind(), "auth");
    }
}
