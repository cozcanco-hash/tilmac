//! Per-instance sliding-window LRU rate limiter and Vercel trusted IP resolution
//! (port of `src/lib/request-limits.ts`).

use std::collections::{BTreeMap, HashMap, VecDeque};
use std::env;
use std::net::IpAddr;
use std::sync::{Mutex, OnceLock};
use std::time::Instant;

use axum::http::HeaderMap;

pub const WINDOW_MS: f64 = 10_000.0;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LimitScope {
    Autocomplete,
    Search,
    Page,
    Health,
}

impl LimitScope {
    pub fn as_str(self) -> &'static str {
        match self {
            LimitScope::Autocomplete => "autocomplete",
            LimitScope::Search => "search",
            LimitScope::Page => "page",
            LimitScope::Health => "health",
        }
    }

    pub fn max_requests(self) -> usize {
        match self {
            LimitScope::Autocomplete => 60,
            LimitScope::Search => 30,
            LimitScope::Page => 30,
            LimitScope::Health => 15,
        }
    }
}

/// Only trust the header supplied by the deployment platform. Outside
/// Vercel, forwarded headers may have come directly from the caller.
pub fn client_address(headers: &HeaderMap) -> String {
    let is_vercel = env::var("VERCEL").ok().as_deref() == Some("1");
    client_address_with_env(headers, is_vercel)
}

pub fn client_address_with_env(headers: &HeaderMap, is_vercel: bool) -> String {
    if !is_vercel {
        return "local".to_string();
    }
    let ip = headers
        .get("x-vercel-forwarded-for")
        .or_else(|| headers.get("x-forwarded-for"))
        .and_then(|v| v.to_str().ok())
        .map(str::trim);
    match ip {
        Some(candidate) if candidate.parse::<IpAddr>().is_ok() => candidate.to_string(),
        _ => "unknown".to_string(),
    }
}

struct WindowEntry {
    seq: u64,
    times: VecDeque<f64>,
}

struct LimiterState {
    next_seq: u64,
    by_key: HashMap<String, WindowEntry>,
    by_seq: BTreeMap<u64, String>,
}

pub struct RateLimiter {
    max_keys: usize,
    state: Mutex<LimiterState>,
    epoch: Instant,
}

impl RateLimiter {
    pub fn new(max_keys: usize) -> Self {
        Self {
            max_keys,
            state: Mutex::new(LimiterState {
                next_seq: 0,
                by_key: HashMap::new(),
                by_seq: BTreeMap::new(),
            }),
            epoch: Instant::now(),
        }
    }

    pub fn check(&self, scope: LimitScope, address: &str) -> u64 {
        let now = self.epoch.elapsed().as_secs_f64() * 1000.0;
        self.check_at(scope, address, now)
    }

    pub fn check_at(&self, scope: LimitScope, address: &str, now_ms: f64) -> u64 {
        let key = format!("{}:{address}", scope.as_str());
        let cutoff = now_ms - WINDOW_MS;
        let mut st = self.state.lock().unwrap_or_else(|e| e.into_inner());

        // Insertion order tracks the last accepted request. Prune idle addresses
        // on demand and cap memory even if all traffic comes from new addresses.
        let mut expired = Vec::new();
        for (&seq, old_key) in &st.by_seq {
            let last_ts = st
                .by_key
                .get(old_key)
                .and_then(|e| e.times.back().copied())
                .unwrap_or(f64::NEG_INFINITY);
            if last_ts > cutoff {
                break;
            }
            expired.push((seq, old_key.clone()));
        }
        for (seq, old_key) in expired {
            st.by_seq.remove(&seq);
            st.by_key.remove(&old_key);
        }

        let mut times = if let Some(entry) = st.by_key.get_mut(&key) {
            while let Some(&front) = entry.times.front() {
                if front <= cutoff {
                    entry.times.pop_front();
                } else {
                    break;
                }
            }
            if entry.times.len() >= scope.max_requests() {
                let wait = ((entry.times[0] + WINDOW_MS - now_ms) / 1000.0).ceil();
                return wait.max(1.0) as u64;
            }
            let old_seq = entry.seq;
            let taken = std::mem::take(&mut entry.times);
            st.by_seq.remove(&old_seq);
            st.by_key.remove(&key);
            taken
        } else {
            VecDeque::new()
        };

        times.push_back(now_ms);
        if st.by_key.len() >= self.max_keys
            && let Some((&oldest_seq, oldest_key)) = st.by_seq.iter().next()
        {
            let oldest_key = oldest_key.clone();
            st.by_seq.remove(&oldest_seq);
            st.by_key.remove(&oldest_key);
        }

        let seq = st.next_seq;
        st.next_seq += 1;
        st.by_seq.insert(seq, key.clone());
        st.by_key.insert(key, WindowEntry { seq, times });
        0
    }
}

pub fn global_limiter() -> &'static RateLimiter {
    static LIMITER: OnceLock<RateLimiter> = OnceLock::new();
    LIMITER.get_or_init(|| RateLimiter::new(4096))
}
