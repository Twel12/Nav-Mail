use std::time::{Duration, SystemTime, UNIX_EPOCH};

use futures_util::TryStreamExt;

use super::{Imap, connection::Connection};
use crate::{
    changes, imap,
    mime::Outgoing,
    model::{
        Account, AccountKind, Category, Draft, Folder, Person, Scheduled, Servers, Thread,
        ThreadChange,
    },
    reminders,
    remote::{self, Remote, Synced},
    scheduled::{self, Sent},
    snooze,
    state::Mailbox,
    store::Store,
};

const ME: &str = "alex@example.com";

fn servers(user: &str) -> Servers {
    Servers {
        imap_host: "127.0.0.1".into(),
        imap_port: 3993,
        smtp_host: "127.0.0.1".into(),
        smtp_port: 3025,
        username: user.into(),
    }
}

fn alex() -> Imap {
    Imap::new(servers("alex"), "secret".into())
}

fn message(from: &str, subject: &str, id: &str, extra: &str, day: usize, body: &str) -> String {
    format!(
        "From: {from}\r\nTo: Alex <{ME}>\r\nSubject: {subject}\r\nMessage-ID: <{id}>\r\n{extra}\
         Date: {} Dec 2025 {:02}:{:02}:00 +0000\r\nMIME-Version: 1.0\r\n\
         Content-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: 8bit\r\n\r\n{body}\r\n",
        1 + day / 24,
        day % 24,
        day % 60,
    )
}

fn from_bob(subject: &str, id: &str, day: usize, body: &str) -> String {
    message("Bob <bob@example.com>", subject, id, "", day, body)
}

fn reply_to(parent: &str) -> String {
    format!("In-Reply-To: <{parent}>\r\nReferences: <{parent}>\r\n")
}

const PIXEL: &str = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

fn with_image() -> String {
    format!(
        "From: Bob <bob@example.com>\r\nTo: {ME}\r\nSubject: Logo preview\r\n\
         Message-ID: <logo@example.com>\r\nDate: 11 Dec 2025 08:00:00 +0000\r\nMIME-Version: 1.0\r\n\
         Content-Type: multipart/mixed; boundary=outer\r\n\r\n\
         --outer\r\nContent-Type: multipart/related; boundary=inner\r\n\r\n\
         --inner\r\nContent-Type: text/html; charset=utf-8\r\n\r\n<p>Here it is</p><img src=\"cid:logo@x\">\r\n\
         --inner\r\nContent-Type: image/png\r\nContent-ID: <logo@x>\r\n\
         Content-Disposition: inline; filename=logo.png\r\nContent-Transfer-Encoding: base64\r\n\r\n{PIXEL}\r\n\
         --inner--\r\n--outer\r\nContent-Type: application/pdf; name=brief.pdf\r\n\
         Content-Disposition: attachment; filename=brief.pdf\r\nContent-Transfer-Encoding: base64\r\n\r\n\
         JVBERi0xLjQK\r\n--outer--\r\n"
    )
}

fn draft(subject: &str, body: &str) -> Draft {
    Draft {
        to: "bob@example.com".into(),
        cc: String::new(),
        bcc: String::new(),
        subject: subject.into(),
        body: body.into(),
        html: String::new(),
        attachments: Vec::new(),
        calendar: String::new(),
    }
}

fn moved(folder: Folder) -> ThreadChange {
    ThreadChange {
        folder: Some(folder),
        ..Default::default()
    }
}

fn read() -> ThreadChange {
    ThreadChange {
        unread: Some(false),
        ..Default::default()
    }
}

fn now() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_millis() as i64
}

struct Server {
    admin: Connection,
    bob: Connection,
    mailbox: Mailbox,
    me: Person,
}

impl Server {
    async fn uids(&mut self, mailbox: &str, query: &str) -> Vec<u32> {
        self.admin.select(mailbox).await.unwrap();
        let mut found: Vec<u32> = self
            .admin
            .uid_search(query)
            .await
            .unwrap()
            .into_iter()
            .collect();
        found.sort();
        found
    }

    async fn flags(&mut self, uid: u32) -> String {
        self.admin.select("INBOX").await.unwrap();
        let fetched: Vec<_> = self
            .admin
            .uid_fetch(uid.to_string(), "FLAGS")
            .await
            .unwrap()
            .try_collect()
            .await
            .unwrap();
        format!("{:?}", fetched[0].flags().collect::<Vec<_>>())
    }

    async fn store_flag(&mut self, query: &str, flags: &str) {
        let uid = self.uids("INBOX", query).await[0];
        self.admin
            .uid_store(uid.to_string(), flags)
            .await
            .unwrap()
            .try_collect::<Vec<_>>()
            .await
            .unwrap();
    }

    async fn append(&mut self, raw: String) {
        self.admin.append("INBOX", None, None, raw).await.unwrap();
    }

    fn store(&self) -> &Store {
        &self.mailbox.store
    }

    async fn sync(&self) -> Synced {
        imap::sync(&alex(), self.store(), ME).await.unwrap()
    }

    async fn search(&self, query: &str) -> Vec<Thread> {
        imap::search(&alex(), self.store(), query).await.unwrap()
    }

    async fn modify(&self, id: &str, change: ThreadChange) {
        imap::modify(&alex(), self.store(), ME, id, &change)
            .await
            .unwrap();
    }

    async fn push(&self) {
        changes::push(&self.mailbox, |id, error| panic!("{id}: {error}"))
            .await
            .unwrap();
        assert!(self.store().queued_changes().unwrap().is_empty());
    }

    fn thread(&self, subject: &str) -> Thread {
        let mut found: Vec<Thread> = self
            .store()
            .threads()
            .unwrap()
            .into_iter()
            .filter(|thread| thread.subject == subject)
            .collect();
        assert_eq!(found.len(), 1, "threads titled {subject}");
        found.remove(0)
    }

    fn has_thread(&self, subject: &str) -> bool {
        self.store()
            .threads()
            .unwrap()
            .iter()
            .any(|thread| thread.subject == subject)
    }
}

async fn connect() -> Server {
    reqwest::Client::new()
        .post("http://127.0.0.1:8080/api/service/reset")
        .send()
        .await
        .and_then(|response| response.error_for_status())
        .expect("GreenMail is not running, see CONTRIBUTING.md");
    let account = Account::new(
        "alex".into(),
        "Alex".into(),
        ME.into(),
        AccountKind::Imap(servers("alex")),
    );
    let store = Store::in_memory().unwrap();
    store.set_account(&account.person()).unwrap();
    Server {
        admin: alex().connect().await.unwrap(),
        bob: Imap::new(servers("bob"), "secret".into())
            .connect()
            .await
            .unwrap(),
        mailbox: Mailbox::new(account, store, Remote::Imap(alex())),
        me: Person {
            name: "Alex".into(),
            email: ME.into(),
        },
    }
}

#[tokio::test(flavor = "multi_thread")]
#[ignore = "needs a local GreenMail server, see CONTRIBUTING.md"]
async fn works_against_a_real_imap_server() {
    let mut server = connect().await;
    syncs_searches_and_backfills(&mut server).await;
    shows_inline_images(&server).await;
    moves_and_flags_threads(&mut server).await;
    picks_up_changes_made_elsewhere(&mut server).await;
    saves_and_deletes_drafts(&mut server).await;
    sends_replies(&mut server).await;
    notices_new_mail(&mut server).await;
    snoozes_threads(&mut server).await;
    sends_scheduled_mail(&mut server).await;
    reminds_and_holds_mail_until_a_reply(&mut server).await;
    blocks_senders(&mut server).await;
    files_senders_into_categories(&mut server).await;
    syncs_custom_folders(&mut server).await;
    keeps_muted_threads_out_of_the_inbox(&mut server).await;
    queues_changes_until_pushed(&mut server).await;
    marks_many_threads_together(&mut server).await;
    stays_read_while_opened_synced_and_searched(&mut server).await;
    reports_marks_the_server_refuses(&mut server).await;
}

async fn syncs_searches_and_backfills(server: &mut Server) {
    for i in 0..230 {
        let body = match i {
            0 => "the pineapple shipment is late".to_string(),
            1 => "un café crème, s'il vous plaît".to_string(),
            _ => format!("filler body {i}"),
        };
        let raw = from_bob(
            &format!("Filler {i}"),
            &format!("f{i}@example.com"),
            i,
            &body,
        );
        server.append(raw).await;
    }
    server
        .append(from_bob(
            "Project kickoff",
            "k1@example.com",
            230,
            "Kickoff on Monday?",
        ))
        .await;
    server
        .append(message(
            "Carol <carol@example.com>",
            "Re: Project kickoff",
            "k2@example.com",
            &reply_to("k1@example.com"),
            231,
            "Monday works",
        ))
        .await;
    server.append(with_image()).await;

    server.sync().await;
    assert_eq!(server.store().threads().unwrap().len(), 199);
    let kickoff = server.thread("Project kickoff");
    assert_eq!(kickoff.messages.len(), 2);
    assert!(kickoff.unread);

    assert_eq!(subjects(&server.search("pineapple").await), ["Filler 0"]);
    assert!(server.has_thread("Filler 0"));
    let monday = server.search("Monday").await;
    assert_eq!(subjects(&monday), ["Project kickoff"]);
    assert_eq!(monday[0].messages.len(), 2);
    assert_eq!(subjects(&server.search("café").await), ["Filler 1"]);
    assert!(server.search("zzqx").await.is_empty());

    assert!(imap::backfill(&alex(), server.store()).await.unwrap());
    assert_eq!(server.store().threads().unwrap().len(), 232);
    assert!(!imap::backfill(&alex(), server.store()).await.unwrap());
}

fn subjects(threads: &[Thread]) -> Vec<&str> {
    threads
        .iter()
        .map(|thread| thread.subject.as_str())
        .collect()
}

async fn shows_inline_images(server: &Server) {
    let image = server.thread("Logo preview");
    let loaded = imap::load_thread(&alex(), server.store(), &image.id)
        .await
        .unwrap();
    let body = loaded.messages[0].body.as_ref().unwrap();
    assert!(
        body.html
            .as_deref()
            .unwrap()
            .contains("<img src=\"data:image/png;base64,")
    );
    let names: Vec<&str> = body
        .attachments
        .iter()
        .map(|a| a.filename.as_str())
        .collect();
    assert_eq!(names, ["brief.pdf"]);
}

async fn moves_and_flags_threads(server: &mut Server) {
    let kickoff = server.thread("Project kickoff");
    let in_inbox = "HEADER Subject \"Project kickoff\"";
    let uids = server.uids("INBOX", in_inbox).await;
    assert_eq!(uids.len(), 2);

    server.modify(&kickoff.id, read()).await;
    for uid in &uids {
        assert!(server.flags(*uid).await.contains("Seen"));
    }
    server
        .modify(
            &kickoff.id,
            ThreadChange {
                starred: Some(true),
                ..Default::default()
            },
        )
        .await;
    assert!(server.flags(uids[1]).await.contains("Flagged"));

    server.modify(&kickoff.id, moved(Folder::Archive)).await;
    assert!(server.uids("INBOX", in_inbox).await.is_empty());
    assert_eq!(server.uids("Archive", "ALL").await.len(), 2);
    server.sync().await;
    let archived = server.thread("Project kickoff");
    assert_eq!(archived.folder, Folder::Archive);
    assert_eq!(archived.messages.len(), 2);
    assert!(!archived.unread && archived.starred);

    server.modify(&kickoff.id, moved(Folder::Inbox)).await;
    assert_eq!(server.uids("INBOX", in_inbox).await.len(), 2);

    server.modify(&kickoff.id, moved(Folder::Archive)).await;
    server.modify(&kickoff.id, moved(Folder::Inbox)).await;
    assert_eq!(server.uids("INBOX", in_inbox).await.len(), 2);
    server.sync().await;
    assert_eq!(server.thread("Project kickoff").folder, Folder::Inbox);
}

async fn picks_up_changes_made_elsewhere(server: &mut Server) {
    server
        .store_flag("HEADER Subject \"Filler 229\"", "+FLAGS.SILENT (\\Seen)")
        .await;
    server
        .store_flag("HEADER Subject \"Filler 228\"", "+FLAGS.SILENT (\\Deleted)")
        .await;
    server
        .admin
        .expunge()
        .await
        .unwrap()
        .try_collect::<Vec<_>>()
        .await
        .unwrap();
    server.sync().await;
    assert!(!server.thread("Filler 229").unread);
    assert!(!server.has_thread("Filler 228"));
}

async fn saves_and_deletes_drafts(server: &mut Server) {
    let first = draft("Draft test", "first version");
    let saved = imap::save_draft(
        &alex(),
        server.store(),
        &Outgoing::new(&server.me, &first),
        None,
    )
    .await
    .unwrap();
    let second = draft("Draft test", "second version");
    let saved = imap::save_draft(
        &alex(),
        server.store(),
        &Outgoing::new(&server.me, &second),
        Some(&saved),
    )
    .await
    .unwrap();
    assert_eq!(server.uids("Drafts", "ALL").await.len(), 1);

    server.sync().await;
    let drafted = server.thread("Draft test");
    assert!(drafted.messages[0].draft);
    let opened = imap::open_draft(&alex(), server.store(), &drafted.messages[0].id)
        .await
        .unwrap();
    assert_eq!(opened.subject, "Draft test");

    imap::delete_draft(&alex(), server.store(), &saved)
        .await
        .unwrap();
    assert!(server.uids("Drafts", "ALL").await.is_empty());
    server.sync().await;
    assert!(!server.has_thread("Draft test"));
}

async fn sends_replies(server: &mut Server) {
    let kickoff = server.thread("Project kickoff");
    let answer = draft("Re: Project kickoff", "See you Monday");
    let outgoing = Outgoing::new(&server.me, &answer).in_thread(&kickoff);
    let raw = imap::send(&alex(), &outgoing).await.unwrap();
    let sent = imap::file_sent(&alex(), server.store(), &outgoing, &raw, None)
        .await
        .unwrap();
    assert_eq!(sent.id, kickoff.id);
    assert_eq!(sent.messages.len(), 3);
    assert_eq!(server.uids("Sent", "ALL").await.len(), 1);

    tokio::time::sleep(Duration::from_millis(500)).await;
    server.bob.select("INBOX").await.unwrap();
    let delivered = server
        .bob
        .uid_search("HEADER In-Reply-To \"k2@example.com\"")
        .await
        .unwrap();
    assert_eq!(delivered.len(), 1);

    server.sync().await;
    assert_eq!(server.thread("Project kickoff").messages.len(), 3);
}

async fn notices_new_mail(server: &mut Server) {
    let uid_next = server.admin.select("INBOX").await.unwrap().uid_next;
    let watcher = tokio::spawn(async move {
        alex()
            .wait_for_change(uid_next, Duration::from_secs(20))
            .await
    });
    tokio::time::sleep(Duration::from_secs(1)).await;
    server
        .append(from_bob(
            "Late news",
            "late@example.com",
            239,
            "just arrived",
        ))
        .await;
    assert!(watcher.await.unwrap().unwrap().changed);

    let synced = server.sync().await;
    let subjects: Vec<&str> = synced.new_mail.iter().map(|m| m.subject.as_str()).collect();
    assert_eq!(subjects, ["Late news"]);
}

async fn snoozes_threads(server: &mut Server) {
    let late = server.thread("Late news");
    let only_late = "HEADER Message-ID \"late@example.com\"";
    server.modify(&late.id, read()).await;

    snooze::snooze(&server.mailbox, &late.id, now() + 1500).unwrap();
    server.push().await;
    assert!(server.uids("INBOX", only_late).await.is_empty());
    assert_eq!(server.uids("Archive", only_late).await.len(), 1);
    assert!(snooze::wake(&server.mailbox, now()).unwrap().is_empty());

    let woken = snooze::wake(&server.mailbox, now() + 2000).unwrap();
    server.push().await;
    assert_eq!(woken, ["Late news"]);
    assert_eq!(
        server
            .uids("INBOX", &format!("UNSEEN {only_late}"))
            .await
            .len(),
        1
    );
    assert!(server.store().snoozes().unwrap().is_empty());
    server.sync().await;
    let back = server.thread("Late news");
    assert_eq!((back.folder, back.unread), (Folder::Inbox, true));
    assert_eq!(back.messages.len(), 1);

    snooze::snooze(&server.mailbox, &back.id, now() + 3_600_000).unwrap();
    server.push().await;
    server
        .append(message(
            "Bob <bob@example.com>",
            "Re: Late news",
            "late2@example.com",
            &reply_to("late@example.com"),
            240,
            "any update?",
        ))
        .await;
    server.sync().await;
    assert!(snooze::wake(&server.mailbox, now()).unwrap().is_empty());
    assert!(server.store().snoozes().unwrap().is_empty());
    assert_eq!(server.thread("Late news").folder, Folder::Inbox);
}

async fn sends_scheduled_mail(server: &mut Server) {
    let kickoff = server.thread("Project kickoff");
    let due = Scheduled {
        id: "due".into(),
        thread_id: Some(kickoff.id.clone()),
        draft: draft("Re: Project kickoff", "Running ten minutes late"),
        send_at: now() - 1000,
        remind_at: Some(now() + 60_000),
        unless_after: None,
        held: false,
    };
    let later = Scheduled {
        id: "later".into(),
        thread_id: None,
        draft: draft("Next quarter", "Let's plan"),
        send_at: now() + 3_600_000,
        remind_at: None,
        unless_after: None,
        held: false,
    };
    server.store().schedule(&due).unwrap();
    server.store().schedule(&later).unwrap();

    assert_eq!(
        scheduled::send_due(&server.mailbox, now(), true)
            .await
            .unwrap(),
        Sent {
            sent: 1,
            held: vec![]
        }
    );
    let left: Vec<String> = server
        .store()
        .scheduled()
        .unwrap()
        .into_iter()
        .map(|s| s.id)
        .collect();
    assert_eq!(left, ["later"]);
    assert_eq!(server.uids("Sent", "BODY \"ten minutes\"").await.len(), 1);
    tokio::time::sleep(Duration::from_millis(500)).await;
    server.bob.select("INBOX").await.unwrap();
    let delivered = server.bob.uid_search("BODY \"ten minutes\"").await.unwrap();
    assert_eq!(delivered.len(), 1);

    server.sync().await;
    assert_eq!(server.thread("Project kickoff").messages.len(), 4);
}

async fn queues_changes_until_pushed(server: &mut Server) {
    let kickoff = server.thread("Project kickoff");
    let change = |folder, starred| ThreadChange {
        folder: Some(folder),
        starred: Some(starred),
        ..Default::default()
    };
    let in_inbox = server.uids("INBOX", "SUBJECT \"Project kickoff\"").await;
    changes::queue(
        &server.mailbox,
        &[&kickoff.id],
        &change(Folder::Trash, true),
    )
    .unwrap();
    server.sync().await;
    let shown = server.store().shown_thread(&kickoff.id).unwrap().unwrap();
    assert_eq!((shown.folder, shown.starred), (Folder::Trash, true));
    assert_eq!(
        server.uids("INBOX", "SUBJECT \"Project kickoff\"").await,
        in_inbox
    );

    let undo = change(kickoff.folder, kickoff.starred);
    changes::queue(&server.mailbox, &[&kickoff.id], &undo).unwrap();
    server.push().await;
    assert_eq!(
        server.uids("INBOX", "SUBJECT \"Project kickoff\"").await,
        in_inbox
    );

    changes::queue(
        &server.mailbox,
        &[&kickoff.id],
        &change(Folder::Archive, false),
    )
    .unwrap();
    server.push().await;
    assert_eq!(server.thread("Project kickoff").folder, Folder::Archive);
    assert!(
        server
            .uids("INBOX", "SUBJECT \"Project kickoff\"")
            .await
            .is_empty()
    );
}

async fn marks_many_threads_together(server: &mut Server) {
    let threads: Vec<Thread> = server
        .store()
        .threads()
        .unwrap()
        .into_iter()
        .filter(|thread| thread.folder == Folder::Inbox)
        .collect();
    assert!(threads.len() > 150);
    let ids: Vec<&str> = threads.iter().map(|thread| thread.id.as_str()).collect();
    for unread in [true, false] {
        changes::queue(&server.mailbox, &ids, &ThreadChange::mark(unread)).unwrap();
        let started = std::time::Instant::now();
        server.push().await;
        assert!(started.elapsed() < Duration::from_secs(5));
        let unseen = server.uids("INBOX", "UNSEEN").await.len();
        assert_eq!(unseen > 0, unread);
        server.sync().await;
        for id in &ids {
            let stored = server.store().thread_without_bodies(id).unwrap().unwrap();
            assert_eq!(stored.unread, unread);
        }
    }
}

async fn stays_read_while_opened_synced_and_searched(server: &mut Server) {
    for i in 0..600 {
        let id = format!("bulk{i}@example.com");
        server
            .append(from_bob(&format!("Bulk {i}"), &id, 240 + i % 400, "walrus"))
            .await;
    }
    server.sync().await;
    let bulk: Vec<String> = server
        .store()
        .threads()
        .unwrap()
        .into_iter()
        .filter(|thread| thread.subject.starts_with("Bulk "))
        .map(|thread| thread.id)
        .collect();
    assert_eq!(bulk.len(), 600);
    let all: Vec<&str> = bulk.iter().map(String::as_str).collect();
    for round in all.chunks(120) {
        server
            .store()
            .with(|db| db.execute("DELETE FROM bodies", []))
            .unwrap();
        changes::queue(&server.mailbox, round, &ThreadChange::mark(false)).unwrap();
        let shared = &*server;
        let opened = round[..20]
            .iter()
            .map(|id| async move { remote::load_thread(&shared.mailbox, id).await.unwrap() });
        tokio::join!(
            futures_util::future::join_all(opened),
            shared.push(),
            shared.search("walrus"),
            async {
                let _syncing = shared.mailbox.sync_lock.lock().await;
                shared.sync().await;
            },
        );
    }
    server.sync().await;
    for id in &all {
        let thread = server.store().thread_without_bodies(id).unwrap().unwrap();
        assert!(!thread.unread, "{} went back to unread", thread.subject);
    }
    assert!(
        server
            .uids("INBOX", "UNSEEN SUBJECT \"Bulk\"")
            .await
            .is_empty()
    );
}

async fn reports_marks_the_server_refuses(server: &mut Server) {
    server.admin.select("INBOX").await.unwrap();
    let refused = imap::ops::set_flags(&mut server.admin, "1", "+BOGUS (\\Seen)").await;
    assert!(refused.is_err());
}

async fn reminds_and_holds_mail_until_a_reply(server: &mut Server) {
    let sent = remote::send(
        &server.mailbox,
        &draft("Signed contract", "Could you send it over?"),
        None,
        None,
        Some(now() + 1000),
    )
    .await
    .unwrap()
    .unwrap();
    assert!(!reminders::check(&server.mailbox, now()).unwrap().changed);
    server.sync().await;
    let due = reminders::check(&server.mailbox, now() + 2000).unwrap().due;
    assert_eq!(due, ["Signed contract"]);

    let nudge = Scheduled {
        id: "nudge".into(),
        thread_id: Some(sent.id.clone()),
        draft: draft("Re: Signed contract", "Any news?"),
        send_at: now() - 1000,
        remind_at: None,
        unless_after: Some(0),
        held: false,
    };
    server.store().schedule(&nudge).unwrap();
    let waiting = scheduled::send_due(&server.mailbox, now(), false).await;
    assert_eq!(waiting.unwrap(), Sent::default());

    let id = sent.messages[0].rfc_message_id.as_deref().unwrap();
    let id = id.trim_matches(['<', '>']);
    server
        .append(message(
            "Bob <bob@example.com>",
            "Re: Signed contract",
            "contract-reply@example.com",
            &reply_to(id),
            250,
            "attached",
        ))
        .await;
    server.sync().await;
    assert!(reminders::check(&server.mailbox, now()).unwrap().changed);
    assert!(
        server
            .store()
            .reminders()
            .unwrap()
            .iter()
            .all(|reminder| reminder.thread_id != sent.id)
    );
    let done = scheduled::send_due(&server.mailbox, now(), true)
        .await
        .unwrap();
    assert_eq!(done.sent, 0);
    assert_eq!(done.held, ["Re: Signed contract"]);
    let kept = server.store().unschedule("nudge").unwrap().unwrap();
    assert!(kept.held);
}

async fn blocks_senders(server: &mut Server) {
    remote::block(&server.mailbox, "Ads@Example.com")
        .await
        .unwrap();
    server
        .append(message(
            "Ads <ads@example.com>",
            "Huge sale",
            "ad1@example.com",
            "",
            241,
            "buy now",
        ))
        .await;
    server
        .append(from_bob("Lunch?", "lunch@example.com", 242, "noon?"))
        .await;
    let synced = server.sync().await;
    let notified: Vec<&str> = synced.new_mail.iter().map(|m| m.subject.as_str()).collect();
    assert_eq!(notified, ["Lunch?"]);
    let ad = "HEADER Message-ID \"ad1@example.com\"";
    assert!(server.uids("INBOX", ad).await.is_empty());
    assert_eq!(server.uids("Junk", ad).await.len(), 1);
    let spam = server.thread("Huge sale");
    assert_eq!(spam.folder, Folder::Spam);

    server.modify(&spam.id, moved(Folder::Inbox)).await;
    server.sync().await;
    assert_eq!(server.thread("Huge sale").folder, Folder::Inbox);
    assert_eq!(server.uids("INBOX", ad).await.len(), 1);

    remote::unblock(&server.mailbox, "ads@example.com")
        .await
        .unwrap();
    assert!(remote::blocked(&server.mailbox).await.unwrap().is_empty());
}

async fn files_senders_into_categories(server: &mut Server) {
    remote::categorize(&server.mailbox, "Bob@example.com", Category::Updates)
        .await
        .unwrap();
    assert!(
        server
            .thread("Lunch?")
            .labels
            .contains(&"CATEGORY_UPDATES".to_string())
    );
    server
        .append(from_bob(
            "Weekly report",
            "report@example.com",
            243,
            "numbers",
        ))
        .await;
    server.sync().await;
    assert!(
        server
            .thread("Weekly report")
            .labels
            .contains(&"CATEGORY_UPDATES".to_string())
    );
    assert!(
        server
            .thread("Lunch?")
            .labels
            .contains(&"CATEGORY_UPDATES".to_string())
    );
}

async fn syncs_custom_folders(server: &mut Server) {
    server.admin.create("Receipts").await.unwrap();
    server
        .admin
        .append(
            "Receipts",
            None,
            None,
            from_bob("Invoice 12", "invoice@example.com", 244, "paid"),
        )
        .await
        .unwrap();
    server.sync().await;
    let labels = server.store().labels().unwrap();
    assert!(labels.iter().any(|label| label.id == "Receipts"));
    let invoice = server.thread("Invoice 12");
    assert_eq!(invoice.folder, Folder::Archive);
    assert!(invoice.labels.contains(&"Receipts".to_string()));

    server.modify(&invoice.id, moved(Folder::Inbox)).await;
    let found = "HEADER Message-ID \"invoice@example.com\"";
    assert!(server.uids("Receipts", found).await.is_empty());
    assert_eq!(server.uids("INBOX", found).await.len(), 1);
    assert!(
        !server
            .thread("Invoice 12")
            .labels
            .contains(&"Receipts".to_string())
    );
    server.sync().await;
    assert_eq!(server.thread("Invoice 12").folder, Folder::Inbox);

    server.admin.rename("Receipts", "Paid").await.unwrap();
    server.sync().await;
    let labels: Vec<String> = server
        .store()
        .labels()
        .unwrap()
        .into_iter()
        .map(|label| label.id)
        .collect();
    assert_eq!(labels, ["Paid"]);
}

async fn keeps_muted_threads_out_of_the_inbox(server: &mut Server) {
    let lunch = server.thread("Lunch?");
    server.store().set_muted(&lunch.id, true).unwrap();
    server
        .append(message(
            "Bob <bob@example.com>",
            "Re: Lunch?",
            "lunch2@example.com",
            &reply_to("lunch@example.com"),
            245,
            "or one?",
        ))
        .await;
    let synced = remote::sync(&server.mailbox).await.unwrap();
    assert!(synced.new_mail.is_empty());
    let lunch = server.thread("Lunch?");
    assert_eq!(lunch.folder, Folder::Archive);
    assert_eq!(lunch.messages.len(), 2);
    let found = "HEADER Message-ID \"lunch2@example.com\"";
    assert!(server.uids("INBOX", found).await.is_empty());
}
