use std::{env, fs};

const ENV_FILE: &str = "../.env";
const KEYS: [&str; 2] = ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"];

fn main() {
    println!("cargo:rerun-if-changed={ENV_FILE}");
    for key in KEYS {
        println!("cargo:rerun-if-env-changed={key}");
    }
    load_env_file();
    tauri_build::build()
}

fn load_env_file() {
    let Ok(contents) = fs::read_to_string(ENV_FILE) else {
        return;
    };
    for line in contents.lines() {
        let Some((key, value)) = line.split_once('=') else {
            continue;
        };
        let key = key.trim();
        if KEYS.contains(&key) && env::var(key).is_err() {
            println!("cargo:rustc-env={key}={}", value.trim().trim_matches('"'));
        }
    }
}
