//! Pure Rust benchmark runner mirroring `scripts/benchmark.ts` for direct
//! apples-to-apples comparison against the Node.js baseline.

use std::time::Instant;

use tilmac::dictionary::{SearchMode, autocomplete_terms, search_dictionary};
use tilmac::lexicon_data::CATEGORIES;
use tilmac::sqlite_lexicon::SqliteLexicon;
use tilmac::turkish::fold_turkish;
use tilmac::word_of_day::{get_category_catalog, get_daily_pick, get_related_terms};

const MORPHOLOGY_BENCHMARK: &[(&str, &str)] = &[
    ("kitaplarımızdan", "kitap"),
    ("kitabı", "kitap"),
    ("sözlüğü", "sozluk"),
    ("ortağı", "ortak"),
    ("tahliyesine", "tahliye"),
    ("tahliyesini", "tahliye"),
    ("gelebileceklerdi", "gelmek"),
    ("gidiyor", "gitmek"),
    ("gideceğim", "gitmek"),
    ("ediyor", "etmek"),
    ("bekliyor", "beklemek"),
    ("başlıyor", "baslamak"),
    ("çalışmıyor", "calismak"),
    ("uygulamalarından", "uygulama"),
    ("sözleşmenin", "sozlesme"),
    ("dilmac", "tilmac"),
    ("kurlar", "kur"),
    ("kurduğumuz", "kurmak"),
    ("yapacağız", "yapmak"),
    ("edebileceğiz", "etmek"),
    ("hukukun", "hukuk"),
    ("sürecin", "surec"),
    ("kaynağın", "kaynak"),
    ("kaybı", "kayip"),
    ("feshine", "fesih"),
    ("hükmü", "hukum"),
    ("şehri", "sehir"),
    ("aklı", "akil"),
    ("ömrü", "omur"),
    ("went", "go"),
    ("ran", "run"),
    ("brought", "bring"),
    ("caught", "catch"),
    ("withdrawn", "withdraw"),
    ("took off", "take off"),
    ("ran out of", "run out of"),
    ("breaking down", "break down"),
    ("called off", "call off"),
    ("matrices", "matrix"),
    ("analyses", "analysis"),
    ("memoranda", "memorandum"),
    ("phenomena", "phenomenon"),
    ("indices", "index"),
    ("diagnoses", "diagnosis"),
    ("hypotheses", "hypothesis"),
    ("shipments", "shipment"),
    ("queries", "query"),
];

const DIACRITIC_BENCHMARK: &[(&str, &str)] = &[
    ("cagrisim", "çağrışım"),
    ("tilmac", "tilmaç"),
    ("acik", "açık"),
    ("sozlesme", "sözleşme"),
    ("cozum", "çözüm"),
    ("musteri", "müşteri"),
    ("guvenlik", "güvenlik"),
    ("guncelleme", "güncelleme"),
    ("odeme", "ödeme"),
    ("uretim", "üretim"),
    ("baglanti", "bağlantı"),
    ("kosul", "koşul"),
    ("islem", "işlem"),
    ("deger", "değer"),
    ("sozluk", "sözlük"),
    ("toru", "törü"),
    ("yarlig", "yarlıg"),
    ("otag", "otağ"),
    ("celiski", "çelişki"),
    ("oruntu", "örüntü"),
];

const MEGA_VOCAB_BENCHMARK: &[&str] = &[
    "sözleşme", "fatura", "müşteri", "yazılım", "güvenlik", "ödeme", "çözüm", "üretim",
    "toplantı", "karar", "başvuru", "süreç", "hesap", "bağlantı", "uygulama", "veri",
    "hata", "onay", "teklif", "talep", "run", "set", "kur", "açık",
    "contract", "arbitration", "jurisdiction", "indemnity", "force majeure", "fiduciary",
    "plaintiff", "defendant", "subpoena", "injunction", "escrow", "insolvency", "precedent",
    "verdict", "tahliye", "icra takibi",
    "invoice", "amortization", "depreciation", "accrual", "liquidity", "leverage", "derivative",
    "dividend", "valuation", "burn rate", "EBITDA", "working capital", "letter of credit",
    "collateral", "mutabakat", "teminat",
    "embedding", "inference", "hallucination", "tokenizer", "webhook", "middleware",
    "idempotency", "sharding", "deadlock", "encryption", "observability", "cold start",
    "hydration", "deployment", "latency", "concurrency",
    "charterparty", "laytime", "stevedore", "berth", "ballast", "bill of lading", "demurrage",
    "clearance", "waybill", "transshipment", "cabotage", "konşimento",
    "diagnosis", "prognosis", "symptom", "biopsy", "inflammation", "thrombosis", "hypertension",
    "pathogen", "triage", "remission",
    "torque", "calibration", "aerodynamics", "fuselage", "ubiquitous", "empirical", "paradigm",
    "corroborate",
    "tilmaç", "bitig", "sav", "törü", "kurultay", "kut", "bilge", "erdem", "yarlıg", "otağ",
];

const OPEN_WORLD_BENCHMARK: &[&str] = &[
    "photosynthesis", "serendipity", "müteahhit", "anayasa", "yargıtay", "kütüphane",
    "archaeology", "catamaran", "elektrik", "deprem", "özgürlük", "adalet",
    "butterfly", "earthquake", "umbrella", "lighthouse", "telescope", "parliament",
    "constitution", "democracy", "philosophy", "chemistry", "whisper", "shadow",
    "horizon", "avalanche", "chameleon", "labyrinth", "nostalgia", "symphony",
    "peninsula", "volcano", "glacier", "quarantine", "pencere", "ekmek", "uçak",
    "kalp", "gözden düşmek", "take care of", "get along with", "make up one's mind",
    "piece of cake", "once in a blue moon", "under the weather", "break a leg",
    "burokrasi", "ozgurluk", "kutuphane", "muteahhit",
];

const TYPO_BENCHMARK: &[(&str, &str)] = &[
    ("clearence", "clearance"),
    ("tahlye", "tahliye"),
    ("exection", "execution"),
    ("conotation", "connotation"),
    ("mutabkat", "mutabakat"),
    ("deploment", "deployment"),
];

const SENTENCE_BENCHMARK: &[&str] = &[
    "The court granted a stay of execution pending customs clearance",
    "İhale için banka teminat mektubu ve cari açık raporu istendi",
    "We ran out of memory during the preview deployment",
    "Port of discharge and bill of lading must match before customs clearance",
    "Arbitration jurisdiction and force majeure clauses apply under the contract",
    "Edge caching reduces inference latency and eliminates cold start bottlenecks",
];

const AC_PREFIXES: &[&str] = &[
    "ta", "ru", "cl", "so", "ko", "ca", "de", "in", "mu", "te", "ar", "em", "bi", "ku", "hy", "pr",
];

fn pct(sorted: &[f64], p: f64) -> f64 {
    let idx = ((sorted.len() as f64) * p) as usize;
    sorted[idx.min(sorted.len() - 1)]
}

fn main() {
    let open_t0 = Instant::now();
    let db = SqliteLexicon::open_default().expect("open sqlite lexicon");
    let open_ms = open_t0.elapsed().as_secs_f64() * 1000.0;
    let stats = db.stats();

    let mut morph_pass = 0;
    let mut morph_misses = Vec::new();
    for &(query, expected) in MORPHOLOGY_BENCHMARK {
        let res = search_dictionary(&db, query, None, SearchMode::Full);
        if res.total_count > 0 && res.normalized_fold == expected {
            morph_pass += 1;
        } else {
            morph_misses.push(format!("{query} (got: {}, expected: {expected})", res.normalized_fold));
        }
    }

    let mut diacritic_pass = 0;
    for &(query, expected) in DIACRITIC_BENCHMARK {
        let res = search_dictionary(&db, query, None, SearchMode::Full);
        if res.total_count > 0 && fold_turkish(&res.canonical_display_term) == fold_turkish(expected) {
            diacritic_pass += 1;
        }
    }

    let vocab_hits = MEGA_VOCAB_BENCHMARK
        .iter()
        .filter(|&&w| search_dictionary(&db, w, None, SearchMode::Full).total_count > 0)
        .count();

    let open_world_hits = OPEN_WORLD_BENCHMARK
        .iter()
        .filter(|&&w| search_dictionary(&db, w, None, SearchMode::Full).total_count > 0)
        .count();

    let typo_pass = TYPO_BENCHMARK
        .iter()
        .filter(|&&(q, expected)| {
            let res = search_dictionary(&db, q, None, SearchMode::Full);
            res.total_count > 0 || res.suggestions.iter().any(|s| fold_turkish(s) == expected)
        })
        .count();

    let sentence_pass = SENTENCE_BENCHMARK
        .iter()
        .filter(|&&s| {
            let res = search_dictionary(&db, s, None, SearchMode::Full);
            res.total_count > 0 || res.sentence_breakdown.as_ref().is_some_and(|v| v.len() >= 2)
        })
        .count();

    let catalog = get_category_catalog(&db);
    let non_empty = catalog.iter().filter(|c| c.count > 0).count();
    let daily = get_daily_pick(&db, Some("2026-12-21"));
    let related = get_related_terms(&db, "clearance", 8);
    let platform_pass = usize::from(catalog.len() == 18 && non_empty == 18)
        + usize::from(!daily.word.term.is_empty() && !daily.idiom.term.is_empty())
        + usize::from(related.len() >= 6);

    let mut search_times = Vec::with_capacity(1000);
    for i in 0..1000 {
        let q = MEGA_VOCAB_BENCHMARK[i % MEGA_VOCAB_BENCHMARK.len()];
        let t0 = Instant::now();
        let _ = search_dictionary(&db, q, None, SearchMode::Full);
        search_times.push(t0.elapsed().as_secs_f64() * 1000.0);
    }
    search_times.sort_by(|a, b| a.total_cmp(b));

    let mut ac_times = Vec::with_capacity(1000);
    for i in 0..1000 {
        let p = AC_PREFIXES[i % AC_PREFIXES.len()];
        let t0 = Instant::now();
        let _ = autocomplete_terms(&db, p, 8);
        ac_times.push(t0.elapsed().as_secs_f64() * 1000.0);
    }
    ac_times.sort_by(|a, b| a.total_cmp(b));

    println!("=== TILMAÇ RUST LEXICON BENCHMARK ===");
    println!("DB Cold Open Latency:            {open_ms:.3}ms");
    println!(
        "Corpus Pairs (Bidirectional x2): {} pairs ({} directional senses)",
        stats.pairs_count, stats.directional_senses
    );
    println!("Indexed Unique Headwords:        {}", stats.headwords_count);
    println!("Morphological Inflections:       {}", stats.inflections_count);
    println!("Compounds / Phrasal / Idioms:    {}", stats.compounds_count);
    println!("Bilingual Example Sentences:     {}", stats.examples_count);
    println!("Active Categories (Non-Empty):   {}/{}", non_empty, CATEGORIES.len());
    println!("-------------------------------------------");
    println!(
        "Morphology & Lemmatization:      {}/{} ({:.1}%)",
        morph_pass,
        MORPHOLOGY_BENCHMARK.len(),
        (morph_pass as f64) / (MORPHOLOGY_BENCHMARK.len() as f64) * 100.0
    );
    if !morph_misses.is_empty() {
        println!("  Misses: {}", morph_misses.join(", "));
    }
    println!(
        "Turkish Diacritic Tolerance:     {}/{} ({:.1}%)",
        diacritic_pass,
        DIACRITIC_BENCHMARK.len(),
        (diacritic_pass as f64) / (DIACRITIC_BENCHMARK.len() as f64) * 100.0
    );
    println!(
        "Mega Domain & Core Vocab Hit:    {}/{} ({:.1}%)",
        vocab_hits,
        MEGA_VOCAB_BENCHMARK.len(),
        (vocab_hits as f64) / (MEGA_VOCAB_BENCHMARK.len() as f64) * 100.0
    );
    println!(
        "Open-World 50-Term TR/EN Hit:    {}/{} ({:.1}%)",
        open_world_hits,
        OPEN_WORLD_BENCHMARK.len(),
        (open_world_hits as f64) / (OPEN_WORLD_BENCHMARK.len() as f64) * 100.0
    );
    println!(
        "Fuzzy Typo Recovery:             {}/{} ({:.1}%)",
        typo_pass,
        TYPO_BENCHMARK.len(),
        (typo_pass as f64) / (TYPO_BENCHMARK.len() as f64) * 100.0
    );
    println!(
        "Multi-Word Sentence Analysis:    {}/{} ({:.1}%)",
        sentence_pass,
        SENTENCE_BENCHMARK.len(),
        (sentence_pass as f64) / (SENTENCE_BENCHMARK.len() as f64) * 100.0
    );
    println!(
        "Explorer / Daily / Related QA:   {platform_pass}/3 ({:.1}%)",
        (platform_pass as f64) / 3.0 * 100.0
    );
    println!("-------------------------------------------");
    println!(
        "Search Latency (1000 ops):       p50={:.3}ms | p95={:.3}ms | p99={:.3}ms",
        pct(&search_times, 0.50),
        pct(&search_times, 0.95),
        pct(&search_times, 0.99),
    );
    println!(
        "Autocomplete Latency (1000 ops): p50={:.3}ms | p95={:.3}ms | p99={:.3}ms",
        pct(&ac_times, 0.50),
        pct(&ac_times, 0.95),
        pct(&ac_times, 0.99),
    );
}
