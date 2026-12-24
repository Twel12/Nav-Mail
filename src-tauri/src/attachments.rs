use std::{
    fs::File,
    io::{ErrorKind, Write},
    path::{Path, PathBuf},
};

use crate::error::Result;

pub fn save(dir: &Path, filename: &str, bytes: &[u8]) -> Result<PathBuf> {
    let name = safe_name(filename);
    let (stem, extension) = match name.rsplit_once('.') {
        Some((stem, extension)) if !stem.is_empty() => (stem, format!(".{extension}")),
        _ => (name.as_str(), String::new()),
    };
    let mut copy = 0;
    loop {
        let path = match copy {
            0 => dir.join(&name),
            n => dir.join(format!("{stem} ({n}){extension}")),
        };
        match File::create_new(&path) {
            Ok(mut file) => {
                file.write_all(bytes)?;
                mark_downloaded(&path);
                return Ok(path);
            }
            Err(error) if error.kind() == ErrorKind::AlreadyExists => copy += 1,
            Err(error) => return Err(error.into()),
        }
    }
}

fn safe_name(filename: &str) -> String {
    let name: String = filename
        .chars()
        .map(|c| match c {
            '/' | '\\' | ':' => '_',
            c if c.is_control() || is_direction_mark(c) => '_',
            c => c,
        })
        .collect();
    let name = name.trim().trim_start_matches('.');
    if name.is_empty() {
        "attachment".into()
    } else {
        name.into()
    }
}

fn is_direction_mark(c: char) -> bool {
    matches!(c, '\u{200E}' | '\u{200F}' | '\u{202A}'..='\u{202E}' | '\u{2066}'..='\u{2069}')
}

#[cfg(target_os = "macos")]
fn mark_downloaded(path: &Path) {
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs();
    let _ = std::process::Command::new("/usr/bin/xattr")
        .args([
            "-w",
            "com.apple.quarantine",
            &format!("0081;{now:x};Nav Mail;"),
        ])
        .arg(path)
        .status();
}

#[cfg(windows)]
fn mark_downloaded(path: &Path) {
    let mut stream = path.as_os_str().to_owned();
    stream.push(":Zone.Identifier");
    let _ = std::fs::write(stream, "[ZoneTransfer]\r\nZoneId=3\r\n");
}

#[cfg(not(any(target_os = "macos", windows)))]
fn mark_downloaded(_path: &Path) {}

#[cfg(test)]
mod tests {
    use std::fs;

    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let dir =
            std::env::temp_dir().join(format!("mail-attachments-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn saves_under_the_original_name() {
        let dir = temp_dir("original");
        let path = save(&dir, "report.pdf", b"pdf").unwrap();
        assert_eq!(path, dir.join("report.pdf"));
        assert_eq!(fs::read(&path).unwrap(), b"pdf");
    }

    #[test]
    fn numbers_copies_instead_of_overwriting() {
        let dir = temp_dir("copies");
        save(&dir, "report.pdf", b"first").unwrap();
        let second = save(&dir, "report.pdf", b"second").unwrap();
        let third = save(&dir, "report.pdf", b"third").unwrap();
        assert_eq!(second, dir.join("report (1).pdf"));
        assert_eq!(third, dir.join("report (2).pdf"));
        assert_eq!(fs::read(dir.join("report.pdf")).unwrap(), b"first");
    }

    #[test]
    fn keeps_files_inside_the_folder() {
        assert_eq!(safe_name("../../etc/passwd"), "_.._etc_passwd");
        assert_eq!(safe_name("C:\\evil.exe"), "C__evil.exe");
        assert_eq!(safe_name(".bashrc"), "bashrc");
        assert_eq!(safe_name("  "), "attachment");
    }

    #[test]
    fn shows_the_real_extension() {
        assert_eq!(safe_name("invoice\u{202E}fdp.exe"), "invoice_fdp.exe");
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn marks_saved_files_as_downloaded() {
        let path = save(&temp_dir("quarantine"), "setup.pkg", b"pkg").unwrap();
        let output = std::process::Command::new("/usr/bin/xattr")
            .args(["-p", "com.apple.quarantine"])
            .arg(&path)
            .output()
            .unwrap();
        assert!(String::from_utf8_lossy(&output.stdout).ends_with(";Nav Mail;\n"));
    }
}
