use std::{
    path::{Path, PathBuf},
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
    },
    time::Duration,
};

use reqwest::Client;

use crate::{
    accounts::Accounts,
    error::{Error, Result},
    model::{Account, Person},
    remote::Remote,
    store::Store,
};

const CONNECT_TIMEOUT: Duration = Duration::from_secs(15);

pub struct Mailbox {
    pub account: Account,
    pub store: Store,
    pub remote: Remote,
    pub sync_lock: tokio::sync::Mutex<()>,
    pub backfill_lock: tokio::sync::Mutex<()>,
    pub woken: tokio::sync::Notify,
    pub queued: tokio::sync::Notify,
    open: AtomicBool,
}

impl Mailbox {
    pub fn new(account: Account, store: Store, remote: Remote) -> Self {
        Self {
            account,
            store,
            remote,
            sync_lock: tokio::sync::Mutex::new(()),
            backfill_lock: tokio::sync::Mutex::new(()),
            woken: tokio::sync::Notify::new(),
            queued: tokio::sync::Notify::new(),
            open: AtomicBool::new(true),
        }
    }

    pub fn is_open(&self) -> bool {
        self.open.load(Ordering::SeqCst)
    }

    pub fn sender(&self) -> Result<Person> {
        self.store.account()?.ok_or(Error::NotSignedIn)
    }

    fn close(&self) {
        self.open.store(false, Ordering::SeqCst);
    }
}

pub struct AppState {
    pub http: Client,
    pub accounts: Accounts,
    dir: PathBuf,
    mailboxes: Mutex<Vec<Arc<Mailbox>>>,
    waiting: Mutex<Vec<Account>>,
    pub sign_in_cancelled: tokio::sync::Notify,
}

impl AppState {
    pub fn new(dir: PathBuf) -> Result<Self> {
        Ok(Self {
            http: Client::builder().connect_timeout(CONNECT_TIMEOUT).build()?,
            accounts: Accounts::open(dir.join("accounts.json"))?,
            dir,
            mailboxes: Mutex::new(Vec::new()),
            waiting: Mutex::new(Vec::new()),
            sign_in_cancelled: tokio::sync::Notify::new(),
        })
    }

    pub fn dir(&self) -> &Path {
        &self.dir
    }

    pub fn cache_path(&self, account: &str) -> PathBuf {
        self.dir.join("accounts").join(format!("{account}.sqlite"))
    }

    pub fn mailbox(&self, account: &str) -> Result<Arc<Mailbox>> {
        self.mailboxes()
            .into_iter()
            .find(|mailbox| mailbox.account.id == account)
            .ok_or(Error::NotSignedIn)
    }

    pub fn mailboxes(&self) -> Vec<Arc<Mailbox>> {
        self.mailboxes
            .lock()
            .expect("mailboxes lock poisoned")
            .clone()
    }

    pub fn insert(&self, mailbox: Arc<Mailbox>) {
        let mut mailboxes = self.mailboxes.lock().expect("mailboxes lock poisoned");
        mailboxes.retain(|existing| {
            let replaced = existing.account.id == mailbox.account.id;
            if replaced {
                existing.close();
            }
            !replaced
        });
        mailboxes.push(mailbox);
    }

    pub fn waiting(&self) -> Vec<Account> {
        self.waiting.lock().expect("waiting lock poisoned").clone()
    }

    pub fn set_waiting(&self, accounts: Vec<Account>) {
        *self.waiting.lock().expect("waiting lock poisoned") = accounts;
    }

    pub fn remove(&self, account: &str) -> Option<Arc<Mailbox>> {
        let mut mailboxes = self.mailboxes.lock().expect("mailboxes lock poisoned");
        let index = mailboxes.iter().position(|m| m.account.id == account)?;
        let mailbox = mailboxes.remove(index);
        mailbox.close();
        Some(mailbox)
    }
}
