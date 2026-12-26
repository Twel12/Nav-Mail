use std::{
    collections::HashSet,
    sync::{Arc, Mutex},
    time::Duration,
};

use serde_json::Value;
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::{TcpListener, TcpStream},
};

use super::Gmail;
use crate::{
    auth::Tokens,
    changes,
    config::GoogleConfig,
    error::Error,
    model::{Account, AccountKind, Folder, Message, Person, Thread, ThreadChange},
    remote::Remote,
    state::Mailbox,
    store::Store,
};

const BATCH: &str = "/messages/batchModify";

#[derive(Default)]
struct Fake {
    unread: HashSet<String>,
    calls: Vec<(String, usize)>,
    refuse_batches: Option<u16>,
    refused_thread: Option<String>,
    delay: Duration,
}

impl Fake {
    fn answer(&mut self, path: &str, body: &Value) -> u16 {
        let batch = path == BATCH;
        let messages: Vec<String> = if batch {
            let ids = body["ids"].as_array().unwrap();
            ids.iter().map(|id| id.as_str().unwrap().into()).collect()
        } else {
            let thread = path
                .trim_start_matches("/threads/")
                .trim_end_matches("/modify");
            if self.refused_thread.as_deref() == Some(thread) {
                return 400;
            }
            vec![format!("{thread}-a"), format!("{thread}-b")]
        };
        self.calls.push((path.to_string(), messages.len()));
        if let Some(status) = self.refuse_batches.filter(|_| batch) {
            return status;
        }
        let names = |key: &str| body[key].as_array().unwrap().contains(&"UNREAD".into());
        for id in messages {
            if names("addLabelIds") {
                self.unread.insert(id);
            } else if names("removeLabelIds") {
                self.unread.remove(&id);
            }
        }
        if batch { 204 } else { 200 }
    }

    fn batches(&self) -> Vec<usize> {
        let batches = self.calls.iter().filter(|(path, _)| path == BATCH);
        batches.map(|(_, messages)| *messages).collect()
    }

    fn singles(&self) -> usize {
        self.calls.iter().filter(|(path, _)| path != BATCH).count()
    }
}

async fn handle(mut stream: TcpStream, fake: Arc<Mutex<Fake>>) {
    let mut request = Vec::new();
    let (head, length) = loop {
        let mut chunk = [0; 4096];
        let read = stream.read(&mut chunk).await.unwrap();
        if read == 0 {
            return;
        }
        request.extend_from_slice(&chunk[..read]);
        if let Some(end) = request.windows(4).position(|part| part == b"\r\n\r\n") {
            let head = String::from_utf8(request.drain(..end + 4).collect()).unwrap();
            let length = head
                .lines()
                .find_map(|line| {
                    line.to_lowercase()
                        .strip_prefix("content-length: ")?
                        .parse()
                        .ok()
                })
                .unwrap_or(0);
            break (head, length);
        }
    };
    while request.len() < length {
        let mut chunk = [0; 4096];
        let read = stream.read(&mut chunk).await.unwrap();
        request.extend_from_slice(&chunk[..read]);
    }
    let path = head.split(' ').nth(1).unwrap().to_string();
    let body = serde_json::from_slice(&request).unwrap();
    let delay = fake.lock().unwrap().delay;
    tokio::time::sleep(delay).await;
    let status = fake.lock().unwrap().answer(&path, &body);
    let content = if status == 204 { "" } else { "{}" };
    let response = format!(
        "HTTP/1.1 {status} X\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{content}",
        content.len()
    );
    stream.write_all(response.as_bytes()).await.unwrap();
}

fn thread(id: &str) -> Thread {
    let maya = Person {
        name: "Maya".into(),
        email: "maya@example.com".into(),
    };
    let message = |part: &str| Message {
        id: format!("{id}-{part}"),
        from: maya.clone(),
        to: vec![],
        cc: vec![],
        bcc: vec![],
        reply_to: vec![],
        date: 1,
        snippet: String::new(),
        has_attachments: false,
        draft: false,
        body: None,
        rfc_message_id: None,
        references: None,
        unsubscribe: None,
    };
    Thread {
        id: id.into(),
        subject: "Plans".into(),
        messages: vec![message("a"), message("b")],
        labels: vec![],
        folder: Folder::Inbox,
        unread: true,
        starred: false,
    }
}

fn mailbox(ids: &[String], fake: &Mutex<Fake>) -> Mailbox {
    let account = Account::new(
        "a1".into(),
        "Alex".into(),
        "alex@example.com".into(),
        AccountKind::Gmail,
    );
    let config = GoogleConfig {
        client_id: "",
        client_secret: "",
    };
    let tokens = Tokens {
        access_token: "token".into(),
        refresh_token: String::new(),
        expires_at: i64::MAX,
        scope: String::new(),
    };
    let http = reqwest::Client::builder().no_proxy().build().unwrap();
    let gmail = Gmail::new(http, config, account.email.clone(), tokens);
    let store = Store::in_memory().unwrap();
    let threads: Vec<Thread> = ids.iter().map(|id| thread(id)).collect();
    store.upsert_threads(&threads).unwrap();
    *fake.lock().unwrap() = Fake {
        unread: threads
            .iter()
            .flat_map(|thread| &thread.messages)
            .map(|message| message.id.clone())
            .collect(),
        ..Default::default()
    };
    Mailbox::new(account, store, Remote::Gmail(Arc::new(gmail)))
}

fn unread_here(mailbox: &Mailbox) -> usize {
    let threads = mailbox.store.threads().unwrap();
    threads.iter().filter(|thread| thread.unread).count()
}

fn ids(count: usize) -> Vec<String> {
    (0..count).map(|i| format!("t{i}")).collect()
}

fn queue(mailbox: &Mailbox, ids: &[String], unread: bool) {
    let ids: Vec<&str> = ids.iter().map(String::as_str).collect();
    changes::queue(mailbox, &ids, &ThreadChange::mark(unread)).unwrap();
}

#[tokio::test]
async fn marks_gmail_threads() {
    let listener = TcpListener::bind(super::client::FAKE_ADDRESS)
        .await
        .unwrap();
    let fake = Arc::new(Mutex::new(Fake::default()));
    let served = Arc::clone(&fake);
    tokio::spawn(async move {
        while let Ok((stream, _)) = listener.accept().await {
            tokio::spawn(handle(stream, Arc::clone(&served)));
        }
    });
    sends_marks_in_batches(&fake).await;
    leaves_other_mail_alone(&fake).await;
    tries_each_when_a_batch_is_refused(&fake).await;
    keeps_marks_while_gmail_is_busy(&fake).await;
    keeps_the_latest_choice(&fake).await;
}

async fn sends_marks_in_batches(fake: &Mutex<Fake>) {
    let ids = ids(1201);
    let mailbox = mailbox(&ids, fake);
    queue(&mailbox, &ids, false);
    changes::push(&mailbox, |id, error| panic!("{id}: {error}"))
        .await
        .unwrap();
    assert!(fake.lock().unwrap().unread.is_empty());
    assert_eq!(fake.lock().unwrap().batches(), [1000, 1000, 402]);
    assert_eq!(fake.lock().unwrap().singles(), 0);
    assert_eq!(unread_here(&mailbox), 0);
    assert!(mailbox.store.queued_changes().unwrap().is_empty());

    queue(&mailbox, &ids, true);
    changes::push(&mailbox, |id, error| panic!("{id}: {error}"))
        .await
        .unwrap();
    assert_eq!(fake.lock().unwrap().unread.len(), 2402);
    assert_eq!(unread_here(&mailbox), 1201);
}

async fn leaves_other_mail_alone(fake: &Mutex<Fake>) {
    let ids = ids(10);
    let mailbox = mailbox(&ids, fake);
    queue(&mailbox, &ids[..3], false);
    changes::push(&mailbox, |id, error| panic!("{id}: {error}"))
        .await
        .unwrap();
    assert_eq!(fake.lock().unwrap().unread.len(), 14);
    assert_eq!(unread_here(&mailbox), 7);

    let calls = fake.lock().unwrap().calls.len();
    queue(&mailbox, &ids[..3], false);
    changes::push(&mailbox, |id, error| panic!("{id}: {error}"))
        .await
        .unwrap();
    assert_eq!(fake.lock().unwrap().calls.len(), calls);
}

async fn tries_each_when_a_batch_is_refused(fake: &Mutex<Fake>) {
    let ids = ids(5);
    let mailbox = mailbox(&ids, fake);
    fake.lock().unwrap().refuse_batches = Some(400);
    fake.lock().unwrap().refused_thread = Some("t2".into());
    queue(&mailbox, &ids, false);
    let mut refused = Vec::new();
    changes::push(&mailbox, |id, _| refused.push(id.to_string()))
        .await
        .unwrap();
    assert_eq!(refused, ["t2"]);
    assert_eq!(fake.lock().unwrap().unread.len(), 2);
    assert_eq!(unread_here(&mailbox), 1);
    assert!(mailbox.store.queued_changes().unwrap().is_empty());
}

async fn keeps_marks_while_gmail_is_busy(fake: &Mutex<Fake>) {
    let ids = ids(5);
    let mailbox = mailbox(&ids, fake);
    fake.lock().unwrap().refuse_batches = Some(503);
    queue(&mailbox, &ids, false);
    let failed = changes::push(&mailbox, |id, error| panic!("{id}: {error}")).await;
    assert!(matches!(failed, Err(Error::Api { status: 503, .. })));
    assert_eq!(mailbox.store.queued_changes().unwrap().len(), 5);
    assert!(!mailbox.store.shown_thread("t0").unwrap().unwrap().unread);

    fake.lock().unwrap().refuse_batches = None;
    changes::push(&mailbox, |id, error| panic!("{id}: {error}"))
        .await
        .unwrap();
    assert!(fake.lock().unwrap().unread.is_empty());
    assert_eq!(unread_here(&mailbox), 0);
}

async fn keeps_the_latest_choice(fake: &Mutex<Fake>) {
    let ids = ids(5);
    let mailbox = mailbox(&ids, fake);
    fake.lock().unwrap().delay = Duration::from_millis(200);
    queue(&mailbox, &ids, false);
    let (pushed, ()) = tokio::join!(
        changes::push(&mailbox, |id, error| panic!("{id}: {error}")),
        async {
            tokio::time::sleep(Duration::from_millis(100)).await;
            queue(&mailbox, &ids[..1], true);
        }
    );
    pushed.unwrap();
    assert!(mailbox.store.shown_thread("t0").unwrap().unwrap().unread);
    changes::push(&mailbox, |id, error| panic!("{id}: {error}"))
        .await
        .unwrap();
    assert_eq!(fake.lock().unwrap().unread.len(), 2);
    assert_eq!(unread_here(&mailbox), 1);
    assert!(mailbox.store.queued_changes().unwrap().is_empty());
}
