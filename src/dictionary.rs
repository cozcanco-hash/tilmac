//! Core dictionary search, headword disambiguation, morphological lemmatization,
//! separable phrasal verb resolution, and bidirectional autocomplete.

use std::collections::{HashMap, HashSet};
use std::sync::OnceLock;

use regex::Regex;

use crate::lexicon_data::{CATEGORIES, CategoryDef, category_by_id, curated_inflection_map, pos_abbr};
use crate::sentence_analyzer::{SentenceTermHit, analyze_sentence_sqlite, count_sentence_words};
use crate::sqlite_lexicon::{SqliteLexicon, SqlitePairRecord};
use crate::turkish::{
    LanguageCode, fold_turkish, guess_folded_stems, is_circumflex_variant, lookup_text,
    same_spelling, spelling, spelling_priority, string_similarity, to_turkish_lower,
};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SearchMode {
    Full,
    Translation,
}

#[derive(Debug, Clone, serde::Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct TranslationRow {
    pub id: String,
    pub category_slug: String,
    pub category_tr: String,
    pub category_en: String,
    pub category_order: i32,
    pub source_term: String,
    pub source_lang: LanguageCode,
    pub source_pos_abbr: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub source_ipa: Option<String>,
    pub target_term: String,
    pub target_lang: LanguageCode,
    pub target_pos_abbr: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub target_ipa: Option<String>,
    pub sort_rank: i32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub example_en: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub example_tr: Option<String>,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AutocompleteItem {
    pub term: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub matched_form: Option<String>,
    pub lang: LanguageCode,
    pub pos_abbr: String,
    pub preview_target: String,
    pub category_tr: String,
    pub popularity: i32,
}

#[derive(Debug, Clone, serde::Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ResolvedLemmaInfo {
    pub original_query: String,
    pub lemma: String,
    pub lang: LanguageCode,
    pub note: String,
}

#[derive(Debug, Clone, serde::Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct AlternativeHeadword {
    pub term: String,
    pub lang: LanguageCode,
    pub target: String,
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DictionarySearchResult {
    pub query: String,
    pub normalized_fold: String,
    pub canonical_display_term: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub primary_ipa: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub primary_lang: Option<LanguageCode>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub alternatives: Option<Vec<AlternativeHeadword>>,
    pub resolved_lemma: Option<ResolvedLemmaInfo>,
    pub diacritic_corrected_from: Option<String>,
    pub en_to_tr: Vec<TranslationRow>,
    pub tr_to_en: Vec<TranslationRow>,
    pub compounds_en_to_tr: Vec<TranslationRow>,
    pub compounds_tr_to_en: Vec<TranslationRow>,
    pub available_categories: Vec<CategoryDef>,
    pub suggestions: Vec<String>,
    pub total_count: usize,
    pub data_source: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sentence_breakdown: Option<Vec<SentenceTermHit>>,
}

pub fn map_sqlite_pair_to_row(p: &SqlitePairRecord, source_lang: LanguageCode) -> TranslationRow {
    let cat = category_by_id(p.cat_id);
    if source_lang == LanguageCode::En {
        TranslationRow {
            id: format!("sq-en-{}", p.id),
            category_slug: cat.slug.to_string(),
            category_tr: cat.name_tr.to_string(),
            category_en: cat.name_en.to_string(),
            category_order: cat.display_order,
            source_term: p.en.clone(),
            source_lang: LanguageCode::En,
            source_pos_abbr: pos_abbr(p.en_pos, LanguageCode::En).to_string(),
            source_ipa: p.en_ipa.clone(),
            target_term: p.tr.clone(),
            target_lang: LanguageCode::Tr,
            target_pos_abbr: pos_abbr(p.tr_pos, LanguageCode::Tr).to_string(),
            target_ipa: None,
            sort_rank: p.sort_rank,
            example_en: p.ex_en.clone(),
            example_tr: p.ex_tr.clone(),
        }
    } else {
        TranslationRow {
            id: format!("sq-tr-{}", p.id),
            category_slug: cat.slug.to_string(),
            category_tr: cat.name_tr.to_string(),
            category_en: cat.name_en.to_string(),
            category_order: cat.display_order,
            source_term: p.tr_clean.clone(),
            source_lang: LanguageCode::Tr,
            source_pos_abbr: pos_abbr(p.tr_pos, LanguageCode::Tr).to_string(),
            source_ipa: None,
            target_term: p.en.clone(),
            target_lang: LanguageCode::En,
            target_pos_abbr: pos_abbr(p.en_pos, LanguageCode::En).to_string(),
            target_ipa: p.en_ipa.clone(),
            sort_rank: p.sort_rank,
            example_en: p.ex_en.clone(),
            example_tr: p.ex_tr.clone(),
        }
    }
}

fn is_separable_verb(form: &str) -> bool {
    matches!(
        form,
        "back up"
            | "break down"
            | "bring back"
            | "bring forward"
            | "bring up"
            | "call back"
            | "call off"
            | "carry out"
            | "check out"
            | "check over"
            | "clean up"
            | "cross off"
            | "cut off"
            | "drop off"
            | "figure out"
            | "fill in"
            | "fill out"
            | "find out"
            | "give away"
            | "give back"
            | "hand in"
            | "hand out"
            | "hand over"
            | "hold up"
            | "jot down"
            | "leave out"
            | "look over"
            | "look up"
            | "narrow down"
            | "pass on"
            | "pay back"
            | "pay off"
            | "pick up"
            | "point out"
            | "print out"
            | "put away"
            | "put off"
            | "put on"
            | "put out"
            | "put through"
            | "put together"
            | "rule out"
            | "send back"
            | "send out"
            | "set aside"
            | "set up"
            | "sort out"
            | "sum up"
            | "switch off"
            | "switch on"
            | "take apart"
            | "take back"
            | "take off"
            | "take over"
            | "think over"
            | "throw away"
            | "try out"
            | "turn down"
            | "turn off"
            | "turn on"
            | "turn up"
            | "use up"
            | "work out"
            | "wrap up"
            | "write down"
            | "write off"
    )
}

fn separated_verb(folded: &str) -> Option<String> {
    static SEP_RE: OnceLock<Regex> = OnceLock::new();
    let re = SEP_RE
        .get_or_init(|| Regex::new(r"^([a-z]+) (?:it|me|you|him|her|us|them) ([a-z]+)$").unwrap());
    let caps = re.captures(folded)?;
    let joined = format!("{} {}", &caps[1], &caps[2]);
    if is_separable_verb(&joined) {
        return Some(joined);
    }
    guess_folded_stems(&joined)
        .into_iter()
        .find(|form| is_separable_verb(form))
}

fn marked_turkish_stem(
    db: &SqliteLexicon,
    query: &str,
    direct: &[SqlitePairRecord],
) -> Option<(Vec<SqlitePairRecord>, SqlitePairRecord)> {
    let word = to_turkish_lower(query);
    if !word.contains('â') || word.contains(' ') {
        return None;
    }
    if direct.iter().any(|row| {
        row.tr_clean.contains(['Â', 'â'])
            && (same_spelling(&word, &row.tr_clean, LanguageCode::Tr)
                || is_circumflex_variant(&word, &row.tr_clean))
    }) {
        return None;
    }
    let word_len = word.chars().count();
    for fold in guess_folded_stems(&word) {
        if fold.chars().count() >= word_len {
            continue;
        }
        let rows = db.lookup_by_tr_fold(&fold, 50);
        if let Some(stem) = rows
            .iter()
            .find(|row| row.tr_clean.contains('â') && word.starts_with(&to_turkish_lower(&row.tr_clean)))
            .cloned()
        {
            return Some((rows, stem));
        }
    }
    None
}

fn has_tr_diacritic_any_case(s: &str) -> bool {
    s.chars()
        .any(|c| matches!(c, 'ç' | 'ğ' | 'ı' | 'ö' | 'ş' | 'ü' | 'Ç' | 'Ğ' | 'İ' | 'Ö' | 'Ş' | 'Ü' | 'i'))
        && s.chars()
            .any(|c| matches!(c, 'ç' | 'ğ' | 'ı' | 'ö' | 'ş' | 'ü' | 'Ç' | 'Ğ' | 'İ' | 'Ö' | 'Ş' | 'Ü'))
}

fn has_tr_lower_diacritic(s: &str) -> bool {
    s.chars()
        .any(|c| matches!(c, 'ç' | 'ğ' | 'ı' | 'ö' | 'ş' | 'ü'))
}

fn word_tokens(term: &str, lang: LanguageCode) -> Vec<String> {
    static TOK_RE: OnceLock<Regex> = OnceLock::new();
    let re = TOK_RE.get_or_init(|| Regex::new(r"[\p{L}\p{N}]+").unwrap());
    let sp = spelling(term, lang);
    re.find_iter(&sp).map(|m| m.as_str().to_string()).collect()
}

fn collect_categories(rows: &[&TranslationRow]) -> Vec<CategoryDef> {
    let present: HashSet<&str> = rows.iter().map(|r| r.category_slug.as_str()).collect();
    CATEGORIES
        .iter()
        .filter(|c| present.contains(c.slug))
        .copied()
        .collect()
}

struct SelectedHeadword {
    primary_lang: Option<LanguageCode>,
    canonical_display_term: String,
    alternatives: Vec<AlternativeHeadword>,
    primary_ipa: Option<String>,
    diacritic_corrected_from: Option<String>,
    en_to_tr: Vec<TranslationRow>,
    tr_to_en: Vec<TranslationRow>,
}

fn select_headword(
    query: &str,
    lemma: Option<&ResolvedLemmaInfo>,
    en: Vec<TranslationRow>,
    tr: Vec<TranslationRow>,
    preferred: Option<LanguageCode>,
) -> SelectedHeadword {
    let surface = lemma.map(|l| l.lemma.as_str()).unwrap_or(query);
    let language = lemma.map(|l| l.lang).or(preferred);

    let prefer_turkish = language == Some(LanguageCode::Tr)
        || (language.is_none()
            && !tr.is_empty()
            && en
                .iter()
                .any(|row| is_circumflex_variant(surface, &row.target_term)));

    let mut candidates = Vec::with_capacity(en.len() + tr.len());
    candidates.extend(en);
    candidates.extend(tr);

    let surface_has_tr_letter = has_tr_diacritic_any_case(surface);

    let score = |row: &TranslationRow| -> i32 {
        let m = spelling_priority(surface, &row.source_term, row.source_lang);
        m * 16
            + if prefer_turkish && row.source_lang == LanguageCode::Tr && m != 0 {
                48
            } else {
                0
            }
            + if language == Some(row.source_lang) {
                8
            } else {
                0
            }
            + if surface == row.source_term { 4 } else { 0 }
            + if row.category_order == 1 { 2 } else { 0 }
            + if row.source_lang == LanguageCode::Tr && surface_has_tr_letter {
                1
            } else {
                0
            }
    };

    // Keep editorial order on ties (strict `>`).
    let mut best_idx: Option<usize> = None;
    let mut best_score = i32::MIN;
    for (idx, row) in candidates.iter().enumerate() {
        let s = score(row);
        if best_idx.is_none() || s > best_score {
            best_idx = Some(idx);
            best_score = s;
        }
    }

    let first = best_idx.map(|i| &candidates[i]);
    let primary_lang = first.map(|f| f.source_lang);
    let canonical_display_term = first
        .map(|f| f.source_term.clone())
        .unwrap_or_else(|| query.to_string());
    let diacritic_corrected_from = match (lemma, first) {
        (None, Some(f)) if !same_spelling(query, &canonical_display_term, f.source_lang) => {
            Some(query.to_string())
        }
        _ => None,
    };

    let mut variants_order: Vec<AlternativeHeadword> = Vec::new();
    let mut variants_seen: HashSet<String> = HashSet::new();
    let mut direct: Vec<TranslationRow> = Vec::new();

    for row in candidates {
        if Some(row.source_lang) == primary_lang
            && same_spelling(&row.source_term, &canonical_display_term, row.source_lang)
        {
            direct.push(row);
        } else {
            let key = format!(
                "{}:{}",
                row.source_lang.as_str(),
                spelling(&row.source_term, row.source_lang)
            );
            if variants_seen.insert(key) {
                variants_order.push(AlternativeHeadword {
                    term: row.source_term,
                    lang: row.source_lang,
                    target: row.target_term,
                });
            }
        }
    }

    let primary_ipa = direct.iter().find_map(|r| r.source_ipa.clone());
    let (en_to_tr, tr_to_en) = match primary_lang {
        Some(LanguageCode::En) => (direct, Vec::new()),
        Some(LanguageCode::Tr) => (Vec::new(), direct),
        None => (Vec::new(), Vec::new()),
    };

    SelectedHeadword {
        primary_lang,
        canonical_display_term,
        alternatives: variants_order,
        primary_ipa,
        diacritic_corrected_from,
        en_to_tr,
        tr_to_en,
    }
}

pub fn search_dictionary(
    db: &SqliteLexicon,
    raw_query: &str,
    language: Option<LanguageCode>,
    mode: SearchMode,
) -> DictionarySearchResult {
    let trimmed = lookup_text(raw_query);
    if trimmed.is_empty() {
        return DictionarySearchResult {
            query: String::new(),
            normalized_fold: String::new(),
            canonical_display_term: String::new(),
            primary_ipa: None,
            primary_lang: None,
            alternatives: None,
            resolved_lemma: None,
            diacritic_corrected_from: None,
            en_to_tr: Vec::new(),
            tr_to_en: Vec::new(),
            compounds_en_to_tr: Vec::new(),
            compounds_tr_to_en: Vec::new(),
            available_categories: Vec::new(),
            suggestions: Vec::new(),
            total_count: 0,
            data_source: "open-lexicon-sqlite",
            sentence_breakdown: None,
        };
    }

    let q_fold = fold_turkish(&trimmed);
    let q_lower_tr = to_turkish_lower(&trimmed);

    let mut effective_fold = q_fold.clone();
    let mut resolved_lemma: Option<ResolvedLemmaInfo> = None;

    let mut en_raw = db.lookup_by_en_fold(&effective_fold, 50);
    let mut tr_raw = db.lookup_by_tr_fold(&effective_fold, 50);

    let direct_match = tr_raw
        .iter()
        .any(|p| spelling_priority(&trimmed, &p.tr_clean, LanguageCode::Tr) > 0)
        || en_raw
            .iter()
            .any(|p| same_spelling(&p.en, &trimmed, LanguageCode::En));

    let curated_inf = curated_inflection_map().get(&q_fold);
    let marked = if language != Some(LanguageCode::En) {
        marked_turkish_stem(db, &trimmed, &tr_raw)
    } else {
        None
    };

    if let Some((rows, stem)) = marked {
        effective_fold = stem.tr_fold.clone();
        tr_raw = rows;
        en_raw = db.lookup_by_en_fold(&effective_fold, 50);
        resolved_lemma = Some(ResolvedLemmaInfo {
            original_query: trimmed.clone(),
            lemma: stem.tr_clean,
            lang: LanguageCode::Tr,
            note: "çekimli kelimenin sözlük kökü".to_string(),
        });
    } else if !direct_match
        && let Some(cinf) = curated_inf
        && (cinf.raw_form_lower == q_lower_tr || (en_raw.is_empty() && tr_raw.is_empty()))
    {
        let hit_en = db.lookup_by_en_fold(&cinf.lemma_fold, 50);
        let hit_tr = db.lookup_by_tr_fold(&cinf.lemma_fold, 50);
        if !hit_en.is_empty() || !hit_tr.is_empty() {
            effective_fold = cinf.lemma_fold.clone();
            en_raw = hit_en;
            tr_raw = hit_tr;
            resolved_lemma = Some(ResolvedLemmaInfo {
                original_query: trimmed.clone(),
                lemma: cinf.lemma.to_string(),
                lang: cinf.lang,
                note: cinf.note.to_string(),
            });
        }
    } else if (!en_raw.is_empty() || !tr_raw.is_empty())
        && !direct_match
        && has_tr_lower_diacritic(&q_lower_tr)
        && q_fold.chars().count() >= 4
    {
        for cand in guess_folded_stems(&trimmed) {
            let hit_tr = db.lookup_by_tr_fold(&cand, 50);
            if !hit_tr.is_empty() && hit_tr.iter().any(|p| p.tier <= 2 || p.popularity >= 750) {
                effective_fold = cand.clone();
                en_raw = db.lookup_by_en_fold(&cand, 50);
                let lemma = hit_tr[0].tr_clean.clone();
                tr_raw = hit_tr;
                resolved_lemma = Some(ResolvedLemmaInfo {
                    original_query: trimmed.clone(),
                    lemma,
                    lang: LanguageCode::Tr,
                    note: "çekimli kelimenin sözlük kökü".to_string(),
                });
                break;
            }
        }
    }

    if en_raw.is_empty()
        && tr_raw.is_empty()
        && q_fold.chars().count() >= 3
        && language != Some(LanguageCode::Tr)
        && let Some(verb) = separated_verb(&q_fold)
    {
        let hits = db.lookup_by_en_fold(&verb, 50);
        if !hits.is_empty() {
            en_raw = hits;
            effective_fold = verb.clone();
            resolved_lemma = Some(ResolvedLemmaInfo {
                original_query: trimmed.clone(),
                lemma: verb,
                lang: LanguageCode::En,
                note: "zamirle ayrılmış fiil öbeği".to_string(),
            });
        }
    }

    if en_raw.is_empty() && tr_raw.is_empty() && q_fold.chars().count() >= 3 {
        for inf in db.lookup_inflection(&q_fold) {
            let hit_en = db.lookup_by_en_fold(&inf.lemma_fold, 50);
            let hit_tr = db.lookup_by_tr_fold(&inf.lemma_fold, 50);
            if !hit_en.is_empty() || !hit_tr.is_empty() {
                effective_fold = inf.lemma_fold;
                en_raw = hit_en;
                tr_raw = hit_tr;
                resolved_lemma = Some(ResolvedLemmaInfo {
                    original_query: trimmed.clone(),
                    lemma: inf.lemma_term,
                    lang: inf.lang,
                    note: inf.note,
                });
                break;
            }
        }

        if en_raw.is_empty() && tr_raw.is_empty() {
            for cand in guess_folded_stems(&trimmed) {
                let hit_en = db.lookup_by_en_fold(&cand, 50);
                let hit_tr = db.lookup_by_tr_fold(&cand, 50);
                if !hit_en.is_empty() || !hit_tr.is_empty() {
                    effective_fold = cand.clone();
                    let matched_headword = hit_tr
                        .first()
                        .map(|p| p.tr_clean.clone())
                        .or_else(|| hit_en.first().map(|p| p.en.clone()))
                        .unwrap_or(cand);
                    let lang = if !hit_tr.is_empty() {
                        LanguageCode::Tr
                    } else {
                        LanguageCode::En
                    };
                    en_raw = hit_en;
                    tr_raw = hit_tr;
                    resolved_lemma = Some(ResolvedLemmaInfo {
                        original_query: trimmed.clone(),
                        lemma: matched_headword,
                        lang,
                        note: "çekimli kelimenin sözlük kökü".to_string(),
                    });
                    break;
                }
            }
        }
    }

    let en_to_tr_rows: Vec<TranslationRow> = en_raw
        .iter()
        .map(|p| map_sqlite_pair_to_row(p, LanguageCode::En))
        .collect();
    let tr_to_en_rows: Vec<TranslationRow> = tr_raw
        .iter()
        .map(|p| map_sqlite_pair_to_row(p, LanguageCode::Tr))
        .collect();

    let direct_ids: HashSet<i64> = en_raw
        .iter()
        .map(|p| p.id)
        .chain(tr_raw.iter().map(|p| p.id))
        .collect();

    let q_tokens: Vec<&str> = if mode == SearchMode::Translation {
        Vec::new()
    } else {
        effective_fold
            .split([' ', '-'])
            .filter(|t| t.chars().count() >= 2)
            .collect()
    };

    let mut raw_compounds_en = Vec::new();
    let mut raw_compounds_tr = Vec::new();

    if q_tokens.len() == 1 {
        raw_compounds_en = db
            .lookup_compounds(q_tokens[0], LanguageCode::En, 24)
            .into_iter()
            .filter(|p| !direct_ids.contains(&p.id) && p.en_fold != effective_fold)
            .map(|p| map_sqlite_pair_to_row(&p, LanguageCode::En))
            .collect();

        raw_compounds_tr = db
            .lookup_compounds(q_tokens[0], LanguageCode::Tr, 24)
            .into_iter()
            .filter(|p| !direct_ids.contains(&p.id) && p.tr_fold != effective_fold)
            .map(|p| map_sqlite_pair_to_row(&p, LanguageCode::Tr))
            .collect();
    } else if q_tokens.len() > 1 && q_tokens.len() <= 4 {
        let anchor = q_tokens
            .iter()
            .copied()
            .max_by_key(|t| t.len())
            .unwrap_or(q_tokens[0]);

        raw_compounds_en = db
            .lookup_compounds(anchor, LanguageCode::En, 32)
            .into_iter()
            .filter(|p| {
                if direct_ids.contains(&p.id) || p.en_fold == effective_fold {
                    return false;
                }
                let toks: Vec<&str> = p.en_fold.split([' ', '-']).collect();
                q_tokens.iter().all(|t| toks.contains(t))
            })
            .take(20)
            .map(|p| map_sqlite_pair_to_row(&p, LanguageCode::En))
            .collect();

        raw_compounds_tr = db
            .lookup_compounds(anchor, LanguageCode::Tr, 32)
            .into_iter()
            .filter(|p| {
                if direct_ids.contains(&p.id) || p.tr_fold == effective_fold {
                    return false;
                }
                let toks: Vec<&str> = p.tr_fold.split([' ', '-']).collect();
                q_tokens.iter().all(|t| toks.contains(t))
            })
            .take(20)
            .map(|p| map_sqlite_pair_to_row(&p, LanguageCode::Tr))
            .collect();
    }

    let all_matched_empty = en_to_tr_rows.is_empty()
        && tr_to_en_rows.is_empty()
        && raw_compounds_en.is_empty()
        && raw_compounds_tr.is_empty();

    let is_multi_word =
        en_to_tr_rows.is_empty() && tr_to_en_rows.is_empty() && count_sentence_words(&trimmed) >= 2;

    let sentence_breakdown = if mode == SearchMode::Full && is_multi_word {
        Some(analyze_sentence_sqlite(db, &trimmed))
    } else {
        None
    };

    let mut suggestions = Vec::new();
    let skip_fuzzy = match mode {
        SearchMode::Translation => is_multi_word,
        SearchMode::Full => sentence_breakdown.as_ref().is_some_and(|v| !v.is_empty()),
    };

    if all_matched_empty && !skip_fuzzy && q_fold.chars().count() >= 2 {
        let mut scored: Vec<(String, f64, i32)> = db
            .fuzzy_candidates(&q_fold)
            .into_iter()
            .map(|item| {
                let s = string_similarity(&q_fold, &item.fold);
                (item.term, s, item.popularity)
            })
            .filter(|(_, s, _)| *s >= 0.56)
            .collect();
        scored.sort_by(|a, b| {
            b.1.partial_cmp(&a.1)
                .unwrap_or(std::cmp::Ordering::Equal)
                .then_with(|| b.2.cmp(&a.2))
        });

        let mut seen_sug = HashSet::new();
        for (term, _, _) in scored {
            if seen_sug.insert(term.to_lowercase()) {
                suggestions.push(term);
                if suggestions.len() >= 6 {
                    break;
                }
            }
        }
    }

    // Finish search: select headword & filter compounds by exact spelling tokens.
    let head = select_headword(
        &trimmed,
        resolved_lemma.as_ref(),
        en_to_tr_rows,
        tr_to_en_rows,
        language,
    );

    let head_tokens = head
        .primary_lang
        .map(|l| word_tokens(&head.canonical_display_term, l))
        .unwrap_or_default();

    let filter_compound = |row: &TranslationRow| -> bool {
        let Some(plang) = head.primary_lang else {
            return true;
        };
        if row.source_lang != plang {
            return false;
        }
        let source_set: HashSet<String> = word_tokens(&row.source_term, row.source_lang)
            .into_iter()
            .collect();
        head_tokens.iter().all(|tok| source_set.contains(tok))
    };

    let compounds_en_to_tr: Vec<TranslationRow> = raw_compounds_en
        .into_iter()
        .filter(filter_compound)
        .collect();
    let compounds_tr_to_en: Vec<TranslationRow> = raw_compounds_tr
        .into_iter()
        .filter(filter_compound)
        .collect();

    let all_refs: Vec<&TranslationRow> = head
        .en_to_tr
        .iter()
        .chain(head.tr_to_en.iter())
        .chain(compounds_en_to_tr.iter())
        .chain(compounds_tr_to_en.iter())
        .collect();
    let total_count = all_refs.len();
    let available_categories = collect_categories(&all_refs);

    DictionarySearchResult {
        query: trimmed,
        normalized_fold: effective_fold,
        canonical_display_term: head.canonical_display_term,
        primary_ipa: head.primary_ipa,
        primary_lang: head.primary_lang,
        alternatives: Some(head.alternatives),
        resolved_lemma,
        diacritic_corrected_from: head.diacritic_corrected_from,
        en_to_tr: head.en_to_tr,
        tr_to_en: head.tr_to_en,
        compounds_en_to_tr,
        compounds_tr_to_en,
        available_categories,
        suggestions,
        total_count,
        data_source: "open-lexicon-sqlite",
        sentence_breakdown,
    }
}

pub fn autocomplete_terms(
    db: &SqliteLexicon,
    raw_prefix: &str,
    limit: usize,
) -> Vec<AutocompleteItem> {
    let raw_prefix = lookup_text(raw_prefix);
    let prefix_fold = fold_turkish(&raw_prefix);
    if prefix_fold.is_empty() {
        return Vec::new();
    }

    let verb = separated_verb(&prefix_fold);
    let use_lemma = verb.as_ref().is_some_and(|v| {
        db.lookup_by_en_fold(&prefix_fold, 1).is_empty()
            && db.lookup_by_tr_fold(&prefix_fold, 1).is_empty()
            && !db.lookup_by_en_fold(v, 1).is_empty()
    });
    let marked = if raw_prefix.contains(['â', 'Â']) {
        marked_turkish_stem(db, &raw_prefix, &db.lookup_by_tr_fold(&prefix_fold, 50))
    } else {
        None
    };

    let lemma: Option<String> = if let Some((_, stem)) = marked {
        Some(stem.tr_clean)
    } else if use_lemma {
        verb
    } else {
        None
    };

    let query_for_ac = lemma.as_deref().unwrap_or(&raw_prefix);
    let sq_items = db.autocomplete(query_for_ac, limit);
    sq_items
        .into_iter()
        .map(|item| {
            let matched_form = if lemma.as_deref() == Some(item.term.as_str()) {
                Some(raw_prefix.clone())
            } else {
                None
            };
            AutocompleteItem {
                term: item.term,
                matched_form,
                lang: item.lang,
                pos_abbr: pos_abbr(item.pos, item.lang).to_string(),
                preview_target: item.preview_target,
                category_tr: item.category_tr,
                popularity: item.popularity,
            }
        })
        .collect()
}

pub fn get_all_indexed_headwords(
    db: &SqliteLexicon,
    limit: usize,
) -> Vec<(String, LanguageCode, i32)> {
    db.get_top_headwords(limit)
        .into_iter()
        .map(|h| (h.term, h.lang, h.popularity))
        .collect()
}

/// Helper for quick tests that need direct map access without cloning.
pub fn unique_targets(rows: &[TranslationRow]) -> Vec<String> {
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for r in rows {
        if seen.insert(r.target_term.as_str()) {
            out.push(r.target_term.clone());
        }
    }
    out
}

/// Expose internal HashMap type usage cleanly if needed.
#[allow(dead_code)]
fn _unused_map_guard(_: &HashMap<String, String>) {}
