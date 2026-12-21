import {
  autocompleteTerms,
  getAllIndexedHeadwords,
  searchDictionary,
} from "../src/lib/dictionary";
import {
  CATEGORIES,
  SEED_INFLECTIONS,
  SEED_PAIRS,
} from "../src/data/seed-lexicon";
import { foldTurkish } from "../src/lib/turkish";
import {
  getCategoryCatalog,
  getDailyPick,
  getRelatedTerms,
} from "../src/lib/word-of-day";
import { getSqliteLexiconStats } from "../src/lib/sqlite-lexicon";
import {
  mapWiktionaryTagToCategory,
  parseWiktextractLine,
} from "./etl-wiktionary";

// ============================================================================
// 1. MORPHOLOGY & LEMMATIZATION BENCHMARK (40 hard EN + TR cases)
// ============================================================================
const MORPHOLOGY_BENCHMARK: Array<{ query: string; expectedFold: string }> = [
  // Turkish agglutination, consonant softening, narrowing & vowel drop
  { query: "kitaplarımızdan", expectedFold: "kitap" },
  { query: "kitabı", expectedFold: "kitap" },
  { query: "sözlüğü", expectedFold: "sozluk" },
  { query: "ortağı", expectedFold: "ortak" },
  { query: "tahliyesine", expectedFold: "tahliye" },
  { query: "tahliyesini", expectedFold: "tahliye" },
  { query: "gelebileceklerdi", expectedFold: "gelmek" },
  { query: "gidiyor", expectedFold: "gitmek" },
  { query: "gideceğim", expectedFold: "gitmek" },
  { query: "ediyor", expectedFold: "etmek" },
  { query: "bekliyor", expectedFold: "beklemek" },
  { query: "başlıyor", expectedFold: "baslamak" },
  { query: "çalışmıyor", expectedFold: "calismak" },
  { query: "uygulamalarından", expectedFold: "uygulama" },
  { query: "sözleşmenin", expectedFold: "sozlesme" },
  { query: "dilmac", expectedFold: "tilmac" },
  { query: "kurlar", expectedFold: "kur" },
  { query: "kurduğumuz", expectedFold: "kurmak" },
  { query: "yapacağız", expectedFold: "yapmak" },
  { query: "edebileceğiz", expectedFold: "etmek" },
  { query: "hukukun", expectedFold: "hukuk" },
  { query: "sürecin", expectedFold: "surec" },
  { query: "kaynağın", expectedFold: "kaynak" },
  { query: "kaybı", expectedFold: "kayip" },
  { query: "feshine", expectedFold: "fesih" },
  { query: "hükmü", expectedFold: "hukum" },
  { query: "şehri", expectedFold: "sehir" },
  { query: "aklı", expectedFold: "akil" },
  { query: "ömrü", expectedFold: "omur" },
  // English irregular verbs, phrasal verb inflections & Latin/Greek plurals
  { query: "went", expectedFold: "go" },
  { query: "ran", expectedFold: "run" },
  { query: "brought", expectedFold: "bring" },
  { query: "caught", expectedFold: "catch" },
  { query: "withdrawn", expectedFold: "withdraw" },
  { query: "took off", expectedFold: "take off" },
  { query: "ran out of", expectedFold: "run out of" },
  { query: "breaking down", expectedFold: "break down" },
  { query: "called off", expectedFold: "call off" },
  { query: "matrices", expectedFold: "matrix" },
  { query: "analyses", expectedFold: "analysis" },
  { query: "memoranda", expectedFold: "memorandum" },
  { query: "phenomena", expectedFold: "phenomenon" },
  { query: "indices", expectedFold: "index" },
  { query: "diagnoses", expectedFold: "diagnosis" },
  { query: "hypotheses", expectedFold: "hypothesis" },
  { query: "shipments", expectedFold: "shipment" },
  { query: "queries", expectedFold: "query" },
];

// ============================================================================
// 2. TURKISH DIACRITIC TOLERANCE BENCHMARK (20 ASCII-folded queries)
// ============================================================================
const DIACRITIC_BENCHMARK: Array<{ query: string; expectedTerm: string }> = [
  { query: "cagrisim", expectedTerm: "çağrışım" },
  { query: "tilmac", expectedTerm: "tilmaç" },
  { query: "acik", expectedTerm: "açık" },
  { query: "sozlesme", expectedTerm: "sözleşme" },
  { query: "cozum", expectedTerm: "çözüm" },
  { query: "musteri", expectedTerm: "müşteri" },
  { query: "guvenlik", expectedTerm: "güvenlik" },
  { query: "guncelleme", expectedTerm: "güncelleme" },
  { query: "odeme", expectedTerm: "ödeme" },
  { query: "uretim", expectedTerm: "üretim" },
  { query: "baglanti", expectedTerm: "bağlantı" },
  { query: "kosul", expectedTerm: "koşul" },
  { query: "islem", expectedTerm: "işlem" },
  { query: "deger", expectedTerm: "değer" },
  { query: "sozluk", expectedTerm: "sözlük" },
  { query: "toru", expectedTerm: "törü" },
  { query: "yarlig", expectedTerm: "yarlıg" },
  { query: "otag", expectedTerm: "otağ" },
  { query: "celiski", expectedTerm: "çelişki" },
  { query: "oruntu", expectedTerm: "örüntü" },
];

// ============================================================================
// 3. CORE & MULTI-DOMAIN VOCABULARY BENCHMARK (112 terms across all sectors)
// ============================================================================
const MEGA_VOCAB_BENCHMARK = [
  // Core TR & EN (24)
  "sözleşme",
  "fatura",
  "müşteri",
  "yazılım",
  "güvenlik",
  "ödeme",
  "çözüm",
  "üretim",
  "toplantı",
  "karar",
  "başvuru",
  "süreç",
  "hesap",
  "bağlantı",
  "uygulama",
  "veri",
  "hata",
  "onay",
  "teklif",
  "talep",
  "run",
  "set",
  "kur",
  "açık",

  // Law / Arbitration / Corporate (16)
  "contract",
  "arbitration",
  "jurisdiction",
  "indemnity",
  "force majeure",
  "fiduciary",
  "plaintiff",
  "defendant",
  "subpoena",
  "injunction",
  "escrow",
  "insolvency",
  "precedent",
  "verdict",
  "tahliye",
  "icra takibi",

  // Finance / Banking / Trade (16)
  "invoice",
  "amortization",
  "depreciation",
  "accrual",
  "liquidity",
  "leverage",
  "derivative",
  "dividend",
  "valuation",
  "burn rate",
  "EBITDA",
  "working capital",
  "letter of credit",
  "collateral",
  "mutabakat",
  "teminat",

  // SaaS / AI / Cloud / Security (16)
  "embedding",
  "inference",
  "hallucination",
  "tokenizer",
  "webhook",
  "middleware",
  "idempotency",
  "sharding",
  "deadlock",
  "encryption",
  "observability",
  "cold start",
  "hydration",
  "deployment",
  "latency",
  "concurrency",

  // Maritime / Logistics / Customs (12)
  "charterparty",
  "laytime",
  "stevedore",
  "berth",
  "ballast",
  "bill of lading",
  "demurrage",
  "clearance",
  "waybill",
  "transshipment",
  "cabotage",
  "konşimento",

  // Medical / Clinical (10)
  "diagnosis",
  "prognosis",
  "symptom",
  "biopsy",
  "inflammation",
  "thrombosis",
  "hypertension",
  "pathogen",
  "triage",
  "remission",

  // Engineering / Aviation / Academic (8)
  "torque",
  "calibration",
  "aerodynamics",
  "fuselage",
  "ubiquitous",
  "empirical",
  "paradigm",
  "corroborate",

  // Old Turkic & Öztürkçe Cultural Heritage (10)
  "tilmaç",
  "bitig",
  "sav",
  "törü",
  "kurultay",
  "kut",
  "bilge",
  "erdem",
  "yarlıg",
  "otağ",
];

// ============================================================================
// 4. TYPO RECOVERY BENCHMARK (6 queries)
// ============================================================================
const TYPO_BENCHMARK = [
  { query: "clearence", expectedFold: "clearance" },
  { query: "tahlye", expectedFold: "tahliye" },
  { query: "exection", expectedFold: "execution" },
  { query: "conotation", expectedFold: "connotation" },
  { query: "mutabkat", expectedFold: "mutabakat" },
  { query: "deploment", expectedFold: "deployment" },
];

// ============================================================================
// 5. MULTI-WORD SENTENCE ANALYSIS BENCHMARK (6 realistic domain sentences)
// ============================================================================
const SENTENCE_BENCHMARK = [
  "The court granted a stay of execution pending customs clearance",
  "İhale için banka teminat mektubu ve cari açık raporu istendi",
  "We ran out of memory during the preview deployment",
  "Port of discharge and bill of lading must match before customs clearance",
  "Arbitration jurisdiction and force majeure clauses apply under the contract",
  "Edge caching reduces inference latency and eliminates cold start bottlenecks",
];

// ============================================================================
// 6. WIKTIONARY ETL VERIFICATION CASES
// ============================================================================
const ETL_TAG_TESTS: Array<{ tags: string[]; expectedCat: string }> = [
  { tags: ["law", "contract-law"], expectedCat: "law" },
  { tags: ["medicine", "clinical"], expectedCat: "med" },
  { tags: ["computing", "databases"], expectedCat: "comp" },
  { tags: ["nautical", "maritime"], expectedCat: "maritime" },
  { tags: ["finance", "accounting"], expectedCat: "trade" },
  { tags: ["aviation"], expectedCat: "aviation" },
  { tags: ["military"], expectedCat: "military" },
  { tags: ["idiomatic"], expectedCat: "idiom" },
  { tags: ["slang"], expectedCat: "slang" },
  { tags: ["linguistics"], expectedCat: "academic" },
  { tags: ["engineering"], expectedCat: "eng" },
  { tags: ["logistics", "customs"], expectedCat: "logistics" },
];

const SAMPLE_WIKTEXTRACT_EN_LINE = JSON.stringify({
  word: "indemnity",
  lang: "English",
  lang_code: "en",
  pos: "noun",
  sounds: [{ ipa: "/ɪnˈdem.nɪ.ti/", tags: ["Received-Pronunciation"] }],
  forms: [{ form: "indemnities", tags: ["plural"] }],
  senses: [
    {
      topics: ["law", "insurance"],
      glosses: ["Security or protection against a financial loss or legal liability."],
      examples: [
        {
          text: "The contract includes a broad indemnity clause.",
          translation: "Sözleşme geniş kapsamlı bir tazminat maddesi içerir.",
        },
      ],
      translations: [
        { lang: "Turkish", code: "tr", word: "tazminat" },
        { lang: "Turkish", code: "tr", word: "zarar tazmini" },
      ],
    },
  ],
});

const SAMPLE_WIKTEXTRACT_TR_LINE = JSON.stringify({
  word: "konşimento",
  lang: "Turkish",
  lang_code: "tr",
  pos: "noun",
  senses: [
    {
      topics: ["nautical", "logistics"],
      glosses: ["bill of lading"],
    },
  ],
});

const OPEN_WORLD_BENCHMARK = [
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

async function runBenchmark() {
  const sqStats = getSqliteLexiconStats();
  const headwords = getAllIndexedHeadwords();
  const compoundsCount =
    sqStats?.compoundsCount ??
    SEED_PAIRS.filter(
      (p) =>
        p.en.includes(" ") ||
        p.tr.replace(/\s*\([^)]*\)/g, "").trim().includes(" ")
    ).length;
  const examplesCount =
    sqStats?.examplesCount ?? SEED_PAIRS.filter((p) => p.exEn && p.exTr).length;

  // 1. Morphology benchmark
  let morphPass = 0;
  const morphFailures: string[] = [];
  for (const tc of MORPHOLOGY_BENCHMARK) {
    const res = await searchDictionary(tc.query);
    if (res.totalCount > 0 && res.normalizedFold === tc.expectedFold) {
      morphPass++;
    } else {
      morphFailures.push(
        `${tc.query} (got: ${res.normalizedFold || "none"}, expected: ${tc.expectedFold}, count=${res.totalCount})`
      );
    }
  }

  // 2. Diacritic benchmark
  let diacriticPass = 0;
  const diacriticFailures: string[] = [];
  for (const tc of DIACRITIC_BENCHMARK) {
    const res = await searchDictionary(tc.query);
    if (
      res.totalCount > 0 &&
      foldTurkish(res.canonicalDisplayTerm) === foldTurkish(tc.expectedTerm)
    ) {
      diacriticPass++;
    } else {
      diacriticFailures.push(
        `${tc.query} -> got ${res.canonicalDisplayTerm || "none"}, expected ${tc.expectedTerm}`
      );
    }
  }

  // 3. Mega core & domain vocabulary coverage (112 terms)
  let vocabHits = 0;
  const vocabMisses: string[] = [];
  for (const word of MEGA_VOCAB_BENCHMARK) {
    const res = await searchDictionary(word);
    if (res.totalCount > 0) vocabHits++;
    else vocabMisses.push(word);
  }

  // 3b. Open-world general dictionary benchmark (50 non-curated TR/EN words, idioms & phrasals)
  let openWorldHits = 0;
  const openWorldMisses: string[] = [];
  for (const word of OPEN_WORLD_BENCHMARK) {
    const res = await searchDictionary(word);
    if (res.totalCount > 0) openWorldHits++;
    else openWorldMisses.push(word);
  }

  // 4. Typo recovery benchmark
  let typoPass = 0;
  const typoMisses: string[] = [];
  for (const tc of TYPO_BENCHMARK) {
    const res = await searchDictionary(tc.query);
    const hit =
      res.totalCount > 0 ||
      res.suggestions.some((s) => foldTurkish(s) === tc.expectedFold);
    if (hit) typoPass++;
    else typoMisses.push(tc.query);
  }

  // 5. Multi-word sentence analysis benchmark
  let sentenceDetected = 0;
  const sentenceMisses: string[] = [];
  for (const s of SENTENCE_BENCHMARK) {
    const res = await searchDictionary(s);
    const sentenceTerms = Array.isArray(res.sentenceBreakdown)
      ? res.sentenceBreakdown.length
      : 0;
    if (res.totalCount > 0 || sentenceTerms >= 2) {
      sentenceDetected++;
    } else {
      sentenceMisses.push(`${s} (terms=${sentenceTerms})`);
    }
  }

  // 6. Wiktionary ETL unit verification
  let etlTagPass = 0;
  const etlTagFailures: string[] = [];
  for (const tc of ETL_TAG_TESTS) {
    const actual = mapWiktionaryTagToCategory(tc.tags);
    if (actual === tc.expectedCat) {
      etlTagPass++;
    } else {
      etlTagFailures.push(
        `[${tc.tags.join(",")}] -> got "${actual}", expected "${tc.expectedCat}"`
      );
    }
  }

  const parsedEn = parseWiktextractLine(SAMPLE_WIKTEXTRACT_EN_LINE);
  const parsedTr = parseWiktextractLine(SAMPLE_WIKTEXTRACT_TR_LINE);
  const etlParseEnOk =
    parsedEn.length >= 2 &&
    parsedEn[0].cat === "law" &&
    parsedEn[0].en === "indemnity" &&
    Boolean(parsedEn[0].enIpa) &&
    parsedEn[0].inflections.length >= 1 &&
    parsedEn[0].examples.length >= 1;
  const etlParseTrOk =
    parsedTr.length >= 1 &&
    parsedTr[0].cat === "maritime" &&
    foldTurkish(parsedTr[0].tr) === "konsimento";
  const etlParsePass = (etlParseEnOk ? 1 : 0) + (etlParseTrOk ? 1 : 0);

  // 7. Explorer & Daily Pick platform verification
  const catalog = getCategoryCatalog();
  const nonEmptyCategories = catalog.filter((c) => c.count > 0).length;
  const dailyPick = getDailyPick("2026-12-21");
  const related = getRelatedTerms("clearance", 8);
  const platformChecks = [
    catalog.length === 18 && nonEmptyCategories === 18,
    Boolean(dailyPick.word.term && dailyPick.idiom.term),
    related.length >= 6,
  ];
  const platformPass = platformChecks.filter(Boolean).length;

  // 8. Latency benchmark (1,000 search + 1,000 autocomplete ops)
  const searchTimes: number[] = [];
  for (let i = 0; i < 1000; i++) {
    const q = MEGA_VOCAB_BENCHMARK[i % MEGA_VOCAB_BENCHMARK.length];
    const t0 = performance.now();
    await searchDictionary(q);
    searchTimes.push(performance.now() - t0);
  }
  searchTimes.sort((a, b) => a - b);

  const acTimes: number[] = [];
  const prefixes = [
    "ta",
    "ru",
    "cl",
    "so",
    "ko",
    "ca",
    "de",
    "in",
    "mu",
    "te",
    "ar",
    "em",
    "bi",
    "ku",
    "hy",
    "pr",
  ];
  for (let i = 0; i < 1000; i++) {
    const p = prefixes[i % prefixes.length];
    const t0 = performance.now();
    await autocompleteTerms(p, 8);
    acTimes.push(performance.now() - t0);
  }
  acTimes.sort((a, b) => a - b);

  const pct = (arr: number[], p: number) =>
    arr[Math.min(arr.length - 1, Math.floor(arr.length * p))].toFixed(3);

  const totalPairs = sqStats?.pairsCount ?? SEED_PAIRS.length;
  const totalSenses = sqStats?.directionalSenses ?? SEED_PAIRS.length * 2;
  const totalHeadwords = sqStats?.headwordsCount ?? headwords.length;
  const totalInflections = sqStats?.inflectionsCount ?? SEED_INFLECTIONS.length;

  console.log("=== TILMAÇ v4 OPEN-SOURCE LEXICON BENCHMARK ===");
  console.log(
    `Corpus Pairs (Bidirectional x2): ${totalPairs.toLocaleString()} pairs (${totalSenses.toLocaleString()} directional senses)`
  );
  console.log(`Indexed Unique Headwords:        ${totalHeadwords.toLocaleString()}`);
  console.log(`Morphological Inflections:       ${totalInflections.toLocaleString()}`);
  console.log(`Compounds / Phrasal / Idioms:    ${compoundsCount.toLocaleString()}`);
  console.log(`Bilingual Example Sentences:     ${examplesCount.toLocaleString()}`);
  console.log(
    `Active Categories (Non-Empty):   ${nonEmptyCategories}/${CATEGORIES.length}`
  );
  console.log(`-------------------------------------------`);
  console.log(
    `Morphology & Lemmatization:      ${morphPass}/${MORPHOLOGY_BENCHMARK.length} (${((morphPass / MORPHOLOGY_BENCHMARK.length) * 100).toFixed(1)}%)`
  );
  if (morphFailures.length) console.log(`  Misses: ${morphFailures.join(", ")}`);
  console.log(
    `Turkish Diacritic Tolerance:     ${diacriticPass}/${DIACRITIC_BENCHMARK.length} (${((diacriticPass / DIACRITIC_BENCHMARK.length) * 100).toFixed(1)}%)`
  );
  if (diacriticFailures.length)
    console.log(`  Misses: ${diacriticFailures.join(", ")}`);
  console.log(
    `Mega Domain & Core Vocab Hit:    ${vocabHits}/${MEGA_VOCAB_BENCHMARK.length} (${((vocabHits / MEGA_VOCAB_BENCHMARK.length) * 100).toFixed(1)}%)`
  );
  if (vocabMisses.length) console.log(`  Misses: ${vocabMisses.join(", ")}`);
  console.log(
    `Open-World 50-Term TR/EN Hit:    ${openWorldHits}/${OPEN_WORLD_BENCHMARK.length} (${((openWorldHits / OPEN_WORLD_BENCHMARK.length) * 100).toFixed(1)}%)`
  );
  if (openWorldMisses.length)
    console.log(`  Misses: ${openWorldMisses.join(", ")}`);
  console.log(
    `Fuzzy Typo Recovery:             ${typoPass}/${TYPO_BENCHMARK.length} (${((typoPass / TYPO_BENCHMARK.length) * 100).toFixed(1)}%)`
  );
  if (typoMisses.length) console.log(`  Misses: ${typoMisses.join(", ")}`);
  console.log(
    `Multi-Word Sentence Analysis:    ${sentenceDetected}/${SENTENCE_BENCHMARK.length} (${((sentenceDetected / SENTENCE_BENCHMARK.length) * 100).toFixed(1)}%)`
  );
  if (sentenceMisses.length)
    console.log(`  Misses: ${sentenceMisses.join(", ")}`);
  console.log(
    `Wiktionary ETL Tag Mapping:      ${etlTagPass}/${ETL_TAG_TESTS.length} (${((etlTagPass / ETL_TAG_TESTS.length) * 100).toFixed(1)}%)`
  );
  if (etlTagFailures.length)
    console.log(`  Misses: ${etlTagFailures.join(", ")}`);
  console.log(
    `Wiktionary ETL JSONL Parser:     ${etlParsePass}/2 (${((etlParsePass / 2) * 100).toFixed(1)}%)`
  );
  console.log(
    `Explorer / Daily / Related QA:   ${platformPass}/${platformChecks.length} (${((platformPass / platformChecks.length) * 100).toFixed(1)}%)`
  );
  console.log(`-------------------------------------------`);
  console.log(
    `Search Latency (1000 ops):       p50=${pct(searchTimes, 0.5)}ms | p95=${pct(searchTimes, 0.95)}ms | p99=${pct(searchTimes, 0.99)}ms`
  );
  console.log(
    `Autocomplete Latency (1000 ops): p50=${pct(acTimes, 0.5)}ms | p95=${pct(acTimes, 0.95)}ms | p99=${pct(acTimes, 0.99)}ms`
  );

  const allPassed =
    morphPass === MORPHOLOGY_BENCHMARK.length &&
    diacriticPass === DIACRITIC_BENCHMARK.length &&
    vocabHits === MEGA_VOCAB_BENCHMARK.length &&
    openWorldHits === OPEN_WORLD_BENCHMARK.length &&
    typoPass === TYPO_BENCHMARK.length &&
    sentenceDetected === SENTENCE_BENCHMARK.length &&
    etlTagPass === ETL_TAG_TESTS.length &&
    etlParsePass === 2 &&
    platformPass === platformChecks.length;

  if (!allPassed) {
    console.error("\n[BENCHMARK FAILED] One or more v4 checks did not reach 100%.");
    process.exit(1);
  }
}

runBenchmark().catch((e) => {
  console.error(e);
  process.exit(1);
});
