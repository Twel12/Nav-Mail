use tauri::AppHandle;
use tauri_plugin_opener::OpenerExt;

use crate::{
    auth::{self, Loopback, Pkce, random_state, token_store},
    config,
    error::{Error, Result},
    model::{Person, Session},
    state::AppState,
};

pub fn current(state: &AppState) -> Result<Session> {
    let account = state
        .gmail()
        .ok()
        .map(|_| state.store.account())
        .transpose()?
        .flatten();
    let reason = match (&account, state.store.account()?) {
        (None, Some(saved)) => token_store::load(&saved.email)?
            .filter(|tokens| !tokens.grants(auth::MAIL_SCOPE))
            .map(|_| Error::MissingPermission.to_string()),
        _ => None,
    };
    Ok(Session {
        configured: config::google().is_some(),
        account,
        reason,
    })
}

pub fn restore(state: &AppState) -> Result<bool> {
    let (Some(config), Some(account)) = (config::google(), state.store.account()?) else {
        return Ok(false);
    };
    let Some(tokens) = token_store::load(&account.email)? else {
        return Ok(false);
    };
    if !tokens.grants(auth::MAIL_SCOPE) {
        return Ok(false);
    }
    state.connect(config, &account.email, tokens);
    Ok(true)
}

pub async fn sign_in(app: &AppHandle, state: &AppState) -> Result<Person> {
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

    if state
        .store
        .account()?
        .is_some_and(|a| a.email != person.email)
    {
        state.store.clear()?;
    }
    token_store::save(&person.email, &tokens)?;
    state.store.set_account(&person)?;
    state.connect(config, &person.email, tokens);
    Ok(person)
}

pub fn sign_out(state: &AppState) -> Result<()> {
    if let Some(account) = state.store.account()? {
        token_store::delete(&account.email)?;
    }
    state.disconnect();
    state.store.clear()
}
