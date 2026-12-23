//! Curated idioms, phrasal verbs, and collocations shown beneath single-word translations
//! (port of `src/lib/word-expressions.ts`).

use std::collections::{HashMap, HashSet};
use std::sync::OnceLock;

use regex::Regex;

use crate::dictionary::DictionarySearchResult;
use crate::lexicon_data::category_by_id;
use crate::sqlite_lexicon::SqliteLexicon;
use crate::turkish::{LanguageCode, fold_turkish, lookup_text, spelling};

#[derive(Debug, Clone, serde::Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct WordExpression {
    pub term: String,
    pub translations: Vec<String>,
}

#[derive(Debug, Clone)]
struct Candidate {
    term: String,
    target: String,
    category: &'static str,
    tier: i32,
    rank: i32,
}

fn single_word_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"^[\p{L}\p{N}]+(?:['’][\p{L}]+)?$").unwrap())
}

fn phrase_word_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"[\p{L}\p{N}]+(?:'[\p{L}]+)?").unwrap())
}

fn has_disallowed_punct(s: &str) -> bool {
    s.contains(['(', ')', '[', ']', '{', '}', ':', '/', ';', '='])
}

pub fn get_word_expressions(
    db: &SqliteLexicon,
    head: &DictionarySearchResult,
) -> Vec<WordExpression> {
    let Some(lang) = head.primary_lang else {
        return Vec::new();
    };
    let word = &head.canonical_display_term;
    if !single_word_re().is_match(word) {
        return Vec::new();
    }

    let raw_candidates: Vec<Candidate> = db
        .lookup_compounds(&fold_turkish(word), lang, 128)
        .into_iter()
        .filter(|p| p.tier != 4 && p.tier != 6 && !(p.tier == 5 && p.en_pos == 7))
        .map(|p| {
            let (term, target) = if lang == LanguageCode::En {
                (p.en, p.tr_clean)
            } else {
                (p.tr_clean, p.en)
            };
            Candidate {
                term,
                target,
                category: category_by_id(p.cat_id).slug,
                tier: p.tier,
                rank: p.sort_rank,
            }
        })
        .collect();

    let key = spelling(&lookup_text(word), lang);
    let mut group_order: Vec<String> = Vec::new();
    let mut groups: HashMap<String, Vec<Candidate>> = HashMap::new();
    let w_re = phrase_word_re();

    for row in raw_candidates {
        let phrase = spelling(&lookup_text(&row.term), lang);
        let words: Vec<&str> = w_re.find_iter(&phrase).map(|m| m.as_str()).collect();
        if words.len() < 2 || words.len() > 8 || !words.contains(&key.as_str()) {
            continue;
        }
        if has_disallowed_punct(&phrase) || row.target.encode_utf16().count() > 85 {
            continue;
        }
        if row.tier == 3 && row.category != "idiom" && row.category != "phrasal" {
            continue;
        }
        let id = phrase
            .trim_end_matches(['?', '!', '.', '…'])
            .to_string();
        if !groups.contains_key(&id) {
            group_order.push(id.clone());
        }
        groups.entry(id).or_default().push(row);
    }

    // Some sources also list an infinitive, e.g. "to smile from ear to ear".
    if lang == LanguageCode::En {
        let to_remove: Vec<String> = group_order
            .iter()
            .filter_map(|id| {
                let bare_id = id.strip_prefix("to ")?;
                let rows = groups.get(id)?;
                let bare = groups.get(bare_id)?;
                if rows
                    .iter()
                    .all(|r| bare.iter().any(|other| other.target == r.target))
                {
                    Some(id.clone())
                } else {
                    None
                }
            })
            .collect();
        for id in to_remove {
            groups.remove(&id);
        }
    }

    struct ScoredExpr {
        term: String,
        translations: Vec<String>,
        idiom: bool,
        priority: u8,
    }

    let mut expressions: Vec<ScoredExpr> = Vec::new();
    for id in group_order {
        let Some(group) = groups.remove(&id) else {
            continue;
        };
        let first_term = group[0].term.clone();
        let first_tier = group[0].tier;
        let mut best: Vec<Candidate> = group
            .into_iter()
            .filter(|r| r.tier == first_tier)
            .collect();
        best.sort_by_key(|r| r.rank);

        let mut targets = Vec::new();
        let mut seen_t = HashSet::new();
        for r in &best {
            if seen_t.insert(r.target.as_str()) {
                targets.push(r.target.clone());
            }
        }
        let max_t = if first_tier == 1 { 2 } else { 1 };
        targets.truncate(max_t);

        let idiom = best.iter().any(|r| r.category == "idiom");
        let phrasal = best.iter().any(|r| r.category == "phrasal");
        let priority = if first_tier == 1 {
            0
        } else if idiom || phrasal {
            1
        } else {
            2
        };

        expressions.push(ScoredExpr {
            term: first_term,
            translations: targets,
            idiom,
            priority,
        });
    }

    // Stable sort preserves SQLite popularity order within each priority bucket.
    expressions.sort_by_key(|e| e.priority);

    let mut lead_indices: Vec<usize> = Vec::new();
    for (idx, item) in expressions.iter().enumerate() {
        if item.idiom {
            lead_indices.push(idx);
            if lead_indices.len() >= 4 {
                break;
            }
        }
    }
    let lead_set: HashSet<usize> = lead_indices.iter().copied().collect();

    let mut ordered = Vec::with_capacity(expressions.len().min(40));
    for &idx in &lead_indices {
        ordered.push(WordExpression {
            term: expressions[idx].term.clone(),
            translations: expressions[idx].translations.clone(),
        });
    }
    for (idx, item) in expressions.into_iter().enumerate() {
        if lead_set.contains(&idx) {
            continue;
        }
        ordered.push(WordExpression {
            term: item.term,
            translations: item.translations,
        });
        if ordered.len() >= 40 {
            break;
        }
    }

    ordered
}
