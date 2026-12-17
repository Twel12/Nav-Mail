use std::sync::{
    Arc, Mutex,
    atomic::{AtomicU64, Ordering},
};

use reqwest::Client;

use crate::{
    auth::Tokens,
    config::GoogleConfig,
    error::{Error, Result},
    gmail::Gmail,
    store::Store,
};

pub struct AppState {
    pub http: Client,
    pub store: Store,
    pub sync_lock: tokio::sync::Mutex<()>,
    pub backfill_lock: tokio::sync::Mutex<()>,
    gmail: Mutex<Option<Arc<Gmail>>>,
    generation: AtomicU64,
}

impl AppState {
    pub fn new(store: Store) -> Self {
        Self {
            http: Client::new(),
            store,
            sync_lock: tokio::sync::Mutex::new(()),
            backfill_lock: tokio::sync::Mutex::new(()),
            gmail: Mutex::new(None),
            generation: AtomicU64::new(0),
        }
    }

    pub fn gmail(&self) -> Result<Arc<Gmail>> {
        self.gmail
            .lock()
            .expect("gmail lock poisoned")
            .clone()
            .ok_or(Error::NotSignedIn)
    }

    pub fn connect(&self, config: GoogleConfig, account: &str, tokens: Tokens) {
        let gmail = Gmail::new(self.http.clone(), config, account.to_string(), tokens);
        *self.gmail.lock().expect("gmail lock poisoned") = Some(Arc::new(gmail));
    }

    pub fn disconnect(&self) {
        self.next_generation();
        *self.gmail.lock().expect("gmail lock poisoned") = None;
    }

    pub fn next_generation(&self) -> u64 {
        self.generation.fetch_add(1, Ordering::SeqCst) + 1
    }

    pub fn is_current(&self, generation: u64) -> bool {
        self.generation.load(Ordering::SeqCst) == generation
    }
}
