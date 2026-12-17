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
            c if c.is_control() => '_',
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
}
