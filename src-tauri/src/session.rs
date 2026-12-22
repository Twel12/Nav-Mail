use std::{fs, io::ErrorKind, mem::discriminant, sync::Arc};

use tauri::AppHandle;
use tauri_plugin_opener::OpenerExt;

use crate::{
    accounts::new_id,
    auth::{self, Loopback, Pkce, Tokens, password_store, random_state, token_store},
    config::{self, GoogleConfig},
    error::{Error, Result},
    gmail::Gmail,
    imap::Imap,
    model::{Account, AccountKind, Servers, Session},
    remote::Remote,
    state::{AppState, Mailbox},
    store::Store,
};

pub fn current(state: &AppState) -> Session {
    let accounts: Vec<Account> = state
        .mailboxes()
        .iter()
        .map(|mailbox| mailbox.account.clone())
        .collect();
    let waiting = state.waiting();
    let signed_out = state
        .accounts
        .all()
        .into_iter()
        .filter(|account| !accounts.contains(account) && !waiting.contains(account))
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
    let account = Account {
        id: new_id(),
        name: person.name,
        email: person.email,
        kind: AccountKind::Gmail,
    };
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

pub async fn sign_in(app: &AppHandle, state: &AppState) -> Result<Arc<Mailbox>> {
    let config = config::google().ok_or(Error::NotConfigured)?;
    let loopback = Loopback::bind().await?;
    let redirect_uri = loopback.redirect_uri.clone();
    let pkce = Pkce::new();
    let csrf = random_state();
    let url = auth::authorize_url(&config, &redirect_uri, &pkce.challenge, &csrf);
    app.opener()
        .open_url(url.as_str(), None::<&str>)
        .map_err(|e| Error::Auth(e.to_string()))?;

    let code = loopback.wait_for_code(&csrf).await?;
    let tokens =
        auth::exchange_code(&state.http, &config, &code, &pkce.verifier, &redirect_uri).await?;
    let person = auth::fetch_user(&state.http, &tokens).await?;

    let kind = AccountKind::Gmail;
    let account = Account {
        id: id_for(state, &person.email, &kind)?,
        name: person.name,
        email: person.email,
        kind,
    };
    token_store::save(&account.email, &tokens)?;
    state.accounts.save(account.clone())?;
    let remote = gmail(state, &account, config, tokens);
    open(state, account, remote)
}

fn id_for(state: &AppState, email: &str, kind: &AccountKind) -> Result<String> {
    match state.accounts.with_email(email) {
        Some(existing) if discriminant(&existing.kind) == discriminant(kind) => Ok(existing.id),
        Some(existing) => {
            remove(state, &existing.id)?;
            Ok(new_id())
        }
        None => Ok(new_id()),
    }
}

pub async fn add_imap(
    state: &AppState,
    name: String,
    email: String,
    servers: Servers,
    password: String,
) -> Result<Arc<Mailbox>> {
    let imap = Imap::new(servers.clone(), password.clone());
    imap.verify().await?;
    let kind = AccountKind::Imap(servers);
    let account = Account {
        id: id_for(state, &email, &kind)?,
        name,
        email,
        kind,
    };
    password_store::save(&account.id, &password)?;
    state.accounts.save(account.clone())?;
    open(state, account, Remote::Imap(imap))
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
