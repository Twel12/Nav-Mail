use crate::model::Person;

pub fn parse_address(value: &str) -> Person {
    let value = value.trim();
    match (value.rfind('<'), value.rfind('>')) {
        (Some(start), Some(end)) if start < end => {
            let email = value[start + 1..end].trim().to_string();
            let name = value[..start].trim().trim_matches('"').trim().to_string();
            Person {
                name: if name.is_empty() { email.clone() } else { name },
                email,
            }
        }
        _ => Person {
            name: value.to_string(),
            email: value.to_string(),
        },
    }
}

pub fn parse_address_list(value: &str) -> Vec<Person> {
    let mut people = Vec::new();
    let mut start = 0;
    let mut in_quotes = false;
    let mut in_angle = false;
    for (index, char) in value.char_indices() {
        match char {
            '"' => in_quotes = !in_quotes,
            '<' if !in_quotes => in_angle = true,
            '>' if !in_quotes => in_angle = false,
            ',' if !in_quotes && !in_angle => {
                people.push(&value[start..index]);
                start = index + 1;
            }
            _ => {}
        }
    }
    people.push(&value[start..]);
    people
        .into_iter()
        .filter(|part| !part.trim().is_empty())
        .map(parse_address)
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn person(name: &str, email: &str) -> Person {
        Person {
            name: name.into(),
            email: email.into(),
        }
    }

    #[test]
    fn parses_name_and_email() {
        assert_eq!(
            parse_address("\"Maya Chen\" <maya@example.com>"),
            person("Maya Chen", "maya@example.com")
        );
    }

    #[test]
    fn uses_the_email_when_there_is_no_name() {
        assert_eq!(
            parse_address("<maya@example.com>"),
            person("maya@example.com", "maya@example.com")
        );
        assert_eq!(
            parse_address("maya@example.com"),
            person("maya@example.com", "maya@example.com")
        );
    }

    #[test]
    fn splits_lists_without_breaking_quoted_commas() {
        assert_eq!(
            parse_address_list("\"Chen, Maya\" <maya@example.com>, leo@example.com"),
            vec![
                person("Chen, Maya", "maya@example.com"),
                person("leo@example.com", "leo@example.com")
            ]
        );
    }

    #[test]
    fn returns_nothing_for_an_empty_header() {
        assert!(parse_address_list("  ").is_empty());
    }
}
