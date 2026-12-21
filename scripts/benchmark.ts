import {
  autocompleteTerms,
  getAllIndexedHeadwords,
  searchDictionary,
} from "../src/lib/dictionary";
import { CATEGORIES, SEED_PAIRS } from "../src/data/seed-lexicon";
import { foldTurkish } from "../src/lib/turkish";

const MORPHOLOGY_BENCHMARK: Array<{ query: string; expectedFold: string }> = [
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
  { query: "went", expectedFold: "go" },
  { query: "ran", expectedFold: "run" },
  { query: "took off", expectedFold: "take off" },
  { query: "ran out of", expectedFold: "run out of" },
  { query: "breaking down", expectedFold: "break down" },
  { query: "called off", expectedFold: "call off" },
  { query: "shipments", expectedFold: "shipment" },
  { query: "queries", expectedFold: "query" },
];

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
];

const COMMON_VOCAB_BENCHMARK = [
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
  "contract",
  "invoice",
  "account",
  "balance",
  "order",
  "policy",
  "claim",
  "settlement",
  "release",
  "margin",
  "default",
  "provision",
  "feature",
  "request",
  "thread",
  "handle",
  "branch",
  "scale",
  "turn",
  "hold",
];

const TYPO_BENCHMARK = [
  { query: "clearence", expectedFold: "clearance" },
  { query: "tahlye", expectedFold: "tahliye" },
  { query: "exection", expectedFold: "execution" },
  { query: "conotation", expectedFold: "connotation" },
  { query: "mutabkat", expectedFold: "mutabakat" },
  { query: "deploment", expectedFold: "deployment" },
];

const SENTENCE_BENCHMARK = [
  "The court granted a stay of execution pending customs clearance",
  "İhale için banka teminat mektubu ve cari açık raporu istendi",
  "We ran out of memory during the preview deployment",
];

async function runBenchmark() {
  const headwords = getAllIndexedHeadwords();
  const compoundsCount = SEED_PAIRS.filter(
    (p) => p.en.includes(" ") || p.tr.replace(/\s*\([^)]*\)/g, "").trim().includes(" ")
  ).length;
  const examplesCount = SEED_PAIRS.filter((p) => p.exEn && p.exTr).length;

  // 1. Morphology benchmark
  let morphPass = 0;
  const morphFailures: string[] = [];
  for (const tc of MORPHOLOGY_BENCHMARK) {
    const res = await searchDictionary(tc.query);
    if (res.totalCount > 0 && res.normalizedFold === tc.expectedFold) {
      morphPass++;
    } else {
      morphFailures.push(`${tc.query} (got: ${res.normalizedFold || "none"}, count=${res.totalCount})`);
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
      diacriticFailures.push(`${tc.query} -> expected ${tc.expectedTerm}`);
    }
  }

  // 3. Common high-frequency vocab coverage
  let vocabHits = 0;
  const vocabMisses: string[] = [];
  for (const word of COMMON_VOCAB_BENCHMARK) {
    const res = await searchDictionary(word);
    if (res.totalCount > 0) vocabHits++;
    else vocabMisses.push(word);
  }

  // 4. Typo recovery benchmark
  let typoPass = 0;
  for (const tc of TYPO_BENCHMARK) {
    const res = await searchDictionary(tc.query);
    const hit =
      res.totalCount > 0 ||
      res.suggestions.some((s) => foldTurkish(s) === tc.expectedFold);
    if (hit) typoPass++;
  }

  // 5. Sentence analysis benchmark
  let sentenceDetected = 0;
  for (const s of SENTENCE_BENCHMARK) {
    const res = await searchDictionary(s);
    const sentenceTerms =
      "sentenceBreakdown" in res &&
      Array.isArray((res as unknown as { sentenceBreakdown?: unknown[] }).sentenceBreakdown)
        ? ((res as unknown as { sentenceBreakdown: unknown[] }).sentenceBreakdown.length)
        : 0;
    if (res.totalCount > 0 || sentenceTerms >= 2) {
      sentenceDetected++;
    }
  }

  // 6. Latency benchmark (500 search + 500 autocomplete ops)
  const searchTimes: number[] = [];
  for (let i = 0; i < 500; i++) {
    const q = COMMON_VOCAB_BENCHMARK[i % COMMON_VOCAB_BENCHMARK.length];
    const t0 = performance.now();
    await searchDictionary(q);
    searchTimes.push(performance.now() - t0);
  }
  searchTimes.sort((a, b) => a - b);

  const acTimes: number[] = [];
  const prefixes = ["ta", "ru", "cl", "so", "ko", "ca", "de", "in", "mu", "te"];
  for (let i = 0; i < 500; i++) {
    const p = prefixes[i % prefixes.length];
    const t0 = performance.now();
    await autocompleteTerms(p, 8);
    acTimes.push(performance.now() - t0);
  }
  acTimes.sort((a, b) => a - b);

  const pct = (arr: number[], p: number) =>
    arr[Math.min(arr.length - 1, Math.floor(arr.length * p))].toFixed(3);

  console.log("=== TILMAÇ CAPABILITY BENCHMARK ===");
  console.log(`Corpus Pairs (Bidirectional x2): ${SEED_PAIRS.length} pairs (${SEED_PAIRS.length * 2} directional senses)`);
  console.log(`Indexed Unique Headwords:        ${headwords.length}`);
  console.log(`Compounds / Phrasal / Idioms:    ${compoundsCount}`);
  console.log(`Bilingual Example Sentences:     ${examplesCount}`);
  console.log(`Active Categories:               ${CATEGORIES.length}`);
  console.log(`-----------------------------------`);
  console.log(`Morphology & Lemmatization:      ${morphPass}/${MORPHOLOGY_BENCHMARK.length} (${((morphPass / MORPHOLOGY_BENCHMARK.length) * 100).toFixed(1)}%)`);
  if (morphFailures.length) console.log(`  Misses: ${morphFailures.join(", ")}`);
  console.log(`Turkish Diacritic Tolerance:     ${diacriticPass}/${DIACRITIC_BENCHMARK.length} (${((diacriticPass / DIACRITIC_BENCHMARK.length) * 100).toFixed(1)}%)`);
  if (diacriticFailures.length) console.log(`  Misses: ${diacriticFailures.join(", ")}`);
  console.log(`Core Business/Tech Vocab Hit:    ${vocabHits}/${COMMON_VOCAB_BENCHMARK.length} (${((vocabHits / COMMON_VOCAB_BENCHMARK.length) * 100).toFixed(1)}%)`);
  if (vocabMisses.length) console.log(`  Misses: ${vocabMisses.join(", ")}`);
  console.log(`Fuzzy Typo Recovery:             ${typoPass}/${TYPO_BENCHMARK.length} (${((typoPass / TYPO_BENCHMARK.length) * 100).toFixed(1)}%)`);
  console.log(`Multi-Word Sentence Analysis:    ${sentenceDetected}/${SENTENCE_BENCHMARK.length} (${((sentenceDetected / SENTENCE_BENCHMARK.length) * 100).toFixed(1)}%)`);
  console.log(`-----------------------------------`);
  console.log(`Search Latency (500 ops):        p50=${pct(searchTimes, 0.5)}ms | p95=${pct(searchTimes, 0.95)}ms | p99=${pct(searchTimes, 0.99)}ms`);
  console.log(`Autocomplete Latency (500 ops):  p50=${pct(acTimes, 0.5)}ms | p95=${pct(acTimes, 0.95)}ms | p99=${pct(acTimes, 0.99)}ms`);
}

runBenchmark().catch((e) => {
  console.error(e);
  process.exit(1);
});
