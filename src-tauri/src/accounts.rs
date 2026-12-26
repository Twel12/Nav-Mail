use std::{fs, io::ErrorKind, path::PathBuf, sync::Mutex};

use crate::{error::Result, model::Account};

pub struct Accounts {
    path: PathBuf,
    list: Mutex<Vec<Account>>,
}

impl Accounts {
    pub fn open(path: PathBuf) -> Result<Self> {
        let list = match fs::read(&path) {
            Ok(bytes) => serde_json::from_slice(&bytes)?,
            Err(error) if error.kind() == ErrorKind::NotFound => Vec::new(),
            Err(error) => return Err(error.into()),
        };
        Ok(Self {
            path,
            list: Mutex::new(list),
        })
    }

    pub fn all(&self) -> Vec<Account> {
        self.list.lock().expect("accounts lock poisoned").clone()
    }

    pub fn get(&self, id: &str) -> Option<Account> {
        self.all().into_iter().find(|account| account.id == id)
    }

    pub fn with_email(&self, email: &str) -> Option<Account> {
        self.all()
            .into_iter()
            .find(|account| account.email.eq_ignore_ascii_case(email))
    }

    pub fn save(&self, account: Account) -> Result<()> {
        self.change(|list| match list.iter_mut().find(|a| a.id == account.id) {
            Some(existing) => *existing = account,
            None => list.push(account),
        })
    }

    pub fn remove(&self, id: &str) -> Result<Option<Account>> {
        let mut removed = None;
        self.change(|list| {
            if let Some(index) = list.iter().position(|a| a.id == id) {
                removed = Some(list.remove(index));
            }
        })?;
        Ok(removed)
    }

    fn change(&self, edit: impl FnOnce(&mut Vec<Account>)) -> Result<()> {
        let mut list = self.list.lock().expect("accounts lock poisoned");
        edit(&mut list);
        fs::write(&self.path, serde_json::to_vec_pretty(&*list)?)?;
        Ok(())
    }
}

pub fn new_id() -> String {
    rand::random::<[u8; 6]>()
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::{AccountKind, Servers};

    fn temp_path(name: &str) -> PathBuf {
        let path =
            std::env::temp_dir().join(format!("mail-accounts-{name}-{}.json", std::process::id()));
        let _ = fs::remove_file(&path);
        path
    }

    fn account(id: &str, email: &str) -> Account {
        Account::new(id.into(), "Alex".into(), email.into(), AccountKind::Gmail)
    }

    #[test]
    fn starts_empty_and_remembers_accounts() {
        let path = temp_path("saved");
        let accounts = Accounts::open(path.clone()).unwrap();
        assert!(accounts.all().is_empty());
        accounts.save(account("a", "alex@example.com")).unwrap();
        accounts.save(account("b", "work@example.com")).unwrap();
        let reopened = Accounts::open(path).unwrap();
        assert_eq!(reopened.all().len(), 2);
        assert_eq!(
            reopened.with_email("Work@Example.com").map(|a| a.id),
            Some("b".into())
        );
    }

    #[test]
    fn replaces_and_removes_by_id() {
        let accounts = Accounts::open(temp_path("edit")).unwrap();
        accounts.save(account("a", "alex@example.com")).unwrap();
        accounts.save(account("a", "alex@new.example.com")).unwrap();
        assert_eq!(accounts.all(), [account("a", "alex@new.example.com")]);
        assert!(accounts.remove("a").unwrap().is_some());
        assert!(accounts.remove("a").unwrap().is_none());
        assert!(accounts.all().is_empty());
    }

    #[test]
    fn reads_accounts_saved_before_imap_as_gmail() {
        let path = temp_path("legacy");
        fs::write(
            &path,
            r#"[{"id":"a","name":"Alex","email":"alex@example.com"}]"#,
        )
        .unwrap();
        assert_eq!(
            Accounts::open(path).unwrap().all(),
            [account("a", "alex@example.com")]
        );
        assert!(account("a", "alex@example.com").notify);
    }

    #[test]
    fn keeps_imap_server_settings() {
        let path = temp_path("imap");
        let imap = Account {
            kind: AccountKind::Imap(Servers {
                imap_host: "imap.example.com".into(),
                imap_port: 993,
                smtp_host: "smtp.example.com".into(),
                smtp_port: 587,
                username: "alex".into(),
            }),
            ..account("a", "alex@example.com")
        };
        Accounts::open(path.clone())
            .unwrap()
            .save(imap.clone())
            .unwrap();
        assert_eq!(Accounts::open(path).unwrap().all(), [imap]);
    }

    #[test]
    fn makes_distinct_ids() {
        assert_ne!(new_id(), new_id());
        assert_eq!(new_id().len(), 12);
    }
}
