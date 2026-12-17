#[derive(Clone, Copy)]
pub struct GoogleConfig {
    pub client_id: &'static str,
    pub client_secret: &'static str,
}

pub fn google() -> Option<GoogleConfig> {
    let client_id = option_env!("GOOGLE_CLIENT_ID").filter(|id| !id.is_empty())?;
    let client_secret = option_env!("GOOGLE_CLIENT_SECRET").filter(|s| !s.is_empty())?;
    Some(GoogleConfig {
        client_id,
        client_secret,
    })
}
