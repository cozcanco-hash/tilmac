//! Thread-safe, immutable memory-mapped SQLite lexicon store.
//! Uses a lightweight pool of read-only connections with `prepare_cached` and `immutable=1`,
//! enabling lock-free concurrent queries across Tokio threads with zero cold-start decompression.

use std::collections::{HashMap, HashSet};
use std::env;
use std::fs::{self, File};
use std::io::{BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use flate2::read::GzDecoder;
use rusqlite::{Connection, OpenFlags, Row, params};

use crate::lexicon_data::category_by_id;
use crate::turkish::{
    LanguageCode, fold_turkish, is_circumflex_variant, lookup_text, spelling, spelling_priority,
};

pub const SITEMAP_SIZE: usize = 25_000;

#[derive(Debug, Clone)]
pub struct SqlitePairRecord {
    pub id: i64,
    pub en: String,
    pub en_fold: String,
    pub en_pos: i32,
    pub en_ipa: Option<String>,
    pub tr: String,
    pub tr_clean: String,
    pub tr_fold: String,
    pub tr_pos: i32,
    pub cat_id: i32,
    pub sort_rank: i32,
    pub popularity: i32,
    pub tier: i32,
    pub ex_en: Option<String>,
    pub ex_tr: Option<String>,
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SqliteLexiconStats {
    pub version: String,
    pub pairs_count: i64,
    pub directional_senses: i64,
    pub headwords_count: i64,
    pub sitemap_count: i64,
    pub compounds_count: i64,
    pub examples_count: i64,
    pub inflections_count: i64,
    pub sources: String,
}

#[derive(Debug, Clone)]
pub struct SqliteHeadwordRecord {
    pub term: String,
    pub term_fold: String,
    pub lang: LanguageCode,
    pub pos: i32,
    pub preview_target: String,
    pub category_tr: String,
    pub popularity: i32,
    pub is_compound: bool,
}

#[derive(Debug, Clone)]
pub struct SqliteInflectionRecord {
    pub inflected_fold: String,
    pub lang: LanguageCode,
    pub lemma_fold: String,
    pub lemma_term: String,
    pub note: String,
}

#[derive(Debug, Clone)]
pub struct SqliteFuzzyCandidate {
    pub term: String,
    pub fold: String,
    pub lang: LanguageCode,
    pub popularity: i32,
}

#[derive(Debug, Clone)]
pub struct SqliteCategorySummary {
    pub id: i32,
    pub slug: String,
    pub name_tr: String,
    pub name_en: String,
    pub display_order: i32,
    pub count: i64,
    pub sample_terms: Vec<String>,
}

#[derive(Debug, Clone, Copy, Default)]
pub enum CategorySort {
    #[default]
    Popularity,
    En,
    Tr,
}

#[derive(Debug, Clone, Default)]
pub struct CategoryQueryOptions<'a> {
    pub query: Option<&'a str>,
    pub letter: Option<&'a str>,
    pub sort: CategorySort,
    pub limit: Option<usize>,
    pub offset: Option<usize>,
}

#[derive(Debug, Clone)]
pub struct CategoryEntriesResult {
    pub category: SqliteCategorySummary,
    pub entries: Vec<SqlitePairRecord>,
    pub total_matched: i64,
}

#[derive(Debug, Clone)]
pub struct RelatedSqliteItem {
    pub term: String,
    pub preview_target: String,
    pub category_tr: String,
    pub lang: LanguageCode,
}

#[derive(Debug, Clone)]
pub struct DailyPools {
    pub words: Vec<SqlitePairRecord>,
    pub idioms: Vec<SqlitePairRecord>,
}

struct PooledConn<'a> {
    pool: &'a SqliteLexicon,
    conn: Option<Connection>,
}

impl std::ops::Deref for PooledConn<'_> {
    type Target = Connection;
    fn deref(&self) -> &Self::Target {
        self.conn.as_ref().unwrap()
    }
}

impl Drop for PooledConn<'_> {
    fn drop(&mut self) {
        if let Some(conn) = self.conn.take() {
            let mut guard = self.pool.pool.lock().unwrap_or_else(|e| e.into_inner());
            if guard.len() < 8 {
                guard.push(conn);
            }
        }
    }
}

pub struct SqliteLexicon {
    db_uri: String,
    pool: Mutex<Vec<Connection>>,
    stats: SqliteLexiconStats,
    has_short_prefixes: bool,
    has_short_prefix3: bool,
    has_inner_prefixes: bool,
    has_category_letters: bool,
}

fn next_prefix_bound(prefix: &str) -> String {
    let mut chars: Vec<char> = prefix.chars().collect();
    let Some(last) = chars.pop() else {
        return "\u{ffff}".to_string();
    };
    let next = char::from_u32(last as u32 + 1).unwrap_or('\u{ffff}');
    chars.push(next);
    chars.into_iter().collect()
}

fn resolve_sqlite_path() -> Result<PathBuf, String> {
    if let Ok(explicit) = env::var("TILMAC_DB_PATH") {
        let p = PathBuf::from(&explicit);
        if p.exists() {
            return Ok(p);
        }
        return Err(format!("TILMAC_DB_PATH does not exist: {explicit}"));
    }

    let direct_candidates = [
        PathBuf::from("data/tilmac-reviewed.sqlite"),
        PathBuf::from("/app/data/tilmac-reviewed.sqlite"),
    ];
    for p in direct_candidates {
        if p.exists() {
            return Ok(p);
        }
    }

    let packed_candidates = [
        PathBuf::from("data/tilmac-reviewed.sqlite.pack"),
        PathBuf::from("data/tilmac-reviewed.sqlite.gz"),
        PathBuf::from("data/tilmac-lexicon.sqlite.gz"),
        PathBuf::from("/app/data/tilmac-reviewed.sqlite.pack"),
    ];
    let Some(src_path) = packed_candidates.into_iter().find(|p| p.exists()) else {
        return Err("No SQLite lexicon database found under data/".to_string());
    };

    let meta = fs::metadata(&src_path).map_err(|e| e.to_string())?;
    let mtime = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let tmp_target = env::temp_dir().join(format!(
        "tilmac-lexicon-v10-{}-{mtime}.sqlite",
        meta.len()
    ));
    if tmp_target.exists() {
        return Ok(tmp_target);
    }

    let now_ns = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    let tmp_staging = env::temp_dir().join(format!(
        "tilmac-lexicon-staging-{}-{now_ns}.tmp",
        std::process::id()
    ));

    let mut compressed = Vec::new();
    File::open(&src_path)
        .and_then(|mut f| f.read_to_end(&mut compressed))
        .map_err(|e| format!("Failed to read {}: {e}", src_path.display()))?;

    let mut out = File::create(&tmp_staging).map_err(|e| e.to_string())?;
    if compressed.first() == Some(&0x1f) {
        let mut decoder = GzDecoder::new(BufReader::new(compressed.as_slice()));
        std::io::copy(&mut decoder, &mut out).map_err(|e| e.to_string())?;
    } else {
        let mut decoder = zstd::stream::Decoder::new(compressed.as_slice())
            .map_err(|e| format!("Zstd init failed: {e}"))?;
        std::io::copy(&mut decoder, &mut out).map_err(|e| e.to_string())?;
    }
    out.flush().map_err(|e| e.to_string())?;
    drop(out);

    if let Err(err) = fs::rename(&tmp_staging, &tmp_target) {
        let _ = fs::remove_file(&tmp_staging);
        if tmp_target.exists() {
            return Ok(tmp_target);
        }
        return Err(format!("Failed to stage SQLite lexicon: {err}"));
    }

    Ok(tmp_target)
}

fn open_immutable_conn(uri: &str) -> rusqlite::Result<Connection> {
    let conn = Connection::open_with_flags(
        uri,
        OpenFlags::SQLITE_OPEN_READ_ONLY
            | OpenFlags::SQLITE_OPEN_NO_MUTEX
            | OpenFlags::SQLITE_OPEN_URI,
    )?;
    conn.execute_batch(
        "PRAGMA query_only = ON; PRAGMA mmap_size = 268435456; PRAGMA cache_size = -12000;",
    )?;
    Ok(conn)
}

fn map_pair(row: &Row<'_>) -> rusqlite::Result<SqlitePairRecord> {
    Ok(SqlitePairRecord {
        id: row.get(0)?,
        en: row.get(1)?,
        en_fold: row.get(2)?,
        en_pos: row.get(3)?,
        en_ipa: row.get(4)?,
        tr: row.get(5)?,
        tr_clean: row.get(6)?,
        tr_fold: row.get(7)?,
        tr_pos: row.get(8)?,
        cat_id: row.get(9)?,
        sort_rank: row.get(10)?,
        popularity: row.get(11)?,
        tier: row.get(12)?,
        ex_en: row.get(13)?,
        ex_tr: row.get(14)?,
    })
}

fn map_headword(row: &Row<'_>) -> rusqlite::Result<SqliteHeadwordRecord> {
    let lang_str: String = row.get(2)?;
    let is_comp: i32 = row.get(7)?;
    Ok(SqliteHeadwordRecord {
        term: row.get(0)?,
        term_fold: row.get(1)?,
        lang: if lang_str == "tr" {
            LanguageCode::Tr
        } else {
            LanguageCode::En
        },
        pos: row.get(3)?,
        preview_target: row.get(4)?,
        category_tr: row.get(5)?,
        popularity: row.get(6)?,
        is_compound: is_comp == 1,
    })
}

impl SqliteLexicon {
    pub fn open_default() -> Result<Self, String> {
        let path = resolve_sqlite_path()?;
        Self::open_path(&path)
    }

    pub fn open_path(path: &Path) -> Result<Self, String> {
        let abs = fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
        let encoded_path = abs.to_string_lossy().replace('?', "%3F").replace('#', "%23");
        let db_uri = format!("file:{encoded_path}?mode=ro&immutable=1");
        let conn = open_immutable_conn(&db_uri).map_err(|e| format!("SQLite open failed: {e}"))?;

        let has_table = |name: &str| -> bool {
            conn.query_row(
                "SELECT 1 FROM sqlite_schema WHERE name = ?1",
                params![name],
                |_| Ok(true),
            )
            .unwrap_or(false)
        };

        let has_short_prefixes = has_table("short_prefixes");
        let has_short_prefix3 = if has_short_prefixes {
            conn.query_row(
                "SELECT 1 FROM short_prefixes WHERE length(prefix) = 3 LIMIT 1",
                [],
                |_| Ok(true),
            )
            .unwrap_or(false)
        } else {
            false
        };
        let has_inner_prefixes = has_table("inner_prefixes");
        let has_category_letters = has_table("category_letters");

        let mut meta_map = HashMap::new();
        {
            let mut stmt = conn
                .prepare("SELECT key, value FROM meta")
                .map_err(|e| e.to_string())?;
            let rows = stmt
                .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
                .map_err(|e| e.to_string())?;
            for row in rows {
                let (k, v) = row.map_err(|e| e.to_string())?;
                meta_map.insert(k, v);
            }
        }

        let get_i64 = |k: &str| -> i64 {
            meta_map
                .get(k)
                .and_then(|v| v.parse().ok())
                .unwrap_or(0)
        };

        let stats = SqliteLexiconStats {
            version: meta_map
                .get("version")
                .cloned()
                .unwrap_or_else(|| "v4-open-lexicon".to_string()),
            pairs_count: get_i64("pairs_count"),
            directional_senses: get_i64("directional_senses"),
            headwords_count: get_i64("headwords_count"),
            sitemap_count: get_i64("sitemap_count"),
            compounds_count: get_i64("compounds_count"),
            examples_count: get_i64("examples_count"),
            inflections_count: get_i64("inflections_count"),
            sources: meta_map
                .get("sources")
                .cloned()
                .unwrap_or_else(|| "Open-Source TR-EN Lexicon".to_string()),
        };

        Ok(Self {
            db_uri,
            pool: Mutex::new(vec![conn]),
            stats,
            has_short_prefixes,
            has_short_prefix3,
            has_inner_prefixes,
            has_category_letters,
        })
    }

    fn conn(&self) -> PooledConn<'_> {
        let existing = {
            let mut guard = self.pool.lock().unwrap_or_else(|e| e.into_inner());
            guard.pop()
        };
        let conn = existing
            .unwrap_or_else(|| open_immutable_conn(&self.db_uri).expect("open read-only sqlite"));
        PooledConn {
            pool: self,
            conn: Some(conn),
        }
    }

    pub fn stats(&self) -> &SqliteLexiconStats {
        &self.stats
    }

    pub fn lookup_by_en_fold(&self, fold: &str, limit: usize) -> Vec<SqlitePairRecord> {
        if fold.is_empty() {
            return Vec::new();
        }
        let conn = self.conn();
        let mut stmt = conn
            .prepare_cached(
                "SELECT p.id, p.en, p.en_fold, p.en_pos, p.en_ipa, p.tr, p.tr_clean, p.tr_fold, p.tr_pos, \
                        p.cat_id, p.sort_rank, p.popularity, p.tier, p.ex_en, p.ex_tr \
                 FROM pairs p \
                 JOIN categories c ON c.id = p.cat_id \
                 WHERE p.en_fold = ?1 \
                 ORDER BY p.tier ASC, c.display_order ASC, p.sort_rank ASC, p.popularity DESC \
                 LIMIT ?2",
            )
            .expect("byEnFold query");
        stmt.query_map(params![fold, limit as i64], map_pair)
            .expect("byEnFold exec")
            .filter_map(Result::ok)
            .collect()
    }

    pub fn lookup_by_tr_fold(&self, fold: &str, limit: usize) -> Vec<SqlitePairRecord> {
        if fold.is_empty() {
            return Vec::new();
        }
        let conn = self.conn();
        let mut stmt = conn
            .prepare_cached(
                "SELECT p.id, p.en, p.en_fold, p.en_pos, p.en_ipa, p.tr, p.tr_clean, p.tr_fold, p.tr_pos, \
                        p.cat_id, p.sort_rank, p.popularity, p.tier, p.ex_en, p.ex_tr \
                 FROM pairs p \
                 JOIN categories c ON c.id = p.cat_id \
                 WHERE p.tr_fold = ?1 \
                 ORDER BY p.tier ASC, c.display_order ASC, p.sort_rank ASC, p.popularity DESC \
                 LIMIT ?2",
            )
            .expect("byTrFold query");
        stmt.query_map(params![fold, limit as i64], map_pair)
            .expect("byTrFold exec")
            .filter_map(Result::ok)
            .collect()
    }

    pub fn lookup_compounds(
        &self,
        token_fold: &str,
        lang: LanguageCode,
        limit: usize,
    ) -> Vec<SqlitePairRecord> {
        if token_fold.is_empty() {
            return Vec::new();
        }
        let conn = self.conn();
        let sql = if self.has_short_prefixes {
            "SELECT p.id, p.en, p.en_fold, p.en_pos, p.en_ipa, p.tr, p.tr_clean, p.tr_fold, p.tr_pos, \
                    p.cat_id, p.sort_rank, p.popularity, p.tier, p.ex_en, p.ex_tr \
             FROM compound_tokens ct \
             JOIN pairs p ON p.id = ct.pair_id \
             WHERE ct.token_fold = ?1 AND ct.lang = ?2 \
             ORDER BY ct.tier, ct.popularity DESC, ct.pair_id \
             LIMIT ?3"
        } else {
            "SELECT p.id, p.en, p.en_fold, p.en_pos, p.en_ipa, p.tr, p.tr_clean, p.tr_fold, p.tr_pos, \
                    p.cat_id, p.sort_rank, p.popularity, p.tier, p.ex_en, p.ex_tr \
             FROM compound_tokens ct \
             JOIN pairs p ON p.id = ct.pair_id \
             WHERE ct.token_fold = ?1 AND ct.lang = ?2 \
             ORDER BY p.tier, ct.popularity DESC, p.id \
             LIMIT ?3"
        };
        let mut stmt = conn.prepare_cached(sql).expect("compounds query");
        stmt.query_map(params![token_fold, lang.as_str(), limit as i64], map_pair)
            .expect("compounds exec")
            .filter_map(Result::ok)
            .collect()
    }

    pub fn lookup_inflection(&self, inflected_fold: &str) -> Vec<SqliteInflectionRecord> {
        if inflected_fold.is_empty() {
            return Vec::new();
        }
        let conn = self.conn();
        let mut stmt = conn
            .prepare_cached(
                "SELECT inflected_fold, lang, lemma_fold, lemma_term, note \
                 FROM inflections \
                 WHERE inflected_fold = ?1 \
                 LIMIT 2",
            )
            .expect("inflectionAny query");
        stmt.query_map(params![inflected_fold], |r| {
            let lang_str: String = r.get(1)?;
            Ok(SqliteInflectionRecord {
                inflected_fold: r.get(0)?,
                lang: if lang_str == "tr" {
                    LanguageCode::Tr
                } else {
                    LanguageCode::En
                },
                lemma_fold: r.get(2)?,
                lemma_term: r.get(3)?,
                note: r.get(4)?,
            })
        })
        .expect("inflectionAny exec")
        .filter_map(Result::ok)
        .collect()
    }

    pub fn autocomplete(&self, query: &str, limit: usize) -> Vec<SqliteHeadwordRecord> {
        let prefix_fold = fold_turkish(query);
        if prefix_fold.is_empty() {
            return Vec::new();
        }
        let conn = self.conn();

        let prefix_len = prefix_fold.chars().count();
        let use_short = self.has_short_prefixes
            && limit <= 16
            && (prefix_len <= 2 || (prefix_len == 3 && self.has_short_prefix3));
        let exact_prefix: Vec<SqliteHeadwordRecord> = if use_short {
                let mut stmt = conn
                    .prepare_cached(
                        "SELECT h.term, h.term_fold, h.lang, h.pos, h.preview_target, h.category_tr, h.popularity, h.is_compound \
                         FROM short_prefixes s JOIN headwords h ON h.id = s.id \
                         WHERE s.prefix = ?1 \
                         ORDER BY s.popularity DESC, s.id \
                         LIMIT ?2",
                    )
                    .expect("autocompleteShort query");
                stmt.query_map(params![prefix_fold, limit as i64], map_headword)
                    .expect("autocompleteShort exec")
                    .filter_map(Result::ok)
                    .collect()
            } else {
                let bound = next_prefix_bound(&prefix_fold);
                let mut stmt = conn
                    .prepare_cached(
                        "SELECT term, term_fold, lang, pos, preview_target, category_tr, popularity, is_compound \
                         FROM headwords \
                         WHERE term_fold >= ?1 AND term_fold < ?2 \
                         ORDER BY popularity DESC, id \
                         LIMIT ?3",
                    )
                    .expect("autocompleteRange query");
                stmt.query_map(params![prefix_fold, bound, limit as i64], map_headword)
                    .expect("autocompleteRange exec")
                    .filter_map(Result::ok)
                    .collect()
            };

        let mut exact: Vec<SqliteHeadwordRecord> = {
            let mut stmt = conn
                .prepare_cached(
                    "SELECT term, term_fold, lang, pos, preview_target, category_tr, popularity, is_compound \
                     FROM headwords WHERE term_fold = ?1 ORDER BY popularity DESC",
                )
                .expect("exactTerms query");
            stmt.query_map(params![prefix_fold], map_headword)
                .expect("exactTerms exec")
                .filter_map(Result::ok)
                .collect()
        };

        let loanword = exact
            .iter()
            .any(|item| item.lang == LanguageCode::En && is_circumflex_variant(query, &item.preview_target));
        let priority = |item: &SqliteHeadwordRecord| -> i32 {
            let m = spelling_priority(query, &item.term, item.lang);
            m * 4
                + if loanword && item.lang == LanguageCode::Tr && m != 0 {
                    12
                } else {
                    0
                }
                + if item.term == query { 2 } else { 0 }
                + if item.category_tr == "Yaygın Kullanım" {
                    1
                } else {
                    0
                }
        };
        exact.sort_by_key(|a| std::cmp::Reverse(priority(a)));

        let mut results = Vec::with_capacity(limit);
        let mut seen = HashSet::new();
        fn append(
            results: &mut Vec<SqliteHeadwordRecord>,
            seen: &mut HashSet<String>,
            rows: Vec<SqliteHeadwordRecord>,
            limit: usize,
        ) {
            for item in rows {
                let key = format!("{}:{}", item.lang.as_str(), spelling(&item.term, item.lang));
                if !seen.insert(key) {
                    continue;
                }
                results.push(item);
                if results.len() >= limit {
                    break;
                }
            }
        }

        append(&mut results, &mut seen, exact, limit);
        if results.len() < limit {
            append(&mut results, &mut seen, exact_prefix, limit);
        }

        if results.len() < limit
            && prefix_fold.chars().count() >= 3
            && (results.is_empty() || !prefix_fold.contains(' '))
        {
            let contains_rows: Vec<SqliteHeadwordRecord> = if self.has_inner_prefixes {
                let mut stmt = conn
                    .prepare_cached(
                        "WITH query(q) AS (SELECT ?1) \
                         SELECT h.term, h.term_fold, h.lang, h.pos, h.preview_target, h.category_tr, h.popularity, h.is_compound \
                         FROM query \
                         JOIN inner_prefixes s ON s.prefix = substr(q,1,3) \
                         JOIN headwords h ON h.id = s.id \
                         WHERE instr(h.term_fold, ' ' || q) > 0 \
                         ORDER BY h.popularity DESC, length(h.term), h.id \
                         LIMIT ?2",
                    )
                    .expect("autocompleteContains indexed");
                stmt.query_map(params![prefix_fold, (limit * 2) as i64], map_headword)
                    .expect("autocompleteContains exec")
                    .filter_map(Result::ok)
                    .collect()
            } else {
                let mut stmt = conn
                    .prepare_cached(
                        "SELECT term, term_fold, lang, pos, preview_target, category_tr, popularity, is_compound \
                         FROM headwords \
                         WHERE instr(term_fold, ' ' || ?1) > 0 \
                         ORDER BY popularity DESC, length(term), id \
                         LIMIT ?2",
                    )
                    .expect("autocompleteContains fallback");
                stmt.query_map(params![prefix_fold, (limit * 2) as i64], map_headword)
                    .expect("autocompleteContains fallback exec")
                    .filter_map(Result::ok)
                    .collect()
            };
            append(&mut results, &mut seen, contains_rows, limit);
        }

        results
    }

    pub fn fuzzy_candidates(&self, q_fold: &str) -> Vec<SqliteFuzzyCandidate> {
        let q_len = q_fold.chars().count();
        if q_len < 2 {
            return Vec::new();
        }
        let min_len = q_len.saturating_sub(2).max(2) as i64;
        let max_len = (q_len + 2) as i64;
        let conn = self.conn();

        let p2: String = q_fold.chars().take(2).collect();
        let mut out: Vec<SqliteFuzzyCandidate> = {
            let mut stmt = conn
                .prepare_cached(
                    "SELECT term, term_fold, lang, popularity \
                     FROM headwords \
                     WHERE term_fold >= ?1 AND term_fold < ?2 AND length(term_fold) BETWEEN ?3 AND ?4 \
                     ORDER BY popularity DESC \
                     LIMIT 300",
                )
                .expect("fuzzyPrefix2");
            stmt.query_map(
                params![p2, next_prefix_bound(&p2), min_len, max_len],
                |r| {
                    let lang_str: String = r.get(2)?;
                    Ok(SqliteFuzzyCandidate {
                        term: r.get(0)?,
                        fold: r.get(1)?,
                        lang: if lang_str == "tr" {
                            LanguageCode::Tr
                        } else {
                            LanguageCode::En
                        },
                        popularity: r.get(3)?,
                    })
                },
            )
            .expect("fuzzyPrefix2 exec")
            .filter_map(Result::ok)
            .collect()
        };

        if out.len() < 40 {
            let p1: String = q_fold.chars().take(1).collect();
            let mut seen: HashSet<String> = out
                .iter()
                .map(|x| format!("{}:{}", x.lang.as_str(), x.fold))
                .collect();
            let mut stmt = conn
                .prepare_cached(
                    "SELECT term, term_fold, lang, popularity \
                     FROM headwords \
                     WHERE term_fold >= ?1 AND term_fold < ?2 AND length(term_fold) BETWEEN ?3 AND ?4 \
                     ORDER BY popularity DESC \
                     LIMIT 400",
                )
                .expect("fuzzyPrefix1");
            let rows = stmt
                .query_map(
                    params![p1, next_prefix_bound(&p1), min_len, max_len],
                    |r| {
                        let lang_str: String = r.get(2)?;
                        Ok(SqliteFuzzyCandidate {
                            term: r.get(0)?,
                            fold: r.get(1)?,
                            lang: if lang_str == "tr" {
                                LanguageCode::Tr
                            } else {
                                LanguageCode::En
                            },
                            popularity: r.get(3)?,
                        })
                    },
                )
                .expect("fuzzyPrefix1 exec");
            for item in rows.filter_map(Result::ok) {
                let key = format!("{}:{}", item.lang.as_str(), item.fold);
                if seen.insert(key) {
                    out.push(item);
                }
            }
        }

        out
    }

    pub fn batch_match_folds(
        &self,
        folds: &[String],
    ) -> (
        HashMap<String, Vec<SqlitePairRecord>>,
        HashMap<String, Vec<SqlitePairRecord>>,
    ) {
        let mut by_en: HashMap<String, Vec<SqlitePairRecord>> = HashMap::new();
        let mut by_tr: HashMap<String, Vec<SqlitePairRecord>> = HashMap::new();
        if folds.is_empty() {
            return (by_en, by_tr);
        }

        let mut unique = Vec::new();
        let mut seen = HashSet::new();
        for f in folds {
            if !f.is_empty() && seen.insert(f.as_str()) {
                unique.push(f.clone());
                if unique.len() >= 120 {
                    break;
                }
            }
        }
        if unique.is_empty() {
            return (by_en, by_tr);
        }

        let placeholders = vec!["?"; unique.len()].join(",");
        let conn = self.conn();
        let param_refs: Vec<&dyn rusqlite::ToSql> =
            unique.iter().map(|s| s as &dyn rusqlite::ToSql).collect();

        let en_sql = format!(
            "SELECT p.id, p.en, p.en_fold, p.en_pos, p.en_ipa, p.tr, p.tr_clean, p.tr_fold, p.tr_pos, \
                    p.cat_id, p.sort_rank, p.popularity, p.tier, p.ex_en, p.ex_tr \
             FROM pairs p \
             JOIN categories c ON c.id = p.cat_id \
             WHERE p.en_fold IN ({placeholders}) \
             ORDER BY p.tier ASC, c.display_order ASC, p.sort_rank ASC, p.popularity DESC"
        );
        if let Ok(mut stmt) = conn.prepare(&en_sql)
            && let Ok(rows) = stmt.query_map(param_refs.as_slice(), map_pair)
        {
            for r in rows.filter_map(Result::ok) {
                let list = by_en.entry(r.en_fold.clone()).or_default();
                if list.len() < 50 {
                    list.push(r);
                }
            }
        }

        let tr_sql = format!(
            "SELECT p.id, p.en, p.en_fold, p.en_pos, p.en_ipa, p.tr, p.tr_clean, p.tr_fold, p.tr_pos, \
                    p.cat_id, p.sort_rank, p.popularity, p.tier, p.ex_en, p.ex_tr \
             FROM pairs p \
             JOIN categories c ON c.id = p.cat_id \
             WHERE p.tr_fold IN ({placeholders}) \
             ORDER BY p.tier ASC, c.display_order ASC, p.sort_rank ASC, p.popularity DESC"
        );
        if let Ok(mut stmt) = conn.prepare(&tr_sql)
            && let Ok(rows) = stmt.query_map(param_refs.as_slice(), map_pair)
        {
            for r in rows.filter_map(Result::ok) {
                let list = by_tr.entry(r.tr_fold.clone()).or_default();
                if list.len() < 50 {
                    list.push(r);
                }
            }
        }

        (by_en, by_tr)
    }

    pub fn get_category_catalog(&self) -> Vec<SqliteCategorySummary> {
        let conn = self.conn();
        let mut stmt = conn
            .prepare_cached(
                "SELECT id, slug, name_tr, name_en, display_order, entry_count, sample_json \
                 FROM categories \
                 ORDER BY display_order ASC",
            )
            .expect("categoriesAll");
        stmt.query_map([], |r| {
            let sample_json: String = r.get(6)?;
            let sample_terms: Vec<String> = serde_json::from_str(&sample_json).unwrap_or_default();
            Ok(SqliteCategorySummary {
                id: r.get(0)?,
                slug: r.get(1)?,
                name_tr: r.get(2)?,
                name_en: r.get(3)?,
                display_order: r.get(4)?,
                count: r.get(5)?,
                sample_terms,
            })
        })
        .expect("categoriesAll exec")
        .filter_map(Result::ok)
        .collect()
    }

    pub fn category_letters(&self, cat_id: i32) -> HashMap<String, i64> {
        let conn = self.conn();
        let sql = if self.has_category_letters {
            "SELECT letter, n FROM category_letters WHERE cat_id = ?1"
        } else {
            "SELECT upper(substr(en_fold,1,1)) letter, count(*) n FROM pairs WHERE cat_id = ?1 GROUP BY letter"
        };
        let mut stmt = conn.prepare_cached(sql).expect("category_letters");
        stmt.query_map(params![cat_id], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?))
        })
        .expect("category_letters exec")
        .filter_map(Result::ok)
        .collect()
    }

    pub fn get_category_entries(
        &self,
        slug: &str,
        options: CategoryQueryOptions<'_>,
    ) -> Option<CategoryEntriesResult> {
        let conn = self.conn();
        let category: SqliteCategorySummary = {
            let mut stmt = conn
                .prepare_cached(
                    "SELECT id, slug, name_tr, name_en, display_order, entry_count, sample_json \
                     FROM categories WHERE slug = ?1 LIMIT 1",
                )
                .ok()?;
            stmt.query_row(params![slug], |r| {
                let sample_json: String = r.get(6)?;
                let sample_terms: Vec<String> =
                    serde_json::from_str(&sample_json).unwrap_or_default();
                Ok(SqliteCategorySummary {
                    id: r.get(0)?,
                    slug: r.get(1)?,
                    name_tr: r.get(2)?,
                    name_en: r.get(3)?,
                    display_order: r.get(4)?,
                    count: r.get(5)?,
                    sample_terms,
                })
            })
            .ok()?
        };

        let mut where_parts = vec!["cat_id = ?".to_string()];
        let mut owned_params: Vec<rusqlite::types::Value> =
            vec![rusqlite::types::Value::Integer(category.id as i64)];

        if let Some(q) = options.query {
            let q_fold = fold_turkish(&lookup_text(q));
            if !q_fold.is_empty() {
                where_parts.push("(en_fold LIKE ? OR tr_fold LIKE ?)".to_string());
                let pattern = format!("%{q_fold}%");
                owned_params.push(rusqlite::types::Value::Text(pattern.clone()));
                owned_params.push(rusqlite::types::Value::Text(pattern));
            }
        }

        if let Some(letter) = options.letter {
            let lf: String = fold_turkish(letter).chars().take(1).collect();
            if !lf.is_empty() {
                where_parts.push("en_fold >= ? AND en_fold < ?".to_string());
                owned_params.push(rusqlite::types::Value::Text(lf.clone()));
                owned_params.push(rusqlite::types::Value::Text(next_prefix_bound(&lf)));
            }
        }

        let where_sql = where_parts.join(" AND ");
        let sort_sql = match options.sort {
            CategorySort::En => "en_fold ASC, popularity DESC",
            CategorySort::Tr => "tr_fold ASC, popularity DESC",
            CategorySort::Popularity => "tier ASC, popularity DESC, sort_rank ASC",
        };

        let limit = options.limit.unwrap_or(400).clamp(10, 600) as i64;
        let offset = options.offset.unwrap_or(0) as i64;

        let total_matched = if owned_params.len() == 1 {
            category.count
        } else {
            let count_sql = format!("SELECT COUNT(*) FROM pairs WHERE {where_sql}");
            let refs: Vec<&dyn rusqlite::ToSql> = owned_params
                .iter()
                .map(|v| v as &dyn rusqlite::ToSql)
                .collect();
            conn.query_row(&count_sql, refs.as_slice(), |r| r.get::<_, i64>(0))
                .unwrap_or(category.count)
        };

        let mut list_params = owned_params;
        list_params.push(rusqlite::types::Value::Integer(limit));
        list_params.push(rusqlite::types::Value::Integer(offset));
        let refs: Vec<&dyn rusqlite::ToSql> = list_params
            .iter()
            .map(|v| v as &dyn rusqlite::ToSql)
            .collect();

        let query_sql = format!(
            "SELECT id, en, en_fold, en_pos, en_ipa, tr, tr_clean, tr_fold, tr_pos, \
                    cat_id, sort_rank, popularity, tier, ex_en, ex_tr \
             FROM pairs WHERE {where_sql} ORDER BY {sort_sql}, id ASC LIMIT ? OFFSET ?"
        );
        let entries = conn
            .prepare(&query_sql)
            .ok()?
            .query_map(refs.as_slice(), map_pair)
            .ok()?
            .filter_map(Result::ok)
            .collect();

        Some(CategoryEntriesResult {
            category,
            entries,
            total_matched,
        })
    }

    pub fn get_top_headwords(&self, limit: usize) -> Vec<SqliteHeadwordRecord> {
        let conn = self.conn();
        let mut stmt = conn
            .prepare_cached(
                "SELECT term, term_fold, lang, pos, preview_target, category_tr, popularity, is_compound \
                 FROM headwords \
                 ORDER BY popularity DESC, length(term) ASC \
                 LIMIT ?1",
            )
            .expect("topHeadwords");
        stmt.query_map(params![limit as i64], map_headword)
            .expect("topHeadwords exec")
            .filter_map(Result::ok)
            .collect()
    }

    pub fn get_related_terms(
        &self,
        base_fold: &str,
        cat_ids: &[i32],
        limit: usize,
    ) -> Vec<RelatedSqliteItem> {
        if cat_ids.is_empty() {
            return Vec::new();
        }
        let conn = self.conn();
        let mut stmt = conn
            .prepare_cached(
                "SELECT DISTINCT p.en, p.en_fold, p.tr_clean, p.tr_fold, p.cat_id, p.popularity \
                 FROM pairs p \
                 WHERE p.cat_id = ?1 AND p.en_fold != ?2 AND p.tr_fold != ?2 \
                 ORDER BY p.tier ASC, p.popularity DESC \
                 LIMIT ?3",
            )
            .expect("relatedByCat");

        let mut results = Vec::new();
        let mut seen = HashSet::new();
        seen.insert(base_fold.to_string());

        for &cid in cat_ids.iter().take(3) {
            let cat_tr = category_by_id(cid).name_tr.to_string();
            let rows = stmt
                .query_map(params![cid, base_fold, limit as i64], |r| {
                    Ok((
                        r.get::<_, String>(0)?,
                        r.get::<_, String>(1)?,
                        r.get::<_, String>(2)?,
                    ))
                })
                .expect("relatedByCat exec");
            for (en, en_fold, tr_clean) in rows.filter_map(Result::ok) {
                if seen.insert(en_fold) {
                    results.push(RelatedSqliteItem {
                        term: en,
                        preview_target: tr_clean,
                        category_tr: cat_tr.clone(),
                        lang: LanguageCode::En,
                    });
                    if results.len() >= limit {
                        return results;
                    }
                }
            }
        }
        results
    }

    pub fn get_daily_pools(&self) -> DailyPools {
        let conn = self.conn();
        let words = {
            let mut stmt = conn
                .prepare_cached(
                    "SELECT p.id, p.en, p.en_fold, p.en_pos, p.en_ipa, p.tr, p.tr_clean, p.tr_fold, p.tr_pos, \
                            p.cat_id, p.sort_rank, p.popularity, p.tier, p.ex_en, p.ex_tr \
                     FROM pairs p \
                     WHERE p.ex_en IS NOT NULL AND p.ex_tr IS NOT NULL AND p.tier = 1 AND p.cat_id NOT IN (3, 4) AND p.popularity >= 750 \
                     ORDER BY p.tier ASC, p.popularity DESC, p.id ASC \
                     LIMIT 400",
                )
                .expect("dailyWords");
            stmt.query_map([], map_pair)
                .expect("dailyWords exec")
                .filter_map(Result::ok)
                .collect()
        };
        let idioms = {
            let mut stmt = conn
                .prepare_cached(
                    "SELECT p.id, p.en, p.en_fold, p.en_pos, p.en_ipa, p.tr, p.tr_clean, p.tr_fold, p.tr_pos, \
                            p.cat_id, p.sort_rank, p.popularity, p.tier, p.ex_en, p.ex_tr \
                     FROM pairs p \
                     WHERE p.cat_id = 3 AND p.tier = 1 AND p.en_pos = 6 AND instr(p.en, ' ') > 0 AND p.ex_en IS NOT NULL AND p.ex_tr IS NOT NULL \
                     ORDER BY p.tier ASC, p.popularity DESC, p.id ASC \
                     LIMIT 250",
                )
                .expect("dailyIdioms");
            stmt.query_map([], map_pair)
                .expect("dailyIdioms exec")
                .filter_map(Result::ok)
                .collect()
        };
        DailyPools { words, idioms }
    }

    pub fn sitemap_page_count(&self) -> usize {
        let count = self.stats.sitemap_count.max(0) as usize;
        count.div_ceil(SITEMAP_SIZE)
    }

    pub fn sitemap_terms(&self, id: usize) -> Vec<String> {
        if id >= self.sitemap_page_count() {
            return Vec::new();
        }
        let conn = self.conn();
        let mut stmt = conn
            .prepare_cached("SELECT term FROM sitemap_terms ORDER BY rowid LIMIT ?1 OFFSET ?2")
            .expect("sitemap_terms");
        stmt.query_map(params![SITEMAP_SIZE as i64, (id * SITEMAP_SIZE) as i64], |r| {
            r.get::<_, String>(0)
        })
        .expect("sitemap_terms exec")
        .filter_map(Result::ok)
        .collect()
    }
}
