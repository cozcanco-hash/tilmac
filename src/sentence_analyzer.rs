//! Multi-word sentence & expression greedy n-gram analyzer (4-gram -> 1-gram)
//! backed by batched SQLite lookup (port of `src/lib/sentence-analyzer.ts`).

use std::collections::{HashMap, HashSet};
use std::sync::OnceLock;

use regex::Regex;

use crate::dictionary::{TranslationRow, map_sqlite_pair_to_row};
use crate::sqlite_lexicon::SqliteLexicon;
use crate::turkish::{LanguageCode, fold_turkish, guess_folded_stems, same_spelling, to_turkish_lower};

#[derive(Debug, Clone, serde::Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct SentenceTermHit {
    pub matched_text: String,
    pub canonical_term: String,
    pub lang: LanguageCode,
    pub category_tr: String,
    pub pos_abbr: String,
    pub top_targets: Vec<String>,
    pub is_compound: bool,
}

fn is_en_stopword(s: &str) -> bool {
    matches!(
        s,
        "the"
            | "a"
            | "an"
            | "of"
            | "to"
            | "in"
            | "on"
            | "at"
            | "for"
            | "and"
            | "or"
            | "with"
            | "by"
            | "from"
            | "during"
            | "pending"
            | "is"
            | "are"
            | "was"
            | "were"
            | "we"
            | "they"
            | "he"
            | "she"
            | "it"
    )
}

fn is_tr_stopword_fold(s: &str) -> bool {
    matches!(
        s,
        "ve" | "veya" | "bir" | "bu" | "o" | "icin" | "ile" | "da" | "de" | "ki" | "mi" | "mu"
    )
}

fn is_tr_stopword_exact(s: &str) -> bool {
    matches!(
        s,
        "ve" | "veya"
            | "bir"
            | "bu"
            | "şu"
            | "o"
            | "için"
            | "ile"
            | "da"
            | "de"
            | "ki"
            | "mı"
            | "mi"
            | "mu"
            | "mü"
    )
}

fn is_all_stopword_fold(s: &str) -> bool {
    is_en_stopword(s) || is_tr_stopword_fold(s)
}

struct SentenceToken {
    raw: String,
    lower_tr: String,
    fold: String,
    start: usize,
    end: usize,
    is_stopword: bool,
}

fn word_token_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*").unwrap())
}

fn paren_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"\s*\([^)]*\)\s*").unwrap())
}

fn law_domain_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| {
        Regex::new(r"(?i)\b(lawsuit|judge|ruling|stay of execution|attorney|mahkeme|dava)\b")
            .unwrap()
    })
}

pub fn count_sentence_words(raw_query: &str) -> usize {
    word_token_re().find_iter(raw_query).count()
}

fn tokenize_sentence(raw_sentence: &str) -> Vec<SentenceToken> {
    let mut tokens = Vec::new();
    for m in word_token_re().find_iter(raw_sentence) {
        let raw = m.as_str().to_string();
        let lower_tr = to_turkish_lower(&raw);
        let fold = fold_turkish(&raw);
        if fold.is_empty() {
            continue;
        }
        let is_stopword = is_tr_stopword_exact(&lower_tr) || is_all_stopword_fold(&fold);
        tokens.push(SentenceToken {
            raw,
            lower_tr,
            fold,
            start: m.start(),
            end: m.end(),
            is_stopword,
        });
    }
    tokens
}

fn detect_preferred_lang(raw_sentence: &str, tokens: &[SentenceToken]) -> LanguageCode {
    let mut tr_score = if raw_sentence
        .chars()
        .any(|c| matches!(c, 'ç' | 'ğ' | 'ı' | 'ö' | 'ş' | 'ü' | 'Ç' | 'Ğ' | 'İ' | 'Ö' | 'Ş' | 'Ü'))
    {
        2
    } else {
        0
    };
    let mut en_score = 0;
    for t in tokens {
        if is_tr_stopword_exact(&t.lower_tr) || is_tr_stopword_fold(&t.fold) {
            tr_score += 2;
        } else if is_en_stopword(&t.fold) {
            en_score += 2;
        }
    }
    if tr_score > en_score {
        LanguageCode::Tr
    } else {
        LanguageCode::En
    }
}

fn is_contiguous_phrase_span(
    raw_sentence: &str,
    tokens: &[SentenceToken],
    start_idx: usize,
    length: usize,
) -> bool {
    for k in start_idx..(start_idx + length - 1) {
        let gap = &raw_sentence[tokens[k].end..tokens[k + 1].start];
        if gap.is_empty() || !gap.chars().all(|c| c.is_whitespace()) {
            return false;
        }
    }
    true
}

struct InflectionEntry {
    lemma: String,
}

fn generate_span_candidate_folds(
    span_tokens: &[SentenceToken],
    inflections: Option<&HashMap<String, InflectionEntry>>,
) -> Vec<String> {
    let n = span_tokens.len();
    let mut out = Vec::new();
    let mut seen = HashSet::new();
    let mut push_candidate = |fold: String, allow_stopword: bool| {
        if fold.is_empty() || seen.contains(&fold) {
            return;
        }
        if !allow_stopword && is_all_stopword_fold(&fold) {
            return;
        }
        seen.insert(fold.clone());
        out.push(fold);
    };

    if n == 1 {
        let tok = &span_tokens[0];
        if tok.is_stopword
            || tok.fold.chars().count() < 2
            || tok.fold.bytes().all(|b| b.is_ascii_digit())
        {
            return out;
        }
        push_candidate(tok.fold.clone(), false);
        if let Some(explicit) = inflections.and_then(|m| m.get(&tok.fold)) {
            push_candidate(fold_turkish(&explicit.lemma), false);
        }
        if tok.fold.chars().count() >= 3 {
            for stem in guess_folded_stems(&tok.raw) {
                push_candidate(stem, false);
            }
        }
        return out;
    }

    if span_tokens.iter().all(|t| t.is_stopword) {
        return out;
    }

    let ngram_fold = span_tokens
        .iter()
        .map(|t| t.fold.as_str())
        .collect::<Vec<_>>()
        .join(" ");
    let ngram_raw = span_tokens
        .iter()
        .map(|t| t.raw.as_str())
        .collect::<Vec<_>>()
        .join(" ");
    push_candidate(ngram_fold.clone(), true);

    if let Some(explicit) = inflections.and_then(|m| m.get(&ngram_fold)) {
        push_candidate(fold_turkish(&explicit.lemma), true);
    }

    for stem in guess_folded_stems(&ngram_raw) {
        push_candidate(stem, true);
    }

    let prefix_fold = span_tokens[..n - 1]
        .iter()
        .map(|t| t.fold.as_str())
        .collect::<Vec<_>>()
        .join(" ");
    let last_tok = &span_tokens[n - 1];

    if !last_tok.is_stopword && last_tok.fold.chars().count() >= 3 {
        if let Some(explicit) = inflections.and_then(|m| m.get(&last_tok.fold)) {
            push_candidate(format!("{prefix_fold} {}", fold_turkish(&explicit.lemma)), true);
        }
        if (last_tok.fold.ends_with("nda") || last_tok.fold.ends_with("nde"))
            && last_tok.fold.chars().count() >= 6
        {
            let trimmed = &last_tok.fold[..last_tok.fold.len() - 3];
            push_candidate(format!("{prefix_fold} {trimmed}"), true);
        }
        let mut added = 0;
        for ls in guess_folded_stems(&last_tok.raw) {
            if ls.chars().count() < 3 || is_all_stopword_fold(&ls) {
                continue;
            }
            push_candidate(format!("{prefix_fold} {ls}"), true);
            added += 1;
            if added >= 12 {
                break;
            }
        }
    }

    out
}

fn select_rows_for_fold(
    fold_key: &str,
    by_en: &HashMap<String, Vec<TranslationRow>>,
    by_tr: &HashMap<String, Vec<TranslationRow>>,
    preferred_lang: LanguageCode,
    surface: &str,
    domain: Option<&str>,
) -> Option<Vec<TranslationRow>> {
    let en = by_en.get(fold_key).map(Vec::as_slice).unwrap_or(&[]);
    let tr = by_tr.get(fold_key).map(Vec::as_slice).unwrap_or(&[]);
    let mut ranked: Vec<&TranslationRow> = Vec::with_capacity(en.len() + tr.len());
    if preferred_lang == LanguageCode::Tr {
        ranked.extend(tr.iter());
        ranked.extend(en.iter());
    } else {
        ranked.extend(en.iter());
        ranked.extend(tr.iter());
    }
    if ranked.is_empty() {
        return None;
    }
    let primary = ranked
        .iter()
        .copied()
        .find(|row| same_spelling(surface, &row.source_term, row.source_lang))
        .unwrap_or(ranked[0]);

    let mut matches: Vec<TranslationRow> = ranked
        .into_iter()
        .filter(|row| {
            row.source_lang == primary.source_lang
                && same_spelling(&primary.source_term, &row.source_term, primary.source_lang)
        })
        .cloned()
        .collect();

    if let Some(dom) = domain {
        matches.sort_by_key(|row| if row.category_slug == dom { 0u8 } else { 1u8 });
    }
    Some(matches)
}

fn build_sentence_hit(
    matched_text: &str,
    span_length: usize,
    rows: &[TranslationRow],
) -> SentenceTermHit {
    let primary = &rows[0];
    let stripped = paren_re().replace_all(&primary.source_term, "").trim().to_string();
    let clean_canonical = if stripped.is_empty() {
        primary.source_term.clone()
    } else {
        stripped
    };

    let mut top_targets = Vec::new();
    for r in rows {
        if !top_targets.contains(&r.target_term) {
            top_targets.push(r.target_term.clone());
            if top_targets.len() >= 3 {
                break;
            }
        }
    }

    let is_compound =
        span_length >= 2 || clean_canonical.contains(' ') || clean_canonical.contains('-');

    SentenceTermHit {
        matched_text: matched_text.to_string(),
        canonical_term: clean_canonical,
        lang: primary.source_lang,
        category_tr: primary.category_tr.clone(),
        pos_abbr: primary.source_pos_abbr.clone(),
        top_targets,
        is_compound,
    }
}

pub fn analyze_sentence_sqlite(db: &SqliteLexicon, raw_sentence: &str) -> Vec<SentenceTermHit> {
    let trimmed = raw_sentence.trim();
    if trimmed.is_empty() {
        return Vec::new();
    }
    let tokens = tokenize_sentence(trimmed);
    if tokens.len() < 2 {
        return Vec::new();
    }

    let mut candidate_folds: Vec<String> = Vec::new();
    let mut candidate_seen: HashSet<String> = HashSet::new();
    let mut inflections: HashMap<String, InflectionEntry> = HashMap::new();

    for i in 0..tokens.len() {
        let max_n = 4.min(tokens.len() - i);
        for n in (1..=max_n).rev() {
            if n >= 2 && !is_contiguous_phrase_span(trimmed, &tokens, i, n) {
                continue;
            }
            let span_tokens = &tokens[i..i + n];
            for cand in generate_span_candidate_folds(span_tokens, None) {
                if candidate_seen.insert(cand.clone()) {
                    candidate_folds.push(cand);
                    if candidate_folds.len() >= 110 {
                        break;
                    }
                }
            }
            if n == 1 && !span_tokens[0].is_stopword && span_tokens[0].fold.chars().count() >= 2 {
                let infs = db.lookup_inflection(&span_tokens[0].fold);
                if let Some(first) = infs.first() {
                    inflections.insert(
                        span_tokens[0].fold.clone(),
                        InflectionEntry {
                            lemma: first.lemma_term.clone(),
                        },
                    );
                    if candidate_seen.insert(first.lemma_fold.clone()) {
                        candidate_folds.push(first.lemma_fold.clone());
                    }
                }
            }
        }
        if candidate_folds.len() >= 110 {
            break;
        }
    }

    if candidate_folds.is_empty() {
        return Vec::new();
    }

    let (raw_en, raw_tr) = db.batch_match_folds(&candidate_folds);
    let by_en: HashMap<String, Vec<TranslationRow>> = raw_en
        .into_iter()
        .map(|(k, rows)| {
            (
                k,
                rows.iter()
                    .map(|p| map_sqlite_pair_to_row(p, LanguageCode::En))
                    .collect(),
            )
        })
        .collect();
    let by_tr: HashMap<String, Vec<TranslationRow>> = raw_tr
        .into_iter()
        .map(|(k, rows)| {
            (
                k,
                rows.iter()
                    .map(|p| map_sqlite_pair_to_row(p, LanguageCode::Tr))
                    .collect(),
            )
        })
        .collect();

    let preferred_lang = detect_preferred_lang(trimmed, &tokens);
    let domain = if law_domain_re().is_match(trimmed) {
        Some("law")
    } else {
        None
    };

    let mut hits = Vec::new();
    let mut seen_canonical = HashSet::new();
    let mut i = 0;

    while i < tokens.len() {
        let mut matched_span = 0usize;
        let mut matched_hit: Option<SentenceTermHit> = None;

        let max_n = 4.min(tokens.len() - i);
        for n in (1..=max_n).rev() {
            if n >= 2 && !is_contiguous_phrase_span(trimmed, &tokens, i, n) {
                continue;
            }
            let span_tokens = &tokens[i..i + n];
            let candidates = generate_span_candidate_folds(span_tokens, Some(&inflections));
            let surface_text = &trimmed[tokens[i].start..tokens[i + n - 1].end];

            for cand_fold in candidates {
                if let Some(rows) =
                    select_rows_for_fold(&cand_fold, &by_en, &by_tr, preferred_lang, surface_text, domain)
                    && !rows.is_empty()
                {
                    matched_hit = Some(build_sentence_hit(surface_text, n, &rows));
                    matched_span = n;
                    break;
                }
            }
            if matched_hit.is_some() {
                break;
            }
        }

        if let Some(hit) = matched_hit
            && matched_span > 0
        {
            let dedup_key = format!("{}:{}", hit.lang.as_str(), hit.canonical_term);
            if seen_canonical.insert(dedup_key) {
                hits.push(hit);
            }
            i += matched_span;
        } else {
            i += 1;
        }
    }

    hits
}
