use std::{fs, io::ErrorKind, sync::Arc};

use tauri::AppHandle;
use tauri_plugin_opener::OpenerExt;

use crate::{
    accounts::new_id,
    auth::{self, Loopback, Pkce, Tokens, random_state, token_store},
    config::{self, GoogleConfig},
    error::{Error, Result},
    gmail::Gmail,
    model::{Account, Session},
    state::{AppState, Mailbox},
    store::Store,
};

pub fn current(state: &AppState) -> Session {
    let accounts: Vec<Account> = state
        .mailboxes()
        .iter()
        .map(|mailbox| mailbox.account.clone())
        .collect();
    let signed_out = state
        .accounts
        .all()
        .into_iter()
        .filter(|account| !accounts.contains(account))
        .collect();
    Session {
        configured: config::google().is_some(),
        accounts,
        signed_out,
    }
}

pub fn restore(state: &AppState) -> Result<Vec<Arc<Mailbox>>> {
    adopt_single_account_cache(state)?;
    let Some(config) = config::google() else {
        return Ok(Vec::new());
    };
    let mut opened = Vec::new();
    for account in state.accounts.all() {
        let Some(tokens) = token_store::load(&account.email)? else {
            continue;
        };
        if tokens.grants(auth::MAIL_SCOPE) {
            opened.push(open(state, account, config, tokens)?);
        }
    }
    Ok(opened)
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
    };
    fs::rename(&old, state.cache_path(&account.id))?;
    state.accounts.save(account)
}

fn open(
    state: &AppState,
    account: Account,
    config: GoogleConfig,
    tokens: Tokens,
) -> Result<Arc<Mailbox>> {
    let store = Store::open(&state.cache_path(&account.id))?;
    store.set_account(&account.person())?;
    let gmail = Gmail::new(state.http.clone(), config, account.email.clone(), tokens);
    let mailbox = Arc::new(Mailbox::new(account, store, gmail));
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

    let id = state
        .accounts
        .with_email(&person.email)
        .map_or_else(new_id, |account| account.id);
    let account = Account {
        id,
        name: person.name,
        email: person.email,
    };
    token_store::save(&account.email, &tokens)?;
    state.accounts.save(account.clone())?;
    open(state, account, config, tokens)
}

pub fn remove(state: &AppState, id: &str) -> Result<()> {
    let Some(account) = state.accounts.remove(id)? else {
        return Ok(());
    };
    token_store::delete(&account.email)?;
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
