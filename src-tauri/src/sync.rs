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
const SPAM_LIMIT: u32 = 25;
const BACKFILL_PAGE: u32 = 100;
const BACKFILL_LIMIT: usize = 2000;
const CONCURRENT_REQUESTS: usize = 4;

pub async fn sync(gmail: &Arc<Gmail>, store: &Store) -> Result<bool> {
    let profile = gmail.profile().await?;
    store.replace_labels(&gmail::user_labels(gmail.labels().await?.labels))?;
    let changed = match store.history_id()? {
        Some(start) => match gmail.changed_thread_ids(&start).await {
            Ok(ids) => {
                let changed = !ids.is_empty();
                refresh(gmail, store, ids).await?;
                changed
            }
            Err(Error::HistoryExpired) => {
                full_sync(gmail, store).await?;
                true
            }
            Err(error) => return Err(error),
        },
        None => {
            full_sync(gmail, store).await?;
            true
        }
    };
    store.set_history_id(&profile.history_id)?;
    Ok(backfill(gmail, store).await? || changed)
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
    let recent = gmail.thread_page(None, RECENT_LIMIT, None).await?;
    let mut ids = recent.ids;
    ids.extend(
        gmail
            .thread_page(Some("INBOX"), INBOX_LIMIT, None)
            .await?
            .ids,
    );
    ids.extend(gmail.thread_page(Some(TRASH), TRASH_LIMIT, None).await?.ids);
    ids.extend(gmail.thread_page(Some(SPAM), SPAM_LIMIT, None).await?.ids);
    ids.sort();
    ids.dedup();
    let threads = fetch(gmail, ids)
        .await?
        .into_iter()
        .flat_map(|(_, t)| t)
        .collect::<Vec<_>>();
    store.upsert_threads(&threads)?;
    store.set_backfill_token(recent.next_page_token.as_deref())
}

async fn backfill(gmail: &Arc<Gmail>, store: &Store) -> Result<bool> {
    let Some(token) = store.backfill_token()? else {
        return Ok(false);
    };
    if store.thread_count()? >= BACKFILL_LIMIT {
        store.set_backfill_token(None)?;
        return Ok(false);
    }
    let page = gmail.thread_page(None, BACKFILL_PAGE, Some(&token)).await?;
    let threads = fetch(gmail, page.ids)
        .await?
        .into_iter()
        .flat_map(|(_, t)| t)
        .collect::<Vec<_>>();
    store.upsert_threads(&threads)?;
    store.set_backfill_token(page.next_page_token.as_deref())?;
    Ok(!threads.is_empty())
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
                .map(|api| gmail::to_thread(api, false));
            Ok::<_, Error>((id, thread))
        });
    }
    let mut results = Vec::new();
    while let Some(result) = tasks.join_next().await {
        results.push(result.expect("sync task panicked")?);
    }
    Ok(results)
}
