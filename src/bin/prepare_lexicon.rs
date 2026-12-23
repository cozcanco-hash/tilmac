//! Pure Rust lexicon compiler (port of `scripts/prepare-lexicon.mjs`).
//! Compiles `data/tilmac-lexicon.sqlite.gz` + reviewed/domain/professional/sector
//! snapshots into `data/tilmac-reviewed.sqlite` (and optionally `.sqlite.pack`).

use std::collections::{HashMap, HashSet};
use std::env;
use std::fs::{self, File};
use std::io::{BufReader, Read, Write};
use std::path::PathBuf;
use std::time::{Instant, SystemTime, UNIX_EPOCH};

use flate2::read::GzDecoder;
use regex::Regex;
use rusqlite::{Connection, params};

use tilmac::lexicon_data::{category_by_slug, reviewed_pairs};
use tilmac::sources::{
    PairInput, read_domain_data, read_expansion_examples, read_expansion_inflections,
    read_expansion_packs, read_frequency_ranks, read_professional_data, read_sector_data,
};
use tilmac::spelling_normalize::{
    load_preferred_spellings, normalize_spellings, normalize_tr_spelling,
};
use tilmac::turkish::{LanguageCode, fold_turkish, same_spelling, spelling};

const EXCLUDE: &[(&str, &[&str])] = &[
    ("contiguous", &["telefon", "kitap", "elma", "ekmek", "yol", "yardım", "lütfen"]),
    ("is", &["satırsa", "yok", "olduğu gibi", "island"]),
    ("them", &["şu"]),
    ("a female given name", &["Su", "Günaydın"]),
    ("applewood", &["elma"]),
    ("waldorf salad", &["elma"]),
    ("bonjour", &["günaydın"]),
    ("revenue", &["kâr"]),
    ("renting", &["kâr"]),
    ("hire", &["kâr"]),
    ("benefit", &["kar"]),
    ("interest", &["kar"]),
    ("ie", &["iş"]),
    ("overrun", &["run"]),
    ("remedy", &["tıp"]),
    ("assets", &["(çog)"]),
    ("once in a blue moon", &["Hiçbir zaman", "kırkyılda bir", "kırkyılın başı"]),
    ("put up with", &["döymek", "taşımak"]),
    ("menstruate", &["ana vatan kan ağlamak"]),
    ("give up", &["atmak"]),
    ("look up", &["müracaat"]),
    ("call off", &["iptal"]),
    ("put out", &["söndürmek veya bildiri yayınlamak"]),
    ("let someone down", &["tekme atmak"]),
    ("pull someone's leg", &["dalga deçmek"]),
    ("a word of advice", &["hikmet"]),
    ("out of hand", &["kudurgan", "kuduruk"]),
    ("catch the bus", &["otobüsü yakalamak", "kendini öldürmek", "intihar etmek"]),
    ("synonym of bagitci", &["âkit"]),
    ("synonym of toprak", &["hâk"]),
    ("ascendantent", &["hâkim"]),
    ("payeble", &["karlı"]),
    ("heirer", &["varis"]),
    ("snowy all senses", &["karlı"]),
    ("cannot", &["ama"]),
    ("dukhan", &["dükkân"]),
    ("condign", &["Iayık"]),
    ("fit", &["Iâyık"]),
    ("wellworn", &["layık"]),
    ("unreligious", &["layik"]),
    ("lay", &["layik"]),
    ("secular", &["layik"]),
    ("gilt", &["âla"]),
    ("spankiny", &["ala"]),
    ("always", &["mani"]),
    ("everyday", &["mani"]),
    ("eloq", &["mani olmak", "mani olunmak"]),
    ("impeach", &["mani olmak", "mâni olmak"]),
    ("mania", &["engel"]),
    ("couplet", &["mani"]),
    ("deter", &["mani"]),
];

struct ExistingPair {
    id: i64,
    en: String,
    en_pos: i32,
    en_ipa: Option<String>,
    tr: String,
    tr_clean: String,
    tr_pos: i32,
    cat_id: i32,
    sort_rank: i32,
    popularity: i32,
    tier: i32,
    ex_en: Option<String>,
    ex_tr: Option<String>,
}

fn fetch_candidates(
    stmt: &mut rusqlite::Statement<'_>,
    en_fold: &str,
    tr_fold: &str,
) -> rusqlite::Result<Vec<ExistingPair>> {
    let rows = stmt.query_map(params![en_fold, tr_fold], |r| {
        Ok(ExistingPair {
            id: r.get(0)?,
            en: r.get(1)?,
            en_pos: r.get(2)?,
            en_ipa: r.get(3)?,
            tr: r.get(4)?,
            tr_clean: r.get(5)?,
            tr_pos: r.get(6)?,
            cat_id: r.get(7)?,
            sort_rank: r.get(8)?,
            popularity: r.get(9)?,
            tier: r.get(10)?,
            ex_en: r.get(11)?,
            ex_tr: r.get(12)?,
        })
    })?;
    rows.collect()
}

fn find_pair(
    stmt: &mut rusqlite::Statement<'_>,
    en: &str,
    tr: &str,
) -> rusqlite::Result<Option<ExistingPair>> {
    let list = fetch_candidates(stmt, &fold_turkish(en), &fold_turkish(tr))?;
    Ok(list
        .into_iter()
        .find(|row| same_spelling(&row.en, en, LanguageCode::En) && same_spelling(&row.tr_clean, tr, LanguageCode::Tr)))
}

fn main() {
    if let Err(err) = run() {
        eprintln!("prepare-lexicon error: {err}");
        std::process::exit(1);
    }
}

fn run() -> Result<(), String> {
    let started = Instant::now();
    let write_pack = env::args().any(|a| a == "--pack")
        || env::var("TILMAC_WRITE_PACK").is_ok_and(|v| v == "1");

    let domain_data = read_domain_data()?;
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    let temp_dir = env::temp_dir().join(format!("tilmac-build-{}-{stamp}", std::process::id()));
    fs::create_dir_all(&temp_dir).map_err(|e| e.to_string())?;
    let temp_db = temp_dir.join("lexicon.sqlite");

    let result = compile_database(&temp_db, &domain_data.pairs, &domain_data.supplements, write_pack);
    let _ = fs::remove_dir_all(&temp_dir);
    result?;
    println!("Lexicon build completed in {:.2}s", started.elapsed().as_secs_f64());
    Ok(())
}

fn compile_database(
    temp_db: &PathBuf,
    domains: &[PairInput],
    supplements: &[tilmac::sources::ExampleSupplement],
    write_pack: bool,
) -> Result<(), String> {
    // Decompress original upstream archive into temporary working file
    {
        let gz_file = File::open("data/tilmac-lexicon.sqlite.gz")
            .map_err(|e| format!("Failed to open data/tilmac-lexicon.sqlite.gz: {e}"))?;
        let mut decoder = GzDecoder::new(BufReader::new(gz_file));
        let mut out_file = File::create(temp_db).map_err(|e| e.to_string())?;
        std::io::copy(&mut decoder, &mut out_file).map_err(|e| e.to_string())?;
    }

    let db = Connection::open(temp_db).map_err(|e| e.to_string())?;
    db.execute_batch("PRAGMA journal_mode=OFF; PRAGMA synchronous=OFF; PRAGMA temp_store=MEMORY; PRAGMA cache_size=-64000; BEGIN;")
        .map_err(|e| e.to_string())?;

    let original_count: i64 = db
        .query_row("SELECT COUNT(*) FROM pairs", [], |r| r.get(0))
        .map_err(|e| e.to_string())?;

    // Broken dictionary fragments get split at commas inside parentheses upstream.
    db.execute_batch(
        r#"
        DELETE FROM pairs WHERE
          length(replace(en,'(','')) <> length(replace(en,')','')) OR
          length(replace(tr,'(','')) <> length(replace(tr,')','')) OR
          length(replace(tr_clean,'(','')) <> length(replace(tr_clean,')','')) OR
          tr LIKE '(bak.) %' OR en_fold = 'accomodation' OR
          (en_fold = 'istanbul' AND tr_fold NOT IN ('istanbul','dersaadet','constantinople','kostantiniyye')) OR
          (tr_clean = 'su' AND en_fold NOT IN ('water','aqua','hydro','juice','water supplied for drinking')) OR
          (tr_clean IN ('ev','iş') AND (en LIKE 'Derives %' OR en LIKE 'A suffix %'));
        UPDATE pairs SET cat_id=2 WHERE cat_id=3 AND en_fold='sing';
        UPDATE pairs SET cat_id=18 WHERE tr_clean='sik';
        UPDATE pairs SET tr='-dır / -dir', tr_clean='-dır', tr_fold='-dir'
          WHERE en='is' AND tr_clean='dir';
        "#,
    )
    .map_err(|e| e.to_string())?;

    {
        let mut remove = db
            .prepare("DELETE FROM pairs WHERE en_fold=?1 AND tr_clean=?2")
            .map_err(|e| e.to_string())?;
        for &(en, words) in EXCLUDE {
            for &tr in words {
                remove.execute(params![en, tr]).map_err(|e| e.to_string())?;
            }
        }
    }

    normalize_spellings(&db)?;

    db.execute_batch(
        r#"
        UPDATE pairs SET tier=2 WHERE (en='court' AND tr_clean='kort')
          OR (en='bandwidth' AND cat_id=5) OR (en='power of attorney' AND cat_id=6);
        UPDATE pairs SET cat_id=7, tier=1, sort_rank=12 WHERE en='contract' AND tr_clean='akit';
        UPDATE pairs SET cat_id=2 WHERE en='server' AND tr_clean='hizmetçi';
        CREATE INDEX idx_token_pair ON compound_tokens(pair_id);
        "#,
    )
    .map_err(|e| e.to_string())?;

    // Repair a corrupt suffix in the archive. The idiom index is rebuilt below.
    {
        let proverb_id: Option<i64> = db
            .query_row(
                "SELECT id FROM pairs WHERE en=?1 AND tr_clean=?2",
                params![
                    "The tree bearing fruit, gets stonedgehfydhtyjtyjnghndgfng",
                    "meyve veren ağaç taşlanır"
                ],
                |r| r.get(0),
            )
            .ok();
        if let Some(pid) = proverb_id {
            let text = "A tree that bears fruit gets stoned";
            db.execute("DELETE FROM compound_tokens WHERE pair_id=?1", params![pid])
                .map_err(|e| e.to_string())?;
            db.execute(
                "UPDATE pairs SET en=?1, en_fold=?2 WHERE id=?3",
                params![text, fold_turkish(text), pid],
            )
            .map_err(|e| e.to_string())?;
        }
    }

    {
        let mut save = db
            .prepare("INSERT OR REPLACE INTO pairs VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15)")
            .map_err(|e| e.to_string())?;
        let mut token_stmt = db
            .prepare("INSERT INTO compound_tokens VALUES (?1,?2,?3,?4)")
            .map_err(|e| e.to_string())?;
        let mut clear_tokens = db
            .prepare("DELETE FROM compound_tokens WHERE pair_id=?1")
            .map_err(|e| e.to_string())?;
        let mut candidates_stmt = db
            .prepare(
                "SELECT id, en, en_pos, en_ipa, tr, tr_clean, tr_pos, cat_id, sort_rank, popularity, tier, ex_en, ex_tr \
                 FROM pairs WHERE en_fold=?1 AND tr_fold=?2 ORDER BY tier, cat_id, sort_rank, popularity DESC, id",
            )
            .map_err(|e| e.to_string())?;

        let mut write_pair = |pair: &PairInput, domain: bool, tier: i32| -> Result<(), String> {
            let en_fold = fold_turkish(&pair.en);
            let tr_fold = fold_turkish(&pair.tr);
            let old = if domain {
                find_pair(&mut candidates_stmt, &pair.en, &pair.tr).map_err(|e| e.to_string())?
            } else {
                fetch_candidates(&mut candidates_stmt, &en_fold, &tr_fold)
                    .map_err(|e| e.to_string())?
                    .into_iter()
                    .find(|row| row.en == pair.en && row.tr_clean == pair.tr)
            };

            let category = category_by_slug(&pair.cat)
                .ok_or_else(|| format!("Invalid reviewed entry: {}", pair.en))?;
            if en_fold.is_empty() || tr_fold.is_empty() {
                return Err(format!("Invalid reviewed entry: {}", pair.en));
            }
            if domain && old.is_some() && pair.ex_en.is_none() {
                return Err(format!("Duplicate domain pair: {} / {}", pair.en, pair.tr));
            }
            if pair.has_origin && old.as_ref().and_then(|o| o.ex_en.as_ref()).is_some() {
                return Err(format!("Would overwrite example for {}", pair.en));
            }

            let keep = domain && old.as_ref().is_some_and(|o| o.tier == 1);
            let score = if keep {
                old.as_ref().unwrap().popularity
            } else {
                pair.popularity
            };

            let old_id = old.as_ref().map(|o| o.id);
            let en_pos = if keep { old.as_ref().unwrap().en_pos } else { pair.en_pos };
            let en_ipa = old.as_ref().and_then(|o| o.en_ipa.as_deref());
            let tr_val = if keep {
                old.as_ref().unwrap().tr.as_str()
            } else {
                pair.tr.as_str()
            };
            let tr_pos = if keep { old.as_ref().unwrap().tr_pos } else { pair.tr_pos };
            let cat_id = if keep { old.as_ref().unwrap().cat_id } else { category.id };
            let sort_rank = if keep { old.as_ref().unwrap().sort_rank } else { pair.rank };

            save.execute(params![
                old_id,
                pair.en,
                en_fold,
                en_pos,
                en_ipa,
                tr_val,
                pair.tr,
                tr_fold,
                tr_pos,
                cat_id,
                sort_rank,
                score,
                tier,
                pair.ex_en,
                pair.ex_tr,
            ])
            .map_err(|e| e.to_string())?;

            let id = old_id.unwrap_or_else(|| db.last_insert_rowid());
            if old.is_some() {
                clear_tokens.execute(params![id]).map_err(|e| e.to_string())?;
            }

            for (lang, text) in [("en", en_fold.as_str()), ("tr", tr_fold.as_str())] {
                if !text.contains([' ', '-']) {
                    continue;
                }
                let mut words = HashSet::new();
                for word in text.split([' ', '-']).filter(|w| !w.is_empty()) {
                    if words.insert(word)
                        && word.chars().count() >= 2
                        && !matches!(word, "of" | "the" | "to" | "in")
                    {
                        token_stmt
                            .execute(params![word, lang, id, score])
                            .map_err(|e| e.to_string())?;
                    }
                }
            }
            Ok(())
        };

        for p in reviewed_pairs() {
            let input = PairInput {
                en: p.en.to_string(),
                tr: p.tr.to_string(),
                cat: p.cat.to_string(),
                en_pos: p.en_pos,
                tr_pos: p.tr_pos,
                rank: p.rank,
                popularity: p.popularity,
                tier: 1,
                ex_en: Some(p.ex_en.to_string()),
                ex_tr: Some(p.ex_tr.to_string()),
                has_origin: false,
                origin: None,
                sector: None,
            };
            write_pair(&input, false, 1)?;
        }

        let initial: i64 = db
            .query_row("SELECT COUNT(*) FROM pairs", [], |r| r.get(0))
            .map_err(|e| e.to_string())?;
        for pair in domains {
            write_pair(pair, true, 1)?;
        }
        let after_domains: i64 = db
            .query_row("SELECT COUNT(*) FROM pairs", [], |r| r.get::<_, i64>(0))
            .map_err(|e| e.to_string())?;
        let added = after_domains - initial;

        let mut sup_candidates = db
            .prepare(
                "SELECT id, en, en_pos, en_ipa, tr, tr_clean, tr_pos, cat_id, sort_rank, popularity, tier, ex_en, ex_tr \
                 FROM pairs WHERE en_fold=?1 AND tr_fold=?2 ORDER BY tier, cat_id, sort_rank, popularity DESC, id",
            )
            .map_err(|e| e.to_string())?;
        let mut attach = db
            .prepare("UPDATE pairs SET ex_en=?1, ex_tr=?2, cat_id=?3 WHERE id=?4")
            .map_err(|e| e.to_string())?;
        for sup in supplements {
            let row = find_pair(&mut sup_candidates, &sup.en, &sup.tr).map_err(|e| e.to_string())?;
            let category = category_by_slug(&sup.cat);
            let (Some(category), Some(row)) = (category, row) else {
                return Err(format!("Check example target: {} / {}", sup.en, sup.tr));
            };
            if row.ex_en.is_some() || row.ex_tr.is_some() {
                return Err(format!("Check example target: {} / {}", sup.en, sup.tr));
            }
            let cat_id = if row.tier == 1 { row.cat_id } else { category.id };
            attach
                .execute(params![sup.ex_en, sup.ex_tr, cat_id, row.id])
                .map_err(|e| e.to_string())?;
        }
        println!(
            "New domain pairs: {} existing pairs enriched: {}",
            added,
            (domains.len() as i64) - added + (supplements.len() as i64)
        );

        let batch = read_professional_data()?;
        for pair in &batch {
            let tier = if pair.origin == Some("editorial") { 1 } else { 5 };
            write_pair(pair, true, tier)?;
        }
        let after_prof: i64 = db
            .query_row("SELECT COUNT(*) FROM pairs", [], |r| r.get::<_, i64>(0))
            .map_err(|e| e.to_string())?;
        let new_count = after_prof - initial - added;
        println!(
            "New professional terms and expressions: {} enriched: {}",
            new_count,
            (batch.len() as i64) - new_count
        );

        let sectors = read_sector_data()?;
        for pair in &sectors {
            write_pair(pair, true, pair.tier)?;
        }
        println!("New sector pairs: {}", sectors.len());
    }

    // ------------------------------------------------------------------------
    // Wave 1 Frequency Reranking on base archive tier 2..3 general entries
    // (fixes archaic ordering such as money -> tıngır ahead of nakit/servet)
    // without touching any Tier 1 curated or v7-v10 sector/editorial senses.
    // ------------------------------------------------------------------------
    let (en_freq, tr_freq) = read_frequency_ranks()?;
    if !tr_freq.is_empty() {
        let mut groups: HashMap<(String, i32), Vec<(i64, String, i32, i32)>> = HashMap::new();
        {
            let mut stmt = db
                .prepare(
                    "SELECT id, en_fold, tr_fold, tier, sort_rank FROM pairs \
                     WHERE tier IN (2, 3) AND cat_id = 2 AND id <= 250000",
                )
                .map_err(|e| e.to_string())?;
            let mut rows = stmt.query([]).map_err(|e| e.to_string())?;
            while let Some(r) = rows.next().map_err(|e| e.to_string())? {
                let id: i64 = r.get(0).map_err(|e| e.to_string())?;
                let ef: String = r.get(1).map_err(|e| e.to_string())?;
                let tf: String = r.get(2).map_err(|e| e.to_string())?;
                let tier: i32 = r.get(3).map_err(|e| e.to_string())?;
                let sr: i32 = r.get(4).map_err(|e| e.to_string())?;
                let score = tr_freq.get(&tf).copied().unwrap_or(0);
                groups.entry((ef, tier)).or_default().push((id, tf, sr, score));
            }
        }
        let mut updates: Vec<(i32, i64)> = Vec::new();
        for (_key, mut items) in groups {
            if items.len() < 2 {
                continue;
            }
            items.sort_by_key(|x| x.2);
            // Keep rank-1 sense pinned if it already has healthy frequency (>= 250)
            let start_idx = if items[0].3 >= 250 { 1 } else { 0 };
            let slice = &mut items[start_idx..];
            if slice.len() < 2 {
                continue;
            }
            let max_sc = slice.iter().map(|x| x.3).max().unwrap_or(0);
            let min_sc = slice.iter().map(|x| x.3).min().unwrap_or(0);
            if max_sc - min_sc < 120 {
                continue;
            }
            slice.sort_by(|a, b| b.3.cmp(&a.3).then(a.2.cmp(&b.2)));
            for (offset, item) in slice.iter().enumerate() {
                let new_rank = (start_idx + offset + 1) as i32;
                if new_rank != item.2 {
                    updates.push((new_rank, item.0));
                }
            }
        }
        let mut upd = db
            .prepare("UPDATE pairs SET sort_rank = ?1 WHERE id = ?2")
            .map_err(|e| e.to_string())?;
        for (sr, id) in &updates {
            upd.execute(params![sr, id]).map_err(|e| e.to_string())?;
        }
        println!("Frequency-reranked {} base archive senses (en_freq={}, tr_freq={})", updates.len(), en_freq.len(), tr_freq.len());
    }

    // ------------------------------------------------------------------------
    // Wave 1–4 Million-Scale Expansion Packs (strictly conflict-free!)
    // Snapshot existing v10 keys, min tiers, and max popularity BEFORE loading
    // so NO existing pair is duplicated and NO existing first-sense is displaced.
    // ------------------------------------------------------------------------
    let mut existing_pairs: HashSet<(String, String)> = HashSet::with_capacity(400_000);
    let mut existing_en_min_tier: HashMap<String, i32> = HashMap::with_capacity(300_000);
    let mut existing_tr_min_tier: HashMap<String, i32> = HashMap::with_capacity(300_000);
    let mut existing_en_max_pop: HashMap<String, i32> = HashMap::with_capacity(300_000);
    let mut existing_tr_max_pop: HashMap<String, i32> = HashMap::with_capacity(300_000);
    let mut tier1_en_folds: HashSet<String> = HashSet::with_capacity(20_000);
    let mut tier1_tr_folds: HashSet<String> = HashSet::with_capacity(20_000);

    {
        let mut stmt = db
            .prepare("SELECT en_fold, tr_fold, tier, popularity FROM pairs")
            .map_err(|e| e.to_string())?;
        let mut rows = stmt.query([]).map_err(|e| e.to_string())?;
        while let Some(r) = rows.next().map_err(|e| e.to_string())? {
            let ef: String = r.get(0).map_err(|e| e.to_string())?;
            let tf: String = r.get(1).map_err(|e| e.to_string())?;
            let tier: i32 = r.get(2).map_err(|e| e.to_string())?;
            let pop: i32 = r.get(3).map_err(|e| e.to_string())?;
            if tier == 1 {
                tier1_en_folds.insert(ef.clone());
                tier1_tr_folds.insert(tf.clone());
            }
            existing_en_min_tier
                .entry(ef.clone())
                .and_modify(|v| *v = (*v).min(tier))
                .or_insert(tier);
            existing_tr_min_tier
                .entry(tf.clone())
                .and_modify(|v| *v = (*v).min(tier))
                .or_insert(tier);
            existing_en_max_pop
                .entry(ef.clone())
                .and_modify(|v| *v = (*v).max(pop))
                .or_insert(pop);
            existing_tr_max_pop
                .entry(tf.clone())
                .and_modify(|v| *v = (*v).max(pop))
                .or_insert(pop);
            existing_pairs.insert((ef, tf));
        }
    }

    // Snapshot base inflections so expansion packs never shadow Tilmaç's lemmatizer
    // (e.g., "queries", "matrices", "bekliyor" continue resolving cleanly to "query", "matrix", "beklemek").
    let mut base_inflections_en: HashSet<String> = HashSet::with_capacity(30_000);
    let mut base_inflections_tr: HashSet<String> = HashSet::with_capacity(20_000);
    {
        let mut stmt = db
            .prepare("SELECT lang, inflected_fold FROM inflections")
            .map_err(|e| e.to_string())?;
        let mut rows = stmt.query([]).map_err(|e| e.to_string())?;
        while let Some(r) = rows.next().map_err(|e| e.to_string())? {
            let lang: String = r.get(0).map_err(|e| e.to_string())?;
            let inf: String = r.get(1).map_err(|e| e.to_string())?;
            if lang == "en" {
                base_inflections_en.insert(inf);
            } else if lang == "tr" {
                base_inflections_tr.insert(inf);
            }
        }
    }

    let mut excluded_pairs: HashSet<(String, String)> = HashSet::new();
    for &(en, words) in EXCLUDE {
        let ef = fold_turkish(en);
        for &tr in words {
            excluded_pairs.insert((ef.clone(), fold_turkish(tr)));
        }
    }

    let locked_en: HashSet<&str> = HashSet::from([
        "once in a blue moon",
        "it slipped my mind",
        "you're on mute",
        "keep me in the loop",
        "could you share your screen",
        "let someone down",
        "pull someone's leg",
        "catch the bus",
        "thank you for your cooperation",
        "run into",
        "put out",
        "contiguous",
        "accomodation",
    ]);
    let locked_tr: HashSet<&str> = HashSet::from([
        "kar", "kâr", "karlı", "kârlı", "hala", "hâlâ", "adet", "âdet",
        "dahi", "dâhi", "aşık", "âşık", "mani", "mâni", "ala", "âlâ",
        "hal", "hâl", "akit", "âkit", "hâk", "su", "şu", "is", "iş",
    ]);

    // Drop heavy secondary indexes before bulk-loading 1M+ rows (recreated cleanly below)
    db.execute_batch(
        r#"
        DROP INDEX IF EXISTS idx_pairs_en_fold;
        DROP INDEX IF EXISTS idx_pairs_tr_fold;
        DROP INDEX IF EXISTS idx_pairs_cat_pop;
        DROP INDEX IF EXISTS idx_headwords_fold;
        DROP INDEX IF EXISTS idx_headwords_pop;
        DROP INDEX IF EXISTS idx_inflections_fold;
        "#,
    )
    .map_err(|e| e.to_string())?;

    {
        let preferred_spellings = load_preferred_spellings()?;
        let packs = read_expansion_packs()?;
        let mut insert_pair = db
            .prepare(
                "INSERT INTO pairs (en, en_fold, en_pos, en_ipa, tr, tr_clean, tr_fold, tr_pos, cat_id, sort_rank, popularity, tier, ex_en, ex_tr) \
                 VALUES (?1,?2,?3,NULL,?4,?5,?6,?7,?8,?9,?10,?11,NULL,NULL)",
            )
            .map_err(|e| e.to_string())?;
        let mut total_exp_added: usize = 0;

        for (label, rows) in packs {
            let mut pack_added: usize = 0;
            for p in rows {
                if p.en.chars().filter(|&c| c == '(').count() != p.en.chars().filter(|&c| c == ')').count()
                    || p.tr.chars().filter(|&c| c == '(').count() != p.tr.chars().filter(|&c| c == ')').count()
                {
                    continue;
                }
                let tr_norm = normalize_tr_spelling(&p.tr, &preferred_spellings);
                let en_fold = fold_turkish(&p.en);
                let tr_fold = fold_turkish(&tr_norm);
                if en_fold.len() < 2 || tr_fold.len() < 2 || en_fold == tr_fold {
                    continue;
                }
                if locked_en.contains(en_fold.as_str()) {
                    continue;
                }
                let tr_sp = spelling(&tr_norm, LanguageCode::Tr);
                if locked_tr.contains(tr_sp.as_str()) {
                    continue;
                }
                if !en_fold.contains([' ', '-'])
                    && !existing_en_min_tier.contains_key(&en_fold)
                    && base_inflections_en.contains(&en_fold)
                {
                    continue;
                }
                if !tr_fold.contains([' ', '-'])
                    && !existing_tr_min_tier.contains_key(&tr_fold)
                    && base_inflections_tr.contains(&tr_fold)
                {
                    continue;
                }
                let key = (en_fold.clone(), tr_fold.clone());
                if excluded_pairs.contains(&key) || existing_pairs.contains(&key) {
                    continue;
                }
                let Some(cat) = category_by_slug(&p.cat) else {
                    continue;
                };

                // Zero-conflict tier & popularity assignment:
                // Never place a new expansion sense ahead of an existing v10 sense for the same headword.
                let mut eff_tier = p.tier.clamp(2, 6);
                let mut eff_rank = p.rank;
                let mut eff_pop = p.popularity;
                let en_mt = existing_en_min_tier.get(&en_fold).copied();
                let tr_mt = existing_tr_min_tier.get(&tr_fold).copied();
                let bump_mt = match (en_mt, tr_mt) {
                    (Some(a), Some(b)) => Some(a.max(b)),
                    (Some(a), None) => Some(a),
                    (None, Some(b)) => Some(b),
                    (None, None) => None,
                };
                if let Some(mt) = bump_mt {
                    if eff_tier <= mt {
                        eff_tier = (mt + 1).min(6);
                    }
                    eff_rank = eff_rank.max(35);
                    eff_pop = eff_pop.min(340);
                    if let Some(&ep) = existing_en_max_pop.get(&en_fold) {
                        eff_pop = eff_pop.min((ep - 5).max(30));
                    }
                    if let Some(&tp) = existing_tr_max_pop.get(&tr_fold) {
                        eff_pop = eff_pop.min((tp - 5).max(30));
                    }
                }

                existing_pairs.insert(key);
                insert_pair
                    .execute(params![
                        p.en,
                        en_fold,
                        p.en_pos,
                        tr_norm,
                        tr_norm,
                        tr_fold,
                        p.tr_pos,
                        cat.id,
                        eff_rank,
                        eff_pop,
                        eff_tier,
                    ])
                    .map_err(|e| e.to_string())?;
                pack_added += 1;
            }
            total_exp_added += pack_added;
            println!("Expansion pack {label}: +{pack_added} pairs");
        }
        println!("Total expansion pairs added across Waves 1-4: {total_exp_added}");
    }

    // Attach Wave 2 bilingual examples ONLY to pairs currently missing an example
    {
        let examples = read_expansion_examples()?;
        if !examples.is_empty() {
            let mut missing_ex: HashMap<(String, String), i64> = HashMap::with_capacity(200_000);
            {
                let mut stmt = db
                    .prepare("SELECT id, en_fold, tr_fold FROM pairs WHERE ex_en IS NULL AND ex_tr IS NULL AND tier <= 3")
                    .map_err(|e| e.to_string())?;
                let mut rows = stmt.query([]).map_err(|e| e.to_string())?;
                while let Some(r) = rows.next().map_err(|e| e.to_string())? {
                    let id: i64 = r.get(0).map_err(|e| e.to_string())?;
                    let ef: String = r.get(1).map_err(|e| e.to_string())?;
                    let tf: String = r.get(2).map_err(|e| e.to_string())?;
                    missing_ex.entry((ef, tf)).or_insert(id);
                }
            }
            let mut attach_ex = db
                .prepare("UPDATE pairs SET ex_en=?1, ex_tr=?2 WHERE id=?3")
                .map_err(|e| e.to_string())?;
            let mut attached = 0usize;
            for ex in examples {
                if let Some(id) = missing_ex.remove(&(ex.en_fold, ex.tr_fold)) {
                    attach_ex
                        .execute(params![ex.ex_en, ex.ex_tr, id])
                        .map_err(|e| e.to_string())?;
                    attached += 1;
                }
            }
            println!("Expansion bilingual examples attached: {attached}");
        }
    }

    // Insert Wave 2 compact high-value inflections & contractions (never overriding Tier 1 headwords)
    {
        let infs = read_expansion_inflections()?;
        if !infs.is_empty() {
            let mut seen_inf: HashSet<(String, String)> = HashSet::with_capacity(80_000);
            {
                let mut stmt = db
                    .prepare("SELECT lang, inflected_fold FROM inflections")
                    .map_err(|e| e.to_string())?;
                let mut rows = stmt.query([]).map_err(|e| e.to_string())?;
                while let Some(r) = rows.next().map_err(|e| e.to_string())? {
                    seen_inf.insert((
                        r.get::<_, String>(0).map_err(|e| e.to_string())?,
                        r.get::<_, String>(1).map_err(|e| e.to_string())?,
                    ));
                }
            }
            let mut ins_inf = db
                .prepare(
                    "INSERT INTO inflections (inflected_fold, lang, lemma_fold, lemma_term, note) \
                     VALUES (?1,?2,?3,?4,?5)",
                )
                .map_err(|e| e.to_string())?;
            let mut added_inf = 0usize;
            for inf in infs {
                if (inf.lang == "en" && tier1_en_folds.contains(&inf.inflected_fold))
                    || (inf.lang == "tr" && tier1_tr_folds.contains(&inf.inflected_fold))
                {
                    continue;
                }
                if seen_inf.insert((inf.lang.clone(), inf.inflected_fold.clone())) {
                    ins_inf
                        .execute(params![
                            inf.inflected_fold,
                            inf.lang,
                            inf.lemma_fold,
                            inf.lemma_term,
                            inf.note
                        ])
                        .map_err(|e| e.to_string())?;
                    added_inf += 1;
                }
            }
            println!("Expansion compact inflections added: {added_inf}");
        }
    }

    // Free build-time dedupe structures before headword & index rebuild to minimize peak RAM
    drop(existing_pairs);
    drop(base_inflections_en);
    drop(base_inflections_tr);
    drop(existing_en_min_tier);
    drop(existing_tr_min_tier);
    drop(existing_en_max_pop);
    drop(existing_tr_max_pop);
    drop(tier1_en_folds);
    drop(tier1_tr_folds);
    drop(en_freq);
    drop(tr_freq);

    db.execute_batch(
        r#"
        DROP INDEX idx_token_pair;
        DELETE FROM compound_tokens WHERE pair_id NOT IN (SELECT id FROM pairs);
        CREATE TABLE ordered_tokens (
          token_fold TEXT, lang TEXT, tier INTEGER, popularity INTEGER, pair_id INTEGER,
          PRIMARY KEY(token_fold, lang, tier, popularity DESC, pair_id)
        ) WITHOUT ROWID;
        INSERT INTO ordered_tokens
          SELECT t.token_fold, t.lang, p.tier, t.popularity, p.id
          FROM compound_tokens t JOIN pairs p ON p.id=t.pair_id;
        DROP TABLE compound_tokens;
        ALTER TABLE ordered_tokens RENAME TO compound_tokens;
        DROP INDEX IF EXISTS idx_headwords_p1_pop;
        DROP INDEX IF EXISTS idx_headwords_p2_pop;
        DROP INDEX IF EXISTS idx_headwords_p3_pop;
        DELETE FROM headwords;
        CREATE TABLE inner_prefixes (
          prefix TEXT, id INTEGER, PRIMARY KEY(prefix,id)
        ) WITHOUT ROWID;
        CREATE TABLE sitemap_terms (term TEXT UNIQUE);
        CREATE TABLE category_letters AS SELECT cat_id, upper(substr(en_fold,1,1)) letter, count(*) n
          FROM pairs GROUP BY cat_id, letter;
        CREATE INDEX idx_pairs_en_fold ON pairs(en_fold, tier, cat_id, sort_rank);
        CREATE INDEX idx_pairs_tr_fold ON pairs(tr_fold, tier, cat_id, sort_rank);
        CREATE INDEX idx_pairs_cat_pop ON pairs(cat_id, tier, popularity DESC);
        CREATE INDEX idx_cat_letter ON pairs(cat_id, en_fold);
        CREATE INDEX idx_inflections_fold ON inflections(inflected_fold, lang);
        UPDATE categories SET entry_count = (SELECT count(*) FROM pairs WHERE cat_id=categories.id),
          sample_json = (SELECT json_group_array(en) FROM
            (SELECT DISTINCT en FROM pairs WHERE cat_id=categories.id ORDER BY tier, popularity DESC, id LIMIT 4));
        "#,
    )
    .map_err(|e| e.to_string())?;

    // Fill compound token gaps once at build time for Tier 1-2 dictionary entries and Tier 3 idioms/phrasals.
    {
        let mut add_token = db
            .prepare("INSERT OR IGNORE INTO compound_tokens VALUES (?1,?2,?3,?4,?5)")
            .map_err(|e| e.to_string())?;
        let mut expr_stmt = db
            .prepare(
                "SELECT id, en_fold, tr_fold, tier, popularity FROM pairs \
                 WHERE tier <= 2 OR (tier = 3 AND cat_id IN (3, 4))",
            )
            .map_err(|e| e.to_string())?;
        let mut rows = expr_stmt.query([]).map_err(|e| e.to_string())?;
        while let Some(row) = rows.next().map_err(|e| e.to_string())? {
            let id: i64 = row.get(0).map_err(|e| e.to_string())?;
            let en_fold: String = row.get(1).map_err(|e| e.to_string())?;
            let tr_fold: String = row.get(2).map_err(|e| e.to_string())?;
            let tier: i32 = row.get(3).map_err(|e| e.to_string())?;
            let popularity: i32 = row.get(4).map_err(|e| e.to_string())?;

            for (lang, phrase) in [("en", en_fold.as_str()), ("tr", tr_fold.as_str())] {
                if !phrase.contains([' ', '-']) {
                    continue;
                }
                let mut seen_words = HashSet::new();
                for word in phrase.split([' ', '-']).filter(|w| !w.is_empty()) {
                    if seen_words.insert(word) {
                        add_token
                            .execute(params![word, lang, tier, popularity, id])
                            .map_err(|e| e.to_string())?;
                    }
                }
            }
        }
    }

    // Rebuild headwords, bounded sitemap_terms (<= 125k SEO terms), and bounded inner_prefixes
    // (only Tier <= 2 or high-popularity phrases so index size & autocomplete latency stay ultra-lean).
    {
        const MAX_SITEMAP_TERMS: usize = 125_000;
        let sitemap_re = Regex::new(r"^[\p{L}][\p{L} \u{2019}'-]*$").unwrap();
        let mut insert_hw = db
            .prepare(
                "INSERT INTO headwords (lang, term, term_fold, pos, preview_target, category_tr, popularity, is_compound) \
                 VALUES (?1,?2,?3,?4,?5,?6,?7,?8)",
            )
            .map_err(|e| e.to_string())?;
        let mut insert_sitemap = db
            .prepare("INSERT OR IGNORE INTO sitemap_terms VALUES (?1)")
            .map_err(|e| e.to_string())?;
        let mut insert_inner = db
            .prepare("INSERT OR IGNORE INTO inner_prefixes VALUES (?1,?2)")
            .map_err(|e| e.to_string())?;

        let mut sitemap_seen: HashSet<String> = HashSet::with_capacity(MAX_SITEMAP_TERMS);

        for lang in [LanguageCode::En, LanguageCode::Tr] {
            let mut seen = HashSet::with_capacity(800_000);
            let mut stmt = db
                .prepare(
                    "SELECT en, tr_clean, en_fold, tr_fold, en_pos, tr_pos, popularity, name_tr, tier \
                     FROM pairs JOIN categories ON cat_id = categories.id \
                     ORDER BY tier, display_order, sort_rank, popularity DESC, pairs.id",
                )
                .map_err(|e| e.to_string())?;
            let mut rows = stmt.query([]).map_err(|e| e.to_string())?;
            while let Some(r) = rows.next().map_err(|e| e.to_string())? {
                let en: String = r.get(0).map_err(|e| e.to_string())?;
                let tr_clean: String = r.get(1).map_err(|e| e.to_string())?;
                let en_fold: String = r.get(2).map_err(|e| e.to_string())?;
                let tr_fold: String = r.get(3).map_err(|e| e.to_string())?;
                let en_pos: i32 = r.get(4).map_err(|e| e.to_string())?;
                let tr_pos: i32 = r.get(5).map_err(|e| e.to_string())?;
                let popularity: i32 = r.get(6).map_err(|e| e.to_string())?;
                let name_tr: String = r.get(7).map_err(|e| e.to_string())?;
                let tier: i32 = r.get(8).map_err(|e| e.to_string())?;

                let (term, fold, pos, preview) = match lang {
                    LanguageCode::En => (en.as_str(), en_fold.as_str(), en_pos, tr_clean.as_str()),
                    LanguageCode::Tr => (tr_clean.as_str(), tr_fold.as_str(), tr_pos, en.as_str()),
                };
                let key = spelling(term, lang);
                if !seen.insert(key) {
                    continue;
                }
                if tier <= 2
                    && sitemap_seen.len() < MAX_SITEMAP_TERMS
                    && sitemap_re.is_match(term)
                    && fold_turkish(term) == fold
                    && sitemap_seen.insert(term.to_string())
                {
                    insert_sitemap
                        .execute(params![term])
                        .map_err(|e| e.to_string())?;
                }
                let is_compound = i32::from(fold.contains([' ', '-']));
                insert_hw
                    .execute(params![
                        lang.as_str(),
                        term,
                        fold,
                        pos,
                        preview,
                        name_tr,
                        popularity,
                        is_compound
                    ])
                    .map_err(|e| e.to_string())?;
                let id = db.last_insert_rowid();

                // Match prefix anywhere after a space for Tier 1-2 & high-priority phrases
                if (tier <= 2 || popularity >= 520) && fold.contains(' ') {
                    let chars: Vec<char> = fold.chars().collect();
                    for i in 0..chars.len() {
                        if chars[i] == ' ' && i + 3 < chars.len() {
                            let prefix: String = chars[i + 1..i + 4].iter().collect();
                            insert_inner
                                .execute(params![prefix, id])
                                .map_err(|e| e.to_string())?;
                        }
                    }
                }
            }
        }
    }

    db.execute_batch(
        r#"
        CREATE INDEX idx_headwords_fold ON headwords(term_fold, popularity DESC);
        CREATE INDEX idx_headwords_pop ON headwords(popularity DESC);
        INSERT OR REPLACE INTO meta VALUES('sitemap_count',(SELECT count(*) FROM sitemap_terms));
        CREATE TABLE short_prefixes (
          prefix TEXT, popularity INTEGER, id INTEGER,
          PRIMARY KEY(prefix, popularity DESC, id)
        ) WITHOUT ROWID;
        INSERT INTO short_prefixes
          SELECT prefix, popularity, id FROM (
            SELECT substr(term_fold,1,n) AS prefix, popularity, id,
              row_number() OVER (PARTITION BY substr(term_fold,1,n) ORDER BY popularity DESC, id) AS rn
            FROM headwords CROSS JOIN (SELECT 1 AS n UNION ALL SELECT 2 UNION ALL SELECT 3)
            WHERE length(term_fold)>=n
          ) WHERE rn<=16;
        UPDATE meta SET value='v14-million-expansion' WHERE key='version';
        UPDATE meta SET value=value || ' + Tilmaç alan terimleri ve kalıplar + Unicode CLDR 48 (Unicode-3.0) + Tatoeba / ManyThings (CC BY 2.0 FR) + Microsoft Terminology + Wikidata (CC0) + Tilmaç hukuk ve teknik İngilizce seçkisi' WHERE key='sources';
        UPDATE meta SET value=value || ' + Tilmaç 24 alan + DergiPark (CC BY, CC BY-SA) + Odoo Community (LGPL v3)' WHERE key='sources';
        UPDATE meta SET value=value || ' + Open English WordNet 2024 (CC BY 4.0) + KeNet (CC BY-SA 4.0) + FAO AGROVOC (CC BY 4.0) + Wikipedia/Wikidata (CC BY-SA/CC0) + OPUS MaCoCu/WikiMatrix/SETIMES/Tatoeba 2026/OSS + Kaikki Multi-Pivot + PanLex (CC0) + FrequencyWords' WHERE key='sources';
        UPDATE meta SET value=(SELECT count(*) FROM pairs) WHERE key='pairs_count';
        UPDATE meta SET value=(SELECT count(*) * 2 FROM pairs) WHERE key='directional_senses';
        UPDATE meta SET value=(SELECT count(*) FROM headwords) WHERE key='headwords_count';
        UPDATE meta SET value=(SELECT count(*) FROM pairs WHERE ex_en IS NOT NULL AND ex_tr IS NOT NULL) WHERE key='examples_count';
        UPDATE meta SET value=(SELECT count(*) FROM pairs WHERE en_fold GLOB '*[ -]*' OR tr_fold GLOB '*[ -]*') WHERE key='compounds_count';
        UPDATE meta SET value=(SELECT count(*) FROM inflections) WHERE key='inflections_count';
        ANALYZE;
        COMMIT;
        VACUUM;
        "#,
    )
    .map_err(|e| e.to_string())?;

    let mut counts: HashMap<String, String> = HashMap::new();
    {
        let mut stmt = db.prepare("SELECT key, value FROM meta").map_err(|e| e.to_string())?;
        let rows = stmt
            .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
            .map_err(|e| e.to_string())?;
        for row in rows {
            let (k, v) = row.map_err(|e| e.to_string())?;
            counts.insert(k, v);
        }
    }

    let pairs_count: i64 = counts
        .get("pairs_count")
        .and_then(|v| v.parse().ok())
        .unwrap_or(0);
    let quick_check: String = db
        .query_row("PRAGMA quick_check", [], |r| r.get(0))
        .map_err(|e| e.to_string())?;

    if (pairs_count as f64) < (original_count as f64) * 0.95 || quick_check != "ok" {
        return Err("Lexicon validation failed".to_string());
    }

    println!(
        "Reviewed lexicon ({}): {} headwords, {} pairs ({} senses), {} examples, {} inflections",
        counts.get("version").map(String::as_str).unwrap_or("?"),
        counts.get("headwords_count").map(String::as_str).unwrap_or("0"),
        pairs_count,
        counts.get("directional_senses").map(String::as_str).unwrap_or("0"),
        counts.get("examples_count").map(String::as_str).unwrap_or("0"),
        counts.get("inflections_count").map(String::as_str).unwrap_or("0"),
    );

    drop(db);

    // Atomically write uncompressed serving SQLite database for zero-decompression cold starts
    let sqlite_out = PathBuf::from("data/tilmac-reviewed.sqlite");
    let sqlite_tmp = PathBuf::from("data/tilmac-reviewed.sqlite.tmp");
    fs::copy(temp_db, &sqlite_tmp).map_err(|e| e.to_string())?;
    fs::rename(&sqlite_tmp, &sqlite_out).map_err(|e| e.to_string())?;

    if write_pack {
        let mut raw = Vec::new();
        File::open(&sqlite_out)
            .map_err(|e| e.to_string())?
            .read_to_end(&mut raw)
            .map_err(|e| e.to_string())?;
        let packed = zstd::bulk::compress(&raw, 12).map_err(|e| e.to_string())?;
        let pack_out = PathBuf::from("data/tilmac-reviewed.sqlite.pack");
        let pack_tmp = PathBuf::from("data/tilmac-reviewed.sqlite.pack.tmp");
        let mut f = File::create(&pack_tmp).map_err(|e| e.to_string())?;
        f.write_all(&packed).map_err(|e| e.to_string())?;
        drop(f);
        fs::rename(&pack_tmp, &pack_out).map_err(|e| e.to_string())?;
    }

    Ok(())
}
