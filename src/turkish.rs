//! Tilmaç Linguistic Engine:
//! - Turkish locale case & ASCII diacritic folding
//! - Deep Turkish agglutinative suffix stripping (consonant softening reversal + -yor vowel narrowing + verbal negation)
//! - English irregular verb & multi-word phrasal verb lemmatization
//! - Circumflex disambiguation and spelling priority
//! - Fast bounded Levenshtein similarity

use std::collections::HashSet;
use std::sync::OnceLock;

use percent_encoding::{AsciiSet, NON_ALPHANUMERIC, percent_decode_str, utf8_percent_encode};
use regex::Regex;
use unicode_normalization::UnicodeNormalization;

pub const MAX_TERM_LENGTH: usize = 200;

/// Exact JavaScript `encodeURIComponent` unescaped set: A-Z a-z 0-9 - _ . ! ~ * ' ( )
const JS_URI_COMPONENT: &AsciiSet = &NON_ALPHANUMERIC
    .remove(b'-')
    .remove(b'_')
    .remove(b'.')
    .remove(b'!')
    .remove(b'~')
    .remove(b'*')
    .remove(b'\'')
    .remove(b'(')
    .remove(b')');

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum LanguageCode {
    Tr,
    En,
}

impl LanguageCode {
    pub fn as_str(self) -> &'static str {
        match self {
            LanguageCode::Tr => "tr",
            LanguageCode::En => "en",
        }
    }

    pub fn parse(s: &str) -> Option<Self> {
        match s {
            "tr" => Some(LanguageCode::Tr),
            "en" => Some(LanguageCode::En),
            _ => None,
        }
    }
}

fn non_fold_re() -> &'static Regex {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"[^\p{L}\p{N}\s'-]").expect("valid fold regex"))
}

fn collapse_whitespace(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut in_ws = false;
    for ch in input.trim().chars() {
        if ch.is_whitespace() {
            if !in_ws {
                out.push(' ');
                in_ws = true;
            }
        } else {
            out.push(ch);
            in_ws = false;
        }
    }
    out
}

pub fn to_turkish_lower(input: &str) -> String {
    let mut lowered = String::with_capacity(input.len());
    for ch in input.chars() {
        match ch {
            'İ' => lowered.push('i'),
            'I' => lowered.push('ı'),
            _ => {
                for lc in ch.to_lowercase() {
                    lowered.push(lc);
                }
            }
        }
    }
    collapse_whitespace(&lowered)
}

pub fn to_turkish_upper_first(word: &str) -> String {
    let mut chars = word.chars();
    let Some(first) = chars.next() else {
        return String::new();
    };
    let mut out = String::with_capacity(word.len() + 2);
    match first {
        'i' => out.push('İ'),
        'ı' => out.push('I'),
        _ => {
            for uc in first.to_uppercase() {
                out.push(uc);
            }
        }
    }
    out.push_str(chars.as_str());
    out
}

pub fn valid_term(text: &str) -> bool {
    text.encode_utf16().count() <= MAX_TERM_LENGTH
        && !text.trim().is_empty()
        && !text.chars().any(|c| c.is_control())
}

/// Phone keyboards often insert curly apostrophes and non-breaking hyphens.
pub fn lookup_text(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for ch in input.trim().nfc() {
        match ch {
            '\u{2018}' | '\u{2019}' | '\u{02BC}' => out.push('\''),
            '\u{2010}' | '\u{2011}' => out.push('-'),
            _ => out.push(ch),
        }
    }
    out
}

pub fn fold_turkish(input: &str) -> String {
    if input.is_empty() {
        return String::new();
    }

    // Fast path for pure ASCII strings (most English terms & pre-folded keys)
    if input.is_ascii() {
        let mut out = String::with_capacity(input.len());
        let mut in_ws = true;
        for b in input.bytes() {
            let mapped = match b {
                b'A'..=b'Z' => b + 32,
                b'a'..=b'z' | b'0'..=b'9' | b'\'' | b'-' => b,
                _ => b' ',
            };
            if mapped == b' ' {
                if !in_ws {
                    out.push(' ');
                    in_ws = true;
                }
            } else {
                out.push(mapped as char);
                in_ws = false;
            }
        }
        if out.ends_with(' ') {
            out.pop();
        }
        return out;
    }

    let mut mapped = String::with_capacity(input.len());
    for ch in input.chars() {
        let repl = match ch {
            'İ' | 'I' | 'ı' | 'Î' | 'î' => 'i',
            'Ş' | 'ş' => 's',
            'Ğ' | 'ğ' => 'g',
            'Ü' | 'ü' | 'Û' | 'û' => 'u',
            'Ö' | 'ö' => 'o',
            'Ç' | 'ç' => 'c',
            'Â' | 'â' => 'a',
            _ => ch,
        };
        mapped.push(repl);
    }

    let mut stripped = String::with_capacity(mapped.len());
    for ch in mapped.nfd() {
        if ('\u{0300}'..='\u{036f}').contains(&ch) {
            continue;
        }
        for lc in ch.to_lowercase() {
            stripped.push(lc);
        }
    }

    let cleaned = non_fold_re().replace_all(&stripped, " ");
    collapse_whitespace(&cleaned)
}

pub fn spelling(term: &str, lang: LanguageCode) -> String {
    let nfc: String = term.trim().nfc().collect();
    let clean = collapse_whitespace(&nfc);
    match lang {
        LanguageCode::Tr => to_turkish_lower(&clean),
        LanguageCode::En => clean.to_lowercase(),
    }
}

fn strip_phrase_end_punct(s: &str) -> &str {
    if s.contains(' ') {
        s.trim_end_matches(['?', '!', '.', '…'])
    } else {
        s
    }
}

pub fn same_spelling(a: &str, b: &str, lang: LanguageCode) -> bool {
    spelling(strip_phrase_end_punct(a), lang) == spelling(strip_phrase_end_punct(b), lang)
}

/// Narrower than fold_turkish: aşık/âşık are alternatives, asık is unrelated.
pub fn is_circumflex_variant(a: &str, b: &str) -> bool {
    let left = spelling(a, LanguageCode::Tr);
    let right = spelling(b, LanguageCode::Tr);
    left != right && left.replace('â', "a") == right.replace('â', "a")
}

/// Prefer the actual spelling, then an undotted keyboard I (HAKIM), then
/// a circumflex variant. Do not treat other diacritics as interchangeable.
pub fn spelling_priority(input: &str, term: &str, lang: LanguageCode) -> i32 {
    if same_spelling(input, term, lang) {
        return 3;
    }
    if lang != LanguageCode::Tr || !input.chars().any(|c| matches!(c, 'a' | 'A' | 'â' | 'Â')) {
        return 0;
    }
    if input.contains('I') {
        let latin = input.replace('I', "i");
        if same_spelling(&latin, term, LanguageCode::Tr) {
            return 2;
        }
        if is_circumflex_variant(&latin, term) {
            return 1;
        }
    }
    if !is_circumflex_variant(input, term) {
        return 0;
    }
    // A partially marked word (hâla or halâ) is closer to hâlâ than to hala.
    let has_circ = |s: &str| s.chars().any(|c| matches!(c, 'â' | 'Â'));
    if has_circ(input) && has_circ(term) {
        2
    } else {
        1
    }
}

pub fn to_term_slug(term: &str) -> String {
    let nfc: String = term.trim().nfc().collect();
    let collapsed = collapse_whitespace(&nfc);
    utf8_percent_encode(&collapsed, JS_URI_COMPONENT).to_string()
}

pub fn from_term_slug(slug: &str) -> String {
    let plus_replaced = slug.replace('+', " ");
    match percent_decode_str(&plus_replaced).decode_utf8() {
        Ok(decoded) => decoded.trim().to_string(),
        Err(_) => slug.trim().to_string(),
    }
}

pub fn term_path(term: &str, lang: Option<LanguageCode>) -> String {
    match lang {
        Some(l) => format!("/cevir/{}?lang={}", to_term_slug(term), l.as_str()),
        None => format!("/cevir/{}", to_term_slug(term)),
    }
}

/// Ordered longest-first so compound Turkish agglutinative chains strip cleanly.
const TR_NOMINAL_AND_VERBAL_SUFFIXES: &[&str] = &[
    "larimizdan",
    "lerimizden",
    "larimizda",
    "lerimizde",
    "larimizin",
    "lerimizin",
    "larindan",
    "lerinden",
    "larinda",
    "lerinde",
    "larini",
    "lerini",
    "lariyla",
    "leriyle",
    "ebileceklerdi",
    "abileceklerdi",
    "ebilecek",
    "abilecek",
    "miyordu",
    "muyordu",
    "mayacak",
    "meyecek",
    "larimiz",
    "lerimiz",
    "larina",
    "lerine",
    "lardan",
    "lerden",
    "sindan",
    "sinden",
    "dugumuz",
    "digimiz",
    "tugumuz",
    "tigimiz",
    "ecegim",
    "acagim",
    "ecegiz",
    "acagiz",
    "iyordu",
    "uyordu",
    "acakti",
    "ecekti",
    "muyor",
    "miyor",
    "madi",
    "medi",
    "larda",
    "lerde",
    "larin",
    "lerin",
    "sinda",
    "sinde",
    "sini",
    "sunu",
    "sina",
    "sine",
    "imiz",
    "umuz",
    "iyor",
    "uyor",
    "acak",
    "ecek",
    "meli",
    "mali",
    "lari",
    "leri",
    "ndan",
    "nden",
    "nin",
    "nun",
    "dan",
    "den",
    "tan",
    "ten",
    "lar",
    "ler",
    "lik",
    "luk",
    "siz",
    "suz",
    "dir",
    "dur",
    "tir",
    "tur",
    "mis",
    "mus",
    "yor",
    "di",
    "du",
    "ti",
    "tu",
    "ya",
    "ye",
    "yi",
    "yu",
    "si",
    "su",
    "ni",
    "nu",
    "na",
    "ne",
    "da",
    "de",
    "ta",
    "te",
    "im",
    "um",
    "in",
    "un",
    "i",
    "u",
    "a",
    "e",
];

fn lookup_en_irregular(word: &str) -> Option<&'static str> {
    match word {
        "went" | "gone" | "goes" | "going" => Some("go"),
        "ran" | "running" => Some("run"),
        "took" | "taken" | "taking" => Some("take"),
        "broke" | "broken" | "breaking" => Some("break"),
        "came" | "coming" => Some("come"),
        "made" | "making" => Some("make"),
        "held" | "holding" => Some("hold"),
        "kept" | "keeping" => Some("keep"),
        "brought" => Some("bring"),
        "bought" => Some("buy"),
        "paid" => Some("pay"),
        "built" => Some("build"),
        "sent" => Some("send"),
        "spent" => Some("spend"),
        "fell" | "fallen" => Some("fall"),
        "rose" | "risen" => Some("rise"),
        "drove" | "driven" => Some("drive"),
        "wrote" | "written" => Some("write"),
        "chose" | "chosen" => Some("choose"),
        "spoke" | "spoken" => Some("speak"),
        "led" => Some("lead"),
        "met" => Some("meet"),
        "lost" => Some("lose"),
        "won" => Some("win"),
        "sold" => Some("sell"),
        "told" => Some("tell"),
        "found" => Some("find"),
        "gave" | "given" => Some("give"),
        "knew" | "known" => Some("know"),
        "drew" | "drawn" => Some("draw"),
        "grew" | "grown" => Some("grow"),
        "threw" | "thrown" => Some("throw"),
        "struck" => Some("strike"),
        "bound" => Some("bind"),
        "set" | "setting" => Some("set"),
        "put" | "putting" => Some("put"),
        "cut" | "cutting" => Some("cut"),
        _ => None,
    }
}

struct OrderedSet {
    items: Vec<String>,
    seen: HashSet<String>,
}

impl OrderedSet {
    fn new() -> Self {
        Self {
            items: Vec::new(),
            seen: HashSet::new(),
        }
    }

    fn insert(&mut self, value: String) {
        if self.seen.insert(value.clone()) {
            self.items.push(value);
        }
    }

    fn remove(&mut self, value: &str) {
        if self.seen.remove(value) {
            self.items.retain(|x| x != value);
        }
    }

    fn into_vec(self) -> Vec<String> {
        self.items
    }
}

fn expand_softened_turkish_stems(base: &str, out: &mut OrderedSet, is_verbal_suffix: bool) {
    if base.chars().count() < 2 {
        return;
    }
    out.insert(base.to_string());

    let mut variants = vec![base.to_string()];
    if let Some(stem) = base.strip_suffix('b') {
        variants.push(format!("{stem}p"));
    }
    if let Some(stem) = base.strip_suffix('d') {
        variants.push(format!("{stem}t"));
    }
    if let Some(stem) = base.strip_suffix('g') {
        variants.push(format!("{stem}k"));
    }
    if let Some(stem) = base.strip_suffix('c') {
        variants.push(format!("{stem}c"));
    }

    for variant in variants {
        out.insert(variant.clone());
        out.insert(format!("{variant}mak"));
        out.insert(format!("{variant}mek"));
        if is_verbal_suffix {
            out.insert(format!("{variant}amak"));
            out.insert(format!("{variant}emek"));
        }
    }
}

fn stem_single_english_word(word: &str) -> Vec<String> {
    let mut out = OrderedSet::new();
    if let Some(irreg) = lookup_en_irregular(word) {
        out.insert(irreg.to_string());
    }

    let char_len = word.chars().count();
    if let Some(stem) = word.strip_suffix("ies")
        && char_len > 4
    {
        out.insert(format!("{stem}y"));
    }
    if let Some(base) = word.strip_suffix("ing")
        && char_len > 4
    {
        out.insert(base.to_string());
        out.insert(format!("{base}e"));
        let chars: Vec<char> = base.chars().collect();
        if chars.len() >= 3 && chars[chars.len() - 1] == chars[chars.len() - 2] {
            let trimmed: String = chars[..chars.len() - 1].iter().collect();
            out.insert(trimmed);
        }
    }
    if let Some(base) = word.strip_suffix("ed")
        && char_len > 3
    {
        out.insert(base.to_string());
        // e.g. executed -> execute
        if let Some(drop_d) = word.strip_suffix('d') {
            out.insert(drop_d.to_string());
        }
        let chars: Vec<char> = base.chars().collect();
        if chars.len() >= 3 && chars[chars.len() - 1] == chars[chars.len() - 2] {
            let trimmed: String = chars[..chars.len() - 1].iter().collect();
            out.insert(trimmed);
        }
    }
    if let Some(stem) = word.strip_suffix("es")
        && char_len > 3
    {
        out.insert(stem.to_string());
        if let Some(drop_s) = word.strip_suffix('s') {
            out.insert(drop_s.to_string());
        }
    }
    if let Some(stem) = word.strip_suffix('s')
        && char_len > 3
    {
        out.insert(stem.to_string());
    }

    out.remove(word);
    out.into_vec()
}

/// Generates candidate folded lemmas for single words AND multi-word phrasal verbs.
pub fn guess_folded_stems(raw_query: &str) -> Vec<String> {
    let folded = fold_turkish(raw_query);
    if folded.chars().count() < 3 {
        return Vec::new();
    }

    let mut candidates = OrderedSet::new();

    if folded.contains(' ') {
        let parts: Vec<&str> = folded.split(' ').collect();
        if parts.len() >= 2 && parts.len() <= 4 {
            let first_stems = stem_single_english_word(parts[0]);
            let rest = parts[1..].join(" ");
            for s in &first_stems {
                candidates.insert(format!("{s} {rest}"));
            }
            if parts.len() == 3 && matches!(parts[2], "with" | "to" | "of" | "for") {
                candidates.insert(format!("{} {}", parts[0], parts[1]));
                for s in &first_stems {
                    candidates.insert(format!("{s} {}", parts[1]));
                }
            }
            let last = parts[parts.len() - 1];
            let prefix = parts[..parts.len() - 1].join(" ");
            let mut last_candidates = OrderedSet::new();
            for suffix in TR_NOMINAL_AND_VERBAL_SUFFIXES {
                if let Some(base) = last.strip_suffix(suffix)
                    && base.chars().count() >= 2
                {
                    let is_verbal = suffix.contains("yor")
                        || suffix.contains("ecek")
                        || suffix.contains("acak")
                        || suffix.contains("di")
                        || suffix.contains("du");
                    expand_softened_turkish_stems(base, &mut last_candidates, is_verbal);
                }
            }
            for lc in last_candidates.into_vec() {
                if lc.ends_with("mak") || lc.ends_with("mek") {
                    candidates.insert(format!("{prefix} {lc}"));
                }
            }
        }
        candidates.remove(&folded);
        return candidates.into_vec();
    }

    for en_stem in stem_single_english_word(&folded) {
        candidates.insert(en_stem);
    }

    for suffix in TR_NOMINAL_AND_VERBAL_SUFFIXES {
        if let Some(base) = folded.strip_suffix(suffix)
            && base.chars().count() >= 2
        {
            let is_verbal = suffix.contains("yor")
                || suffix.contains("ecek")
                || suffix.contains("acak")
                || suffix.contains("ebil")
                || suffix.contains("abil")
                || *suffix == "madi"
                || *suffix == "medi";
            expand_softened_turkish_stems(base, &mut candidates, is_verbal);
        }
    }

    if let Some(rest) = folded.strip_prefix("dilma") {
        candidates.insert(format!("tilma{rest}"));
    }

    candidates.remove(&folded);
    candidates.into_vec()
}

pub fn string_similarity(a: &str, b: &str) -> f64 {
    if a == b {
        return 1.0;
    }
    let a_chars: Vec<char> = a.chars().collect();
    let b_chars: Vec<char> = b.chars().collect();
    let len_a = a_chars.len();
    let len_b = b_chars.len();
    if len_a == 0 || len_b == 0 {
        return 0.0;
    }
    if len_a.abs_diff(len_b) > 4 {
        return 0.0;
    }

    let mut prev: Vec<usize> = (0..=len_b).collect();
    let mut curr = vec![0usize; len_b + 1];

    for i in 1..=len_a {
        curr[0] = i;
        let ca = a_chars[i - 1];
        for j in 1..=len_b {
            let cost = usize::from(ca != b_chars[j - 1]);
            curr[j] = (prev[j] + 1).min(curr[j - 1] + 1).min(prev[j - 1] + cost);
        }
        std::mem::swap(&mut prev, &mut curr);
    }

    1.0 - (prev[len_b] as f64) / (len_a.max(len_b) as f64)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn turkish_case_and_fold() {
        assert_eq!(to_turkish_lower("İSTANBUL"), "istanbul");
        assert_eq!(to_turkish_lower("IŞIK"), "ışık");
        assert_eq!(fold_turkish("Çağrışım"), "cagrisim");
        assert_eq!(fold_turkish("HÂLÂ"), "hala");
        assert_eq!(fold_turkish("ka\u{0302}r"), "kar");
        assert!(!is_circumflex_variant("KÂR", "ka\u{0302}r"));
        assert!(is_circumflex_variant("kar", "kâr"));
        assert!(!is_circumflex_variant("su", "şu"));
    }

    #[test]
    fn slug_roundtrip() {
        for s in ["su", "şu", "kar", "kâr", "I", "İstanbul", "machine learning"] {
            assert_eq!(from_term_slug(&to_term_slug(s)), s);
        }
    }
}
