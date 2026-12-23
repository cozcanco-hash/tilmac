//! Axum web router, HTTP security headers middleware, redirects, SSR handlers,
//! read-only JSON APIs, sitemaps, and static attribution files.

pub mod assets;
pub mod templates;

use std::env;
use std::path::PathBuf;
use std::sync::Arc;

use axum::Router;
use axum::extract::{Path, Query, RawQuery, Request, State};
use axum::http::{HeaderMap, HeaderValue, StatusCode, header};
use axum::middleware::{self, Next};
use axum::response::{Html, IntoResponse, Redirect, Response};
use axum::routing::get;
use serde::Deserialize;
use tower_http::compression::CompressionLayer;
use tower_http::services::ServeDir;
use unicode_normalization::UnicodeNormalization;

use crate::dictionary::{SearchMode, autocomplete_terms, search_dictionary, unique_targets};
use crate::lexicon_data::CATEGORIES;
use crate::redis::{
    get_cached_autocomplete, has_redis_configured, set_cached_autocomplete, shared_retry_after,
};
use crate::request_limits::{LimitScope, RateLimiter, client_address};
use crate::sqlite_lexicon::SqliteLexicon;
use crate::turkish::{
    LanguageCode, fold_turkish, from_term_slug, is_circumflex_variant, term_path, to_term_slug,
    valid_term,
};
use crate::word_expressions::get_word_expressions;

const CSP_HEADER: &str = "default-src 'self'; script-src 'self'; script-src-attr 'none'; style-src 'self'; img-src 'self' data:; font-src 'self'; object-src 'none'; frame-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";

#[derive(Clone)]
pub struct AppState {
    pub db: Arc<SqliteLexicon>,
    pub limiter: Arc<RateLimiter>,
    pub site_url: String,
    pub public_dir: PathBuf,
}

impl AppState {
    pub fn new(db: Arc<SqliteLexicon>) -> Self {
        let site_url = env::var("SITE_URL")
            .or_else(|_| env::var("NEXT_PUBLIC_SITE_URL"))
            .ok()
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| "https://tilmac.vercel.app".to_string())
            .trim_end_matches('/')
            .to_string();

        let public_dir = if PathBuf::from("public/kaynak").exists() {
            PathBuf::from("public")
        } else {
            PathBuf::from("/app/public")
        };

        Self {
            db,
            limiter: Arc::new(RateLimiter::new(4096)),
            site_url,
            public_dir,
        }
    }
}

pub fn build_router(state: AppState) -> Router {
    let kaynak_dir = state.public_dir.join("kaynak");

    Router::new()
        .route("/", get(home_handler))
        .route("/cevir", get(cevir_query_redirect))
        .route("/cevir/{slug}", get(term_page_handler))
        .route("/kaynaklar", get(sources_handler))
        // Legacy permanent redirects (matching next.config.ts)
        .route("/tr-en/{slug}", get(legacy_term_redirect))
        .route("/en-tr/{slug}", get(legacy_term_redirect))
        .route("/baglam", get(legacy_home_redirect))
        .route("/alistirma", get(legacy_home_redirect))
        .route("/kategori", get(legacy_home_redirect))
        .route("/kategori/{*rest}", get(legacy_home_redirect))
        // Read-only JSON APIs
        .route("/api/search", get(api_search_handler))
        .route("/api/autocomplete", get(api_autocomplete_handler))
        .route("/api/health", get(api_health_handler))
        // Discovery & SEO
        .route("/robots.txt", get(robots_handler))
        .route("/manifest.webmanifest", get(manifest_handler))
        .route("/sitemap.xml", get(sitemap_index_handler))
        .route("/dizin/sitemap/{file}", get(sitemap_chunk_handler))
        // Embedded static assets
        .route("/favicon.ico", get(favicon_handler))
        .route("/assets/style.css", get(style_css_handler))
        .route("/assets/theme.js", get(theme_js_handler))
        .route("/assets/app.js", get(app_js_handler))
        .route("/assets/fonts/geist-latin.woff2", get(font_latin_handler))
        .route(
            "/assets/fonts/geist-latin-ext.woff2",
            get(font_latin_ext_handler),
        )
        // Attribution & source text snapshots
        .nest_service("/kaynak", ServeDir::new(kaynak_dir))
        .layer(middleware::from_fn(security_headers_middleware))
        .layer(CompressionLayer::new())
        .with_state(state)
}

async fn security_headers_middleware(req: Request, next: Next) -> Response {
    let is_api = req.uri().path().starts_with("/api/");
    let is_kaynak = req.uri().path().starts_with("/kaynak/");
    let mut res = next.run(req).await;
    let is_ok = res.status().is_success();
    let headers = res.headers_mut();

    headers.insert(
        header::X_CONTENT_TYPE_OPTIONS,
        HeaderValue::from_static("nosniff"),
    );
    headers.insert(header::X_FRAME_OPTIONS, HeaderValue::from_static("DENY"));
    headers.insert(
        header::REFERRER_POLICY,
        HeaderValue::from_static("same-origin"),
    );
    headers.insert(
        "permissions-policy",
        HeaderValue::from_static("camera=(), microphone=(), geolocation=(), payment=(), usb=()"),
    );
    headers.insert(
        header::CONTENT_SECURITY_POLICY,
        HeaderValue::from_static(CSP_HEADER),
    );

    if is_api {
        headers.insert(
            "cross-origin-resource-policy",
            HeaderValue::from_static("same-origin"),
        );
        headers.insert("x-robots-tag", HeaderValue::from_static("noindex, nofollow"));
    }

    if is_kaynak && is_ok {
        headers.insert(
            header::CONTENT_TYPE,
            HeaderValue::from_static("text/plain; charset=utf-8"),
        );
        headers.insert(
            header::CACHE_CONTROL,
            HeaderValue::from_static("public, max-age=3600, s-maxage=86400"),
        );
    }

    res
}

// ============================================================================
// Query validation & rate limiting helpers
// ============================================================================

pub fn parse_query_param(raw_query: Option<&str>) -> Result<String, Response> {
    let raw = raw_query.unwrap_or("");
    let mut terms: Vec<String> = Vec::new();
    for part in raw.split('&') {
        if part.is_empty() {
            continue;
        }
        let (k_raw, v_raw) = match part.split_once('=') {
            Some((k, v)) => (k, v),
            None => (part, ""),
        };
        let k = decode_form_component(k_raw);
        if k == "q" {
            terms.push(decode_form_component(v_raw));
        }
    }

    if terms.len() != 1 || !valid_term(&terms[0]) {
        let body = serde_json::json!({ "error": "Geçerli bir kelime veya ifade girin." });
        return Err((
            StatusCode::BAD_REQUEST,
            [
                (header::CONTENT_TYPE, "application/json; charset=utf-8"),
                (header::CACHE_CONTROL, "no-store"),
            ],
            body.to_string(),
        )
            .into_response());
    }

    Ok(terms[0].trim().to_string())
}

fn parse_lang_param(raw_query: Option<&str>) -> Option<LanguageCode> {
    let raw = raw_query?;
    for part in raw.split('&') {
        if let Some((k, v)) = part.split_once('=')
            && decode_form_component(k) == "lang"
        {
            return LanguageCode::parse(&decode_form_component(v));
        }
    }
    None
}

fn decode_form_component(input: &str) -> String {
    let plus = input.replace('+', " ");
    percent_encoding::percent_decode_str(&plus)
        .decode_utf8_lossy()
        .into_owned()
}

pub async fn enforce_api_limit(
    state: &AppState,
    headers: &HeaderMap,
    scope: LimitScope,
) -> Option<Response> {
    let address = client_address(headers);
    let mut seconds = state.limiter.check(scope, &address);
    if seconds == 0 && scope != LimitScope::Health {
        seconds = shared_retry_after(&format!("{}:{address}", scope.as_str())).await;
    }
    if seconds == 0 {
        return None;
    }

    let body = serde_json::json!({ "error": "İstek sınırına ulaşıldı. Lütfen biraz bekleyin." });
    let mut res = (StatusCode::TOO_MANY_REQUESTS, body.to_string()).into_response();
    let h = res.headers_mut();
    h.insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static("application/json; charset=utf-8"),
    );
    if let Ok(val) = HeaderValue::from_str(&seconds.to_string()) {
        h.insert(header::RETRY_AFTER, val);
    }
    h.insert(
        header::CACHE_CONTROL,
        HeaderValue::from_static("private, no-store"),
    );
    Some(res)
}

// ============================================================================
// Page handlers
// ============================================================================

async fn home_handler(State(state): State<AppState>) -> Response {
    let html = templates::render_home_page(&state.site_url);
    (
        StatusCode::OK,
        [(
            header::CACHE_CONTROL,
            "public, max-age=300, s-maxage=86400, stale-while-revalidate=604800",
        )],
        Html(html),
    )
        .into_response()
}

#[derive(Deserialize)]
struct CevirFormQuery {
    q: Option<String>,
    lang: Option<String>,
}

async fn cevir_query_redirect(Query(params): Query<CevirFormQuery>) -> Response {
    let Some(q) = params.q.as_deref().map(str::trim).filter(|s| valid_term(s)) else {
        return Redirect::temporary("/").into_response();
    };
    let lang = params.lang.as_deref().and_then(LanguageCode::parse);
    Redirect::temporary(&term_path(q, lang)).into_response()
}

async fn legacy_term_redirect(Path(slug): Path<String>) -> Redirect {
    Redirect::permanent(&format!("/cevir/{slug}"))
}

async fn legacy_home_redirect() -> Redirect {
    Redirect::permanent("/")
}

async fn term_page_handler(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(slug): Path<String>,
    RawQuery(raw_query): RawQuery,
) -> Response {
    let seconds = state
        .limiter
        .check(LimitScope::Page, &client_address(&headers));
    if seconds > 0 {
        let html = templates::render_term_message_page(
            &state.site_url,
            "Çok sık arama yapıldı. Birkaç saniye sonra tekrar deneyin.",
        );
        let mut res = (StatusCode::OK, Html(html)).into_response();
        res.headers_mut().insert(
            header::CACHE_CONTROL,
            HeaderValue::from_static("private, no-store"),
        );
        return res;
    }

    let query = from_term_slug(&slug);
    if !valid_term(&query) {
        let html = templates::render_term_message_page(
            &state.site_url,
            "Geçerli bir kelime veya ifade girin.",
        );
        let mut res = (StatusCode::OK, Html(html)).into_response();
        res.headers_mut()
            .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
        return res;
    }

    let language = parse_lang_param(raw_query.as_deref());
    let result = search_dictionary(&state.db, &query, language, SearchMode::Translation);
    let expressions = get_word_expressions(&state.db, &result);

    let term = if result.canonical_display_term.is_empty() {
        query.clone()
    } else {
        result.canonical_display_term.clone()
    };

    let rows = match result.primary_lang {
        Some(LanguageCode::Tr) => &result.tr_to_en,
        _ => &result.en_to_tr,
    };
    let translations = unique_targets(rows);

    let other = result.alternatives.as_ref().and_then(|alts| {
        alts.iter()
            .find(|item| item.term == term && Some(item.lang) != result.primary_lang)
    });
    let variant = if result.primary_lang == Some(LanguageCode::Tr) {
        result.alternatives.as_ref().and_then(|alts| {
            alts.iter()
                .find(|item| item.lang == LanguageCode::Tr && is_circumflex_variant(&term, &item.term))
        })
    } else {
        None
    };

    let alternate_canonical = other.is_some()
        && search_dictionary(&state.db, &term, None, SearchMode::Translation).primary_lang
            != result.primary_lang;
    let canonical_url = format!(
        "{}{}",
        state.site_url,
        term_path(
            &term,
            if alternate_canonical {
                result.primary_lang
            } else {
                None
            }
        )
    );

    let html = templates::render_term_page(&templates::TermPageData {
        query: &query,
        term: &term,
        language,
        translations: &translations,
        source: result.primary_lang,
        other,
        variant,
        suggestion: result.suggestions.first().map(String::as_str),
        expressions: &expressions,
        canonical_url,
        site_url: &state.site_url,
    });

    let cache_control = if translations.is_empty() {
        "public, max-age=60, s-maxage=600, stale-while-revalidate=3600"
    } else {
        "public, max-age=120, s-maxage=86400, stale-while-revalidate=604800"
    };

    (
        StatusCode::OK,
        [(header::CACHE_CONTROL, cache_control)],
        Html(html),
    )
        .into_response()
}

async fn sources_handler(State(state): State<AppState>) -> Response {
    let html = templates::render_sources_page(&state.site_url);
    (
        StatusCode::OK,
        [(
            header::CACHE_CONTROL,
            "public, max-age=300, s-maxage=86400, stale-while-revalidate=604800",
        )],
        Html(html),
    )
        .into_response()
}

// ============================================================================
// Read-only JSON API handlers
// ============================================================================

async fn api_search_handler(
    State(state): State<AppState>,
    headers: HeaderMap,
    RawQuery(raw_query): RawQuery,
) -> Response {
    if let Some(limited) = enforce_api_limit(&state, &headers, LimitScope::Search).await {
        return limited;
    }
    let q = match parse_query_param(raw_query.as_deref()) {
        Ok(q) => q,
        Err(resp) => return resp,
    };
    let lang = parse_lang_param(raw_query.as_deref());
    let result = search_dictionary(&state.db, &q, lang, SearchMode::Full);

    match serde_json::to_string(&result) {
        Ok(body) => (
            StatusCode::OK,
            [
                (header::CONTENT_TYPE, "application/json; charset=utf-8"),
                (
                    header::CACHE_CONTROL,
                    "public, max-age=120, s-maxage=3600, stale-while-revalidate=86400",
                ),
            ],
            body,
        )
            .into_response(),
        Err(_) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            [(header::CONTENT_TYPE, "application/json; charset=utf-8")],
            r#"{"error":"Sözlük sorgusu sırasında beklenmeyen bir hata oluştu."}"#,
        )
            .into_response(),
    }
}

async fn api_autocomplete_handler(
    State(state): State<AppState>,
    headers: HeaderMap,
    RawQuery(raw_query): RawQuery,
) -> Response {
    if let Some(limited) = enforce_api_limit(&state, &headers, LimitScope::Autocomplete).await {
        return limited;
    }
    let q = match parse_query_param(raw_query.as_deref()) {
        Ok(q) => q,
        Err(resp) => return resp,
    };

    let prefix_fold = fold_turkish(&q);
    let q_nfc: String = q.nfc().take(120).collect();
    let cache_key = format!("tilmac:ac:v10:{q_nfc}");
    let can_cache = has_redis_configured() && q.chars().count() <= 120 && !prefix_fold.is_empty();

    if can_cache
        && let Some(cached) = get_cached_autocomplete(&cache_key).await
        && let Ok(body) = serde_json::to_string(&serde_json::json!({ "items": cached }))
    {
        return (
            StatusCode::OK,
            [
                (header::CONTENT_TYPE, "application/json; charset=utf-8"),
                (
                    header::CACHE_CONTROL,
                    "public, max-age=60, s-maxage=600, stale-while-revalidate=3600",
                ),
            ],
            body,
        )
            .into_response();
    }

    let items = autocomplete_terms(&state.db, &q, 8);
    if can_cache && !items.is_empty() {
        set_cached_autocomplete(&cache_key, &items, 3600).await;
    }

    let body = serde_json::json!({ "items": items }).to_string();
    (
        StatusCode::OK,
        [
            (header::CONTENT_TYPE, "application/json; charset=utf-8"),
            (
                header::CACHE_CONTROL,
                "public, max-age=60, s-maxage=600, stale-while-revalidate=3600",
            ),
        ],
        body,
    )
        .into_response()
}

async fn api_health_handler(State(state): State<AppState>, headers: HeaderMap) -> Response {
    if let Some(limited) = enforce_api_limit(&state, &headers, LimitScope::Health).await {
        return limited;
    }
    let stats = state.db.stats();
    let body = serde_json::json!({
        "status": "ok",
        "app": "tilmac",
        "runtime": "rust",
        "corpus": {
            "version": stats.version,
            "categoriesCount": CATEGORIES.len(),
            "pairsCount": stats.pairs_count,
            "directionalSenses": stats.directional_senses,
            "headwordsCount": stats.headwords_count,
            "compoundsCount": stats.compounds_count,
            "examplesCount": stats.examples_count,
            "inflectionsCount": stats.inflections_count,
        }
    })
    .to_string();

    (
        StatusCode::OK,
        [
            (header::CONTENT_TYPE, "application/json; charset=utf-8"),
            (header::CACHE_CONTROL, "public, max-age=0, s-maxage=60"),
        ],
        body,
    )
        .into_response()
}

// ============================================================================
// Discovery, SEO sitemaps & embedded static assets
// ============================================================================

async fn robots_handler(State(state): State<AppState>) -> Response {
    (
        StatusCode::OK,
        [
            (header::CONTENT_TYPE, "text/plain; charset=utf-8"),
            (header::CACHE_CONTROL, "public, max-age=3600, s-maxage=86400"),
        ],
        assets::robots_txt(&state.site_url),
    )
        .into_response()
}

async fn manifest_handler() -> Response {
    (
        StatusCode::OK,
        [
            (header::CONTENT_TYPE, "application/manifest+json; charset=utf-8"),
            (header::CACHE_CONTROL, "public, max-age=3600, s-maxage=86400"),
        ],
        assets::web_manifest_json(),
    )
        .into_response()
}

async fn sitemap_index_handler(State(state): State<AppState>) -> Response {
    let mut xml = String::from(
        r#"<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">"#,
    );
    xml.push_str(&format!(
        "<sitemap><loc>{}/dizin/sitemap/pages.xml</loc></sitemap>",
        templates::escape_html(&state.site_url)
    ));
    for id in 0..state.db.sitemap_page_count() {
        xml.push_str(&format!(
            "<sitemap><loc>{}/dizin/sitemap/{id}.xml</loc></sitemap>",
            templates::escape_html(&state.site_url)
        ));
    }
    xml.push_str("</sitemapindex>");

    (
        StatusCode::OK,
        [
            (header::CONTENT_TYPE, "application/xml; charset=utf-8"),
            (header::CACHE_CONTROL, "public, max-age=3600, s-maxage=86400"),
        ],
        xml,
    )
        .into_response()
}

async fn sitemap_chunk_handler(
    State(state): State<AppState>,
    Path(file): Path<String>,
) -> Response {
    let Some(key) = file.strip_suffix(".xml") else {
        return StatusCode::NOT_FOUND.into_response();
    };

    let site = templates::escape_html(&state.site_url);
    let mut xml = String::from(
        r#"<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">"#,
    );

    if key == "pages" {
        xml.push_str(&format!(
            "<url><loc>{site}</loc><priority>1</priority></url>"
        ));
        xml.push_str(&format!(
            "<url><loc>{site}/kaynaklar</loc><priority>0.4</priority></url>"
        ));
    } else if let Ok(id) = key.parse::<usize>() {
        let terms = state.db.sitemap_terms(id);
        if terms.is_empty() {
            return StatusCode::NOT_FOUND.into_response();
        }
        xml.reserve(terms.len() * 80);
        for term in terms {
            let slug = to_term_slug(&term);
            xml.push_str("<url><loc>");
            xml.push_str(&site);
            xml.push_str("/cevir/");
            xml.push_str(&templates::escape_html(&slug));
            xml.push_str("</loc></url>");
        }
    } else {
        return StatusCode::NOT_FOUND.into_response();
    }

    xml.push_str("</urlset>");
    (
        StatusCode::OK,
        [
            (header::CONTENT_TYPE, "application/xml; charset=utf-8"),
            (header::CACHE_CONTROL, "public, max-age=3600, s-maxage=86400"),
        ],
        xml,
    )
        .into_response()
}

async fn favicon_handler() -> Response {
    (
        StatusCode::OK,
        [
            (header::CONTENT_TYPE, "image/x-icon"),
            (header::CACHE_CONTROL, "public, max-age=86400, s-maxage=604800"),
        ],
        assets::FAVICON_ICO,
    )
        .into_response()
}

async fn style_css_handler() -> Response {
    (
        StatusCode::OK,
        [
            (header::CONTENT_TYPE, "text/css; charset=utf-8"),
            (header::CACHE_CONTROL, "public, max-age=31536000, immutable"),
        ],
        assets::STYLE_CSS,
    )
        .into_response()
}

async fn theme_js_handler() -> Response {
    (
        StatusCode::OK,
        [
            (header::CONTENT_TYPE, "application/javascript; charset=utf-8"),
            (header::CACHE_CONTROL, "public, max-age=31536000, immutable"),
        ],
        assets::THEME_JS,
    )
        .into_response()
}

async fn app_js_handler() -> Response {
    (
        StatusCode::OK,
        [
            (header::CONTENT_TYPE, "application/javascript; charset=utf-8"),
            (header::CACHE_CONTROL, "public, max-age=31536000, immutable"),
        ],
        assets::APP_JS,
    )
        .into_response()
}

async fn font_latin_handler() -> Response {
    (
        StatusCode::OK,
        [
            (header::CONTENT_TYPE, "font/woff2"),
            (header::CACHE_CONTROL, "public, max-age=31536000, immutable"),
        ],
        assets::GEIST_LATIN_WOFF2,
    )
        .into_response()
}

async fn font_latin_ext_handler() -> Response {
    (
        StatusCode::OK,
        [
            (header::CONTENT_TYPE, "font/woff2"),
            (header::CACHE_CONTROL, "public, max-age=31536000, immutable"),
        ],
        assets::GEIST_LATIN_EXT_WOFF2,
    )
        .into_response()
}
