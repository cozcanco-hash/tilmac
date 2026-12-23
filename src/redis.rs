//! Optional Upstash Redis REST integration for shared autocomplete caching
//! and cross-instance sliding-window rate limiting. Fails open to local limits
//! when Redis is unconfigured or unavailable.

use std::env;
use std::sync::OnceLock;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use reqwest::Client;
use serde::Deserialize;

use crate::dictionary::AutocompleteItem;

fn http_client() -> &'static Client {
    static CLIENT: OnceLock<Client> = OnceLock::new();
    CLIENT.get_or_init(|| {
        Client::builder()
            .timeout(Duration::from_millis(800))
            .build()
            .expect("reqwest client")
    })
}

fn redis_config() -> Option<(String, String)> {
    let url = env::var("UPSTASH_REDIS_REST_URL").ok()?;
    let token = env::var("UPSTASH_REDIS_REST_TOKEN").ok()?;
    if url.trim().is_empty() || token.trim().is_empty() {
        return None;
    }
    Some((url.trim_end_matches('/').to_string(), token))
}

pub fn has_redis_configured() -> bool {
    redis_config().is_some()
}

#[derive(Deserialize)]
struct UpstashResponse {
    result: serde_json::Value,
}

pub async fn get_cached_autocomplete(key: &str) -> Option<Vec<AutocompleteItem>> {
    let (url, token) = redis_config()?;
    let resp = http_client()
        .post(&url)
        .bearer_auth(&token)
        .json(&serde_json::json!(["GET", key]))
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let body: UpstashResponse = resp.json().await.ok()?;
    let raw = body.result.as_str()?;
    serde_json::from_str(raw).ok()
}

pub async fn set_cached_autocomplete(key: &str, items: &[AutocompleteItem], ttl_secs: u64) {
    let Some((url, token)) = redis_config() else {
        return;
    };
    let Ok(serialized) = serde_json::to_string(items) else {
        return;
    };
    let _ = http_client()
        .post(&url)
        .bearer_auth(&token)
        .json(&serde_json::json!(["SET", key, serialized, "EX", ttl_secs]))
        .send()
        .await;
}

/// Optional second sliding-window check across instances (60 req / 10 s), after local limit.
pub async fn shared_retry_after(identifier: &str) -> u64 {
    let Some((url, token)) = redis_config() else {
        return 0;
    };
    let now_ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64;
    let window_ms: u64 = 10_000;
    let bucket = now_ms / window_ms;
    let prev_key = format!("tilmac:rl:{identifier}:{}", bucket.saturating_sub(1));
    let curr_key = format!("tilmac:rl:{identifier}:{bucket}");

    let pipeline_url = format!("{url}/pipeline");
    let commands = serde_json::json!([
        ["INCR", curr_key],
        ["PEXPIRE", curr_key, window_ms * 2],
        ["GET", prev_key]
    ]);

    let Ok(resp) = http_client()
        .post(&pipeline_url)
        .bearer_auth(&token)
        .json(&commands)
        .send()
        .await
    else {
        return 0;
    };
    if !resp.status().is_success() {
        return 0;
    }
    let Ok(results): Result<Vec<UpstashResponse>, _> = resp.json().await else {
        return 0;
    };
    if results.len() < 3 {
        return 0;
    }

    let curr_count = results[0].result.as_u64().unwrap_or(0) as f64;
    let prev_count = results[2]
        .result
        .as_str()
        .and_then(|s| s.parse::<f64>().ok())
        .or_else(|| results[2].result.as_u64().map(|n| n as f64))
        .unwrap_or(0.0);

    let elapsed_in_bucket = (now_ms % window_ms) as f64;
    let weight = (window_ms as f64 - elapsed_in_bucket) / (window_ms as f64);
    let estimated = curr_count + prev_count * weight;
    if estimated > 60.0 {
        let reset_ms = window_ms - (now_ms % window_ms);
        ((reset_ms as f64) / 1000.0).ceil().max(1.0) as u64
    } else {
        0
    }
}
