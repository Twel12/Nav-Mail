use std::sync::Arc;

use tokio::{sync::Semaphore, task::JoinSet};

use crate::{
    error::{Error, Result},
    gmail::{self, Format, Gmail, SPAM, TRASH},
    model::Thread,
    store::Store,
};

const RECENT_LIMIT: u32 = 150;
const INBOX_LIMIT: u32 = 100;
const TRASH_LIMIT: u32 = 25;
const CONCURRENT_REQUESTS: usize = 4;

pub async fn sync(gmail: &Arc<Gmail>, store: &Store) -> Result<()> {
    let profile = gmail.profile().await?;
    store.replace_labels(&gmail::user_labels(gmail.labels().await?.labels))?;
    match store.history_id()? {
        Some(start) => match gmail.changed_thread_ids(&start).await {
            Ok(ids) => refresh(gmail, store, ids).await?,
            Err(Error::HistoryExpired) => full_sync(gmail, store).await?,
            Err(error) => return Err(error),
        },
        None => full_sync(gmail, store).await?,
    }
    store.set_history_id(&profile.history_id)
}

pub async fn load_full_thread(gmail: &Gmail, store: &Store, id: &str) -> Result<Thread> {
    let thread = gmail
        .thread(id, Format::Full)
        .await?
        .map(|api| gmail::to_thread(api, true))
        .ok_or_else(|| Error::Api {
            status: 404,
            message: "Thread not found".into(),
        })?;
    store.upsert_threads(std::slice::from_ref(&thread))?;
    Ok(thread)
}

async fn full_sync(gmail: &Arc<Gmail>, store: &Store) -> Result<()> {
    let mut ids = gmail.thread_ids(None, RECENT_LIMIT).await?;
    ids.extend(gmail.thread_ids(Some("INBOX"), INBOX_LIMIT).await?);
    ids.extend(gmail.thread_ids(Some(TRASH), TRASH_LIMIT).await?);
    ids.sort();
    ids.dedup();
    let threads = fetch(gmail, ids)
        .await?
        .into_iter()
        .flat_map(|(_, t)| t)
        .collect::<Vec<_>>();
    store.replace_threads(&threads)
}

async fn refresh(gmail: &Arc<Gmail>, store: &Store, ids: Vec<String>) -> Result<()> {
    let mut updated = Vec::new();
    let mut removed = Vec::new();
    for (id, thread) in fetch(gmail, ids).await? {
        match thread {
            Some(thread) => updated.push(thread),
            None => removed.push(id),
        }
    }
    store.upsert_threads(&updated)?;
    store.delete_threads(&removed)
}

async fn fetch(gmail: &Arc<Gmail>, ids: Vec<String>) -> Result<Vec<(String, Option<Thread>)>> {
    let limit = Arc::new(Semaphore::new(CONCURRENT_REQUESTS));
    let mut tasks = JoinSet::new();
    for id in ids {
        let gmail = Arc::clone(gmail);
        let permit = Arc::clone(&limit)
            .acquire_owned()
            .await
            .expect("semaphore is never closed");
        tasks.spawn(async move {
            let _permit = permit;
            let thread = gmail
                .thread(&id, Format::Metadata)
                .await?
                .map(|api| gmail::to_thread(api, false))
                .filter(|thread| !thread.labels.iter().any(|l| l == SPAM));
            Ok::<_, Error>((id, thread))
        });
    }
    let mut results = Vec::new();
    while let Some(result) = tasks.join_next().await {
        results.push(result.expect("sync task panicked")?);
    }
    Ok(results)
}
