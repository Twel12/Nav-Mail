use std::{fs, io::ErrorKind, mem::discriminant, pin::pin, sync::Arc};

use futures_util::future::{Either, select};
use tauri::AppHandle;
use tauri_plugin_opener::OpenerExt;

use crate::{
    accounts::new_id,
    auth::{self, Loopback, Pkce, Tokens, password_store, random_state, token_store},
    config::{self, GoogleConfig},
    error::{Error, Result},
    gmail::Gmail,
    imap::Imap,
    model::{Account, AccountDetails, AccountKind, Servers, Session},
    remote::Remote,
    state::{AppState, Mailbox},
    store::Store,
};

pub fn current(state: &AppState) -> Session {
    let waiting = state.waiting();
    let (accounts, closed): (Vec<Account>, Vec<Account>) = state
        .accounts
        .all()
        .into_iter()
        .partition(|account| state.mailbox(&account.id).is_ok());
    let signed_out = closed
        .into_iter()
        .filter(|account| !waiting.iter().any(|waiting| waiting.id == account.id))
        .collect();
    Session {
        configured: config::google().is_some(),
        accounts,
        signed_out,
        waiting,
    }
}

pub fn restore(state: &AppState) -> Result<Vec<Arc<Mailbox>>> {
    adopt_single_account_cache(state)?;
    let mut opened = Vec::new();
    let mut waiting = Vec::new();
    for account in state.accounts.all() {
        match reopen(state, &account) {
            Ok(mailbox) => opened.extend(mailbox),
            Err(Error::Keychain(error)) => {
                eprintln!("keychain unavailable for {}: {error}", account.id);
                waiting.push(account);
            }
            Err(error) => eprintln!("could not open {}: {error:?}", account.id),
        }
    }
    state.set_waiting(waiting);
    Ok(opened)
}

pub fn reopen(state: &AppState, account: &Account) -> Result<Option<Arc<Mailbox>>> {
    saved_remote(state, account)?
        .map(|remote| open(state, account.clone(), remote))
        .transpose()
}

fn saved_remote(state: &AppState, account: &Account) -> Result<Option<Remote>> {
    match &account.kind {
        AccountKind::Gmail => {
            let Some(config) = config::google() else {
                return Ok(None);
            };
            let tokens = token_store::load(&account.email)?;
            Ok(tokens
                .filter(|tokens| tokens.grants(auth::MAIL_SCOPE))
                .map(|tokens| gmail(state, account, config, tokens)))
        }
        AccountKind::Imap(servers) => Ok(password_store::load(&account.id)?
            .map(|password| Remote::Imap(Imap::new(servers.clone(), password)))),
    }
}

fn gmail(state: &AppState, account: &Account, config: GoogleConfig, tokens: Tokens) -> Remote {
    Remote::Gmail(Arc::new(Gmail::new(
        state.http.clone(),
        config,
        account.email.clone(),
        tokens,
    )))
}

fn adopt_single_account_cache(state: &AppState) -> Result<()> {
    let old = state.dir().join("mail.sqlite");
    if !old.exists() {
        return Ok(());
    }
    let person = Store::open(&old)?.account()?;
    let Some(person) = person else {
        return Ok(fs::remove_file(old)?);
    };
    let account = Account::new(new_id(), person.name, person.email, AccountKind::Gmail);
    fs::rename(&old, state.cache_path(&account.id))?;
    state.accounts.save(account)
}

fn open(state: &AppState, account: Account, remote: Remote) -> Result<Arc<Mailbox>> {
    let store = Store::open(&state.cache_path(&account.id))?;
    store.set_account(&account.person())?;
    let mailbox = Arc::new(Mailbox::new(account, store, remote));
    state.insert(Arc::clone(&mailbox));
    Ok(mailbox)
}

pub async fn unless_cancelled<T>(
    state: &AppState,
    work: impl Future<Output = Result<T>>,
) -> Result<T> {
    match select(pin!(work), pin!(state.sign_in_cancelled.notified())).await {
        Either::Left((done, _)) => done,
        Either::Right(_) => Err(Error::Cancelled),
    }
}

pub async fn sign_in(
    app: &AppHandle,
    state: &AppState,
    email: Option<&str>,
) -> Result<Arc<Mailbox>> {
    let config = config::google().ok_or(Error::NotConfigured)?;
    let loopback = Loopback::bind().await?;
    let redirect_uri = loopback.redirect_uri.clone();
    let pkce = Pkce::new();
    let csrf = random_state();
    let url = auth::authorize_url(&config, &redirect_uri, &pkce.challenge, &csrf, email);
    app.opener()
        .open_url(url.as_str(), None::<&str>)
        .map_err(|e| Error::Auth(e.to_string()))?;

    let code = loopback.wait_for_code(&csrf).await?;
    let tokens =
        auth::exchange_code(&state.http, &config, &code, &pkce.verifier, &redirect_uri).await?;
    let person = auth::fetch_user(&state.http, &tokens).await?;

    let account = account_for(state, person.name, person.email, AccountKind::Gmail)?;
    token_store::save(&account.email, &tokens)?;
    state.accounts.save(account.clone())?;
    let remote = gmail(state, &account, config, tokens);
    open(state, account, remote)
}

fn account_for(
    state: &AppState,
    name: String,
    email: String,
    kind: AccountKind,
) -> Result<Account> {
    match state.accounts.with_email(&email) {
        Some(existing) if discriminant(&existing.kind) == discriminant(&kind) => {
            Ok(Account { kind, ..existing })
        }
        Some(existing) => {
            remove(state, &existing.id)?;
            Ok(Account {
                id: new_id(),
                kind,
                ..existing
            })
        }
        None => Ok(Account::new(new_id(), name, email, kind)),
    }
}

pub async fn add_imap(
    state: &AppState,
    name: String,
    email: String,
    servers: Servers,
    password: String,
    on_signed_in: impl FnOnce(),
) -> Result<Arc<Mailbox>> {
    let imap = Imap::new(servers.clone(), password.clone());
    imap.verify_incoming().await?;
    on_signed_in();
    imap.verify_outgoing().await?;
    let account = account_for(state, name, email, AccountKind::Imap(servers))?;
    password_store::save(&account.id, &password)?;
    state.accounts.save(account.clone())?;
    open(state, account, Remote::Imap(imap))
}

pub fn update(state: &AppState, id: &str, name: String, label: String, notify: bool) -> Result<()> {
    let existing = state.accounts.get(id).ok_or(Error::NotFound("Account"))?;
    let account = Account {
        name,
        label,
        notify,
        ..existing
    };
    if let Ok(mailbox) = state.mailbox(id) {
        mailbox.store.set_account(&account.person())?;
    }
    state.accounts.save(account)
}

pub fn details(state: &AppState, id: &str) -> Result<AccountDetails> {
    let path = state.cache_path(id);
    let details = match state.mailbox(id) {
        Ok(mailbox) => mailbox.store.details()?,
        Err(_) => Store::open(&path)?.details()?,
    };
    Ok(AccountDetails {
        size: fs::metadata(path)?.len(),
        ..details
    })
}

pub fn remove(state: &AppState, id: &str) -> Result<()> {
    let Some(account) = state.accounts.remove(id)? else {
        return Ok(());
    };
    match account.kind {
        AccountKind::Gmail => token_store::delete(&account.email)?,
        AccountKind::Imap(_) => password_store::delete(&account.id)?,
    }
    if let Some(mailbox) = state.remove(id) {
        mailbox.store.clear()?;
    }
    match fs::remove_file(state.cache_path(id)) {
        Err(error) if error.kind() != ErrorKind::NotFound => {
            eprintln!("could not delete the cache for {id}: {error}")
        }
        _ => {}
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::Person;

    fn temp_dir(name: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("mail-session-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("accounts")).unwrap();
        dir
    }

    #[test]
    fn moves_a_single_account_cache_into_the_account_list() {
        let dir = temp_dir("adopt");
        let person = Person {
            name: "Alex Morgan".into(),
            email: "alex@example.com".into(),
        };
        Store::open(&dir.join("mail.sqlite"))
            .unwrap()
            .set_account(&person)
            .unwrap();

        let state = AppState::new(dir.clone()).unwrap();
        adopt_single_account_cache(&state).unwrap();

        let [account] = state.accounts.all().try_into().unwrap();
        assert_eq!(account.person(), person);
        assert!(!dir.join("mail.sqlite").exists());
        let moved = Store::open(&state.cache_path(&account.id)).unwrap();
        assert_eq!(moved.account().unwrap(), Some(person));
    }

    fn servers(host: &str) -> AccountKind {
        AccountKind::Imap(Servers {
            imap_host: host.into(),
            imap_port: 993,
            smtp_host: host.into(),
            smtp_port: 465,
            username: "alex".into(),
        })
    }

    #[test]
    fn signing_in_again_keeps_what_the_user_set() {
        let state = AppState::new(temp_dir("again")).unwrap();
        let mut account = Account::new(
            "a1".into(),
            "Alex".into(),
            "alex@example.com".into(),
            servers("old.example.com"),
        );
        account.label = "Work".into();
        account.notify = false;
        state.accounts.save(account.clone()).unwrap();

        let again = account_for(
            &state,
            "Someone".into(),
            "Alex@example.com".into(),
            servers("new.example.com"),
        )
        .unwrap();
        account.kind = servers("new.example.com");
        assert_eq!(again, account);
    }

    #[test]
    fn updates_and_describes_an_account() {
        let state = AppState::new(temp_dir("update")).unwrap();
        let account = Account::new(
            "a1".into(),
            "Alex".into(),
            "alex@example.com".into(),
            servers("mail.example.com"),
        );
        state.accounts.save(account.clone()).unwrap();
        let remote = Remote::Imap(Imap::new(
            match account.kind.clone() {
                AccountKind::Imap(servers) => servers,
                AccountKind::Gmail => unreachable!(),
            },
            String::new(),
        ));
        let mailbox = open(&state, account, remote).unwrap();

        update(&state, "a1", "Alex M".into(), "Home".into(), false).unwrap();
        let [shown] = current(&state).accounts.try_into().unwrap();
        assert_eq!((shown.label.as_str(), shown.notify), ("Home", false));
        assert_eq!(mailbox.sender().unwrap().name, "Alex M");
        assert!(current(&state).signed_out.is_empty());

        let open_details = details(&state, "a1").unwrap();
        assert!(open_details.size > 0);
        state.remove("a1");
        assert_eq!(current(&state).signed_out.len(), 1);
        assert_eq!(details(&state, "a1").unwrap(), open_details);
        assert!(update(&state, "gone", "".into(), "".into(), true).is_err());
    }

    #[tokio::test]
    async fn cancelling_stops_a_sign_in() {
        let state = AppState::new(temp_dir("cancel")).unwrap();
        let waiting = unless_cancelled(&state, std::future::pending::<Result<()>>());
        let (result, ()) = futures_util::future::join(waiting, async {
            state.sign_in_cancelled.notify_waiters();
        })
        .await;
        assert!(matches!(result, Err(Error::Cancelled)));
        assert_eq!(unless_cancelled(&state, async { Ok(7) }).await.unwrap(), 7);
    }

    #[test]
    fn drops_a_cache_that_never_signed_in() {
        let dir = temp_dir("empty");
        Store::open(&dir.join("mail.sqlite")).unwrap();
        let state = AppState::new(dir.clone()).unwrap();
        adopt_single_account_cache(&state).unwrap();
        assert!(state.accounts.all().is_empty());
        assert!(!dir.join("mail.sqlite").exists());
    }
}
