import { eq, ilike, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { getDb } from "@/db";
import * as schema from "@/db/schema";
import {
  CATEGORIES,
  POS_MAP,
  SEED_INFLECTIONS,
  SEED_PAIRS,
  type CategoryDef,
  type LanguageCode,
  type PosCode,
} from "@/data/seed-lexicon";
import {
  foldTurkish,
  lookupText,
  guessFoldedStems,
  stringSimilarity,
  toTurkishLower,
  spelling,
  sameSpelling,
  isCircumflexVariant,
  spellingPriority,
} from "./turkish";
import {
  analyzeSentence,
  analyzeSentenceEmbedded,
  analyzeSentenceSqlite,
  countSentenceWords,
  registerEmbeddedSentenceLookup,
  type SentenceTermHit,
} from "./sentence-analyzer";
import {
  getCategoryDefById,
  getPosAbbrByCode,
  isSqliteLexiconAvailable,
  sqliteAutocomplete,
  sqliteFuzzyCandidates,
  sqliteGetTopHeadwords,
  sqliteLookupByEnFold,
  sqliteLookupByTrFold,
  sqliteLookupCompounds,
  sqliteLookupInflection,
  type SqlitePairRecord,
} from "./sqlite-lexicon";

export type { SentenceTermHit };

export interface TranslationRow {
  id: string;
  categorySlug: string;
  categoryTr: string;
  categoryEn: string;
  categoryOrder: number;
  sourceTerm: string;
  sourceLang: LanguageCode;
  sourcePosAbbr: string;
  sourceIpa?: string;
  targetTerm: string;
  targetLang: LanguageCode;
  targetPosAbbr: string;
  targetIpa?: string;
  sortRank: number;
  exampleEn?: string;
  exampleTr?: string;
}

export interface AutocompleteItem {
  term: string;
  matchedForm?: string;
  lang: LanguageCode;
  posAbbr: string;
  previewTarget: string;
  categoryTr: string;
  popularity: number;
}

export interface ResolvedLemmaInfo {
  originalQuery: string;
  lemma: string;
  lang: LanguageCode;
  note: string;
}

export interface DictionarySearchResult {
  query: string;
  normalizedFold: string;
  canonicalDisplayTerm: string;
  primaryIpa?: string;
  primaryLang?: LanguageCode;
  alternatives?: Array<{ term: string; lang: LanguageCode; target: string }>;
  resolvedLemma: ResolvedLemmaInfo | null;
  diacriticCorrectedFrom: string | null;
  enToTr: TranslationRow[];
  trToEn: TranslationRow[];
  compoundsEnToTr: TranslationRow[];
  compoundsTrToEn: TranslationRow[];
  availableCategories: CategoryDef[];
  suggestions: string[];
  totalCount: number;
  dataSource: "neon-postgres" | "open-lexicon-sqlite" | "embedded-corpus";
  sentenceBreakdown?: SentenceTermHit[];
}

// --- O(1) Pre-indexed Embedded Corpus (Build-time ISR + Pre-Neon Fallback) ---

interface IndexedCorpus {
  seedPairCount: number;
  byFoldEn: Map<string, TranslationRow[]>;
  byFoldTr: Map<string, TranslationRow[]>;
  byTokenEn: Map<string, TranslationRow[]>;
  byTokenTr: Map<string, TranslationRow[]>;
  rowFoldById: Map<string, string>;
  allRowsEnToTr: TranslationRow[];
  allRowsTrToEn: TranslationRow[];
  autocompletePool: AutocompleteItem[];
  autocompleteFold: Map<AutocompleteItem, string>;
  prefixBuckets: Map<string, AutocompleteItem[]>;
  bigramBuckets: Map<string, AutocompleteItem[]>;
  inflectionsByFold: Map<string, { lemma: string; lang: LanguageCode; note: string }>;
  uniqueTerms: Array<{ term: string; fold: string; lang: LanguageCode; popularity: number }>;
}

let _corpus: IndexedCorpus | null = null;

function getPosAbbr(pos: number, lang: LanguageCode): string {
  const code = (pos >= 1 && pos <= 10 ? pos : 1) as PosCode;
  return lang === "tr" ? POS_MAP[code].abbrTr : POS_MAP[code].abbrEn;
}

function indexCompoundTokens(
  sortedRows: TranslationRow[],
  rowFoldById: Map<string, string>
): Map<string, TranslationRow[]> {
  const byToken = new Map<string, TranslationRow[]>();
  const seenIdsByToken = new Map<string, Set<string>>();

  for (const row of sortedRows) {
    const rowFold = foldTurkish(row.sourceTerm);
    rowFoldById.set(row.id, rowFold);
    if (!rowFold) continue;

    const tokens = rowFold.split(/[\s-]+/).filter(Boolean);
    if (tokens.length <= 1) continue;

    for (const tok of tokens) {
      if (tok === rowFold) continue;
      let seenIds = seenIdsByToken.get(tok);
      if (!seenIds) {
        seenIds = new Set<string>();
        seenIdsByToken.set(tok, seenIds);
      }
      if (seenIds.has(row.id)) continue;
      seenIds.add(row.id);

      let bucket = byToken.get(tok);
      if (!bucket) {
        bucket = [];
        byToken.set(tok, bucket);
      }
      bucket.push(row);
    }
  }

  return byToken;
}

function buildEmbeddedCorpus(): IndexedCorpus {
  if (_corpus && _corpus.seedPairCount === SEED_PAIRS.length) return _corpus;

  const catBySlug = new Map(CATEGORIES.map((c) => [c.slug, c]));
  const byFoldEn = new Map<string, TranslationRow[]>();
  const byFoldTr = new Map<string, TranslationRow[]>();
  const allRowsEnToTr: TranslationRow[] = [];
  const allRowsTrToEn: TranslationRow[] = [];
  const seenAutocomplete = new Map<string, AutocompleteItem>();
  const uniqueTermMap = new Map<
    string,
    { term: string; fold: string; lang: LanguageCode; popularity: number }
  >();

  SEED_PAIRS.forEach((pair, idx) => {
    const cat = catBySlug.get(pair.cat) ?? CATEGORIES[1];
    const enFold = foldTurkish(pair.en);
    const trFold = foldTurkish(pair.tr);
    const pop = pair.popularity ?? 850;
    const rank = pair.rank ?? idx + 1;

    const enRow: TranslationRow = {
      id: `en-${idx}`,
      categorySlug: cat.slug,
      categoryTr: cat.nameTr,
      categoryEn: cat.nameEn,
      categoryOrder: cat.displayOrder,
      sourceTerm: pair.en,
      sourceLang: "en",
      sourcePosAbbr: POS_MAP[pair.enPos].abbrEn,
      sourceIpa: pair.enIpa,
      targetTerm: pair.tr,
      targetLang: "tr",
      targetPosAbbr: POS_MAP[pair.trPos].abbrTr,
      sortRank: rank,
      exampleEn: pair.exEn,
      exampleTr: pair.exTr,
    };

    const trRow: TranslationRow = {
      id: `tr-${idx}`,
      categorySlug: cat.slug,
      categoryTr: cat.nameTr,
      categoryEn: cat.nameEn,
      categoryOrder: cat.displayOrder,
      sourceTerm: pair.tr,
      sourceLang: "tr",
      sourcePosAbbr: POS_MAP[pair.trPos].abbrTr,
      targetTerm: pair.en,
      targetLang: "en",
      targetPosAbbr: POS_MAP[pair.enPos].abbrEn,
      targetIpa: pair.enIpa,
      sortRank: rank,
      exampleEn: pair.exEn,
      exampleTr: pair.exTr,
    };

    allRowsEnToTr.push(enRow);
    allRowsTrToEn.push(trRow);

    const listEn = byFoldEn.get(enFold) ?? [];
    listEn.push(enRow);
    byFoldEn.set(enFold, listEn);

    // Strip parenthetical clarifications for Turkish headword lookup as well!
    // Example: "tahliye (kiracıyı çıkarma)" also matches direct search "tahliye"
    const cleanTrBase = pair.tr.replace(/\s*\([^)]*\)\s*/g, "").trim();
    const trBaseFold = foldTurkish(cleanTrBase);

    const listTr = byFoldTr.get(trFold) ?? [];
    listTr.push(trRow);
    byFoldTr.set(trFold, listTr);

    if (trBaseFold && trBaseFold !== trFold) {
      const baseList = byFoldTr.get(trBaseFold) ?? [];
      baseList.push({
        ...trRow,
        id: `tr-base-${idx}`,
        sourceTerm: cleanTrBase,
      });
      byFoldTr.set(trBaseFold, baseList);
    }

    const enKey = `en:${spelling(pair.en, "en")}`;
    if (!seenAutocomplete.has(enKey)) {
      seenAutocomplete.set(enKey, {
        term: pair.en,
        lang: "en",
        posAbbr: POS_MAP[pair.enPos].abbrEn,
        previewTarget: cleanTrBase,
        categoryTr: cat.nameTr,
        popularity: pop,
      });
      uniqueTermMap.set(enKey, {
        term: pair.en,
        fold: enFold,
        lang: "en",
        popularity: pop,
      });
    }

    const trKey = `tr:${spelling(cleanTrBase, "tr")}`;
    if (!seenAutocomplete.has(trKey)) {
      seenAutocomplete.set(trKey, {
        term: cleanTrBase,
        lang: "tr",
        posAbbr: POS_MAP[pair.trPos].abbrTr,
        previewTarget: pair.en,
        categoryTr: cat.nameTr,
        popularity: pop,
      });
      uniqueTermMap.set(trKey, {
        term: cleanTrBase,
        fold: trBaseFold,
        lang: "tr",
        popularity: pop,
      });
    }
  });

  const sortRows = (rows: TranslationRow[]) =>
    rows.sort(
      (a, b) => a.categoryOrder - b.categoryOrder || a.sortRank - b.sortRank
    );

  for (const rows of byFoldEn.values()) sortRows(rows);
  for (const rows of byFoldTr.values()) sortRows(rows);
  sortRows(allRowsEnToTr);
  sortRows(allRowsTrToEn);

  // O(1) Inverted Token Index for compound expressions, idioms & phrasal verbs
  const rowFoldById = new Map<string, string>();
  const byTokenEn = indexCompoundTokens(allRowsEnToTr, rowFoldById);
  const byTokenTr = indexCompoundTokens(allRowsTrToEn, rowFoldById);

  const inflectionsByFold = new Map<
    string,
    { lemma: string; lang: LanguageCode; note: string }
  >();
  for (const infl of SEED_INFLECTIONS) {
    inflectionsByFold.set(foldTurkish(infl.form), {
      lemma: infl.lemma,
      lang: infl.lang,
      note: infl.note,
    });
  }

  const autocompletePool = Array.from(seenAutocomplete.values()).sort(
    (a, b) => b.popularity - a.popularity || a.term.length - b.term.length
  );

  // O(1) 1-char & 2-char prefix buckets + 2-char substring buckets for <0.02ms autocomplete
  const autocompleteFold = new Map<AutocompleteItem, string>();
  const prefixBuckets = new Map<string, AutocompleteItem[]>();
  const bigramBuckets = new Map<string, AutocompleteItem[]>();

  for (const item of autocompletePool) {
    const f = foldTurkish(item.term);
    autocompleteFold.set(item, f);
    if (!f) continue;

    const p1 = f.slice(0, 1);
    let b1 = prefixBuckets.get(p1);
    if (!b1) {
      b1 = [];
      prefixBuckets.set(p1, b1);
    }
    b1.push(item);

    if (f.length >= 2) {
      const p2 = f.slice(0, 2);
      let b2 = prefixBuckets.get(p2);
      if (!b2) {
        b2 = [];
        prefixBuckets.set(p2, b2);
      }
      b2.push(item);

      const seenBigrams = new Set<string>();
      for (let i = 0; i <= f.length - 2; i++) {
        const bg = f.slice(i, i + 2);
        if (seenBigrams.has(bg)) continue;
        seenBigrams.add(bg);
        let bgBucket = bigramBuckets.get(bg);
        if (!bgBucket) {
          bgBucket = [];
          bigramBuckets.set(bg, bgBucket);
        }
        bgBucket.push(item);
      }
    }
  }

  _corpus = {
    seedPairCount: SEED_PAIRS.length,
    byFoldEn,
    byFoldTr,
    byTokenEn,
    byTokenTr,
    rowFoldById,
    allRowsEnToTr,
    allRowsTrToEn,
    autocompletePool,
    autocompleteFold,
    prefixBuckets,
    bigramBuckets,
    inflectionsByFold,
    uniqueTerms: Array.from(uniqueTermMap.values()),
  };
  return _corpus;
}

registerEmbeddedSentenceLookup(buildEmbeddedCorpus);

function lookupCompoundsByToken(
  byToken: Map<string, TranslationRow[]>,
  rowFoldById: Map<string, string>,
  effectiveFold: string,
  directRows: TranslationRow[],
  limit = 24
): TranslationRow[] {
  if (!effectiveFold) return [];
  const qTokens = effectiveFold.split(/[\s-]+/).filter(Boolean);
  if (qTokens.length === 0) return [];

  const seenIds = new Set<string>();
  for (const r of directRows) seenIds.add(r.id);

  const out: TranslationRow[] = [];

  if (qTokens.length === 1) {
    const bucket = byToken.get(qTokens[0]);
    if (!bucket) return out;
    for (const row of bucket) {
      if (seenIds.has(row.id)) continue;
      if (rowFoldById.get(row.id) === effectiveFold) continue;
      seenIds.add(row.id);
      out.push(row);
      if (out.length >= limit) break;
    }
    return out;
  }

  const primaryBucket = byToken.get(qTokens[0]);
  if (!primaryBucket) return out;
  for (const row of primaryBucket) {
    if (seenIds.has(row.id)) continue;
    const rFold = rowFoldById.get(row.id) ?? "";
    if (!rFold || rFold === effectiveFold) continue;
    const rTokens = rFold.split(/[\s-]+/);
    if (qTokens.every((t) => rTokens.includes(t))) {
      seenIds.add(row.id);
      out.push(row);
      if (out.length >= limit) break;
    }
  }
  return out;
}

function collectCategories(rows: TranslationRow[]): CategoryDef[] {
  const present = new Set(rows.map((r) => r.categorySlug));
  return CATEGORIES.filter((c) => present.has(c.slug));
}

/**
 * Folding finds candidates, not synonyms. Pick a spelling and language before
 * exposing senses. Keep the others as navigable headwords, including homographs.
 */
function selectHeadword(
  query: string,
  lemma: ResolvedLemmaInfo | null,
  en: TranslationRow[],
  tr: TranslationRow[],
  preferred?: LanguageCode
) {
  const surface = lemma?.lemma ?? query;
  const language = lemma?.lang ?? preferred;
  const candidates = [...en, ...tr];
  // For loanwords such as nikah → nikâh, offer the translation instead of
  // echoing the same word. A chosen language always disambiguates the pair.
  const preferTurkish = language === "tr" || (!language && tr.length > 0 &&
    en.some(row => isCircumflexVariant(surface, row.targetTerm)));
  const score = (row: TranslationRow) => {
    const match = spellingPriority(surface, row.sourceTerm, row.sourceLang);
    return match * 16 +
      (preferTurkish && row.sourceLang === "tr" && match ? 48 : 0) +
      (language === row.sourceLang ? 8 : 0) +
      (surface === row.sourceTerm ? 4 : 0) +
      (row.categoryOrder === 1 ? 2 : 0) +
      (row.sourceLang === "tr" && /[çğıöşüİ]/i.test(surface) ? 1 : 0);
  };
  // Keep editorial order on ties.
  const first = candidates.reduce<TranslationRow | undefined>(
    (best, row) => !best || score(row) > score(best) ? row : best, undefined
  );
  const primaryLang = first?.sourceLang;
  const canonicalDisplayTerm = first?.sourceTerm ?? query;
  const variants = new Map<string, { term: string; lang: LanguageCode; target: string }>();
  const direct = candidates.filter(row => {
    if (row.sourceLang === primaryLang &&
        sameSpelling(row.sourceTerm, canonicalDisplayTerm, primaryLang)) return true;
    const key = row.sourceLang + ":" + spelling(row.sourceTerm, row.sourceLang);
    if (!variants.has(key)) {
      variants.set(key, { term: row.sourceTerm, lang: row.sourceLang, target: row.targetTerm });
    }
    return false;
  });
  return {
    primaryLang,
    canonicalDisplayTerm,
    alternatives: [...variants.values()],
    primaryIpa: direct.find(row => row.sourceIpa)?.sourceIpa,
    diacriticCorrectedFrom: !lemma && first && !sameSpelling(query, canonicalDisplayTerm, first.sourceLang) ? query : null,
    enToTr: primaryLang === "en" ? direct : [],
    trToEn: primaryLang === "tr" ? direct : [],
  };
}

function finishSearch(
  result: Omit<DictionarySearchResult, "primaryIpa" | "canonicalDisplayTerm" | "diacriticCorrectedFrom" | "totalCount" | "availableCategories">,
  language?: LanguageCode
): DictionarySearchResult {
  const head = selectHeadword(result.query, result.resolvedLemma, result.enToTr, result.trToEn, language);
  // The token index also uses folded keys. Keep only compounds containing
  // the chosen spelling, so “kar” cannot inherit “kâr marjı”.
  const matches = (row: TranslationRow) => {
    if (!head.primaryLang) return true;
    if (row.sourceLang !== head.primaryLang) return false;
    const tokens = (term: string) => spelling(term, row.sourceLang).match(/[\p{L}\p{N}]+/gu) ?? [];
    const source = new Set(tokens(row.sourceTerm));
    return tokens(head.canonicalDisplayTerm).every(token => source.has(token));
  };
  const compoundsEnToTr = result.compoundsEnToTr.filter(matches);
  const compoundsTrToEn = result.compoundsTrToEn.filter(matches);
  const rows = [...head.enToTr, ...head.trToEn, ...compoundsEnToTr, ...compoundsTrToEn];
  return {
    ...result,
    ...head,
    compoundsEnToTr,
    compoundsTrToEn,
    totalCount: rows.length,
    availableCategories: collectCategories(rows),
  };
}


// Translation pages load expressions separately for the selected headword. The
// search API also includes compounds and a word-by-word analysis.
type SearchMode = "full" | "translation";

function searchEmbeddedCorpus(rawQuery: string, language: LanguageCode | undefined, mode: SearchMode): DictionarySearchResult {
  const corpus = buildEmbeddedCorpus();
  const trimmed = rawQuery.trim();
  const qFold = foldTurkish(trimmed);

  let effectiveFold = qFold;
  let resolvedLemma: ResolvedLemmaInfo | null = null;

  let enToTr = corpus.byFoldEn.get(effectiveFold) ?? [];
  let trToEn = corpus.byFoldTr.get(effectiveFold) ?? [];

  // Tier 3: Check explicit inflection table & heuristic morphological stemmer if no direct match
  if (enToTr.length === 0 && trToEn.length === 0 && qFold.length >= 3) {
    const explicit = corpus.inflectionsByFold.get(qFold);
    if (explicit) {
      effectiveFold = foldTurkish(explicit.lemma);
      enToTr = corpus.byFoldEn.get(effectiveFold) ?? [];
      trToEn = corpus.byFoldTr.get(effectiveFold) ?? [];
      resolvedLemma = {
        originalQuery: trimmed,
        lemma: explicit.lemma,
        lang: explicit.lang,
        note: explicit.note,
      };
    } else {
      const stemCandidates = guessFoldedStems(trimmed);
      for (const candidateFold of stemCandidates) {
        const hitEn = corpus.byFoldEn.get(candidateFold) ?? [];
        const hitTr = corpus.byFoldTr.get(candidateFold) ?? [];
        if (hitEn.length > 0 || hitTr.length > 0) {
          effectiveFold = candidateFold;
          enToTr = hitEn;
          trToEn = hitTr;
          const matchedHeadword =
            hitTr[0]?.sourceTerm ?? hitEn[0]?.sourceTerm ?? candidateFold;
          resolvedLemma = {
            originalQuery: trimmed,
            lemma: matchedHeadword,
            lang: hitTr.length > 0 ? "tr" : "en",
            note: "çekimli kelimenin sözlük kökü",
          };
          break;
        }
      }
    }
  }

  // Tier 4: O(1) inverted token index lookup for compounds, idioms & phrasal verbs
  const compoundsEnToTr = mode === "translation" ? [] : lookupCompoundsByToken(
    corpus.byTokenEn,
    corpus.rowFoldById,
    effectiveFold,
    enToTr,
    24
  );

  const compoundsTrToEn = mode === "translation" ? [] : lookupCompoundsByToken(
    corpus.byTokenTr,
    corpus.rowFoldById,
    effectiveFold,
    trToEn,
    24
  );

  const allMatched = [
    ...enToTr,
    ...trToEn,
    ...compoundsEnToTr,
    ...compoundsTrToEn,
  ];

  // Tier 5: Multi-word sentence & expression breakdown (2+ words)
  const isMultiWord = !enToTr.length && !trToEn.length && countSentenceWords(trimmed) >= 2;
  const sentenceBreakdown = mode === "full" && isMultiWord
    ? analyzeSentenceEmbedded(trimmed, corpus)
    : undefined;

  // Fuzzy "Did you mean?" suggestions when zero direct/compound/sentence results
  let suggestions: string[] = [];
  if (
    allMatched.length === 0 &&
    (mode === "translation" ? !isMultiWord : !sentenceBreakdown?.length) &&
    qFold.length >= 2
  ) {
    const qLen = qFold.length;
    const scored: Array<{ term: string; score: number; popularity: number }> = [];
    for (const item of corpus.uniqueTerms) {
      if (Math.abs(qLen - item.fold.length) > 4) continue;
      const score = stringSimilarity(qFold, item.fold);
      if (score >= 0.52) {
        scored.push({ term: item.term, score, popularity: item.popularity });
      }
    }
    scored.sort((a, b) => b.score - a.score || b.popularity - a.popularity);
    suggestions = scored.slice(0, 6).map((x) => x.term);
  }

  return finishSearch({
    query: trimmed,
    normalizedFold: effectiveFold,
    resolvedLemma,
    enToTr,
    trToEn,
    compoundsEnToTr,
    compoundsTrToEn,
    suggestions,
    dataSource: "embedded-corpus",
    ...(sentenceBreakdown !== undefined ? { sentenceBreakdown } : {}),
  }, language);
}

function mapSqlitePairToRow(
  p: SqlitePairRecord,
  dir: "en-tr" | "tr-en"
): TranslationRow {
  const cat = getCategoryDefById(p.catId);
  if (dir === "en-tr") {
    return {
      id: `sq-en-${p.id}`,
      categorySlug: cat.slug,
      categoryTr: cat.nameTr,
      categoryEn: cat.nameEn,
      categoryOrder: cat.displayOrder,
      sourceTerm: p.en,
      sourceLang: "en",
      sourcePosAbbr: getPosAbbrByCode(p.enPos, "en"),
      sourceIpa: p.enIpa ?? undefined,
      targetTerm: p.tr,
      targetLang: "tr",
      targetPosAbbr: getPosAbbrByCode(p.trPos, "tr"),
      sortRank: p.sortRank,
      exampleEn: p.exEn ?? undefined,
      exampleTr: p.exTr ?? undefined,
    };
  }
  return {
    id: `sq-tr-${p.id}`,
    categorySlug: cat.slug,
    categoryTr: cat.nameTr,
    categoryEn: cat.nameEn,
    categoryOrder: cat.displayOrder,
    sourceTerm: p.trClean,
    sourceLang: "tr",
    sourcePosAbbr: getPosAbbrByCode(p.trPos, "tr"),
    targetTerm: p.en,
    targetLang: "en",
    targetPosAbbr: getPosAbbrByCode(p.enPos, "en"),
    targetIpa: p.enIpa ?? undefined,
    sortRank: p.sortRank,
    exampleEn: p.exEn ?? undefined,
    exampleTr: p.exTr ?? undefined,
  };
}

const CURATED_INFLECTION_MAP = new Map<
  string,
  { lemma: string; lemmaFold: string; lang: LanguageCode; note: string; rawFormLower: string }
>(
  SEED_INFLECTIONS.map((inf) => [
    foldTurkish(inf.form),
    {
      lemma: inf.lemma,
      lemmaFold: foldTurkish(inf.lemma),
      lang: inf.lang,
      note: inf.note,
      rawFormLower: toTurkishLower(inf.form),
    },
  ])
);

// Only allow particles that can be separated from the verb. Removing a
// pronoun indiscriminately changes the meaning of expressions like "get it over".
const separableVerbs = new Set([
  "back up", "break down", "bring back", "bring forward", "bring up", "call back",
  "call off", "carry out", "check out", "check over", "clean up", "cross off",
  "cut off", "drop off", "figure out", "fill in", "fill out", "find out",
  "give away", "give back", "hand in", "hand out", "hand over", "hold up",
  "jot down", "leave out", "look over", "look up", "narrow down", "pass on",
  "pay back", "pay off", "pick up", "point out", "print out", "put away",
  "put off", "put on", "put out", "put through", "put together", "rule out",
  "send back", "send out", "set aside", "set up", "sort out", "sum up",
  "switch off", "switch on", "take apart", "take back", "take off", "take over",
  "think over", "throw away", "try out", "turn down", "turn off", "turn on",
  "turn up", "use up", "work out", "wrap up", "write down", "write off",
]);

function separatedVerb(folded: string) {
  const match = /^([a-z]+) (?:it|me|you|him|her|us|them) ([a-z]+)$/.exec(folded);
  if (!match) return;
  const joined = match[1] + " " + match[2];
  return [joined, ...guessFoldedStems(joined)].find(form => separableVerbs.has(form));
}

// A marked stem can survive a suffix even when the folded surface is a
// different word (kârı → kâr, but karı is a headword in its own right).
function markedTurkishStem(query: string, direct: SqlitePairRecord[]) {
  const word = toTurkishLower(query);
  if (!word.includes("â") || word.includes(" ")) return;
  if (direct.some(row => /[Ââ]/.test(row.trClean) &&
    (sameSpelling(word, row.trClean, "tr") || isCircumflexVariant(word, row.trClean)))) return;
  for (const fold of guessFoldedStems(word)) {
    if (fold.length >= word.length) continue;
    const rows = sqliteLookupByTrFold(fold, 50);
    const stem = rows.find(row => row.trClean.includes("â") && word.startsWith(toTurkishLower(row.trClean)));
    if (stem) return { rows, stem };
  }
}

function searchSqliteLexicon(rawQuery: string, language: LanguageCode | undefined, mode: SearchMode): DictionarySearchResult {
  const trimmed = rawQuery.trim();
  const qFold = foldTurkish(trimmed);
  const qLowerTr = toTurkishLower(trimmed);

  let effectiveFold = qFold;
  let resolvedLemma: ResolvedLemmaInfo | null = null;

  let enRaw = sqliteLookupByEnFold(effectiveFold, 50);
  let trRaw = sqliteLookupByTrFold(effectiveFold, 50);

  const directMatch = trRaw.some(p => spellingPriority(trimmed, p.trClean, "tr") > 0) ||
    enRaw.some(p => sameSpelling(p.en, trimmed, "en"));
  const curatedInf = CURATED_INFLECTION_MAP.get(qFold);
  const marked = language !== "en" && markedTurkishStem(trimmed, trRaw);
  if (marked) {
    effectiveFold = marked.stem.trFold;
    trRaw = marked.rows;
    enRaw = sqliteLookupByEnFold(effectiveFold, 50);
    resolvedLemma = { originalQuery: trimmed, lemma: marked.stem.trClean, lang: "tr", note: "çekimli kelimenin sözlük kökü" };
  } else if (!directMatch && curatedInf &&
      (curatedInf.rawFormLower === qLowerTr || (!enRaw.length && !trRaw.length))) {
    const hitEn = sqliteLookupByEnFold(curatedInf.lemmaFold, 50);
    const hitTr = sqliteLookupByTrFold(curatedInf.lemmaFold, 50);
    if (hitEn.length > 0 || hitTr.length > 0) {
      effectiveFold = curatedInf.lemmaFold;
      enRaw = hitEn;
      trRaw = hitTr;
      resolvedLemma = {
        originalQuery: trimmed,
        lemma: curatedInf.lemma,
        lang: curatedInf.lang,
        note: curatedInf.note,
      };
    }
  } else if (
    // Also disambiguate explicit Turkish diacritic forms like "kitabı" (book-ACC) vs "kitabi" (bookish)
    // when the user typed exact Turkish letters that do NOT match the folded homograph!
    (enRaw.length > 0 || trRaw.length > 0) &&
    !directMatch &&
    /[çğıöşü]/.test(qLowerTr) &&
    qFold.length >= 4
  ) {
    const stemCandidates = guessFoldedStems(trimmed);
    for (const cand of stemCandidates) {
      const hitTr = sqliteLookupByTrFold(cand, 50);
      if (hitTr.length > 0 && hitTr.some((p) => p.tier <= 2 || p.popularity >= 750)) {
        effectiveFold = cand;
        enRaw = sqliteLookupByEnFold(cand, 50);
        trRaw = hitTr;
        resolvedLemma = {
          originalQuery: trimmed,
          lemma: hitTr[0].trClean,
          lang: "tr",
          note: "çekimli kelimenin sözlük kökü",
        };
        break;
      }
    }
  }

  // Tier 3: Check indexed Wiktionary inflections table, then heuristic stemmer when direct lookup is empty
  if (enRaw.length === 0 && trRaw.length === 0 && qFold.length >= 3) {
    const verb = language !== "tr" && separatedVerb(qFold);
    if (verb) {
      enRaw = sqliteLookupByEnFold(verb, 50);
      if (enRaw.length) {
        effectiveFold = verb;
        resolvedLemma = { originalQuery: trimmed, lemma: verb, lang: "en", note: "zamirle ayrılmış fiil öbeği" };
      }
    }
  }
  if (enRaw.length === 0 && trRaw.length === 0 && qFold.length >= 3) {
    const infHits = sqliteLookupInflection(qFold);
    for (const inf of infHits) {
      const hitEn = sqliteLookupByEnFold(inf.lemmaFold, 50);
      const hitTr = sqliteLookupByTrFold(inf.lemmaFold, 50);
      if (hitEn.length > 0 || hitTr.length > 0) {
        effectiveFold = inf.lemmaFold;
        enRaw = hitEn;
        trRaw = hitTr;
        resolvedLemma = {
          originalQuery: trimmed,
          lemma: inf.lemmaTerm,
          lang: inf.lang,
          note: inf.note,
        };
        break;
      }
    }

    if (enRaw.length === 0 && trRaw.length === 0) {
      const stemCandidates = guessFoldedStems(trimmed);
      for (const cand of stemCandidates) {
        const hitEn = sqliteLookupByEnFold(cand, 50);
        const hitTr = sqliteLookupByTrFold(cand, 50);
        if (hitEn.length > 0 || hitTr.length > 0) {
          effectiveFold = cand;
          enRaw = hitEn;
          trRaw = hitTr;
          const matchedHeadword =
            hitTr[0]?.trClean ?? hitEn[0]?.en ?? cand;
          resolvedLemma = {
            originalQuery: trimmed,
            lemma: matchedHeadword,
            lang: hitTr.length > 0 ? "tr" : "en",
            note: "çekimli kelimenin sözlük kökü",
          };
          break;
        }
      }
    }
  }

  const enToTr = enRaw.map((p) => mapSqlitePairToRow(p, "en-tr"));
  const trToEn = trRaw.map((p) => mapSqlitePairToRow(p, "tr-en"));

  // Tier 4: O(1) SQLite inverted compound_tokens lookup
  const directIds = new Set<number>([
    ...enRaw.map((p) => p.id),
    ...trRaw.map((p) => p.id),
  ]);
  const qTokens = mode === "translation" ? [] : effectiveFold.split(/[\s-]+/).filter((t) => t.length >= 2);

  let compoundsEnToTr: TranslationRow[] = [];
  let compoundsTrToEn: TranslationRow[] = [];

  if (qTokens.length === 1) {
    compoundsEnToTr = sqliteLookupCompounds(qTokens[0], "en", 24)
      .filter((p) => !directIds.has(p.id) && p.enFold !== effectiveFold)
      .map((p) => mapSqlitePairToRow(p, "en-tr"));

    compoundsTrToEn = sqliteLookupCompounds(qTokens[0], "tr", 24)
      .filter((p) => !directIds.has(p.id) && p.trFold !== effectiveFold)
      .map((p) => mapSqlitePairToRow(p, "tr-en"));
  } else if (qTokens.length > 1 && qTokens.length <= 4) {
    const anchor = qTokens.reduce((a, b) => (b.length > a.length ? b : a), qTokens[0]);
    compoundsEnToTr = sqliteLookupCompounds(anchor, "en", 32)
      .filter((p) => {
        if (directIds.has(p.id) || p.enFold === effectiveFold) return false;
        const toks = p.enFold.split(/[\s-]+/);
        return qTokens.every((t) => toks.includes(t));
      })
      .slice(0, 20)
      .map((p) => mapSqlitePairToRow(p, "en-tr"));

    compoundsTrToEn = sqliteLookupCompounds(anchor, "tr", 32)
      .filter((p) => {
        if (directIds.has(p.id) || p.trFold === effectiveFold) return false;
        const toks = p.trFold.split(/[\s-]+/);
        return qTokens.every((t) => toks.includes(t));
      })
      .slice(0, 20)
      .map((p) => mapSqlitePairToRow(p, "tr-en"));
  }

  const allMatched = [
    ...enToTr,
    ...trToEn,
    ...compoundsEnToTr,
    ...compoundsTrToEn,
  ];

  // Tier 5: Multi-word sentence & expression breakdown across full open-source lexicon
  const isMultiWord = !enToTr.length && !trToEn.length && countSentenceWords(trimmed) >= 2;
  const sentenceBreakdown = mode === "full" && isMultiWord
    ? analyzeSentenceSqlite(trimmed)
    : undefined;

  // Fuzzy "Did you mean?" suggestions using indexed prefix candidate pool
  const suggestions: string[] = [];
  if (
    allMatched.length === 0 &&
    (mode === "translation" ? !isMultiWord : !sentenceBreakdown?.length) &&
    qFold.length >= 2
  ) {
    const candidates = sqliteFuzzyCandidates(qFold);
    const scored = candidates
      .map((item) => ({
        term: item.term,
        score: stringSimilarity(qFold, item.fold),
        popularity: item.popularity,
      }))
      .filter((x) => x.score >= 0.56)
      .sort((a, b) => b.score - a.score || b.popularity - a.popularity);

    const seenSug = new Set<string>();
    for (const s of scored) {
      const k = s.term.toLowerCase();
      if (!seenSug.has(k)) {
        seenSug.add(k);
        suggestions.push(s.term);
        if (suggestions.length >= 6) break;
      }
    }
  }

  return finishSearch({
    query: trimmed,
    normalizedFold: effectiveFold,
    resolvedLemma,
    enToTr,
    trToEn,
    compoundsEnToTr,
    compoundsTrToEn,
    suggestions,
    dataSource: "open-lexicon-sqlite",
    ...(sentenceBreakdown !== undefined ? { sentenceBreakdown } : {}),
  }, language);
}

/**
 * Queries Neon Serverless Postgres when DATABASE_URL is configured;
 * uses the compiled open-source SQLite lexicon when present, and falls back to the embedded corpus.
 */
export async function searchDictionary(
  rawQuery: string,
  language?: LanguageCode,
  mode: SearchMode = "full"
): Promise<DictionarySearchResult> {
  const trimmed = lookupText(rawQuery);
  if (!trimmed) {
    return {
      query: "",
      normalizedFold: "",
      canonicalDisplayTerm: "",
      resolvedLemma: null,
      diacriticCorrectedFrom: null,
      enToTr: [],
      trToEn: [],
      compoundsEnToTr: [],
      compoundsTrToEn: [],
      availableCategories: [],
      suggestions: [],
      totalCount: 0,
      dataSource: getDb()
        ? "neon-postgres"
        : isSqliteLexiconAvailable()
          ? "open-lexicon-sqlite"
          : "embedded-corpus",
    };
  }

  const db = getDb();
  if (!db) {
    if (isSqliteLexiconAvailable()) {
      return searchSqliteLexicon(trimmed, language, mode);
    }
    return searchEmbeddedCorpus(trimmed, language, mode);
  }

  try {
    const sourceTerms = alias(schema.terms, "source_terms");
    const targetTerms = alias(schema.terms, "target_terms");
    const qFold = foldTurkish(trimmed);

    let effectiveFold = qFold;
    let resolvedLemma: ResolvedLemmaInfo | null = null;

    const fetchByFold = async (foldKey: string) =>
      db
        .select({
          id: schema.translations.id,
          sortRank: schema.translations.sortRank,
          catSlug: schema.categories.slug,
          catTr: schema.categories.nameTr,
          catEn: schema.categories.nameEn,
          catOrder: schema.categories.displayOrder,
          srcTerm: sourceTerms.term,
          srcLang: sourceTerms.lang,
          srcPos: sourceTerms.pos,
          srcIpa: sourceTerms.ipa,
          tgtTerm: targetTerms.term,
          tgtLang: targetTerms.lang,
          tgtPos: targetTerms.pos,
          tgtIpa: targetTerms.ipa,
          exEn: schema.examples.sentenceEn,
          exTr: schema.examples.sentenceTr,
        })
        .from(schema.translations)
        .innerJoin(
          sourceTerms,
          eq(schema.translations.sourceTermId, sourceTerms.id)
        )
        .innerJoin(
          targetTerms,
          eq(schema.translations.targetTermId, targetTerms.id)
        )
        .innerJoin(
          schema.categories,
          eq(schema.translations.categoryId, schema.categories.id)
        )
        .leftJoin(
          schema.examples,
          eq(schema.examples.translationId, schema.translations.id)
        )
        .where(eq(sourceTerms.termFold, foldKey))
        .limit(80);

    let directRows = await fetchByFold(effectiveFold);

    // Check lemma / inflection table in Neon if direct fold returned 0 rows
    if (directRows.length === 0 && qFold.length >= 3) {
      const formHit = await db
        .select({
          lemmaTerm: schema.terms.term,
          lemmaFold: schema.terms.termFold,
          lang: schema.termForms.lang,
          note: schema.termForms.formNote,
        })
        .from(schema.termForms)
        .innerJoin(
          schema.terms,
          eq(schema.termForms.lemmaTermId, schema.terms.id)
        )
        .where(eq(schema.termForms.inflectedFold, qFold))
        .limit(1);

      if (formHit[0]) {
        effectiveFold = formHit[0].lemmaFold;
        directRows = await fetchByFold(effectiveFold);
        resolvedLemma = {
          originalQuery: trimmed,
          lemma: formHit[0].lemmaTerm,
          lang: (formHit[0].lang as LanguageCode) || "tr",
          note: formHit[0].note ?? "çekimli kelimenin kökü",
        };
      } else {
        const stemCandidates = guessFoldedStems(trimmed).slice(0, 6);
        if (stemCandidates.length > 0) {
          for (const cand of stemCandidates) {
            const candRows = await fetchByFold(cand);
            if (candRows.length > 0) {
              effectiveFold = cand;
              directRows = candRows;
              resolvedLemma = {
                originalQuery: trimmed,
                lemma: candRows[0].srcTerm,
                lang: (candRows[0].srcLang as LanguageCode) || "tr",
                note: "çekimli kelimenin sözlük kökü",
              };
              break;
            }
          }
        }
      }
    }

    // Compound rows containing the word in Neon
    const compoundDbRows = mode === "translation" ? [] : await db
      .select({
        id: schema.translations.id,
        sortRank: schema.translations.sortRank,
        catSlug: schema.categories.slug,
        catTr: schema.categories.nameTr,
        catEn: schema.categories.nameEn,
        catOrder: schema.categories.displayOrder,
        srcTerm: sourceTerms.term,
        srcLang: sourceTerms.lang,
        srcPos: sourceTerms.pos,
        srcIpa: sourceTerms.ipa,
        tgtTerm: targetTerms.term,
        tgtLang: targetTerms.lang,
        tgtPos: targetTerms.pos,
        tgtIpa: targetTerms.ipa,
      })
      .from(schema.translations)
      .innerJoin(
        sourceTerms,
        eq(schema.translations.sourceTermId, sourceTerms.id)
      )
      .innerJoin(
        targetTerms,
        eq(schema.translations.targetTermId, targetTerms.id)
      )
      .innerJoin(
        schema.categories,
        eq(schema.translations.categoryId, schema.categories.id)
      )
      .where(
        or(
          ilike(sourceTerms.termFold, `${effectiveFold} %`),
          ilike(sourceTerms.termFold, `% ${effectiveFold}`),
          ilike(sourceTerms.termFold, `% ${effectiveFold} %`)
        )
      )
      .limit(40);

    // If Neon tables are still empty (before initial seed), transparently serve embedded corpus
    if (directRows.length === 0 && compoundDbRows.length === 0) {
      const [{ count }] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(schema.terms);
      if (count === 0) {
        return searchEmbeddedCorpus(trimmed, language, mode);
      }
    }

    const mapDbRow = (r: {
      id: number;
      sortRank: number;
      catSlug: string;
      catTr: string;
      catEn: string;
      catOrder: number;
      srcTerm: string;
      srcLang: string;
      srcPos: number;
      srcIpa: string | null;
      tgtTerm: string;
      tgtLang: string;
      tgtPos: number;
      tgtIpa: string | null;
      exEn?: string | null;
      exTr?: string | null;
    }): TranslationRow => {
      const sLang = (r.srcLang === "tr" ? "tr" : "en") as LanguageCode;
      const tLang = (r.tgtLang === "tr" ? "tr" : "en") as LanguageCode;
      return {
        id: String(r.id),
        categorySlug: r.catSlug,
        categoryTr: r.catTr,
        categoryEn: r.catEn,
        categoryOrder: r.catOrder,
        sourceTerm: r.srcTerm,
        sourceLang: sLang,
        sourcePosAbbr: getPosAbbr(r.srcPos, sLang),
        sourceIpa: r.srcIpa ?? undefined,
        targetTerm: r.tgtTerm,
        targetLang: tLang,
        targetPosAbbr: getPosAbbr(r.tgtPos, tLang),
        targetIpa: r.tgtIpa ?? undefined,
        sortRank: r.sortRank,
        exampleEn: r.exEn ?? undefined,
        exampleTr: r.exTr ?? undefined,
      };
    };

    const mappedDirect = directRows
      .map(mapDbRow)
      .sort(
        (a, b) => a.categoryOrder - b.categoryOrder || a.sortRank - b.sortRank
      );
    const mappedCompounds = compoundDbRows
      .map(mapDbRow)
      .sort(
        (a, b) => a.categoryOrder - b.categoryOrder || a.sortRank - b.sortRank
      );

    const directIds = new Set(mappedDirect.map((r) => r.id));
    const seenCompoundIds = new Set<string>(directIds);
    const dedupedCompounds = mappedCompounds.filter((r) => {
      if (seenCompoundIds.has(r.id)) return false;
      seenCompoundIds.add(r.id);
      return true;
    });

    const enToTr = mappedDirect.filter((r) => r.sourceLang === "en");
    const trToEn = mappedDirect.filter((r) => r.sourceLang === "tr");
    const compoundsEnToTr = dedupedCompounds.filter((r) => r.sourceLang === "en");
    const compoundsTrToEn = dedupedCompounds.filter((r) => r.sourceLang === "tr");

    const allMatched = [...enToTr, ...trToEn, ...compoundsEnToTr, ...compoundsTrToEn];

    const isMultiWord = !enToTr.length && !trToEn.length && countSentenceWords(trimmed) >= 2;
    const sentenceBreakdown = mode === "full" && isMultiWord
      ? (await analyzeSentence(trimmed, buildEmbeddedCorpus())).sentenceBreakdown
      : undefined;

    let suggestions: string[] = [];
    if (
      allMatched.length === 0 &&
      (mode === "translation" ? !isMultiWord : !sentenceBreakdown?.length) &&
      qFold.length >= 2
    ) {
      const fuzzyRows = await db
        .select({ term: schema.terms.term })
        .from(schema.terms)
        .where(sql`similarity(${schema.terms.termFold}, ${qFold}) > 0.38`)
        .orderBy(sql`similarity(${schema.terms.termFold}, ${qFold}) DESC`)
        .limit(6);
      suggestions = Array.from(new Set(fuzzyRows.map((r) => r.term)));
    }

    return finishSearch({
      query: trimmed,
      normalizedFold: effectiveFold,
      resolvedLemma,
      enToTr,
      trToEn,
      compoundsEnToTr,
      compoundsTrToEn,
      suggestions,
      dataSource: "neon-postgres",
      ...(sentenceBreakdown !== undefined ? { sentenceBreakdown } : {}),
    }, language);
  } catch (err) {
    console.error("Neon query error, serving embedded fallback:", err);
    return searchEmbeddedCorpus(trimmed, language, mode);
  }
}

/**
 * Bidirectional O(1) prefix-bucketed autocomplete matching prefix and Turkish diacritic-folded prefix.
 */
export async function autocompleteTerms(
  rawPrefix: string,
  limit = 8
): Promise<AutocompleteItem[]> {
  rawPrefix = lookupText(rawPrefix);
  const prefixFold = foldTurkish(rawPrefix);
  if (!prefixFold) return [];

  const db = getDb();

  if (db) {
    try {
      const sourceTerms = alias(schema.terms, "ac_src");
      const targetTerms = alias(schema.terms, "ac_tgt");
      const rows = await db
        .select({
          term: sourceTerms.term,
          lang: sourceTerms.lang,
          pos: sourceTerms.pos,
          popularity: sourceTerms.popularity,
          targetTerm: targetTerms.term,
          categoryTr: schema.categories.nameTr,
        })
        .from(schema.translations)
        .innerJoin(
          sourceTerms,
          eq(schema.translations.sourceTermId, sourceTerms.id)
        )
        .innerJoin(
          targetTerms,
          eq(schema.translations.targetTermId, targetTerms.id)
        )
        .innerJoin(
          schema.categories,
          eq(schema.translations.categoryId, schema.categories.id)
        )
        .where(ilike(sourceTerms.termFold, `${prefixFold}%`))
        .limit(limit * 3);

      if (rows.length > 0) {
        const dedup = new Map<string, AutocompleteItem>();
        for (const r of rows) {
          const lang = (r.lang === "tr" ? "tr" : "en") as LanguageCode;
          const key = `${lang}:${r.term.toLowerCase()}`;
          if (!dedup.has(key)) {
            dedup.set(key, {
              term: r.term,
              lang,
              posAbbr: getPosAbbr(r.pos, lang),
              previewTarget: r.targetTerm,
              categoryTr: r.categoryTr,
              popularity: r.popularity,
            });
          }
        }
        return Array.from(dedup.values())
          .sort((a, b) => b.popularity - a.popularity)
          .slice(0, limit);
      }
    } catch {
      // Fall through to SQLite or embedded buckets
    }
  }

  if (isSqliteLexiconAvailable()) {
    const verb = separatedVerb(prefixFold);
    const useLemma = verb && !sqliteLookupByEnFold(prefixFold, 1).length &&
      !sqliteLookupByTrFold(prefixFold, 1).length && sqliteLookupByEnFold(verb, 1).length > 0;
    const marked = /[âÂ]/.test(rawPrefix) && markedTurkishStem(rawPrefix, sqliteLookupByTrFold(prefixFold));
    const lemma = marked ? marked.stem.trClean : useLemma ? verb : undefined;
    const sqItems = sqliteAutocomplete(lemma || rawPrefix, limit);
    if (sqItems.length > 0) {
      return sqItems.map((item) => ({
        term: item.term,
        matchedForm: item.term === lemma ? rawPrefix : undefined,
        lang: item.lang,
        posAbbr: getPosAbbrByCode(item.pos, item.lang),
        previewTarget: item.previewTarget,
        categoryTr: item.categoryTr,
        popularity: item.popularity,
      }));
    }
  }

  const corpus = buildEmbeddedCorpus();

  // O(1) 1-char & 2-char prefix bucket fast path
  if (prefixFold.length === 1) {
    return (corpus.prefixBuckets.get(prefixFold) ?? []).slice(0, limit);
  }

  const key2 = prefixFold.slice(0, 2);
  const startsBucket = corpus.prefixBuckets.get(key2) ?? [];

  if (prefixFold.length === 2 && startsBucket.length >= limit) {
    return startsBucket.slice(0, limit);
  }

  const startsWith: AutocompleteItem[] = [];
  const seen = new Set<AutocompleteItem>();

  if (prefixFold.length === 2) {
    for (const item of startsBucket) {
      startsWith.push(item);
      seen.add(item);
      if (startsWith.length >= limit) return startsWith;
    }
  } else {
    for (const item of startsBucket) {
      const f = corpus.autocompleteFold.get(item) ?? "";
      if (f.startsWith(prefixFold)) {
        startsWith.push(item);
        seen.add(item);
        if (startsWith.length >= limit) return startsWith;
      }
    }
  }

  if (startsWith.length >= limit) return startsWith;

  const containsBucket = corpus.bigramBuckets.get(key2) ?? [];
  const out = startsWith.slice();
  for (const item of containsBucket) {
    if (seen.has(item)) continue;
    const f = corpus.autocompleteFold.get(item) ?? "";
    if (prefixFold.length === 2 || f.includes(prefixFold)) {
      out.push(item);
      if (out.length >= limit) break;
    }
  }

  return out;
}

/**
 * Returns top headwords for static build-time prerendering (generateStaticParams) and sitemap.xml.
 */
export function getAllIndexedHeadwords(limit = 10000): Array<{
  term: string;
  lang: LanguageCode;
  popularity: number;
}> {
  if (isSqliteLexiconAvailable()) {
    const top = sqliteGetTopHeadwords(limit);
    if (top && top.length > 0) {
      return top.map((h) => ({
        term: h.term,
        lang: h.lang,
        popularity: h.popularity,
      }));
    }
  }
  const corpus = buildEmbeddedCorpus();
  return corpus.uniqueTerms
    .slice()
    .sort((a, b) => b.popularity - a.popularity)
    .slice(0, limit);
}
