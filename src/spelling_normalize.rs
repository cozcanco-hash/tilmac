//! Turkish circumflex spelling normalization during lexicon compilation
//! (port of `scripts/turkish-spelling.mjs`).

use std::collections::HashMap;
use std::fs;
use std::sync::OnceLock;

use regex::{Captures, Regex};
use rusqlite::{Connection, params};

use crate::turkish::{fold_turkish, to_turkish_lower, to_turkish_upper_first};

fn circumflex_key(term: &str) -> String {
    to_turkish_lower(term).replace('â', "a")
}

fn word_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"\p{L}+").unwrap())
}

fn correct_word(word: &str, preferred: &HashMap<String, String>) -> String {
    let k = circumflex_key(word);
    let Some(matched) = preferred.get(&k) else {
        return word.to_string();
    };
    if matched == word {
        return word.to_string();
    }
    let lower = to_turkish_lower(word);
    if lower == *matched {
        return word.to_string();
    }
    if word == lower {
        return matched.clone();
    }
    let mut chars = word.chars();
    let _first = chars.next();
    let rest = chars.as_str();
    if rest == to_turkish_lower(rest) {
        return to_turkish_upper_first(matched);
    }
    word.to_string()
}

/// Some upstream translations were attached to the wrong member of a pair.
const DISTINCTIONS: &[(&str, &str, &str)] = &[
    ("hakim", "hakîm", "wise|sage|wise man|philosopher|profound|savant"),
    ("adet", "âdet", "habit|heritage|custom|fashion|consuetude|menses|observance|practice|trick|way"),
    ("alem", "âlem", "world|realm|orgy|binge|debauch|revelry"),
    ("aşık", "âşık", "amorous|enamored|beau|paramour|jongleur|swain|wooer|singer"),
    ("aşık olmak", "âşık olmak", "fall for|love"),
    ("adet kesilmesi", "âdet kesilmesi", "climacteric"),
    ("haya", "hayâ", "modesty|chaste"),
    ("ama", "âmâ", "sightless"),
    ("mani", "mâni", "obstacle|hazard|obstruction|impediment|remora|fetter|poem|four liner"),
    ("ala", "âlâ", "bully|divine|fine"),
    ("ali", "âli", "high"),
    ("amin", "âmin", "amen"),
    ("âla", "âlâ", "superduper"),
    ("Kur'ân", "Kur'an", "Qur'an"),
    ("dahi", "dâhi", "clever|prodigy"),
    ("hal", "hâl", "status|bearing|fettle|mood|demeanor|predicament|shape|footing|posture|affair|occasion|feature|aspect|disposition"),
    ("kar etmek", "kâr etmek", "net"),
    ("karlı", "kârlı", "remunerative|fructuous"),
    ("vakıf", "vâkıf", "aware"),
    ("varis", "vâris", "successor|heritor"),
    ("vasi", "vâsi", "wide|large"),
    ("yar", "yâr", "lover|love|beloved"),
];

pub fn load_preferred_spellings() -> Result<HashMap<String, String>, String> {
    let raw = fs::read_to_string("data/domains/yazim.txt")
        .map_err(|e| format!("Failed to read data/domains/yazim.txt: {e}"))?;
    let mut preferred = HashMap::new();
    for word in raw.split_whitespace() {
        preferred.insert(circumflex_key(word), word.to_string());
    }
    Ok(preferred)
}

/// Normalizes Turkish circumflex spelling according to `data/domains/yazim.txt`
/// and unambiguous multi-word phrase distinctions (e.g. `aşık olmak` → `âşık olmak`).
pub fn normalize_tr_spelling(term: &str, preferred: &HashMap<String, String>) -> String {
    let lower = to_turkish_lower(term);
    let phrase_fixed = match lower.as_str() {
        "aşık olmak" => Some("âşık olmak"),
        "kar etmek" => Some("kâr etmek"),
        "kar marjı" => Some("kâr marjı"),
        "adet kesilmesi" => Some("âdet kesilmesi"),
        "nikah" => Some("nikâh"),
        _ => None,
    };
    if let Some(canonical) = phrase_fixed {
        return canonical.to_string();
    }

    let re = word_re();
    let next = re
        .replace_all(term, |caps: &Captures| {
            let w = &caps[0];
            if w == "mani" && term != w {
                "mâni".to_string()
            } else {
                correct_word(w, preferred)
            }
        })
        .into_owned();
    if circumflex_key(term) == circumflex_key(&next) {
        next
    } else {
        term.to_string()
    }
}

pub fn normalize_spellings(db: &Connection) -> Result<(), String> {
    let preferred = load_preferred_spellings()?;

    db.execute_batch("CREATE INDEX spelling_cleanup ON pairs(tr_clean, en);")
        .map_err(|e| format!("Failed to create spelling_cleanup index: {e}"))?;

    {
        let mut fix = db
            .prepare("UPDATE pairs SET tr = replace(tr, tr_clean, ?1), tr_clean = ?1 WHERE tr_clean = ?2 AND en = ?3")
            .map_err(|e| e.to_string())?;
        for &(from, to, meanings) in DISTINCTIONS {
            if fold_turkish(from) != fold_turkish(to) {
                return Err(format!("Changed lookup key: {from}"));
            }
            for en in meanings.split('|') {
                fix.execute(params![to, from, en])
                    .map_err(|e| e.to_string())?;
            }
        }
    }

    db.execute_batch("DROP INDEX spelling_cleanup;")
        .map_err(|e| e.to_string())?;

    let mut changes: Vec<(String, i64)> = Vec::new();
    {
        let mut stmt = db
            .prepare("SELECT id, tr_clean FROM pairs WHERE tr_clean GLOB '*[aAâÂ]*'")
            .map_err(|e| e.to_string())?;
        let mut rows = stmt.query([]).map_err(|e| e.to_string())?;
        let re = word_re();
        while let Some(row) = rows.next().map_err(|e| e.to_string())? {
            let id: i64 = row.get(0).map_err(|e| e.to_string())?;
            let term: String = row.get(1).map_err(|e| e.to_string())?;
            let next = re
                .replace_all(&term, |caps: &Captures| {
                    let w = &caps[0];
                    if w == "mani" && term != w {
                        "mâni".to_string()
                    } else {
                        correct_word(w, &preferred)
                    }
                })
                .into_owned();
            if next == term {
                continue;
            }
            if circumflex_key(&term) != circumflex_key(&next) {
                return Err(format!("Changed more than a circumflex: {term}"));
            }
            changes.push((next, id));
        }
    }

    {
        let mut replace = db
            .prepare("UPDATE pairs SET tr = replace(tr, tr_clean, ?1), tr_clean = ?1 WHERE id = ?2")
            .map_err(|e| e.to_string())?;
        for (next, id) in changes {
            replace.execute(params![next, id]).map_err(|e| e.to_string())?;
        }
    }

    Ok(())
}
