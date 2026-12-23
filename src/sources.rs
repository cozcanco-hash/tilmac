//! Readers and strict validators for the snapshot TSV / TXT data files under
//! `data/domains/`, `data/professional/`, and `public/kaynak/`.

use std::collections::HashSet;
use std::fs;
use std::sync::OnceLock;

use regex::Regex;
use unicode_normalization::UnicodeNormalization;

use crate::lexicon_data::{CATEGORIES, term_source_by_code};
use crate::turkish::{LanguageCode, fold_turkish, spelling};

#[derive(Debug, Clone)]
pub struct PairInput {
    pub en: String,
    pub tr: String,
    pub cat: String,
    pub en_pos: i32,
    pub tr_pos: i32,
    pub rank: i32,
    pub popularity: i32,
    pub tier: i32,
    pub ex_en: Option<String>,
    pub ex_tr: Option<String>,
    pub has_origin: bool,
    pub origin: Option<&'static str>,
    pub sector: Option<usize>,
}

#[derive(Debug, Clone)]
pub struct ExampleSupplement {
    pub en: String,
    pub tr: String,
    pub ex_en: String,
    pub ex_tr: String,
    pub cat: String,
}

#[derive(Debug, Clone)]
pub struct DomainData {
    pub pairs: Vec<PairInput>,
    pub supplements: Vec<ExampleSupplement>,
}

fn is_nfc(s: &str) -> bool {
    s.nfc().eq(s.chars())
}

fn has_double_space(s: &str) -> bool {
    static RE: OnceLock<Regex> = OnceLock::new();
    RE.get_or_init(|| Regex::new(r"\s{2,}").unwrap()).is_match(s)
}

fn read_tsv_lines(path: &str) -> Result<(String, Vec<String>), String> {
    let raw = fs::read_to_string(path).map_err(|e| format!("Failed to read {path}: {e}"))?;
    let trimmed = raw.trim_end();
    let mut lines = trimmed.lines().map(|l| l.strip_suffix('\r').unwrap_or(l).to_string());
    let header = lines
        .next()
        .ok_or_else(|| format!("Empty file: {path}"))?;
    let body: Vec<String> = lines.collect();
    if body.is_empty() {
        return Err(format!("Missing data rows in {path}"));
    }
    Ok((header, body))
}

// ============================================================================
// Domain data (data/domains/*.tsv + tatoeba-talk.txt + tatoeba-examples.txt)
// ============================================================================

const DOMAIN_FIELDS: &str = "en\ttr\tpos\tsource\texample_en\texample_tr";
const EXAMPLES_HEADER: &str = "en\ttr\texample_en\texample_tr\tcategory";
const CREDITS_SUFFIX: &str = "\ten_url\ten_author\ttr_url\ttr_author";
const DOMAIN_CATEGORIES: &[&str] = &["common", "daily", "trade", "law", "comp", "eng"];

fn is_valid_domain_origin(s: &str) -> bool {
    matches!(
        s,
        "office"
            | "tcmb"
            | "echr"
            | "kvkk"
            | "justice"
            | "legal"
            | "spoken"
            | "platform"
            | "software"
            | "metrology"
            | "engineering"
            | "abbreviation"
    )
}

fn is_primary_domain_term(en: &str) -> bool {
    matches!(
        en,
        "severance pay" | "two-factor authentication" | "take your time" | "change"
    )
}

fn read_domain_rows(file: &str, expected_header: &str) -> Result<Vec<Vec<String>>, String> {
    static TATOEBA_URL: OnceLock<Regex> = OnceLock::new();
    let url_re = TATOEBA_URL
        .get_or_init(|| Regex::new(r"^https://tatoeba\.org/en/sentences/show/\d+$").unwrap());

    let (first, lines) = read_tsv_lines(file)?;
    if first != expected_header {
        return Err(format!("Missing fields in {file}"));
    }
    let width = expected_header.split('\t').count();
    let mut out = Vec::with_capacity(lines.len());
    for (i, line) in lines.iter().enumerate() {
        let row: Vec<String> = line.split('\t').map(|s| s.to_string()).collect();
        let has_width = row.len() == width || (expected_header == DOMAIN_FIELDS && row.len() == 4);
        if !has_width
            || row
                .iter()
                .any(|s| s.is_empty() || s.trim() != s || !is_nfc(s) || has_double_space(s))
        {
            return Err(format!(
                "{file} line {} has invalid or incomplete fields",
                i + 2
            ));
        }
        if expected_header.ends_with(CREDITS_SUFFIX) {
            let n = row.len();
            for url in [&row[n - 4], &row[n - 2]] {
                if !url_re.is_match(url) {
                    return Err(format!("Missing Tatoeba credit for {}", row[0]));
                }
            }
        }
        out.push(row);
    }
    Ok(out)
}

pub fn read_domain_data() -> Result<DomainData, String> {
    static CLDR_RE: OnceLock<Regex> = OnceLock::new();
    let cldr_re = CLDR_RE.get_or_init(|| Regex::new(r"^cldr-[\w-]+$").unwrap());

    let mut pairs = Vec::new();
    for &cat in DOMAIN_CATEGORIES {
        let file = format!("data/domains/{cat}.tsv");
        for row in read_domain_rows(&file, DOMAIN_FIELDS)? {
            let en = row[0].clone();
            let tr = row[1].clone();
            let code = &row[2];
            let source = &row[3];
            let ex_en = row.get(4).cloned();
            let ex_tr = row.get(5).cloned();
            if !matches!(code.as_str(), "1" | "2" | "3" | "4" | "7")
                || !(is_valid_domain_origin(source) || cldr_re.is_match(source))
            {
                return Err(format!("Unknown part of speech or source for {en}"));
            }
            let pos: i32 = code.parse().unwrap();
            let short = source == "abbreviation";
            let rank = if short {
                10
            } else if is_primary_domain_term(&en) && pos != 2 {
                0
            } else if ex_en.is_some() {
                1
            } else {
                4
            };
            let popularity = if short {
                815
            } else if ex_en.is_some() {
                920
            } else {
                855
            };
            pairs.push(PairInput {
                en,
                tr,
                cat: cat.to_string(),
                en_pos: pos,
                tr_pos: pos,
                rank,
                popularity,
                tier: 1,
                ex_en,
                ex_tr,
                has_origin: false,
                origin: None,
                sector: None,
            });
        }
    }

    let talk_header = format!("en\ttr{CREDITS_SUFFIX}");
    for row in read_domain_rows("public/kaynak/tatoeba-talk.txt", &talk_header)? {
        pairs.push(PairInput {
            en: row[0].clone(),
            tr: row[1].clone(),
            cat: "daily".to_string(),
            en_pos: 7,
            tr_pos: 7,
            rank: 6,
            popularity: 805,
            tier: 1,
            ex_en: None,
            ex_tr: None,
            has_origin: false,
            origin: None,
            sector: None,
        });
    }

    let sup_header = format!("{EXAMPLES_HEADER}{CREDITS_SUFFIX}");
    let supplements: Vec<ExampleSupplement> =
        read_domain_rows("public/kaynak/tatoeba-examples.txt", &sup_header)?
            .into_iter()
            .map(|row| ExampleSupplement {
                en: row[0].clone(),
                tr: row[1].clone(),
                ex_en: row[2].clone(),
                ex_tr: row[3].clone(),
                cat: row[4].clone(),
            })
            .collect();

    let mut seen = HashSet::new();
    for (en, tr) in pairs
        .iter()
        .map(|p| (p.en.as_str(), p.tr.as_str()))
        .chain(supplements.iter().map(|s| (s.en.as_str(), s.tr.as_str())))
    {
        let key = format!(
            "{}\t{}",
            spelling(en, LanguageCode::En),
            spelling(tr, LanguageCode::Tr)
        );
        if !seen.insert(key.clone()) || fold_turkish(en).is_empty() || fold_turkish(tr).is_empty() {
            return Err(format!("Duplicate or unusable domain entry {key}"));
        }
    }

    Ok(DomainData { pairs, supplements })
}

// ============================================================================
// Professional data, expressions, and specialist terms
// ============================================================================

fn is_valid_category(slug: &str) -> bool {
    CATEGORIES.iter().any(|c| c.slug == slug)
}

fn is_valid_topic(topic: &str) -> bool {
    matches!(
        topic,
        "social"
            | "plans"
            | "requests"
            | "food"
            | "shopping"
            | "travel"
            | "routine"
            | "meeting"
            | "agreement"
            | "calls"
            | "video"
            | "arrangements"
            | "mail"
            | "project"
            | "negotiate"
            | "payment"
            | "jobs"
    )
}

fn is_featured_expression(en: &str) -> bool {
    matches!(
        en,
        "out of the woods"
            | "it slipped my mind"
            | "split the bill"
            | "on the house"
            | "I'm running a bit late"
            | "call in sick"
            | "set a deadline"
            | "take notes"
            | "keep me in the loop"
            | "You're on mute"
            | "Let's touch base"
    )
}

fn is_featured_term(en: &str) -> bool {
    matches!(
        en,
        "breach of contract"
            | "conclude a contract"
            | "file a motion"
            | "grant a motion"
            | "pay damages"
            | "lodge a complaint"
            | "present evidence"
            | "enter into force"
            | "unless otherwise agreed"
            | "pressure drop"
            | "reduce the pressure"
            | "open the valve"
            | "emergency stop"
            | "electrical circuit"
            | "send a request"
            | "establish a connection"
            | "raise an exception"
            | "trigger a workflow"
            | "create a new branch"
    )
}

fn read_checked_rows(
    path: &str,
    fields: &str,
    optional_example: bool,
) -> Result<Vec<Vec<String>>, String> {
    let expected = fields.replace(' ', "\t");
    let (header, lines) = read_tsv_lines(path)?;
    if header != expected {
        return Err(format!("Invalid header in {path}"));
    }
    let width = expected.split('\t').count();
    let mut out = Vec::with_capacity(lines.len());
    for (i, line) in lines.iter().enumerate() {
        let cols: Vec<String> = line.split('\t').map(|s| s.to_string()).collect();
        let valid_len = cols.len() == width || (optional_example && cols.len() == width - 2);
        if !valid_len
            || cols
                .iter()
                .any(|s| s.is_empty() || s.trim() != s || !is_nfc(s) || has_double_space(s))
            || !is_valid_category(&cols[2])
            || fold_turkish(&cols[0]).is_empty()
            || fold_turkish(&cols[1]).is_empty()
        {
            return Err(format!("{path} line {} is invalid", i + 2));
        }
        out.push(cols);
    }
    Ok(out)
}

pub fn read_expressions() -> Result<Vec<PairInput>, String> {
    static CAMBRIDGE_RE: OnceLock<Regex> = OnceLock::new();
    static TATOEBA_RE: OnceLock<Regex> = OnceLock::new();
    let cam_re = CAMBRIDGE_RE.get_or_init(|| Regex::new(r"^cambridge:[a-z0-9-]+$").unwrap());
    let tat_re = TATOEBA_RE.get_or_init(|| Regex::new(r"^tatoeba:\d+:[\w.-]+$").unwrap());

    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for cols in read_checked_rows(
        "public/kaynak/ifadeler.txt",
        "en tr category area reference",
        false,
    )? {
        let (en, tr, cat, area, r) = (&cols[0], &cols[1], &cols[2], &cols[3], &cols[4]);
        let key = fold_turkish(en);
        if !key.contains(' ') || !seen.insert(key) {
            return Err(format!("Invalid or repeated expression: {en}"));
        }
        let expected_cat = if area == "work" { "trade" } else { "daily" };
        if !matches!(area.as_str(), "daily" | "work")
            || !(cat == "idiom" || cat == "phrasal" || cat == expected_cat)
        {
            return Err(format!("Check expression group for {en}"));
        }
        let ref_ok = r == "loop"
            || cam_re.is_match(r)
            || tat_re.is_match(r)
            || r.strip_prefix("topic:").is_some_and(is_valid_topic);
        if !ref_ok {
            return Err(format!("Check expression source for {en}"));
        }
        let pos = if cat == "idiom" {
            6
        } else if cat == "phrasal" {
            5
        } else {
            7
        };
        let popularity = if is_featured_expression(en) {
            950
        } else if pos == 6 || en.split(' ').count() <= 3 {
            885
        } else {
            865
        };
        out.push(PairInput {
            en: en.clone(),
            tr: tr.clone(),
            cat: cat.clone(),
            en_pos: pos,
            tr_pos: if pos == 5 { 2 } else { pos },
            rank: 4,
            popularity,
            tier: 1,
            ex_en: None,
            ex_tr: None,
            has_origin: true,
            origin: Some("editorial"),
            sector: None,
        });
    }
    Ok(out)
}

pub fn read_specialist_terms() -> Result<Vec<PairInput>, String> {
    static FORM_RE: OnceLock<Regex> = OnceLock::new();
    let form_re = FORM_RE.get_or_init(|| Regex::new(r"^[a-z]+( [a-z]+)*$").unwrap());

    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for cols in read_checked_rows(
        "public/kaynak/terimler.txt",
        "en tr category pos source form",
        false,
    )? {
        let (en, tr, cat, code, ref_code, form) =
            (&cols[0], &cols[1], &cols[2], &cols[3], &cols[4], &cols[5]);
        let key = fold_turkish(en);
        if !seen.insert(key) || !matches!(code.as_str(), "1" | "2" | "3" | "4" | "7") {
            return Err(format!("Repeated or invalid term: {en}"));
        }
        let Some(src) = term_source_by_code(ref_code) else {
            return Err(format!("Check reference for {en}"));
        };
        if src.category != cat || (form != "=" && !form_re.is_match(form)) {
            return Err(format!("Check reference for {en}"));
        }
        let pos: i32 = code.parse().unwrap();
        let popularity = if is_featured_term(en) {
            925
        } else if pos == 2 {
            850
        } else if en.split(' ').count() <= 3 {
            835
        } else {
            810
        };
        out.push(PairInput {
            en: en.clone(),
            tr: tr.clone(),
            cat: cat.clone(),
            en_pos: pos,
            tr_pos: pos,
            rank: 6,
            popularity,
            tier: 1,
            ex_en: None,
            ex_tr: None,
            has_origin: true,
            origin: Some("editorial"),
            sector: None,
        });
    }
    Ok(out)
}

pub fn read_professional_data() -> Result<Vec<PairInput>, String> {
    static TBX_RE: OnceLock<Regex> = OnceLock::new();
    static WIKIDATA_RE: OnceLock<Regex> = OnceLock::new();
    static DIGITS_RE: OnceLock<Regex> = OnceLock::new();
    let tbx_re = TBX_RE.get_or_init(|| Regex::new(r"^\d+_\d+_\d+$").unwrap());
    let qid_re = WIKIDATA_RE.get_or_init(|| Regex::new(r"^Q\d+$").unwrap());
    let digits_re = DIGITS_RE.get_or_init(|| Regex::new(r"^\d+$").unwrap());

    let mut pairs = Vec::new();
    let mut seen = HashSet::new();
    let mut add = |pair: PairInput| -> Result<(), String> {
        let key = format!("{}\t{}", fold_turkish(&pair.en), fold_turkish(&pair.tr));
        if !seen.insert(key.clone()) {
            return Err(format!("Duplicate pair: {key}"));
        }
        pairs.push(pair);
        Ok(())
    };

    for cols in read_checked_rows(
        "data/professional/editorial.tsv",
        "en tr category example_en example_tr",
        true,
    )? {
        let (en, tr, cat) = (&cols[0], &cols[1], &cols[2]);
        let ex_en = cols.get(3).cloned();
        let ex_tr = cols.get(4).cloned();
        if !matches!(cat.as_str(), "idiom" | "phrasal" | "trade") {
            return Err(format!("Check editorial category for {en}"));
        }
        let pos = if cat == "phrasal" {
            5
        } else if cat == "idiom" {
            6
        } else {
            7
        };
        let has_ex = ex_en.is_some();
        add(PairInput {
            en: en.clone(),
            tr: tr.clone(),
            cat: cat.clone(),
            en_pos: pos,
            tr_pos: if pos == 5 { 2 } else { pos },
            rank: if has_ex { 2 } else { 5 },
            popularity: if has_ex { 890 } else { 820 },
            tier: 1,
            ex_en,
            ex_tr,
            has_origin: true,
            origin: Some("editorial"),
            sector: None,
        })?;
    }

    for expr in read_expressions()? {
        add(expr)?;
    }
    for term in read_specialist_terms()? {
        add(term)?;
    }

    for cols in read_checked_rows(
        "data/professional/microsoft.tsv",
        "en tr category pos tbx_id",
        false,
    )? {
        let (en, tr, cat, code, id) = (&cols[0], &cols[1], &cols[2], &cols[3], &cols[4]);
        if !matches!(code.as_str(), "1" | "2" | "3" | "4") || !tbx_re.is_match(id) {
            return Err(format!("Check TBX entry for {en}"));
        }
        let pos: i32 = code.parse().unwrap();
        add(PairInput {
            en: en.clone(),
            tr: tr.clone(),
            cat: cat.clone(),
            en_pos: pos,
            tr_pos: pos,
            rank: 7,
            popularity: 610,
            tier: 5,
            ex_en: None,
            ex_tr: None,
            has_origin: true,
            origin: Some("microsoft"),
            sector: None,
        })?;
    }

    for cols in read_checked_rows(
        "data/professional/wikidata.tsv",
        "en tr category wikidata_id",
        false,
    )? {
        let (en, tr, cat, id) = (&cols[0], &cols[1], &cols[2], &cols[3]);
        if !qid_re.is_match(id) {
            return Err(format!("Missing Wikidata ID for {en}"));
        }
        add(PairInput {
            en: en.clone(),
            tr: tr.clone(),
            cat: cat.clone(),
            en_pos: 1,
            tr_pos: 1,
            rank: 9,
            popularity: 570,
            tier: 5,
            ex_en: None,
            ex_tr: None,
            has_origin: true,
            origin: Some("wikidata"),
            sector: None,
        })?;
    }

    for group in ["trade", "daily"] {
        let file = format!("public/kaynak/tatoeba-{group}.txt");
        for cols in read_checked_rows(
            &file,
            "en tr category en_sentence_id en_author tr_sentence_id tr_author",
            false,
        )? {
            let (en, tr, cat, en_id, tr_id) = (&cols[0], &cols[1], &cols[2], &cols[3], &cols[5]);
            if !digits_re.is_match(en_id) || !digits_re.is_match(tr_id) || cat != group {
                return Err(format!("Check Tatoeba entry for {en}"));
            }
            // Retain original attribution in the snapshot. Use the reviewed Turkish
            // equivalent for "Thank you for your cooperation" instead of a mismatched possessive.
            if en_id == "54488" && tr_id == "1383248" {
                continue;
            }
            add(PairInput {
                en: en.clone(),
                tr: tr.clone(),
                cat: cat.clone(),
                en_pos: 7,
                tr_pos: 7,
                rank: 12,
                popularity: if cat == "trade" { 475 } else { 390 },
                tier: 5,
                ex_en: None,
                ex_tr: None,
                has_origin: true,
                origin: Some("tatoeba"),
                sector: None,
            })?;
        }
    }

    Ok(pairs)
}

// ============================================================================
// 24-sector data (v10-sectors)
// ============================================================================

const SECTOR_CATEGORIES: &[&str] = &[
    "", "law", "eng", "trade", "daily", "logistics", "comp", "trade", "med", "eng", "eng", "eng",
    "eng", "trade", "trade", "trade", "trade", "trade", "trade", "maritime", "aviation", "eng",
    "eng", "academic", "politics",
];

fn is_featured_sector_term(en: &str) -> bool {
    matches!(
        en,
        "bearing preload"
            | "meeting recap"
            | "move the deadline up"
            | "runway excursion"
            | "berth allocation"
            | "policy exclusion"
            | "request landing clearance"
            | "seam allowance"
            | "inference latency"
            | "roll back a deployment"
            | "customs valuation method"
            | "concrete cover"
            | "debt service coverage ratio"
            | "residual current device"
            | "brake pad wear"
            | "reconcile the accounts"
            | "limitation of liability clause"
            | "settle an insurance claim"
            | "check the tire pressure"
            | "I'll take your word for it"
            | "I enjoyed your company"
            | "late check-out fee"
    )
}

pub fn read_sector_data() -> Result<Vec<PairInput>, String> {
    let sources: Vec<(&str, &str, Regex, i32, i32)> = vec![
        ("alanlar", "pos", Regex::new(r"^[127]$").unwrap(), 1, 820),
        (
            "odoo",
            "source",
            Regex::new(r"^[a-z][a-z0-9_]*$").unwrap(),
            1,
            595,
        ),
        (
            "microsoft-alan",
            "source",
            Regex::new(r"^\d+_\d+_\d+$").unwrap(),
            1,
            610,
        ),
        (
            "vikiveri-alan",
            "source",
            Regex::new(r"^Q\d+$").unwrap(),
            1,
            570,
        ),
        (
            "dergipark-teknik",
            "source",
            Regex::new(r"^[a-z0-9._-]+/\d+(?:,[a-z0-9._-]+/\d+)?$").unwrap(),
            1,
            535,
        ),
        (
            "dergipark-meslek",
            "source",
            Regex::new(r"^[a-z0-9._-]+/\d+(?:,[a-z0-9._-]+/\d+)?$").unwrap(),
            1,
            535,
        ),
        (
            "dergipark-egitim-saglik",
            "source",
            Regex::new(r"^[a-z0-9._-]+/\d+(?:,[a-z0-9._-]+/\d+)?$").unwrap(),
            1,
            535,
        ),
        (
            "dergipark-sa",
            "source",
            Regex::new(r"^[a-z0-9._-]+/\d+(?:,[a-z0-9._-]+/\d+)?$").unwrap(),
            1,
            535,
        ),
        (
            "tatoeba-konusma",
            "en_id en_author tr_id tr_author",
            Regex::new(r"^\d+\t[\w.-]+\t\d+\t[\w.-]+$").unwrap(),
            7,
            375,
        ),
        (
            "tatoeba-is-seyahat",
            "en_id en_author tr_id tr_author",
            Regex::new(r"^\d+\t[\w.-]+\t\d+\t[\w.-]+$").unwrap(),
            7,
            375,
        ),
    ];

    let mut records = Vec::new();
    let mut seen = HashSet::new();

    for (source, fields, ref_re, default_pos, base_popularity) in sources {
        let file = format!("public/kaynak/{source}.txt");
        let (header, lines) = read_tsv_lines(&file)?;
        let expected_header = format!("en tr sector {fields}").replace(' ', "\t");
        if header != expected_header {
            return Err(format!("Check header in {file}"));
        }
        let editorial = source == "alanlar";
        for (index, line) in lines.iter().enumerate() {
            let parts: Vec<&str> = line.split('\t').collect();
            if parts.len() < 4 {
                return Err(format!("{file} line {} is incomplete", index + 2));
            }
            let en = parts[0];
            let tr = parts[1];
            let code = parts[2];
            let ref_joined = parts[3..].join("\t");
            let sector: usize = code.parse().unwrap_or(0);
            let key: String = fold_turkish(en)
                .chars()
                .filter(|c| !matches!(c, ' ' | '\'' | '-'))
                .collect();
            let valid_cat = SECTOR_CATEGORIES
                .get(sector)
                .is_some_and(|c| !c.is_empty());

            if key.is_empty()
                || tr.is_empty()
                || fold_turkish(tr).is_empty()
                || !seen.insert(key)
                || !valid_cat
                || code != sector.to_string()
                || !ref_re.is_match(&ref_joined)
                || !is_nfc(line)
                || en.trim() != en
                || tr.trim() != tr
                || has_double_space(en)
                || has_double_space(tr)
            {
                return Err(format!(
                    "{file} line {} is invalid or repeated: {en}",
                    index + 2
                ));
            }

            let pos: i32 = if editorial {
                parts[3].parse().unwrap()
            } else {
                default_pos
            };
            let popularity = if editorial && is_featured_sector_term(en) {
                875
            } else if editorial && pos == 2 {
                815
            } else {
                base_popularity
            };

            records.push(PairInput {
                en: en.to_string(),
                tr: tr.to_string(),
                cat: SECTOR_CATEGORIES[sector].to_string(),
                en_pos: pos,
                tr_pos: pos,
                rank: if editorial { 7 } else { 12 },
                popularity,
                tier: if editorial { 1 } else { 5 },
                ex_en: None,
                ex_tr: None,
                has_origin: false,
                origin: None,
                sector: Some(sector),
            });
        }
    }

    Ok(records)
}
