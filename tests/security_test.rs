//! Port of all 6 security tests from `scripts/security.test.ts` plus full
//! end-to-end Axum HTTP integration tests (SSR, JSON APIs, headers, redirects,
//! sitemaps, robots.txt, manifest, rate limits, and static attribution files).

use std::collections::HashMap;
use std::fs;
use std::sync::{Arc, OnceLock};

use axum::body::Body;
use axum::http::{HeaderMap, HeaderValue, Request, StatusCode, header};
use http_body_util::BodyExt;
use regex::Regex;
use serde::Deserialize;
use tower::ServiceExt;

use tilmac::request_limits::{LimitScope, RateLimiter, client_address_with_env};
use tilmac::sqlite_lexicon::SqliteLexicon;
use tilmac::turkish::MAX_TERM_LENGTH;
use tilmac::web::{AppState, assets, build_router, parse_query_param};

fn shared_db() -> Arc<SqliteLexicon> {
    static DB: OnceLock<Arc<SqliteLexicon>> = OnceLock::new();
    DB.get_or_init(|| Arc::new(SqliteLexicon::open_default().expect("open sqlite")))
        .clone()
}

fn fresh_app() -> axum::Router {
    build_router(AppState::new(shared_db()))
}

async fn body_text(res: axum::response::Response) -> String {
    let bytes = res.into_body().collect().await.unwrap().to_bytes();
    String::from_utf8(bytes.to_vec()).unwrap()
}

// ============================================================================
// 1. Exact ports of scripts/security.test.ts
// ============================================================================

#[test]
fn ten_second_windows_expire_individually_and_do_not_mix() {
    let limiter = RateLimiter::new(4096);
    for n in 0..30 {
        assert_eq!(limiter.check_at(LimitScope::Page, "a", (n * 100) as f64), 0);
    }
    assert_eq!(limiter.check_at(LimitScope::Page, "a", 3_000.0), 7);
    assert_eq!(limiter.check_at(LimitScope::Page, "b", 3_000.0), 0);
    assert_eq!(limiter.check_at(LimitScope::Autocomplete, "a", 3_000.0), 0);
    assert_eq!(limiter.check_at(LimitScope::Page, "a", 9_999.0), 1);
    assert_eq!(limiter.check_at(LimitScope::Page, "a", 10_000.0), 0);
    assert_eq!(limiter.check_at(LimitScope::Page, "a", 10_000.0), 1);
    assert_eq!(limiter.check_at(LimitScope::Page, "a", 10_100.0), 0);
}

#[test]
fn full_address_table_discards_least_recently_used_window() {
    let limiter = RateLimiter::new(2);
    for n in 0..15 {
        assert_eq!(limiter.check_at(LimitScope::Health, "a", n as f64), 0);
        assert_eq!(limiter.check_at(LimitScope::Health, "b", n as f64), 0);
    }
    assert_eq!(limiter.check_at(LimitScope::Health, "c", 30.0), 0);
    assert!(limiter.check_at(LimitScope::Health, "b", 31.0) > 0);
    assert_eq!(limiter.check_at(LimitScope::Health, "a", 32.0), 0);
}

#[test]
fn only_vercel_validated_address_is_used_in_production() {
    let mut headers = HeaderMap::new();
    headers.insert("x-vercel-forwarded-for", HeaderValue::from_static("2001:db8::1"));
    headers.insert("x-forwarded-for", HeaderValue::from_static("192.0.2.1"));
    assert_eq!(client_address_with_env(&headers, true), "2001:db8::1");

    headers.remove("x-vercel-forwarded-for");
    assert_eq!(client_address_with_env(&headers, true), "192.0.2.1");

    headers.insert("x-forwarded-for", HeaderValue::from_static("invalid"));
    assert_eq!(client_address_with_env(&headers, true), "unknown");

    assert_eq!(client_address_with_env(&headers, false), "local");
}

#[tokio::test]
async fn api_throttling_works_without_redis_and_cannot_be_cached() {
    // SAFETY: test runs with isolated AppState limiter; we test without VERCEL env toggling
    // by hitting the shared local address or direct limiter via HTTP.
    let app = fresh_app();
    for _ in 0..30 {
        let req = Request::builder()
            .uri("/api/search?q=su")
            .body(Body::empty())
            .unwrap();
        let res = app.clone().oneshot(req).await.unwrap();
        assert_eq!(res.status(), StatusCode::OK);
    }

    let denied = app
        .clone()
        .oneshot(
            Request::builder()
                .uri("/api/search?q=su")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(denied.status(), StatusCode::TOO_MANY_REQUESTS);
    let cc = denied
        .headers()
        .get(header::CACHE_CONTROL)
        .unwrap()
        .to_str()
        .unwrap();
    assert!(cc.contains("no-store"), "cache-control={cc}");
    let retry: u64 = denied
        .headers()
        .get(header::RETRY_AFTER)
        .unwrap()
        .to_str()
        .unwrap()
        .parse()
        .unwrap();
    assert!(retry > 0);

    // Autocomplete has its own independent budget.
    let ac = app
        .clone()
        .oneshot(
            Request::builder()
                .uri("/api/autocomplete?q=su")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(ac.status(), StatusCode::OK);
}

#[test]
fn bounded_queries_preserve_turkish_spelling_and_reject_ambiguous_input() {
    let max_a = "a".repeat(MAX_TERM_LENGTH);
    for q in ["şu", "kâr", "İstanbul", "get in touch", max_a.as_str()] {
        let encoded = tilmac::turkish::to_term_slug(q);
        let parsed = parse_query_param(Some(&format!("q={encoded}"))).unwrap();
        assert_eq!(parsed, q);
    }

    let over_max = format!("q={}", "a".repeat(MAX_TERM_LENGTH + 1));
    for bad in ["", "q=", "q=su&q=kar", "q=ab%00", over_max.as_str()] {
        let err = parse_query_param(Some(bad)).unwrap_err();
        assert_eq!(err.status(), StatusCode::BAD_REQUEST, "input={bad}");
        assert_eq!(
            err.headers().get(header::CACHE_CONTROL).unwrap(),
            "no-store"
        );
    }
}

#[derive(Deserialize)]
struct VercelHas {
    key: String,
    value: String,
}

#[derive(Deserialize)]
struct VercelMitigate {
    action: String,
}

#[derive(Deserialize)]
struct VercelRoute {
    src: String,
    methods: Option<Vec<String>>,
    has: Option<Vec<VercelHas>>,
    mitigate: Option<VercelMitigate>,
}

#[derive(Deserialize)]
struct VercelJson {
    framework: Option<String>,
    routes: Vec<VercelRoute>,
}

#[test]
fn edge_rules_in_vercel_json_preserve_reads_discovery_and_static_files() {
    let raw = fs::read_to_string("vercel.json").expect("read vercel.json");
    let cfg: VercelJson = serde_json::from_str(&raw).expect("parse vercel.json");
    assert_eq!(cfg.framework.as_deref(), Some("container"));

    let blocked = |path: &str, method: &str, headers: &[(&str, &str)]| -> bool {
        let map: HashMap<&str, &str> = headers.iter().copied().collect();
        cfg.routes.iter().any(|rule| {
            let src_re = Regex::new(&format!("^{}$", rule.src)).unwrap();
            let path_ok = src_re.is_match(path);
            let method_ok = rule
                .methods
                .as_ref()
                .is_none_or(|ms| ms.iter().any(|m| m == method));
            let has_ok = rule.has.as_ref().is_none_or(|hs| {
                hs.iter().all(|h| {
                    let val_re = Regex::new(&format!("^{}$", h.value)).unwrap();
                    val_re.is_match(map.get(h.key.as_str()).copied().unwrap_or(""))
                })
            });
            let is_deny = rule
                .mitigate
                .as_ref()
                .is_some_and(|m| m.action == "deny");
            path_ok && method_ok && has_ok && is_deny
        })
    };

    for path in [
        "/",
        "/cevir/su",
        "/sitemap.xml",
        "/dizin/sitemap/0.xml",
        "/assets/app.js",
        "/api/search",
        "/api/health",
        "/api/autocomplete",
    ] {
        assert!(!blocked(path, "GET", &[("user-agent", "Googlebot/2.1")]), "{path}");
        assert!(!blocked(path, "HEAD", &[]), "{path}");
    }

    assert!(blocked("/api/search", "POST", &[]));
    assert!(blocked("/api/context", "GET", &[]));
    assert!(blocked("/api/category/general", "GET", &[]));
    assert!(blocked(
        "/api/autocomplete",
        "GET",
        &[("sec-fetch-site", "cross-site"), ("sec-fetch-mode", "no-cors")]
    ));
    assert!(blocked("/cevir/su", "GET", &[("user-agent", "CCBot/2.0")]));
    assert!(!blocked("/robots.txt", "GET", &[("user-agent", "CCBot/2.0")]));
    assert!(assets::robots_txt("https://tilmac.vercel.app").contains("Sitemap:"));
}

// ============================================================================
// 2. End-to-end Axum HTTP integration tests
// ============================================================================

#[tokio::test]
async fn http_ssr_pages_headers_redirects_sitemaps_and_apis() {
    let app = fresh_app();

    // Home page & security headers
    let res = app
        .clone()
        .oneshot(Request::builder().uri("/").body(Body::empty()).unwrap())
        .await
        .unwrap();
    assert_eq!(res.status(), StatusCode::OK);
    assert_eq!(res.headers().get(header::X_CONTENT_TYPE_OPTIONS).unwrap(), "nosniff");
    assert_eq!(res.headers().get(header::X_FRAME_OPTIONS).unwrap(), "DENY");
    assert_eq!(res.headers().get(header::REFERRER_POLICY).unwrap(), "same-origin");
    assert!(res.headers().get("permissions-policy").is_some());
    let csp = res
        .headers()
        .get(header::CONTENT_SECURITY_POLICY)
        .unwrap()
        .to_str()
        .unwrap();
    assert!(csp.contains("default-src 'self'"));
    assert!(!csp.contains("unsafe-inline"));
    assert!(res.headers().get("x-powered-by").is_none());
    let html = body_text(res).await;
    assert!(html.contains("Tilmaç — Türkçe ↔ İngilizce Çeviri"));
    assert!(html.contains(r#"class="search-input""#));

    // Term page with circumflex variant & expressions
    let res = app
        .clone()
        .oneshot(Request::builder().uri("/cevir/kar").body(Body::empty()).unwrap())
        .await
        .unwrap();
    assert_eq!(res.status(), StatusCode::OK);
    let html = body_text(res).await;
    assert!(html.contains(">kar</h1>"));
    assert!(html.contains(">snow</p>"));
    assert!(html.contains("kâr"));
    assert!(html.contains("Deyimler ve kalıplar"));

    // Language disambiguation on homograph "is"
    let res = app
        .clone()
        .oneshot(Request::builder().uri("/cevir/is?lang=tr").body(Body::empty()).unwrap())
        .await
        .unwrap();
    assert_eq!(res.status(), StatusCode::OK);
    let html = body_text(res).await;
    assert!(html.contains(">soot</p>"));
    assert!(html.contains("?lang=en"));

    // Not found + suggestion
    let res = app
        .clone()
        .oneshot(Request::builder().uri("/cevir/definately").body(Body::empty()).unwrap())
        .await
        .unwrap();
    assert_eq!(res.status(), StatusCode::OK);
    let html = body_text(res).await;
    assert!(html.contains("Çeviri bulunamadı."));
    assert!(html.contains("definitely"));
    assert!(html.contains("noindex, follow"));

    // Sources page
    let res = app
        .clone()
        .oneshot(Request::builder().uri("/kaynaklar").body(Body::empty()).unwrap())
        .await
        .unwrap();
    assert_eq!(res.status(), StatusCode::OK);
    let html = body_text(res).await;
    assert!(html.contains("Kaynaklar ve lisanslar"));
    assert!(html.contains("/kaynak/alanlar.txt"));
    assert!(html.contains("Anayasa Mahkemesi"));
    assert!(html.contains("Open English WordNet 2024"));
    assert!(html.contains("FAO AGROVOC"));
    assert!(html.contains("PanLex"));

    // Legacy permanent redirects
    for (src, dst) in [
        ("/tr-en/su", "/cevir/su"),
        ("/en-tr/water", "/cevir/water"),
        ("/baglam", "/"),
        ("/alistirma", "/"),
        ("/kategori/law", "/"),
    ] {
        let res = app
            .clone()
            .oneshot(Request::builder().uri(src).body(Body::empty()).unwrap())
            .await
            .unwrap();
        assert_eq!(res.status(), StatusCode::PERMANENT_REDIRECT, "{src}");
        assert_eq!(res.headers().get(header::LOCATION).unwrap(), dst, "{src}");
    }

    // API health + extra API headers
    let res = app
        .clone()
        .oneshot(Request::builder().uri("/api/health").body(Body::empty()).unwrap())
        .await
        .unwrap();
    assert_eq!(res.status(), StatusCode::OK);
    assert_eq!(res.headers().get("cross-origin-resource-policy").unwrap(), "same-origin");
    assert_eq!(res.headers().get("x-robots-tag").unwrap(), "noindex, nofollow");
    let health: serde_json::Value = serde_json::from_str(&body_text(res).await).unwrap();
    assert_eq!(health["status"], "ok");
    assert_eq!(health["runtime"], "rust");
    assert_eq!(health["corpus"]["version"], "v14-million-expansion");
    assert!(
        health["corpus"]["pairsCount"].as_i64().unwrap_or(0) >= 720_000
            && health["corpus"]["directionalSenses"].as_i64().unwrap_or(0) >= 1_440_000
            && health["corpus"]["headwordsCount"].as_i64().unwrap_or(0) >= 1_000_000,
        "health={health}"
    );

    // API rejects POST (405 Method Not Allowed)
    let res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/search?q=su")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(res.status(), StatusCode::METHOD_NOT_ALLOWED);

    // Discovery & sitemaps
    let res = app
        .clone()
        .oneshot(Request::builder().uri("/sitemap.xml").body(Body::empty()).unwrap())
        .await
        .unwrap();
    assert_eq!(res.status(), StatusCode::OK);
    let sm = body_text(res).await;
    assert!(sm.contains("/dizin/sitemap/pages.xml"));
    assert!(sm.contains("/dizin/sitemap/0.xml"));

    let res = app
        .clone()
        .oneshot(
            Request::builder()
                .uri("/dizin/sitemap/pages.xml")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(res.status(), StatusCode::OK);
    let pages_sm = body_text(res).await;
    assert!(pages_sm.contains("/kaynaklar"));

    let res = app
        .clone()
        .oneshot(
            Request::builder()
                .uri("/manifest.webmanifest")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(res.status(), StatusCode::OK);
    let mf: serde_json::Value = serde_json::from_str(&body_text(res).await).unwrap();
    assert_eq!(mf["short_name"], "Tilmaç");

    // Static assets & attribution file
    for asset in [
        "/assets/style.css",
        "/assets/theme.js",
        "/assets/app.js",
        "/assets/fonts/geist-latin.woff2",
        "/favicon.ico",
        "/kaynak/alan-sayilari.txt",
    ] {
        let res = app
            .clone()
            .oneshot(Request::builder().uri(asset).body(Body::empty()).unwrap())
            .await
            .unwrap();
        assert_eq!(res.status(), StatusCode::OK, "asset={asset}");
    }
}
