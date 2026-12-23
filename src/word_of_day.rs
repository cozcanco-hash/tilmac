//! Category catalog, letter pagination, related terms, and deterministic daily picks
//! (port of `src/lib/word-of-day.ts`).

use std::collections::{HashMap, HashSet};
use std::time::{SystemTime, UNIX_EPOCH};

use crate::lexicon_data::{category_by_id, pos_abbr};
use crate::sqlite_lexicon::{CategoryQueryOptions, RelatedSqliteItem, SqliteLexicon};
use crate::turkish::{LanguageCode, fold_turkish};

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DailyWord {
    pub term: String,
    pub lang: LanguageCode,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ipa: Option<String>,
    pub pos_abbr: String,
    pub category_tr: String,
    pub target_term: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub example_en: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub example_tr: Option<String>,
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DailyIdiom {
    pub term: String,
    pub target_term: String,
    pub category_tr: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub example_en: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub example_tr: Option<String>,
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DailyPick {
    pub date_key: String,
    pub word: DailyWord,
    pub idiom: DailyIdiom,
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CategorySummary {
    pub id: i32,
    pub slug: String,
    pub name_tr: String,
    pub name_en: String,
    pub count: i64,
    pub sample_terms: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub letter_counts: Option<HashMap<String, i64>>,
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CategoryEntry {
    pub id: String,
    pub en: String,
    pub en_pos_abbr: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub en_ipa: Option<String>,
    pub tr: String,
    pub tr_pos_abbr: String,
    pub popularity: i32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub example_en: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub example_tr: Option<String>,
}

#[derive(Debug, Clone)]
pub struct CategoryDetails {
    pub category: CategorySummary,
    pub entries: Vec<CategoryEntry>,
}

fn fnv1a_32(input: &str) -> u32 {
    let mut hash: u32 = 0x811c_9dc5;
    for unit in input.encode_utf16() {
        hash ^= u32::from(unit);
        hash = hash.wrapping_mul(0x0100_0193);
    }
    hash
}

/// Formats the current time in `Europe/Istanbul` (permanent UTC+3 since 2016) as `YYYY-MM-DD`.
pub fn istanbul_date_key_now() -> String {
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs() as i64
        + 3 * 3600;
    let days = secs.div_euclid(86_400);
    // Civil date from days since 1970-01-01 (Howard Hinnant's algorithm)
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = (yoe as i64) + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = if m <= 2 { y + 1 } else { y };
    format!("{year:04}-{m:02}-{d:02}")
}

pub fn get_daily_pick(db: &SqliteLexicon, date_key: Option<&str>) -> DailyPick {
    let resolved = date_key
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .unwrap_or_else(istanbul_date_key_now);

    let pools = db.get_daily_pools();
    let w_idx = (fnv1a_32(&format!("tilmac:daily-word:{resolved}")) as usize) % pools.words.len();
    let w = &pools.words[w_idx];
    let w_cat = category_by_id(w.cat_id);

    let mut i_idx =
        (fnv1a_32(&format!("tilmac:daily-idiom:{resolved}")) as usize) % pools.idioms.len();
    if pools.idioms.len() > 1 && pools.idioms[i_idx].en_fold == w.en_fold {
        i_idx = (i_idx + 1) % pools.idioms.len();
    }
    let idm = &pools.idioms[i_idx];
    let i_cat = category_by_id(idm.cat_id);

    DailyPick {
        date_key: resolved,
        word: DailyWord {
            term: w.en.clone(),
            lang: LanguageCode::En,
            ipa: w.en_ipa.clone(),
            pos_abbr: pos_abbr(w.en_pos, LanguageCode::En).to_string(),
            category_tr: w_cat.name_tr.to_string(),
            target_term: w.tr.clone(),
            example_en: w.ex_en.clone(),
            example_tr: w.ex_tr.clone(),
        },
        idiom: DailyIdiom {
            term: idm.en.clone(),
            target_term: idm.tr.clone(),
            category_tr: i_cat.name_tr.to_string(),
            example_en: idm.ex_en.clone(),
            example_tr: idm.ex_tr.clone(),
        },
    }
}

pub fn get_category_catalog(db: &SqliteLexicon) -> Vec<CategorySummary> {
    db.get_category_catalog()
        .into_iter()
        .map(|c| CategorySummary {
            id: c.id,
            slug: c.slug,
            name_tr: c.name_tr,
            name_en: c.name_en,
            count: c.count,
            sample_terms: c.sample_terms,
            letter_counts: None,
        })
        .collect()
}

pub fn get_category_details(db: &SqliteLexicon, slug: &str) -> Option<CategoryDetails> {
    let normalized = slug.trim().to_lowercase();
    if normalized.is_empty() {
        return None;
    }
    let sq = db.get_category_entries(
        &normalized,
        CategoryQueryOptions {
            limit: Some(80),
            ..Default::default()
        },
    )?;
    let letter_counts = db.category_letters(sq.category.id);
    Some(CategoryDetails {
        category: CategorySummary {
            id: sq.category.id,
            slug: sq.category.slug,
            name_tr: sq.category.name_tr,
            name_en: sq.category.name_en,
            count: sq.category.count,
            sample_terms: sq.category.sample_terms,
            letter_counts: Some(letter_counts),
        },
        entries: sq
            .entries
            .into_iter()
            .map(|p| CategoryEntry {
                id: format!("sq-cat-{}", p.id),
                en: p.en,
                en_pos_abbr: pos_abbr(p.en_pos, LanguageCode::En).to_string(),
                en_ipa: p.en_ipa,
                tr: p.tr,
                tr_pos_abbr: pos_abbr(p.tr_pos, LanguageCode::Tr).to_string(),
                popularity: p.popularity,
                example_en: p.ex_en,
                example_tr: p.ex_tr,
            })
            .collect(),
    })
}

pub fn get_related_terms(
    db: &SqliteLexicon,
    raw_query: &str,
    limit: usize,
) -> Vec<RelatedSqliteItem> {
    let safe_limit = limit.clamp(1, 24);
    let q_fold = fold_turkish(raw_query.trim());
    if q_fold.is_empty() {
        return Vec::new();
    }
    let en_hits = db.lookup_by_en_fold(&q_fold, 12);
    let tr_hits = db.lookup_by_tr_fold(&q_fold, 12);
    let mut seen = HashSet::new();
    let mut cat_ids: Vec<i32> = en_hits
        .iter()
        .chain(tr_hits.iter())
        .map(|p| p.cat_id)
        .filter(|cid| seen.insert(*cid))
        .collect();
    cat_ids.sort_by_key(|&cid| if cid <= 2 { 1u8 } else { 0u8 });
    db.get_related_terms(&q_fold, &cat_ids, safe_limit)
}
