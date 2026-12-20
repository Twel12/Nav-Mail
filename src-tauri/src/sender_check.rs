pub fn fails(authentication_results: &str) -> bool {
    let mut dmarc = None;
    let mut spf_failed = false;
    let mut dkim_passed = false;
    for result in without_comments(authentication_results).split(';').skip(1) {
        let Some((method, verdict)) = result
            .split_whitespace()
            .next()
            .and_then(|r| r.split_once('='))
        else {
            continue;
        };
        let verdict = verdict.to_ascii_lowercase();
        match method.to_ascii_lowercase().as_str() {
            "dmarc" => dmarc = Some(verdict == "fail"),
            "spf" => spf_failed |= verdict == "fail",
            "dkim" => dkim_passed |= verdict == "pass",
            _ => {}
        }
    }
    dmarc.unwrap_or(spf_failed && !dkim_passed)
}

fn without_comments(value: &str) -> String {
    let mut depth = 0;
    value
        .chars()
        .filter(|&c| {
            match c {
                '(' => depth += 1,
                ')' if depth > 0 => {
                    depth -= 1;
                    return false;
                }
                _ => {}
            }
            depth == 0
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn passes_mail_that_passes_dmarc() {
        assert!(!fails(
            "mx.google.com;\r\n       dkim=pass header.i=@acme.com header.s=s1;\r\n       spf=pass (google.com: domain of a@acme.com designates 1.2.3.4 as permitted sender) smtp.mailfrom=a@acme.com;\r\n       dmarc=pass (p=REJECT sp=REJECT dis=NONE) header.from=acme.com"
        ));
    }

    #[test]
    fn fails_mail_that_fails_dmarc() {
        assert!(fails(
            "mx.google.com; dkim=pass header.i=@evil.io; spf=pass smtp.mailfrom=evil.io; dmarc=fail (p=NONE; dis=NONE) header.from=acme.com"
        ));
    }

    #[test]
    fn falls_back_to_spf_and_dkim_without_dmarc() {
        assert!(fails("mail.example.com; spf=fail smtp.mailfrom=acme.com"));
        assert!(!fails(
            "mail.example.com; spf=fail smtp.mailfrom=acme.com; dkim=pass header.d=acme.com"
        ));
        assert!(!fails(
            "mail.example.com; spf=softfail smtp.mailfrom=acme.com"
        ));
    }

    #[test]
    fn ignores_servers_that_checked_nothing() {
        assert!(!fails("mail.example.com; none"));
        assert!(!fails("mail.example.com (dmarc=fail);"));
    }
}
