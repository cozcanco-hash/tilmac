import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { Readable } from "node:stream";
import { pathToFileURL } from "node:url";
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { sql as dsql } from "drizzle-orm";
import * as schema from "../src/db/schema";
import {
  CATEGORIES,
  type LanguageCode,
  type PosCode,
} from "../src/data/seed-lexicon";
import { foldTurkish } from "../src/lib/turkish";

// ============================================================================
// PUBLIC TYPES & INTERFACES
// ============================================================================

export interface ExtractedInflection {
  form: string;
  folded: string;
  lang: LanguageCode;
  note: string;
}

export interface ExtractedExample {
  en: string;
  tr: string;
  source: "wiktionary" | "tatoeba";
}

export interface ExtractedLexicalRecord {
  en: string;
  enPos: PosCode;
  enIpa?: string;
  tr: string;
  trPos: PosCode;
  cat: string;
  rank: number;
  popularity: number;
  usageNote?: string;
  inflections: ExtractedInflection[];
  examples: ExtractedExample[];
  sourceLang: LanguageCode;
}

export interface TatoebaSentencePair {
  en: string;
  tr: string;
  enId?: number;
  trId?: number;
}

export interface WiktionaryEtlOptions {
  inputPath?: string;
  tatoebaPath?: string;
  limit?: number;
  dryRun?: boolean;
  neonBudgetMb?: number;
  batchSize?: number;
}

export interface NeonStorageEstimate {
  budgetMb: number;
  safeWorkingBudgetMb: number;
  batchEstimatedBytes: number;
  batchEstimatedMb: number;
  avgBytesPerPairWithIndexes: number;
  maxSafePairsInBudget: number;
  projectedMbAt100kPairs: number;
  projectedMbAt250kPairs: number;
  withinBudget: boolean;
}

export interface WiktionaryEtlReport {
  mode: "dry-run" | "neon-upsert";
  source: string;
  tatoebaSource: string | null;
  linesRead: number;
  invalidLinesSkipped: number;
  recordsExtracted: number;
  uniquePairs: number;
  uniqueTerms: number;
  uniqueInflections: number;
  examplesAttached: number;
  categoryBreakdown: Record<string, number>;
  storageEstimate: NeonStorageEstimate;
  upsertedTerms: number;
  upsertedTranslations: number;
  upsertedForms: number;
  upsertedExamples: number;
  durationMs: number;
  sampleRecords: ExtractedLexicalRecord[];
}

// ============================================================================
// RAW WIKTEXTRACT / KAIKKI.ORG JSONL SHAPE
// ============================================================================

interface RawWiktextractSound {
  ipa?: string;
  tags?: string[];
}

interface RawWiktextractForm {
  form?: string;
  tags?: string[];
}

interface RawWiktextractExample {
  text?: string;
  english?: string;
  translation?: string;
}

interface RawWiktextractTranslation {
  lang?: string;
  code?: string;
  lang_code?: string;
  word?: string;
  sense?: string;
  tags?: string[];
  topics?: string[];
  note?: string;
}

interface RawWiktextractSense {
  glosses?: string[];
  raw_glosses?: string[];
  tags?: string[];
  topics?: string[];
  examples?: RawWiktextractExample[];
  translations?: RawWiktextractTranslation[];
}

interface RawWiktextractEntry {
  word?: string;
  lang?: string;
  lang_code?: string;
  pos?: string;
  tags?: string[];
  topics?: string[];
  sounds?: RawWiktextractSound[];
  forms?: RawWiktextractForm[];
  senses?: RawWiktextractSense[];
  translations?: RawWiktextractTranslation[];
}

// ============================================================================
// 18-CATEGORY TAG MAPPING ENGINE
// ============================================================================

const VALID_CATEGORY_SLUGS = new Set(CATEGORIES.map((c) => c.slug));

// Tier 1: Domain-specific Wiktionary tags/topics (highest precedence)
const DOMAIN_TAG_MAP: Record<string, string> = {
  // Law
  law: "law",
  legal: "law",
  jurisprudence: "law",
  court: "law",
  courts: "law",
  crime: "law",
  criminal: "law",
  "criminal-law": "law",
  "contract-law": "law",
  "property-law": "law",
  "international-law": "law",
  tort: "law",
  litigation: "law",
  arbitration: "law",
  statutory: "law",
  copyright: "law",
  patent: "law",

  // Medical / Health
  med: "med",
  medicine: "med",
  medical: "med",
  anatomy: "med",
  pathology: "med",
  pharmacology: "med",
  pharmacy: "med",
  surgery: "med",
  clinical: "med",
  cardiology: "med",
  neurology: "med",
  oncology: "med",
  psychiatry: "med",
  immunology: "med",
  epidemiology: "med",
  dentistry: "med",
  physiology: "med",
  health: "med",
  healthcare: "med",
  disease: "med",
  diseases: "med",
  biochemistry: "med",
  genetics: "med",
  virology: "med",
  pediatrics: "med",
  dermatology: "med",
  ophthalmology: "med",

  // Computing & IT
  comp: "comp",
  computing: "comp",
  computer: "comp",
  computers: "comp",
  "computer-science": "comp",
  software: "comp",
  programming: "comp",
  internet: "comp",
  networking: "comp",
  databases: "comp",
  database: "comp",
  cybersecurity: "comp",
  cryptography: "comp",
  "artificial-intelligence": "comp",
  "machine-learning": "comp",
  "information-technology": "comp",
  it: "comp",
  web: "comp",
  hardware: "comp",
  "operating-systems": "comp",
  devops: "comp",
  cloud: "comp",

  // Maritime
  maritime: "maritime",
  nautical: "maritime",
  shipping: "maritime",
  sailing: "maritime",
  naval: "maritime",
  seafaring: "maritime",
  navigation: "maritime",
  shipbuilding: "maritime",
  ships: "maritime",
  boating: "maritime",

  // Logistics & Customs
  logistics: "logistics",
  customs: "logistics",
  "supply-chain": "logistics",
  freight: "logistics",
  cargo: "logistics",
  transport: "logistics",
  transportation: "logistics",
  warehousing: "logistics",
  rail: "logistics",
  postal: "logistics",
  courier: "logistics",

  // Aviation
  aviation: "aviation",
  aeronautics: "aviation",
  aerospace: "aviation",
  flight: "aviation",
  aircraft: "aviation",
  avionics: "aviation",
  "air-transport": "aviation",

  // Trade, Finance & Economics
  trade: "trade",
  finance: "trade",
  financial: "trade",
  economics: "trade",
  economy: "trade",
  accounting: "trade",
  banking: "trade",
  business: "trade",
  commerce: "trade",
  commercial: "trade",
  taxation: "trade",
  tax: "trade",
  insurance: "trade",
  marketing: "trade",
  investing: "trade",
  "stock-market": "trade",
  corporate: "trade",
  "real-estate": "trade",
  fintech: "trade",
  management: "trade",

  // Engineering & Technical
  eng: "eng",
  engineering: "eng",
  mechanical: "eng",
  "mechanical-engineering": "eng",
  electrical: "eng",
  "electrical-engineering": "eng",
  electronics: "eng",
  "civil-engineering": "eng",
  architecture: "eng",
  manufacturing: "eng",
  metallurgy: "eng",
  robotics: "eng",
  energy: "eng",
  thermodynamics: "eng",
  optics: "eng",
  automotive: "eng",
  construction: "eng",
  mining: "eng",
  telecommunications: "eng",
  industrial: "eng",
  hydraulics: "eng",

  // Military
  military: "military",
  warfare: "military",
  weaponry: "military",
  weapons: "military",
  army: "military",
  defense: "military",
  defence: "military",
  tactics: "military",
  strategy: "military",
  fortification: "military",
  artillery: "military",
  espionage: "military",
  firearms: "military",

  // Politics & Diplomacy
  politics: "politics",
  political: "politics",
  diplomacy: "politics",
  diplomatic: "politics",
  government: "politics",
  "international-relations": "politics",
  elections: "politics",
  parliament: "politics",
  statecraft: "politics",
  geopolitics: "politics",
  "public-administration": "politics",
  ideology: "politics",

  // Media, Design & Arts
  media: "media",
  journalism: "media",
  broadcasting: "media",
  television: "media",
  tv: "media",
  film: "media",
  cinema: "media",
  photography: "media",
  publishing: "media",
  printing: "media",
  typography: "media",
  design: "media",
  "graphic-design": "media",
  art: "media",
  arts: "media",
  music: "media",
  theater: "media",
  theatre: "media",
  advertising: "media",
  radio: "media",
  press: "media",
  animation: "media",

  // Academic & Sciences
  academic: "academic",
  linguistics: "academic",
  grammar: "academic",
  semantics: "academic",
  syntax: "academic",
  morphology: "academic",
  phonology: "academic",
  phonetics: "academic",
  etymology: "academic",
  pragmatics: "academic",
  lexicography: "academic",
  philology: "academic",
  mathematics: "academic",
  math: "academic",
  geometry: "academic",
  algebra: "academic",
  calculus: "academic",
  statistics: "academic",
  probability: "academic",
  physics: "academic",
  chemistry: "academic",
  biology: "academic",
  botany: "academic",
  zoology: "academic",
  ecology: "academic",
  astronomy: "academic",
  geology: "academic",
  philosophy: "academic",
  logic: "academic",
  epistemology: "academic",
  ontology: "academic",
  rhetoric: "academic",
  sociology: "academic",
  anthropology: "academic",
  archaeology: "academic",
  history: "academic",
  psychology: "academic",
  education: "academic",
  science: "academic",
  scientific: "academic",
  literature: "academic",
  "old-turkic": "academic",
};

// Tier 2: Lexical expression / register tags
const REGISTER_TAG_MAP: Record<string, string> = {
  phrasal: "phrasal",
  "phrasal-verb": "phrasal",
  "multiword-construction": "phrasal",
  idiom: "idiom",
  idiomatic: "idiom",
  proverb: "idiom",
  proverbial: "idiom",
  figurative: "idiom",
  metaphorical: "idiom",
  "fixed-expression": "idiom",
  "set-phrase": "idiom",
  slang: "slang",
  vulgar: "slang",
  argot: "slang",
  cant: "slang",
  "internet-slang": "slang",
  street: "slang",
  humorous: "slang",
  daily: "daily",
  colloquial: "daily",
  informal: "daily",
  spoken: "daily",
  conversational: "daily",
  everyday: "daily",
  casual: "daily",
  familiar: "daily",
};

// Tier 3: Weak academic/literary or generic fallbacks
const WEAK_TAG_MAP: Record<string, string> = {
  formal: "academic",
  literary: "academic",
  archaic: "academic",
  historical: "academic",
  dated: "academic",
  common: "common",
  basic: "common",
  core: "common",
  frequent: "common",
  general: "general",
};

function normalizeTagToken(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[_\s]+/g, "-")
    .replace(/[^a-z0-9-]/g, "");
}

/**
 * Maps Wiktionary/Wiktextract tags and topic labels to one of Tilmaç's
 * 18 canonical category slugs (`CATEGORIES`).
 */
export function mapWiktionaryTagToCategory(tags: string[]): string {
  if (!Array.isArray(tags) || tags.length === 0) {
    return "general";
  }

  const normalized: string[] = [];
  for (const raw of tags) {
    if (typeof raw !== "string" || !raw.trim()) continue;
    const norm = normalizeTagToken(raw);
    if (norm) normalized.push(norm);
  }
  if (normalized.length === 0) return "general";

  // Pass 1: Exact domain tag match (e.g., "medicine", "computing", "law", "nautical", "finance")
  for (const norm of normalized) {
    if (DOMAIN_TAG_MAP[norm]) {
      return DOMAIN_TAG_MAP[norm];
    }
  }

  // Pass 2: Exact register / expression tag match (e.g., "slang", "internet-slang", "idiomatic", "phrasal-verb")
  for (const norm of normalized) {
    if (REGISTER_TAG_MAP[norm]) {
      return REGISTER_TAG_MAP[norm];
    }
  }

  // Pass 3: Composite hyphenated sub-token match (e.g., "american-slang", "maritime-commerce")
  let subRegisterMatch: string | null = null;
  for (const norm of normalized) {
    if (!norm.includes("-")) continue;
    for (const part of norm.split("-").filter(Boolean)) {
      if (DOMAIN_TAG_MAP[part]) return DOMAIN_TAG_MAP[part];
      if (!subRegisterMatch && REGISTER_TAG_MAP[part]) {
        subRegisterMatch = REGISTER_TAG_MAP[part];
      }
    }
  }
  if (subRegisterMatch) {
    return VALID_CATEGORY_SLUGS.has(subRegisterMatch)
      ? subRegisterMatch
      : "general";
  }

  // Pass 4: Weak literary/formal/generic fallbacks
  for (const norm of normalized) {
    if (WEAK_TAG_MAP[norm]) {
      return WEAK_TAG_MAP[norm];
    }
  }

  return "general";
}

// ============================================================================
// POS, IPA, INFLECTION & SENSE MATCHING HELPERS
// ============================================================================

export function mapWiktionaryPosToCode(
  pos: string | undefined,
  word?: string,
  tags?: string[]
): PosCode {
  const normalizedTags = (tags ?? []).map(normalizeTagToken);
  if (
    normalizedTags.includes("phrasal") ||
    normalizedTags.includes("phrasal-verb")
  ) {
    return 5;
  }
  if (
    normalizedTags.includes("idiomatic") ||
    normalizedTags.includes("idiom") ||
    normalizedTags.includes("proverb")
  ) {
    return 6;
  }

  const p = (pos ?? "").trim().toLowerCase();
  switch (p) {
    case "noun":
    case "name":
    case "propn":
    case "pron":
      return 1;
    case "verb":
      if (word && word.trim().includes(" ")) return 5;
      return 2;
    case "adj":
    case "adjective":
    case "det":
    case "num":
      return 3;
    case "adv":
    case "adverb":
      return 4;
    case "phrasal_verb":
    case "phrasal verb":
    case "phr. v.":
      return 5;
    case "idiom":
    case "proverb":
      return 6;
    case "phrase":
    case "expr":
    case "expression":
    case "prep_phrase":
    case "prep":
    case "conj":
    case "particle":
      return 7;
    case "intj":
    case "interj":
    case "interjection":
      return 8;
    default:
      return 1;
  }
}

function pickBestIpa(sounds?: RawWiktextractSound[]): string | undefined {
  if (!Array.isArray(sounds)) return undefined;
  const candidates = sounds.filter(
    (s): s is RawWiktextractSound & { ipa: string } =>
      typeof s?.ipa === "string" && s.ipa.trim().length >= 2
  );
  if (candidates.length === 0) return undefined;

  const preferred =
    candidates.find((s) =>
      (s.tags ?? []).some((t) =>
        /received-pronunciation|uk|general-american|us/i.test(t)
      )
    ) ?? candidates[0];

  const clean = preferred.ipa.trim();
  return clean.length <= 96 ? clean : clean.slice(0, 96);
}

const IGNORED_FORM_TAGS = new Set([
  "table-tags",
  "inflection-template",
  "canonical",
  "class",
  "romanization",
  "error-unknown-tag",
  "multiword-construction",
]);

function extractInflections(
  forms: RawWiktextractForm[] | undefined,
  lemma: string,
  lang: LanguageCode
): ExtractedInflection[] {
  if (!Array.isArray(forms) || forms.length === 0) return [];
  const lemmaFold = foldTurkish(lemma);
  const seen = new Set<string>();
  const out: ExtractedInflection[] = [];

  for (const item of forms) {
    if (!item || typeof item.form !== "string") continue;
    const form = item.form.trim();
    if (!form || form.length < 2 || form.length > 160) continue;

    const tags = (item.tags ?? []).filter((t) => typeof t === "string");
    if (tags.some((t) => IGNORED_FORM_TAGS.has(normalizeTagToken(t)))) {
      continue;
    }

    const folded = foldTurkish(form);
    if (!folded || folded === lemmaFold || seen.has(folded)) continue;
    seen.add(folded);

    const note = (tags.length > 0 ? tags.slice(0, 3).join(", ") : "inflected")
      .trim()
      .slice(0, 80);

    out.push({ form, folded, lang, note });
    if (out.length >= 12) break; // Compact Neon storage cap per headword
  }

  return out;
}

function sanitizeTerm(raw: string | undefined): string | null {
  if (!raw || typeof raw !== "string") return null;
  const cleaned = raw
    .replace(/\s+/g, " ")
    .replace(/^[\s,;:.]+|[\s,;:.]+$/g, "")
    .trim();
  if (cleaned.length < 1 || cleaned.length > 160) return null;
  return cleaned;
}

function extractHintsFromSenseText(senseText: string | undefined): string[] {
  if (!senseText) return [];
  const tokens = senseText
    .toLowerCase()
    .split(/[^a-z-]+/)
    .filter((t) => t.length >= 3);
  const matched: string[] = [];
  for (const tok of tokens) {
    if (DOMAIN_TAG_MAP[tok] || REGISTER_TAG_MAP[tok]) {
      matched.push(tok);
    }
  }
  return matched;
}

function findMatchingSense(
  senseText: string | undefined,
  senses: RawWiktextractSense[]
): RawWiktextractSense | undefined {
  if (!senseText || senses.length === 0) return undefined;
  const queryWords = new Set(
    senseText
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3)
  );
  if (queryWords.size === 0) return undefined;

  let bestSense: RawWiktextractSense | undefined;
  let bestScore = 0;

  for (const sense of senses) {
    const gloss = [
      ...(sense.glosses ?? []),
      ...(sense.raw_glosses ?? []),
      ...(sense.topics ?? []),
      ...(sense.tags ?? []),
    ]
      .join(" ")
      .toLowerCase();
    if (!gloss) continue;

    let score = 0;
    for (const w of queryWords) {
      if (gloss.includes(w)) score++;
    }
    if (score > bestScore) {
      bestScore = score;
      bestSense = sense;
    }
  }

  return bestScore > 0 ? bestSense : undefined;
}

function extractExamplesFromSense(
  sense: RawWiktextractSense | undefined,
  sourceLang: LanguageCode
): ExtractedExample[] {
  if (!sense?.examples || !Array.isArray(sense.examples)) return [];
  const out: ExtractedExample[] = [];

  for (const ex of sense.examples) {
    if (!ex || typeof ex.text !== "string") continue;
    const text = ex.text.trim();
    const translated = (ex.translation ?? ex.english ?? "").trim();
    if (!text || !translated) continue;
    if (text.length > 260 || translated.length > 260) continue;

    if (sourceLang === "en") {
      out.push({ en: text, tr: translated, source: "wiktionary" });
    } else {
      out.push({ en: translated, tr: text, source: "wiktionary" });
    }
    if (out.length >= 2) break;
  }

  return out;
}

function isTargetTranslation(
  tr: RawWiktextractTranslation,
  targetLang: LanguageCode
): boolean {
  const code = (tr.code ?? tr.lang_code ?? "").toLowerCase();
  const lang = (tr.lang ?? "").toLowerCase();
  if (targetLang === "tr") {
    return code === "tr" || lang === "turkish";
  }
  return code === "en" || lang === "english";
}

function parseConciseEnglishGlosses(glosses: string[] | undefined): string[] {
  if (!Array.isArray(glosses)) return [];
  const out: string[] = [];
  for (const raw of glosses) {
    if (typeof raw !== "string") continue;
    const stripped = raw
      .replace(/\([^)]*\)/g, "")
      .replace(/\.$/, "")
      .trim();
    if (!stripped || stripped.length > 90) continue;
    // Split short synonym lists like "interpreter, translator"
    const parts = stripped
      .split(/[;,]/)
      .map((p) => p.trim())
      .filter((p) => p.length >= 2 && p.split(/\s+/).length <= 5);
    for (const part of parts) {
      if (/^[a-zA-Z][a-zA-Z\s'-]+$/.test(part)) {
        out.push(part.toLowerCase());
      }
    }
  }
  return Array.from(new Set(out)).slice(0, 4);
}

/**
 * Parses a single Kaikki.org / Wiktextract JSONL line (`en` or `tr`) into
 * normalized bidirectional Tilmaç lexical records with IPA, POS code,
 * 18-category slug, inflections, and bilingual example sentences.
 */
export function parseWiktextractLine(jsonLine: string): ExtractedLexicalRecord[] {
  const trimmed = jsonLine.trim();
  if (!trimmed || trimmed.startsWith("#")) return [];

  let entry: RawWiktextractEntry;
  try {
    entry = JSON.parse(trimmed) as RawWiktextractEntry;
  } catch {
    return [];
  }

  const headword = sanitizeTerm(entry.word);
  if (!headword) return [];

  const rawLangCode = (entry.lang_code ?? "").toLowerCase();
  const rawLangName = (entry.lang ?? "").toLowerCase();

  let sourceLang: LanguageCode | null = null;
  if (rawLangCode === "en" || rawLangName === "english") {
    sourceLang = "en";
  } else if (rawLangCode === "tr" || rawLangName === "turkish") {
    sourceLang = "tr";
  }
  if (!sourceLang) return [];

  const senses = Array.isArray(entry.senses) ? entry.senses : [];
  const entryTags = [...(entry.topics ?? []), ...(entry.tags ?? [])];
  const ipa = sourceLang === "en" ? pickBestIpa(entry.sounds) : undefined;
  const inflections = extractInflections(entry.forms, headword, sourceLang);
  const records: ExtractedLexicalRecord[] = [];
  const dedupe = new Set<string>();
  const rankByCat = new Map<string, number>();

  const pushRecord = (
    enTerm: string,
    trTerm: string,
    cat: string,
    posCode: PosCode,
    examples: ExtractedExample[],
    usageNote?: string
  ) => {
    const cleanEn = sanitizeTerm(enTerm);
    const cleanTr = sanitizeTerm(trTerm);
    if (!cleanEn || !cleanTr) return;

    const dedupeKey = `${cleanEn.toLowerCase()}|${cleanTr.toLowerCase()}|${cat}`;
    if (dedupe.has(dedupeKey)) return;
    dedupe.add(dedupeKey);

    const nextRank = (rankByCat.get(cat) ?? 0) + 1;
    rankByCat.set(cat, nextRank);

    // Heuristic popularity prioritizing common headwords & rich entries
    const basePop = cleanEn.includes(" ") ? 840 : 890;
    const bonus = (ipa ? 15 : 0) + (examples.length > 0 ? 20 : 0);
    const popularity = Math.min(960, Math.max(720, basePop + bonus - (nextRank - 1) * 10));

    const trPos: PosCode = posCode === 5 ? 2 : posCode;

    records.push({
      en: cleanEn,
      enPos: posCode,
      enIpa: ipa,
      tr: cleanTr,
      trPos,
      cat,
      rank: nextRank,
      popularity,
      usageNote: usageNote ? usageNote.slice(0, 140) : undefined,
      inflections,
      examples,
      sourceLang,
    });
  };

  if (sourceLang === "en") {
    // 1. Sense-scoped Turkish translations
    for (const sense of senses) {
      const senseTags = [
        ...(sense.topics ?? []),
        ...(sense.tags ?? []),
        ...entryTags,
      ];
      const senseExamples = extractExamplesFromSense(sense, "en");
      const senseTranslations = Array.isArray(sense.translations)
        ? sense.translations
        : [];

      for (const tr of senseTranslations) {
        if (!isTargetTranslation(tr, "tr") || !tr.word) continue;
        const combinedTags = [
          ...(tr.topics ?? []),
          ...(tr.tags ?? []),
          ...senseTags,
          ...extractHintsFromSenseText(tr.sense),
        ];
        const cat = mapWiktionaryTagToCategory(combinedTags);
        const pos = mapWiktionaryPosToCode(entry.pos, headword, combinedTags);
        pushRecord(headword, tr.word, cat, pos, senseExamples, tr.sense ?? tr.note);
      }
    }

    // 2. Entry-level Turkish translations (common in Kaikki.org English dumps)
    const topTranslations = Array.isArray(entry.translations)
      ? entry.translations
      : [];
    for (const tr of topTranslations) {
      if (!isTargetTranslation(tr, "tr") || !tr.word) continue;
      const matchedSense = findMatchingSense(tr.sense, senses);
      const combinedTags = [
        ...(tr.topics ?? []),
        ...(tr.tags ?? []),
        ...(matchedSense?.topics ?? []),
        ...(matchedSense?.tags ?? []),
        ...entryTags,
        ...extractHintsFromSenseText(tr.sense),
      ];
      const cat = mapWiktionaryTagToCategory(combinedTags);
      const pos = mapWiktionaryPosToCode(entry.pos, headword, combinedTags);
      const senseExamples = extractExamplesFromSense(matchedSense, "en");
      pushRecord(headword, tr.word, cat, pos, senseExamples, tr.sense ?? tr.note);
    }
  } else {
    // Turkish Wiktextract entry (`lang_code: "tr"`)
    for (const sense of senses) {
      const senseTags = [
        ...(sense.topics ?? []),
        ...(sense.tags ?? []),
        ...entryTags,
      ];
      const cat = mapWiktionaryTagToCategory(senseTags);
      const pos = mapWiktionaryPosToCode(entry.pos, headword, senseTags);
      const senseExamples = extractExamplesFromSense(sense, "tr");

      // Prefer explicit English translations if present
      const enTranslations = (sense.translations ?? []).filter((t) =>
        isTargetTranslation(t, "en")
      );
      if (enTranslations.length > 0) {
        for (const t of enTranslations) {
          if (!t.word) continue;
          const combined = [
            ...(t.topics ?? []),
            ...(t.tags ?? []),
            ...senseTags,
          ];
          pushRecord(
            t.word,
            headword,
            mapWiktionaryTagToCategory(combined),
            mapWiktionaryPosToCode(entry.pos, t.word, combined),
            senseExamples,
            t.sense ?? t.note
          );
        }
      } else {
        // Otherwise extract concise English gloss synonyms from en.wiktionary Turkish entries
        const glossTerms = parseConciseEnglishGlosses(sense.glosses);
        for (const enGloss of glossTerms) {
          pushRecord(enGloss, headword, cat, pos, senseExamples);
        }
      }
    }

    // Entry-level English translations on Turkish records
    const topEnTranslations = (entry.translations ?? []).filter((t) =>
      isTargetTranslation(t, "en")
    );
    for (const t of topEnTranslations) {
      if (!t.word) continue;
      const combined = [...(t.topics ?? []), ...(t.tags ?? []), ...entryTags];
      const cat = mapWiktionaryTagToCategory(combined);
      const pos = mapWiktionaryPosToCode(entry.pos, t.word, combined);
      pushRecord(t.word, headword, cat, pos, [], t.sense ?? t.note);
    }
  }

  return records;
}

// ============================================================================
// TATOEBA TSV STREAM PARSER
// ============================================================================

/**
 * Parses one line from a Tatoeba TR<->EN TSV dump.
 * Supports both official 4-column (`enId\ten\ttrId\ttr`) and 2-column (`en\ttr`) formats.
 */
export function parseTatoebaTsvLine(line: string): TatoebaSentencePair | null {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith("#")) return null;

  const cols = trimmed.split("\t").map((c) => c.trim());
  if (cols.length >= 4) {
    const enId = Number.parseInt(cols[0], 10);
    const en = cols[1];
    const trId = Number.parseInt(cols[2], 10);
    const tr = cols[3];
    if (!en || !tr || en.length > 240 || tr.length > 240) return null;
    return {
      en,
      tr,
      enId: Number.isFinite(enId) ? enId : undefined,
      trId: Number.isFinite(trId) ? trId : undefined,
    };
  }

  if (cols.length >= 2) {
    const [en, tr] = cols;
    if (!en || !tr || en.length > 240 || tr.length > 240) return null;
    return { en, tr };
  }

  return null;
}

async function buildBoundedTatoebaIndex(
  source: NodeJS.ReadableStream,
  maxSentences = 50_000
): Promise<Map<string, TatoebaSentencePair>> {
  const index = new Map<string, TatoebaSentencePair>();
  const rl = readline.createInterface({ input: source, crlfDelay: Infinity });
  let count = 0;

  for await (const line of rl) {
    if (count >= maxSentences) break;
    const pair = parseTatoebaTsvLine(line);
    if (!pair) continue;
    count++;

    const tokens = foldTurkish(pair.en)
      .split(/\s+/)
      .filter((t) => t.length >= 4);
    for (const token of tokens) {
      if (!index.has(token)) {
        index.set(token, pair);
      }
    }
  }

  return index;
}

// ============================================================================
// NEON 1 GB FREE-TIER STORAGE BUDGET ESTIMATOR
// ============================================================================

/**
 * Estimates PostgreSQL heap + B-tree + pg_trgm GIN index footprint for `src/db/schema.ts`
 * so ETL runs stay strictly within Neon Free Tier's 1 GB storage quota.
 */
export function estimateNeonStorage(params: {
  uniqueTerms: number;
  uniquePairs: number;
  uniqueInflections: number;
  examplesAttached: number;
  budgetMb?: number;
}): NeonStorageEstimate {
  const budgetMb = params.budgetMb ?? 1024;
  // Reserve 25% for PostgreSQL WAL, autovacuum dead tuples, and catalog metadata
  const safeWorkingBudgetMb = Math.round(budgetMb * 0.75);

  const BYTES_PER_TERM_WITH_TRGM = 340;
  const BYTES_PER_BIDIR_PAIR = 260; // 2 directional rows * ~130B incl. 3 B-tree indexes
  const BYTES_PER_INFLECTION = 150;
  const BYTES_PER_BIDIR_EXAMPLE = 320; // 2 rows * ~160B

  const batchEstimatedBytes =
    params.uniqueTerms * BYTES_PER_TERM_WITH_TRGM +
    params.uniquePairs * BYTES_PER_BIDIR_PAIR +
    params.uniqueInflections * BYTES_PER_INFLECTION +
    params.examplesAttached * BYTES_PER_BIDIR_EXAMPLE;

  const batchEstimatedMb = Number(
    (batchEstimatedBytes / (1024 * 1024)).toFixed(4)
  );

  // Typical steady-state amortized footprint per bilingual pair across a large corpus
  // (~1.25 unique terms/pair, 1 bidir translation pair, ~0.8 inflections/pair, ~0.25 examples/pair)
  const avgBytesPerPairWithIndexes = Math.round(
    1.25 * BYTES_PER_TERM_WITH_TRGM +
      BYTES_PER_BIDIR_PAIR +
      0.8 * BYTES_PER_INFLECTION +
      0.25 * BYTES_PER_BIDIR_EXAMPLE
  ); // ~885 bytes/pair

  const safeBytes = safeWorkingBudgetMb * 1024 * 1024;
  const maxSafePairsInBudget = Math.floor(safeBytes / avgBytesPerPairWithIndexes);
  const projectedMbAt100kPairs = Number(
    ((100_000 * avgBytesPerPairWithIndexes) / (1024 * 1024)).toFixed(1)
  );
  const projectedMbAt250kPairs = Number(
    ((250_000 * avgBytesPerPairWithIndexes) / (1024 * 1024)).toFixed(1)
  );

  return {
    budgetMb,
    safeWorkingBudgetMb,
    batchEstimatedBytes,
    batchEstimatedMb,
    avgBytesPerPairWithIndexes,
    maxSafePairsInBudget,
    projectedMbAt100kPairs,
    projectedMbAt250kPairs,
    withinBudget: batchEstimatedMb <= safeWorkingBudgetMb,
  };
}

// ============================================================================
// EMBEDDED SAMPLE KAIKKI.ORG JSONL & TATOEBA TSV (DRY-RUN VERIFICATION CORPUS)
// ============================================================================

const EMBEDDED_SAMPLE_WIKTEXTRACT_LINES: string[] = [
  JSON.stringify({
    word: "indemnity",
    lang: "English",
    lang_code: "en",
    pos: "noun",
    sounds: [{ ipa: "/ɪnˈdemnəti/", tags: ["Received-Pronunciation"] }],
    forms: [{ form: "indemnities", tags: ["plural"] }],
    senses: [
      {
        glosses: ["Security or protection against a financial loss or legal liability."],
        topics: ["law", "insurance"],
        examples: [
          {
            text: "The contract includes a mutual indemnity clause.",
            translation: "Sözleşme karşılıklı bir tazminat yükümlülüğü maddesi içeriyor.",
          },
        ],
        translations: [
          { lang: "Turkish", code: "tr", word: "tazminat yükümlülüğü", sense: "legal protection against loss" },
        ],
      },
    ],
  }),
  JSON.stringify({
    word: "ischemia",
    lang: "English",
    lang_code: "en",
    pos: "noun",
    sounds: [{ ipa: "/ɪˈskiːmiə/", tags: ["US"] }],
    senses: [
      {
        glosses: ["Deficiency of blood supply to a tissue or organ."],
        topics: ["medicine", "pathology"],
        translations: [
          { lang: "Turkish", code: "tr", word: "iskemi", sense: "reduced blood flow" },
        ],
      },
    ],
  }),
  JSON.stringify({
    word: "idempotency",
    lang: "English",
    lang_code: "en",
    pos: "noun",
    sounds: [{ ipa: "/ˌaɪdemˈpəʊtənsi/", tags: ["UK"] }],
    senses: [
      {
        glosses: ["Property whereby repeating an operation yields the same result."],
        topics: ["computing", "mathematics"],
        translations: [
          { lang: "Turkish", code: "tr", word: "eşgüçlülük", sense: "repeatable API safety" },
        ],
      },
    ],
  }),
  JSON.stringify({
    word: "starboard",
    lang: "English",
    lang_code: "en",
    pos: "noun",
    sounds: [{ ipa: "/ˈstɑːbəd/", tags: ["Received-Pronunciation"] }],
    senses: [
      {
        glosses: ["The right-hand side of a vessel when facing forward."],
        topics: ["nautical"],
      },
    ],
    translations: [
      { lang: "Turkish", code: "tr", word: "sancak tarafı", sense: "right-hand side of a vessel" },
    ],
  }),
  JSON.stringify({
    word: "amortization",
    lang: "English",
    lang_code: "en",
    pos: "noun",
    sounds: [{ ipa: "/əˌmɔːtaɪˈzeɪʃn/", tags: ["US"] }],
    senses: [
      {
        glosses: ["Gradual repayment of debt or allocation of an intangible asset's cost."],
        topics: ["finance", "accounting"],
        translations: [
          { lang: "Turkish", code: "tr", word: "amortisman", sense: "debt repayment schedule" },
        ],
      },
    ],
  }),
  JSON.stringify({
    word: "altimeter",
    lang: "English",
    lang_code: "en",
    pos: "noun",
    sounds: [{ ipa: "/ˈæltɪmiːtə(r)/", tags: ["UK"] }],
    forms: [{ form: "altimeters", tags: ["plural"] }],
    senses: [
      {
        glosses: ["Instrument used to measure the altitude of an aircraft."],
        topics: ["aviation"],
        translations: [
          { lang: "Turkish", code: "tr", word: "yükseklikölçer", sense: "aircraft altitude instrument" },
        ],
      },
    ],
  }),
  JSON.stringify({
    word: "reconnaissance",
    lang: "English",
    lang_code: "en",
    pos: "noun",
    sounds: [{ ipa: "/rɪˈkɒnɪsns/", tags: ["Received-Pronunciation"] }],
    senses: [
      {
        glosses: ["Preliminary survey or military observation of an area."],
        topics: ["military"],
        translations: [
          { lang: "Turkish", code: "tr", word: "keşif harekâtı", sense: "military observation" },
        ],
      },
    ],
  }),
  JSON.stringify({
    word: "epistemology",
    lang: "English",
    lang_code: "en",
    pos: "noun",
    sounds: [{ ipa: "/ɪˌpɪstəˈmɒlədʒi/", tags: ["UK"] }],
    senses: [
      {
        glosses: ["Branch of philosophy studying the nature and scope of knowledge."],
        topics: ["philosophy", "academic"],
        translations: [
          { lang: "Turkish", code: "tr", word: "bilgikuramı", sense: "theory of knowledge" },
        ],
      },
    ],
  }),
  JSON.stringify({
    word: "referendum",
    lang: "English",
    lang_code: "en",
    pos: "noun",
    sounds: [{ ipa: "/ˌrefəˈrendəm/", tags: ["UK"] }],
    forms: [{ form: "referendums", tags: ["plural"] }, { form: "referenda", tags: ["plural"] }],
    senses: [
      {
        glosses: ["Direct popular vote on a political or constitutional proposal."],
        topics: ["politics"],
        translations: [
          { lang: "Turkish", code: "tr", word: "halk oylaması", sense: "direct popular vote" },
        ],
      },
    ],
  }),
  JSON.stringify({
    word: "kerning",
    lang: "English",
    lang_code: "en",
    pos: "noun",
    sounds: [{ ipa: "/ˈkɜːnɪŋ/", tags: ["UK"] }],
    senses: [
      {
        glosses: ["Adjustment of horizontal space between pairs of characters."],
        topics: ["typography", "design"],
        translations: [
          { lang: "Turkish", code: "tr", word: "harf aralığı ayarı", sense: "character pair spacing" },
        ],
      },
    ],
  }),
  JSON.stringify({
    word: "consignment",
    lang: "English",
    lang_code: "en",
    pos: "noun",
    sounds: [{ ipa: "/kənˈsaɪnmənt/", tags: ["UK"] }],
    forms: [{ form: "consignments", tags: ["plural"] }],
    senses: [
      {
        glosses: ["Batch of goods dispatched to a consignee or customs broker."],
        topics: ["logistics", "customs"],
        translations: [
          { lang: "Turkish", code: "tr", word: "konsinye sevkiyat", sense: "dispatched goods" },
        ],
      },
    ],
  }),
  JSON.stringify({
    word: "torque",
    lang: "English",
    lang_code: "en",
    pos: "noun",
    sounds: [{ ipa: "/tɔːk/", tags: ["UK"] }],
    senses: [
      {
        glosses: ["Rotational force applied around an axis."],
        topics: ["engineering", "mechanical-engineering"],
        translations: [
          { lang: "Turkish", code: "tr", word: "döndürme momenti", sense: "rotational force" },
        ],
      },
    ],
  }),
  JSON.stringify({
    word: "bite the bullet",
    lang: "English",
    lang_code: "en",
    pos: "verb",
    sounds: [{ ipa: "/baɪt ðə ˈbʊlɪt/", tags: ["UK"] }],
    senses: [
      {
        glosses: ["Endure a painful or unavoidable situation with resolve."],
        tags: ["idiomatic"],
        translations: [
          { lang: "Turkish", code: "tr", word: "dişini sıkmak", sense: "face difficulty bravely" },
        ],
      },
    ],
  }),
  JSON.stringify({
    word: "phase out",
    lang: "English",
    lang_code: "en",
    pos: "verb",
    sounds: [{ ipa: "/feɪz aʊt/", tags: ["UK"] }],
    forms: [{ form: "phased out", tags: ["past"] }, { form: "phasing out", tags: ["participle"] }],
    senses: [
      {
        glosses: ["Gradually withdraw from use or discontinue."],
        tags: ["phrasal-verb"],
        translations: [
          { lang: "Turkish", code: "tr", word: "kademeli olarak kullanımdan kaldırmak", sense: "gradually discontinue" },
        ],
      },
    ],
  }),
  JSON.stringify({
    word: "doomscroll",
    lang: "English",
    lang_code: "en",
    pos: "verb",
    sounds: [{ ipa: "/ˈduːmskrəʊl/", tags: ["US"] }],
    forms: [{ form: "doomscrolling", tags: ["participle"] }],
    senses: [
      {
        glosses: ["Continuously scroll through negative online news feeds."],
        tags: ["slang", "internet-slang"],
        translations: [
          { lang: "Turkish", code: "tr", word: "kötü haber akışında gezinmek", sense: "compulsive negative news scrolling" },
        ],
      },
    ],
  }),
  JSON.stringify({
    word: "tilmaç",
    lang: "Turkish",
    lang_code: "tr",
    pos: "noun",
    forms: [{ form: "tilmacı", tags: ["accusative"] }, { form: "tilmaçlar", tags: ["plural"] }],
    senses: [
      {
        glosses: ["interpreter, translator"],
        topics: ["linguistics", "old-turkic"],
        examples: [
          {
            text: "Eski Türkçe yazıtlarda tilmaç elçiler arasında köprü kurardı.",
            translation: "In Old Turkic inscriptions, the interpreter bridged envoys.",
          },
        ],
      },
    ],
  }),
  JSON.stringify({
    word: "kurultay",
    lang: "Turkish",
    lang_code: "tr",
    pos: "noun",
    forms: [{ form: "kurultayı", tags: ["accusative"] }],
    senses: [
      {
        glosses: ["assembly, council"],
        topics: ["politics", "history"],
      },
    ],
  }),
  JSON.stringify({
    word: "bitig",
    lang: "Turkish",
    lang_code: "tr",
    pos: "noun",
    senses: [
      {
        glosses: ["inscription, manuscript"],
        topics: ["old-turkic", "philology"],
      },
    ],
  }),
];

const EMBEDDED_SAMPLE_TATOEBA_LINES: string[] = [
  "1001\tCheck the altimeter before descending through dense clouds.\t2001\tYoğun bulutlardan alçalmadan önce yükseklikölçeri kontrol edin.",
  "1002\tThe ship turned hard to starboard to avoid the reef.\t2002\tGemi resiften kaçınmak için sert biçimde sancak tarafına döndü.",
  "1003\tAnnual amortization reduced the intangible balance sheet item.\t2003\tYıllık amortisman maddi olmayan bilanço kalemini azalttı.",
  "1004\tVoters participated actively in the constitutional referendum.\t2004\tSeçmenler anayasa halk oylamasına aktif biçimde katıldı.",
  "1005\tClean kerning improves headline readability at small sizes.\t2005\tTemiz harf aralığı ayarı küçük boyutlarda başlık okunaklılığını artırır.",
  "1006\tElectric motors deliver peak torque from zero revolutions per minute.\t2006\tElektrik motorları sıfır devirden itibaren azami döndürme momenti üretir.",
];

// ============================================================================
// STREAMING ETL ENGINE & BATCHED NEON UPSERT
// ============================================================================

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

/**
 * Streams Kaikki.org / Wiktextract JSONL (+ optional Tatoeba TSV) with bounded RAM,
 * computes a 1 GB Neon Free-Tier storage budget estimate, and optionally performs
 * batched Drizzle upserts into Neon Serverless Postgres when `dryRun=false` and `DATABASE_URL` is set.
 */
export async function runWiktionaryEtl(
  options: WiktionaryEtlOptions = {}
): Promise<WiktionaryEtlReport> {
  const startedAt = performance.now();
  const dryRun = options.dryRun ?? true;
  const neonBudgetMb = options.neonBudgetMb ?? 1024;
  const batchSize = Math.max(10, Math.min(options.batchSize ?? 250, 1000));
  const limit =
    typeof options.limit === "number" && options.limit > 0
      ? options.limit
      : Number.POSITIVE_INFINITY;

  // 1. Resolve Wiktextract JSONL input stream (disk stream or embedded dry-run stream)
  let inputStream: NodeJS.ReadableStream;
  let sourceLabel: string;

  if (options.inputPath && fs.existsSync(options.inputPath)) {
    inputStream = fs.createReadStream(options.inputPath, { encoding: "utf8" });
    sourceLabel = path.resolve(options.inputPath);
  } else if (options.inputPath && !dryRun) {
    throw new Error(
      `Wiktextract JSONL input file not found: ${options.inputPath}`
    );
  } else {
    inputStream = Readable.from(
      EMBEDDED_SAMPLE_WIKTEXTRACT_LINES.map((l) => `${l}\n`)
    );
    sourceLabel = "embedded-wiktextract-sample";
  }

  // 2. Resolve optional Tatoeba TSV enrichment stream
  let tatoebaSource: string | null = null;
  let tatoebaIndex = new Map<string, TatoebaSentencePair>();

  if (options.tatoebaPath && fs.existsSync(options.tatoebaPath)) {
    tatoebaSource = path.resolve(options.tatoebaPath);
    tatoebaIndex = await buildBoundedTatoebaIndex(
      fs.createReadStream(options.tatoebaPath, { encoding: "utf8" })
    );
  } else if (sourceLabel === "embedded-wiktextract-sample") {
    tatoebaSource = "embedded-tatoeba-sample";
    tatoebaIndex = await buildBoundedTatoebaIndex(
      Readable.from(EMBEDDED_SAMPLE_TATOEBA_LINES.map((l) => `${l}\n`))
    );
  }

  // 3. Stream JSONL line-by-line without loading full dump in RAM
  const rl = readline.createInterface({
    input: inputStream,
    crlfDelay: Infinity,
  });

  let linesRead = 0;
  let invalidLinesSkipped = 0;
  let recordsExtracted = 0;

  const dedupedRecords = new Map<string, ExtractedLexicalRecord>();
  const uniqueTermKeys = new Set<string>();
  const uniqueInflectionKeys = new Set<string>();

  for await (const line of rl) {
    if (linesRead >= limit) break;
    const trimmed = line.trim();
    if (!trimmed) continue;
    linesRead++;

    const parsed = parseWiktextractLine(trimmed);
    if (parsed.length === 0) {
      invalidLinesSkipped++;
      continue;
    }

    for (const rec of parsed) {
      recordsExtracted++;

      // Attach Tatoeba example sentence if Wiktionary sense did not provide one
      if (rec.examples.length === 0 && tatoebaIndex.size > 0) {
        const keyToken = foldTurkish(rec.en).split(/\s+/)[0];
        if (keyToken && keyToken.length >= 4) {
          const hit = tatoebaIndex.get(keyToken);
          if (hit) {
            rec.examples = [{ en: hit.en, tr: hit.tr, source: "tatoeba" }];
          }
        }
      }

      const key = `${rec.en.toLowerCase()}|${rec.tr.toLowerCase()}|${rec.cat}`;
      if (!dedupedRecords.has(key)) {
        dedupedRecords.set(key, rec);
        uniqueTermKeys.add(`en:${rec.en.toLowerCase()}:${rec.enPos}`);
        uniqueTermKeys.add(`tr:${rec.tr.toLowerCase()}:${rec.trPos}`);
        for (const infl of rec.inflections) {
          uniqueInflectionKeys.add(`${infl.lang}:${infl.folded}`);
        }
      }
    }
  }

  const finalRecords = Array.from(dedupedRecords.values());
  const categoryBreakdown: Record<string, number> = {};
  let examplesAttached = 0;

  for (const rec of finalRecords) {
    categoryBreakdown[rec.cat] = (categoryBreakdown[rec.cat] ?? 0) + 1;
    if (rec.examples.length > 0) examplesAttached += rec.examples.length;
  }

  const storageEstimate = estimateNeonStorage({
    uniqueTerms: uniqueTermKeys.size,
    uniquePairs: finalRecords.length,
    uniqueInflections: uniqueInflectionKeys.size,
    examplesAttached,
    budgetMb: neonBudgetMb,
  });

  // 4. Optional Neon Postgres batched Drizzle upsert
  let mode: "dry-run" | "neon-upsert" = "dry-run";
  let upsertedTerms = 0;
  let upsertedTranslations = 0;
  let upsertedForms = 0;
  let upsertedExamples = 0;

  const databaseUrl = process.env.DATABASE_URL;
  if (!dryRun && databaseUrl) {
    if (!storageEstimate.withinBudget) {
      throw new Error(
        `Estimated ETL payload (${storageEstimate.batchEstimatedMb} MB) exceeds safe Neon working budget (${storageEstimate.safeWorkingBudgetMb} MB of ${storageEstimate.budgetMb} MB). Reduce --limit before committing.`
      );
    }

    mode = "neon-upsert";
    const client = neon(databaseUrl);
    const db = drizzle(client, { schema });

    await db.execute(dsql`CREATE EXTENSION IF NOT EXISTS pg_trgm;`);

    for (const cat of CATEGORIES) {
      await db
        .insert(schema.categories)
        .values({
          id: cat.id,
          slug: cat.slug,
          nameTr: cat.nameTr,
          nameEn: cat.nameEn,
          displayOrder: cat.displayOrder,
        })
        .onConflictDoUpdate({
          target: schema.categories.id,
          set: {
            slug: cat.slug,
            nameTr: cat.nameTr,
            nameEn: cat.nameEn,
            displayOrder: cat.displayOrder,
          },
        });
    }

    const catIdBySlug = new Map(CATEGORIES.map((c) => [c.slug, c.id]));

    // Load existing terms map so ETL is idempotent and non-destructive
    const existingTerms = await db
      .select({
        id: schema.terms.id,
        lang: schema.terms.lang,
        term: schema.terms.term,
        pos: schema.terms.pos,
      })
      .from(schema.terms);

    const termKeyToId = new Map<string, number>();
    for (const row of existingTerms) {
      termKeyToId.set(`${row.lang}:${row.term.toLowerCase()}:${row.pos}`, row.id);
    }

    // Collect new terms to batch-insert
    const pendingTerms: Array<{
      key: string;
      lang: LanguageCode;
      term: string;
      termFold: string;
      pos: PosCode;
      ipa: string | null;
      popularity: number;
      isCompound: boolean;
    }> = [];
    const seenPending = new Set<string>();

    const queueTerm = (
      lang: LanguageCode,
      termText: string,
      pos: PosCode,
      popularity: number,
      ipa?: string
    ) => {
      const clean = termText.trim();
      const key = `${lang}:${clean.toLowerCase()}:${pos}`;
      if (termKeyToId.has(key) || seenPending.has(key)) return;
      seenPending.add(key);
      pendingTerms.push({
        key,
        lang,
        term: clean,
        termFold: foldTurkish(clean),
        pos,
        ipa: ipa ?? null,
        popularity,
        isCompound: clean.includes(" ") || clean.includes("-"),
      });
    };

    for (const rec of finalRecords) {
      queueTerm("en", rec.en, rec.enPos, rec.popularity, rec.enIpa);
      queueTerm("tr", rec.tr, rec.trPos, rec.popularity);
    }

    for (const chunk of chunkArray(pendingTerms, batchSize)) {
      const inserted = await db
        .insert(schema.terms)
        .values(
          chunk.map((t) => ({
            lang: t.lang,
            term: t.term,
            termFold: t.termFold,
            pos: t.pos,
            ipa: t.ipa,
            popularity: t.popularity,
            isCompound: t.isCompound,
          }))
        )
        .returning({
          id: schema.terms.id,
          lang: schema.terms.lang,
          term: schema.terms.term,
          pos: schema.terms.pos,
        });

      for (const row of inserted) {
        termKeyToId.set(
          `${row.lang}:${row.term.toLowerCase()}:${row.pos}`,
          row.id
        );
      }
      upsertedTerms += inserted.length;
    }

    // Batch-insert bidirectional translations & linked examples
    const pendingExamples: Array<{
      translationId: number;
      sentenceEn: string;
      sentenceTr: string;
    }> = [];

    for (const chunk of chunkArray(finalRecords, batchSize)) {
      const translationRows: Array<{
        sourceTermId: number;
        targetTermId: number;
        categoryId: number;
        sortRank: number;
        confidence: number;
        usageNote: string | null;
        recRef: ExtractedLexicalRecord;
      }> = [];

      for (const rec of chunk) {
        const enId = termKeyToId.get(`en:${rec.en.toLowerCase()}:${rec.enPos}`);
        const trId = termKeyToId.get(`tr:${rec.tr.toLowerCase()}:${rec.trPos}`);
        if (!enId || !trId) continue;

        const catId = catIdBySlug.get(rec.cat) ?? 2;
        translationRows.push(
          {
            sourceTermId: enId,
            targetTermId: trId,
            categoryId: catId,
            sortRank: rec.rank,
            confidence: 95,
            usageNote: rec.usageNote ?? null,
            recRef: rec,
          },
          {
            sourceTermId: trId,
            targetTermId: enId,
            categoryId: catId,
            sortRank: rec.rank,
            confidence: 95,
            usageNote: rec.usageNote ?? null,
            recRef: rec,
          }
        );
      }

      if (translationRows.length === 0) continue;

      const insertedTranslations = await db
        .insert(schema.translations)
        .values(
          translationRows.map((r) => ({
            sourceTermId: r.sourceTermId,
            targetTermId: r.targetTermId,
            categoryId: r.categoryId,
            sortRank: r.sortRank,
            confidence: r.confidence,
            usageNote: r.usageNote,
          }))
        )
        .returning({ id: schema.translations.id });

      upsertedTranslations += insertedTranslations.length;

      insertedTranslations.forEach((trRow, i) => {
        const ref = translationRows[i]?.recRef;
        if (!ref || ref.examples.length === 0) return;
        for (const ex of ref.examples) {
          pendingExamples.push({
            translationId: trRow.id,
            sentenceEn: ex.en,
            sentenceTr: ex.tr,
          });
        }
      });
    }

    for (const exChunk of chunkArray(pendingExamples, batchSize)) {
      await db.insert(schema.examples).values(exChunk);
      upsertedExamples += exChunk.length;
    }

    // Batch-insert unique inflections
    const pendingForms: Array<{
      inflectedFold: string;
      lang: LanguageCode;
      lemmaTermId: number;
      formNote: string;
    }> = [];
    const seenFormPair = new Set<string>();

    for (const rec of finalRecords) {
      const lemmaKey =
        rec.sourceLang === "en"
          ? `en:${rec.en.toLowerCase()}:${rec.enPos}`
          : `tr:${rec.tr.toLowerCase()}:${rec.trPos}`;
      const lemmaTermId = termKeyToId.get(lemmaKey);
      if (!lemmaTermId) continue;

      for (const infl of rec.inflections) {
        const formKey = `${infl.lang}:${infl.folded}:${lemmaTermId}`;
        if (seenFormPair.has(formKey)) continue;
        seenFormPair.add(formKey);
        pendingForms.push({
          inflectedFold: infl.folded,
          lang: infl.lang,
          lemmaTermId,
          formNote: infl.note,
        });
      }
    }

    for (const formChunk of chunkArray(pendingForms, batchSize)) {
      await db.insert(schema.termForms).values(formChunk);
      upsertedForms += formChunk.length;
    }

    await db.execute(
      dsql`CREATE INDEX IF NOT EXISTS idx_terms_fold_trgm ON terms USING gin (term_fold gin_trgm_ops);`
    );
  }

  const durationMs = Number((performance.now() - startedAt).toFixed(2));

  return {
    mode,
    source: sourceLabel,
    tatoebaSource,
    linesRead,
    invalidLinesSkipped,
    recordsExtracted,
    uniquePairs: finalRecords.length,
    uniqueTerms: uniqueTermKeys.size,
    uniqueInflections: uniqueInflectionKeys.size,
    examplesAttached,
    categoryBreakdown,
    storageEstimate,
    upsertedTerms,
    upsertedTranslations,
    upsertedForms,
    upsertedExamples,
    durationMs,
    sampleRecords: finalRecords.slice(0, 6),
  };
}

// ============================================================================
// CLI ENTRYPOINT (ZERO SIDE EFFECTS WHEN IMPORTED)
// ============================================================================

function parseCliArgs(argv: string[]): WiktionaryEtlOptions & { json?: boolean } {
  const opts: WiktionaryEtlOptions & { json?: boolean } = {
    dryRun: true,
    neonBudgetMb: 1024,
    batchSize: 250,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--dry-run") {
      opts.dryRun = true;
    } else if (arg === "--commit" || arg === "--no-dry-run") {
      opts.dryRun = false;
    } else if (arg === "--json") {
      opts.json = true;
    } else if (arg === "--input" && argv[i + 1]) {
      opts.inputPath = argv[++i];
    } else if (arg === "--tatoeba" && argv[i + 1]) {
      opts.tatoebaPath = argv[++i];
    } else if (arg === "--limit" && argv[i + 1]) {
      const parsed = Number.parseInt(argv[++i], 10);
      if (Number.isFinite(parsed) && parsed > 0) opts.limit = parsed;
    } else if (arg === "--budget-mb" && argv[i + 1]) {
      const parsed = Number.parseInt(argv[++i], 10);
      if (Number.isFinite(parsed) && parsed > 0) opts.neonBudgetMb = parsed;
    } else if (arg === "--batch-size" && argv[i + 1]) {
      const parsed = Number.parseInt(argv[++i], 10);
      if (Number.isFinite(parsed) && parsed > 0) opts.batchSize = parsed;
    }
  }

  return opts;
}

function formatReport(report: WiktionaryEtlReport): string {
  const est = report.storageEstimate;
  const catSummary = Object.entries(report.categoryBreakdown)
    .sort((a, b) => b[1] - a[1])
    .map(([slug, count]) => `${slug}(${count})`)
    .join(", ");

  const lines = [
    "=== TILMAÇ WIKTIONARY / TATOEBA STREAMING ETL ===",
    `Mode:                ${report.mode}`,
    `Wiktextract Source:  ${report.source}`,
    `Tatoeba Source:      ${report.tatoebaSource ?? "none"}`,
    `Lines Streamed:      ${report.linesRead} (skipped: ${report.invalidLinesSkipped})`,
    `Extracted Records:   ${report.recordsExtracted} -> ${report.uniquePairs} unique pairs (${report.uniquePairs * 2} directional senses)`,
    `Unique Terms/Forms:  ${report.uniqueTerms} terms | ${report.uniqueInflections} inflections | ${report.examplesAttached} bilingual examples`,
    `Categories Mapped:   ${catSummary || "none"}`,
    "--- Neon Free-Tier Storage Budget (1 GB) ---",
    `Current Batch Size:  ${est.batchEstimatedMb} MB (${est.batchEstimatedBytes.toLocaleString("en-US")} bytes)`,
    `Avg / Pair (+idx):   ~${est.avgBytesPerPairWithIndexes} bytes/pair (terms + bidir translations + pg_trgm GIN)`,
    `Safe Capacity Cap:   ~${est.maxSafePairsInBudget.toLocaleString("en-US")} pairs within ${est.safeWorkingBudgetMb} MB working budget (${est.budgetMb} MB total)`,
    `Projections:         100k pairs ≈ ${est.projectedMbAt100kPairs} MB | 250k pairs ≈ ${est.projectedMbAt250kPairs} MB`,
    `Budget Status:       ${est.withinBudget ? "WITHIN BUDGET (OK)" : "EXCEEDS SAFE BUDGET"}`,
  ];

  if (report.mode === "neon-upsert") {
    lines.push(
      "--- Neon Upsert Totals ---",
      `Upserted:            ${report.upsertedTerms} terms, ${report.upsertedTranslations} translations, ${report.upsertedForms} forms, ${report.upsertedExamples} examples`
    );
  }

  lines.push(`Completed in:        ${report.durationMs} ms`);
  return lines.join("\n");
}

const isDirectExecution = (() => {
  if (typeof process === "undefined" || !process.argv[1]) return false;
  try {
    return pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
  } catch {
    return false;
  }
})();

if (isDirectExecution) {
  const cliOpts = parseCliArgs(process.argv.slice(2));
  runWiktionaryEtl(cliOpts)
    .then((report) => {
      if (cliOpts.json) {
        console.log(JSON.stringify(report, null, 2));
      } else {
        console.log(formatReport(report));
      }
    })
    .catch((err) => {
      console.error("Wiktionary ETL failed:", err);
      process.exit(1);
    });
}
