import { eq, inArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { getDb } from "@/db";
import * as schema from "@/db/schema";
import {
  CATEGORIES,
  POS_MAP,
  SEED_INFLECTIONS,
  SEED_PAIRS,
  type LanguageCode,
  type PosCode,
} from "@/data/seed-lexicon";
import type { TranslationRow } from "./dictionary";
import { foldTurkish, guessFoldedStems, sameSpelling, toTurkishLower } from "./turkish";

import {
  getCategoryDefById,
  getPosAbbrByCode,
  isSqliteLexiconAvailable,
  sqliteBatchMatchFolds,
  sqliteLookupInflection,
} from "./sqlite-lexicon";

export interface SentenceTermHit {
  matchedText: string;
  canonicalTerm: string;
  lang: LanguageCode;
  categoryTr: string;
  posAbbr: string;
  topTargets: string[];
  isCompound: boolean;
}

export interface SentenceLookupIndex {
  byFoldEn: Map<string, TranslationRow[]>;
  byFoldTr: Map<string, TranslationRow[]>;
  inflectionsByFold: Map<
    string,
    { lemma: string; lang: LanguageCode; note: string }
  >;
}

export interface SentenceAnalysisResult {
  query: string;
  wordCount: number;
  dataSource: "neon-postgres" | "open-lexicon-sqlite" | "embedded-corpus";
  sentenceBreakdown: SentenceTermHit[];
}

const EN_STOPWORDS = new Set([
  "the",
  "a",
  "an",
  "of",
  "to",
  "in",
  "on",
  "at",
  "for",
  "and",
  "or",
  "with",
  "by",
  "from",
  "during",
  "pending",
  "is",
  "are",
  "was",
  "were",
  "we",
  "they",
  "he",
  "she",
  "it",
]);

// Folded stopwords excluding "şu" -> "su" collision (so Turkish "su" = water remains searchable)
const TR_STOPWORDS_FOLD = new Set([
  "ve",
  "veya",
  "bir",
  "bu",
  "o",
  "icin",
  "ile",
  "da",
  "de",
  "ki",
  "mi",
  "mu",
]);

const TR_STOPWORDS_EXACT_LOWER = new Set([
  "ve",
  "veya",
  "bir",
  "bu",
  "şu",
  "o",
  "için",
  "ile",
  "da",
  "de",
  "ki",
  "mı",
  "mi",
  "mu",
  "mü",
]);

const ALL_STOPWORDS_FOLD = new Set<string>([
  ...EN_STOPWORDS,
  ...TR_STOPWORDS_FOLD,
]);

interface SentenceToken {
  raw: string;
  lowerTr: string;
  fold: string;
  start: number;
  end: number;
  isStopword: boolean;
}

const WORD_TOKEN_REGEX = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu;
const PURE_NUMBER_REGEX = /^\d+$/;
const TURKISH_CHAR_REGEX = /[çğıöşüÇĞİÖŞÜ]/;

let _registeredCorpusProvider: (() => SentenceLookupIndex) | null = null;
let _fallbackIndex: { pairCount: number; index: SentenceLookupIndex } | null =
  null;

export function registerEmbeddedSentenceLookup(
  provider: () => SentenceLookupIndex
): void {
  _registeredCorpusProvider = provider;
}

function getPosAbbr(pos: number, lang: LanguageCode): string {
  const code = (pos >= 1 && pos <= 10 ? pos : 1) as PosCode;
  return lang === "tr" ? POS_MAP[code].abbrTr : POS_MAP[code].abbrEn;
}

function getFallbackEmbeddedIndex(): SentenceLookupIndex {
  if (_registeredCorpusProvider) {
    return _registeredCorpusProvider();
  }
  if (_fallbackIndex && _fallbackIndex.pairCount === SEED_PAIRS.length) {
    return _fallbackIndex.index;
  }

  const catBySlug = new Map(CATEGORIES.map((c) => [c.slug, c]));
  const byFoldEn = new Map<string, TranslationRow[]>();
  const byFoldTr = new Map<string, TranslationRow[]>();

  SEED_PAIRS.forEach((pair, idx) => {
    const cat = catBySlug.get(pair.cat) ?? CATEGORIES[1];
    const enFold = foldTurkish(pair.en);
    const trFold = foldTurkish(pair.tr);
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

    const listEn = byFoldEn.get(enFold) ?? [];
    listEn.push(enRow);
    byFoldEn.set(enFold, listEn);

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
  });

  const sortRows = (rows: TranslationRow[]) =>
    rows.sort(
      (a, b) => a.categoryOrder - b.categoryOrder || a.sortRank - b.sortRank
    );
  for (const rows of byFoldEn.values()) sortRows(rows);
  for (const rows of byFoldTr.values()) sortRows(rows);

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

  const index: SentenceLookupIndex = {
    byFoldEn,
    byFoldTr,
    inflectionsByFold,
  };
  _fallbackIndex = { pairCount: SEED_PAIRS.length, index };
  return index;
}

export function isSentenceStopword(rawToken: string, foldToken?: string): boolean {
  const lowerTr = toTurkishLower(rawToken);
  if (TR_STOPWORDS_EXACT_LOWER.has(lowerTr)) return true;
  const folded = foldToken ?? foldTurkish(rawToken);
  return ALL_STOPWORDS_FOLD.has(folded);
}

function tokenizeSentence(rawSentence: string): SentenceToken[] {
  const tokens: SentenceToken[] = [];
  for (const match of rawSentence.matchAll(WORD_TOKEN_REGEX)) {
    const raw = match[0];
    const start = match.index ?? 0;
    const end = start + raw.length;
    const lowerTr = toTurkishLower(raw);
    const fold = foldTurkish(raw);
    if (!fold) continue;
    tokens.push({
      raw,
      lowerTr,
      fold,
      start,
      end,
      isStopword:
        TR_STOPWORDS_EXACT_LOWER.has(lowerTr) || ALL_STOPWORDS_FOLD.has(fold),
    });
  }
  return tokens;
}

export function countSentenceWords(rawQuery: string): number {
  return rawQuery.match(WORD_TOKEN_REGEX)?.length ?? 0;
}

function detectPreferredLang(
  rawSentence: string,
  tokens: SentenceToken[]
): LanguageCode {
  let trScore = TURKISH_CHAR_REGEX.test(rawSentence) ? 2 : 0;
  let enScore = 0;
  for (const t of tokens) {
    if (TR_STOPWORDS_EXACT_LOWER.has(t.lowerTr) || TR_STOPWORDS_FOLD.has(t.fold)) {
      trScore += 2;
    } else if (EN_STOPWORDS.has(t.fold)) {
      enScore += 2;
    }
  }
  return trScore > enScore ? "tr" : "en";
}

function isContiguousPhraseSpan(
  rawSentence: string,
  tokens: SentenceToken[],
  startIdx: number,
  length: number
): boolean {
  for (let k = startIdx; k < startIdx + length - 1; k++) {
    const gap = rawSentence.slice(tokens[k].end, tokens[k + 1].start);
    // Do not form multi-word n-grams across clause-breaking punctuation (, . ; : ! ? / parentheses)
    if (!/^\s+$/.test(gap)) {
      return false;
    }
  }
  return true;
}

function generateSpanCandidateFolds(
  spanTokens: SentenceToken[],
  inflectionsByFold?: Map<
    string,
    { lemma: string; lang: LanguageCode; note: string }
  >
): string[] {
  const n = spanTokens.length;
  const out: string[] = [];
  const seen = new Set<string>();
  const pushCandidate = (fold: string, allowStopword = false) => {
    if (!fold || seen.has(fold)) return;
    if (!allowStopword && ALL_STOPWORDS_FOLD.has(fold)) return;
    seen.add(fold);
    out.push(fold);
  };

  if (n === 1) {
    const tok = spanTokens[0];
    if (tok.isStopword || tok.fold.length < 2 || PURE_NUMBER_REGEX.test(tok.fold)) {
      return out;
    }
    pushCandidate(tok.fold);

    const explicit = inflectionsByFold?.get(tok.fold);
    if (explicit) {
      pushCandidate(foldTurkish(explicit.lemma));
    }

    if (tok.fold.length >= 3) {
      for (const stem of guessFoldedStems(tok.raw)) {
        pushCandidate(stem);
      }
    }
    return out;
  }

  // Multi-word span (2-gram, 3-gram, 4-gram): require at least one non-stopword token
  if (spanTokens.every((t) => t.isStopword)) {
    return out;
  }

  const ngramFold = spanTokens.map((t) => t.fold).join(" ");
  const ngramRaw = spanTokens.map((t) => t.raw).join(" ");
  pushCandidate(ngramFold, true);

  const explicitPhrase = inflectionsByFold?.get(ngramFold);
  if (explicitPhrase) {
    pushCandidate(foldTurkish(explicitPhrase.lemma), true);
  }

  for (const phraseStem of guessFoldedStems(ngramRaw)) {
    pushCandidate(phraseStem, true);
  }

  // Turkish & English compound head inflection support (e.g. "teminat mektubunu" -> "teminat mektubu", "icra takibine" -> "icra takibi")
  const prefixFold = spanTokens
    .slice(0, -1)
    .map((t) => t.fold)
    .join(" ");
  const lastTok = spanTokens[n - 1];

  if (!lastTok.isStopword && lastTok.fold.length >= 3) {
    const explicitLast = inflectionsByFold?.get(lastTok.fold);
    if (explicitLast) {
      pushCandidate(`${prefixFold} ${foldTurkish(explicitLast.lemma)}`, true);
    }

    if (
      (lastTok.fold.endsWith("nda") || lastTok.fold.endsWith("nde")) &&
      lastTok.fold.length >= 6
    ) {
      pushCandidate(`${prefixFold} ${lastTok.fold.slice(0, -3)}`, true);
    }

    const lastStems = guessFoldedStems(lastTok.raw);
    let added = 0;
    for (const ls of lastStems) {
      if (ls.length < 3 || ALL_STOPWORDS_FOLD.has(ls)) continue;
      pushCandidate(`${prefixFold} ${ls}`, true);
      added++;
      if (added >= 12) break;
    }
  }

  return out;
}

function selectRowsForFold(
  foldKey: string,
  index: SentenceLookupIndex,
  preferredLang: LanguageCode,
  surface: string,
  domain?: string
): TranslationRow[] | null {
  const en = index.byFoldEn.get(foldKey) ?? [];
  const tr = index.byFoldTr.get(foldKey) ?? [];
  const ranked = preferredLang === "tr" ? [...tr, ...en] : [...en, ...tr];
  if (!ranked.length) return null;
  const primary = ranked.find(row => sameSpelling(surface, row.sourceTerm, row.sourceLang)) ?? ranked[0];
  const matches = ranked.filter(row => row.sourceLang === primary.sourceLang &&
    sameSpelling(primary.sourceTerm, row.sourceTerm, primary.sourceLang));
  if (domain) matches.sort((a, b) => Number(b.categorySlug === domain) - Number(a.categorySlug === domain));
  return matches;
}

function buildSentenceHit(
  matchedText: string,
  spanLength: number,
  rows: TranslationRow[]
): SentenceTermHit {
  const primary = rows[0];
  const cleanCanonical =
    primary.sourceTerm.replace(/\s*\([^)]*\)\s*/g, "").trim() ||
    primary.sourceTerm;

  const topTargets: string[] = [];
  for (const r of rows) {
    if (!topTargets.includes(r.targetTerm)) {
      topTargets.push(r.targetTerm);
      if (topTargets.length >= 3) break;
    }
  }

  const isCompound =
    spanLength >= 2 ||
    cleanCanonical.includes(" ") ||
    cleanCanonical.includes("-");

  return {
    matchedText,
    canonicalTerm: cleanCanonical,
    lang: primary.sourceLang,
    categoryTr: primary.categoryTr,
    posAbbr: primary.sourcePosAbbr,
    topTargets,
    isCompound,
  };
}

/**
 * Synchronous left-to-right greedy 4-gram -> 3-gram -> 2-gram -> 1-gram analyzer
 * against an in-memory SentenceLookupIndex.
 */
export function analyzeSentenceEmbedded(
  rawSentence: string,
  index?: SentenceLookupIndex
): SentenceTermHit[] {
  const trimmed = rawSentence.trim();
  if (!trimmed) return [];

  const tokens = tokenizeSentence(trimmed);
  if (tokens.length < 2) return [];

  const lookup = index ?? getFallbackEmbeddedIndex();
  const preferredLang = detectPreferredLang(trimmed, tokens);
  const domain = /\b(lawsuit|judge|ruling|stay of execution|attorney|mahkeme|dava)\b/i.test(trimmed) ? "law" : undefined;
  const hits: SentenceTermHit[] = [];
  const seenCanonicalKeys = new Set<string>();

  let i = 0;
  while (i < tokens.length) {
    let matchedSpan = 0;
    let matchedHit: SentenceTermHit | null = null;

    const maxN = Math.min(4, tokens.length - i);
    for (let n = maxN; n >= 1; n--) {
      if (n >= 2 && !isContiguousPhraseSpan(trimmed, tokens, i, n)) {
        continue;
      }

      const spanTokens = tokens.slice(i, i + n);
      const candidates = generateSpanCandidateFolds(
        spanTokens,
        lookup.inflectionsByFold
      );

      const surfaceText = trimmed.slice(tokens[i].start, tokens[i + n - 1].end);
      for (const candFold of candidates) {
        const rows = selectRowsForFold(candFold, lookup, preferredLang, surfaceText, domain);
        if (rows && rows.length > 0) {
          matchedHit = buildSentenceHit(surfaceText, n, rows);
          matchedSpan = n;
          break;
        }
      }

      if (matchedHit) break;
    }

    if (matchedHit && matchedSpan > 0) {
      const dedupKey = `${matchedHit.lang}:${matchedHit.canonicalTerm}`;
      if (!seenCanonicalKeys.has(dedupKey)) {
        seenCanonicalKeys.add(dedupKey);
        hits.push(matchedHit);
      }
      i += matchedSpan;
    } else {
      i += 1;
    }
  }

  return hits;
}

/**
 * Multi-word sentence analyzer backed by the full open-source SQLite lexicon via a single batched lookup.
 */
export function analyzeSentenceSqlite(rawSentence: string): SentenceTermHit[] {
  const trimmed = rawSentence.trim();
  const tokens = trimmed ? tokenizeSentence(trimmed) : [];
  if (tokens.length < 2) return [];

  const candidateFolds = new Set<string>();
  const inflectionsByFold = new Map<
    string,
    { lemma: string; lang: LanguageCode; note: string }
  >();

  for (let i = 0; i < tokens.length; i++) {
    const maxN = Math.min(4, tokens.length - i);
    for (let n = maxN; n >= 1; n--) {
      if (n >= 2 && !isContiguousPhraseSpan(trimmed, tokens, i, n)) {
        continue;
      }
      const spanTokens = tokens.slice(i, i + n);
      for (const cand of generateSpanCandidateFolds(spanTokens)) {
        candidateFolds.add(cand);
        if (candidateFolds.size >= 110) break;
      }
      if (n === 1 && !spanTokens[0].isStopword && spanTokens[0].fold.length >= 2) {
        const infs = sqliteLookupInflection(spanTokens[0].fold);
        if (infs[0]) {
          inflectionsByFold.set(spanTokens[0].fold, {
            lemma: infs[0].lemmaTerm,
            lang: infs[0].lang,
            note: infs[0].note,
          });
          candidateFolds.add(infs[0].lemmaFold);
        }
      }
    }
    if (candidateFolds.size >= 110) break;
  }

  if (candidateFolds.size === 0) return [];

  const { byEn, byTr } = sqliteBatchMatchFolds(Array.from(candidateFolds));
  const byFoldEn = new Map<string, TranslationRow[]>();
  const byFoldTr = new Map<string, TranslationRow[]>();

  for (const [foldKey, rows] of byEn.entries()) {
    byFoldEn.set(
      foldKey,
      rows.map((p) => {
        const cat = getCategoryDefById(p.catId);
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
      })
    );
  }

  for (const [foldKey, rows] of byTr.entries()) {
    byFoldTr.set(
      foldKey,
      rows.map((p) => {
        const cat = getCategoryDefById(p.catId);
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
      })
    );
  }

  return analyzeSentenceEmbedded(trimmed, {
    byFoldEn,
    byFoldTr,
    inflectionsByFold,
  });
}

/**
 * Full multi-word sentence & expression analyzer supporting Neon Postgres,
 * the compiled open-source SQLite lexicon, and the embedded corpus fallback.
 */
export async function analyzeSentence(
  rawSentence: string,
  embeddedIndex?: SentenceLookupIndex
): Promise<SentenceAnalysisResult> {
  const trimmed = rawSentence.trim();
  const tokens = trimmed ? tokenizeSentence(trimmed) : [];
  const db = getDb();

  if (tokens.length < 2) {
    return {
      query: trimmed,
      wordCount: tokens.length,
      dataSource: db
        ? "neon-postgres"
        : isSqliteLexiconAvailable()
          ? "open-lexicon-sqlite"
          : "embedded-corpus",
      sentenceBreakdown: [],
    };
  }

  if (!db) {
    if (isSqliteLexiconAvailable()) {
      return {
        query: trimmed,
        wordCount: tokens.length,
        dataSource: "open-lexicon-sqlite",
        sentenceBreakdown: analyzeSentenceSqlite(trimmed),
      };
    }
    const fallbackLookup = embeddedIndex ?? getFallbackEmbeddedIndex();
    return {
      query: trimmed,
      wordCount: tokens.length,
      dataSource: "embedded-corpus",
      sentenceBreakdown: analyzeSentenceEmbedded(trimmed, fallbackLookup),
    };
  }

  const fallbackLookup = embeddedIndex ?? getFallbackEmbeddedIndex();

  try {
    // Collect all candidate n-gram and morphological stem folds in a single set for 1-roundtrip Neon querying
    const candidateFolds = new Set<string>();
    const rawSpanFolds = new Set<string>();

    for (let i = 0; i < tokens.length; i++) {
      const maxN = Math.min(4, tokens.length - i);
      for (let n = maxN; n >= 1; n--) {
        if (n >= 2 && !isContiguousPhraseSpan(trimmed, tokens, i, n)) {
          continue;
        }
        const spanTokens = tokens.slice(i, i + n);
        if (n === 1 && !spanTokens[0].isStopword && spanTokens[0].fold.length >= 2) {
          rawSpanFolds.add(spanTokens[0].fold);
        } else if (n >= 2 && !spanTokens.every((t) => t.isStopword)) {
          rawSpanFolds.add(spanTokens.map((t) => t.fold).join(" "));
          const lastTok = spanTokens[n - 1];
          if (!lastTok.isStopword && lastTok.fold.length >= 3) {
            rawSpanFolds.add(lastTok.fold);
          }
        }

        for (const cand of generateSpanCandidateFolds(spanTokens)) {
          candidateFolds.add(cand);
          if (candidateFolds.size >= 240) break;
        }
      }
      if (candidateFolds.size >= 240) break;
    }

    if (candidateFolds.size === 0) {
      return {
        query: trimmed,
        wordCount: tokens.length,
        dataSource: "neon-postgres",
        sentenceBreakdown: [],
      };
    }

    const sourceTerms = alias(schema.terms, "sa_src");
    const targetTerms = alias(schema.terms, "sa_tgt");

    const fetchTranslationsForFolds = async (folds: string[]) => {
      if (folds.length === 0) return [];
      return db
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
          srcFold: sourceTerms.termFold,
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
        .where(inArray(sourceTerms.termFold, folds))
        .limit(300);
    };

    const rawFoldArray = Array.from(rawSpanFolds);
    const [initialTransRows, formHits] = await Promise.all([
      fetchTranslationsForFolds(Array.from(candidateFolds)),
      rawFoldArray.length > 0
        ? db
            .select({
              inflectedFold: schema.termForms.inflectedFold,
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
            .where(inArray(schema.termForms.inflectedFold, rawFoldArray))
            .limit(80)
        : Promise.resolve([]),
    ]);

    const extraLemmaFolds: string[] = [];
    const inflectionsByFold = new Map<
      string,
      { lemma: string; lang: LanguageCode; note: string }
    >();

    for (const fh of formHits) {
      const lang = (fh.lang === "tr" ? "tr" : "en") as LanguageCode;
      inflectionsByFold.set(fh.inflectedFold, {
        lemma: fh.lemmaTerm,
        lang,
        note: fh.note ?? "çekimli kelimenin kökü",
      });
      if (!candidateFolds.has(fh.lemmaFold)) {
        candidateFolds.add(fh.lemmaFold);
        extraLemmaFolds.push(fh.lemmaFold);
      }
      // Also support compound headword inflections discovered via term_forms
      for (let i = 0; i < tokens.length; i++) {
        const maxN = Math.min(4, tokens.length - i);
        for (let n = 2; n <= maxN; n++) {
          if (tokens[i + n - 1].fold === fh.inflectedFold) {
            const prefix = tokens
              .slice(i, i + n - 1)
              .map((t) => t.fold)
              .join(" ");
            const compoundFold = `${prefix} ${fh.lemmaFold}`;
            if (!candidateFolds.has(compoundFold)) {
              candidateFolds.add(compoundFold);
              extraLemmaFolds.push(compoundFold);
            }
          }
        }
      }
    }

    const extraTransRows =
      extraLemmaFolds.length > 0
        ? await fetchTranslationsForFolds(extraLemmaFolds)
        : [];
    const allDbRows = [...initialTransRows, ...extraTransRows];

    if (allDbRows.length === 0) {
      const [{ count }] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(schema.terms);
      if (count === 0) {
        return {
          query: trimmed,
          wordCount: tokens.length,
          dataSource: "embedded-corpus",
          sentenceBreakdown: analyzeSentenceEmbedded(trimmed, fallbackLookup),
        };
      }
      return {
        query: trimmed,
        wordCount: tokens.length,
        dataSource: "neon-postgres",
        sentenceBreakdown: [],
      };
    }

    const byFoldEn = new Map<string, TranslationRow[]>();
    const byFoldTr = new Map<string, TranslationRow[]>();

    for (const r of allDbRows) {
      const sLang = (r.srcLang === "tr" ? "tr" : "en") as LanguageCode;
      const tLang = (r.tgtLang === "tr" ? "tr" : "en") as LanguageCode;
      const mapped: TranslationRow = {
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
      };

      if (sLang === "en") {
        const list = byFoldEn.get(r.srcFold) ?? [];
        list.push(mapped);
        byFoldEn.set(r.srcFold, list);
      } else {
        const list = byFoldTr.get(r.srcFold) ?? [];
        list.push(mapped);
        byFoldTr.set(r.srcFold, list);

        const cleanBase = r.srcTerm.replace(/\s*\([^)]*\)\s*/g, "").trim();
        const baseFold = foldTurkish(cleanBase);
        if (baseFold && baseFold !== r.srcFold) {
          const bList = byFoldTr.get(baseFold) ?? [];
          bList.push({ ...mapped, sourceTerm: cleanBase });
          byFoldTr.set(baseFold, bList);
        }
      }
    }

    const sortRows = (rows: TranslationRow[]) =>
      rows.sort(
        (a, b) => a.categoryOrder - b.categoryOrder || a.sortRank - b.sortRank
      );
    for (const rows of byFoldEn.values()) sortRows(rows);
    for (const rows of byFoldTr.values()) sortRows(rows);

    const neonLookup: SentenceLookupIndex = {
      byFoldEn,
      byFoldTr,
      inflectionsByFold,
    };

    return {
      query: trimmed,
      wordCount: tokens.length,
      dataSource: "neon-postgres",
      sentenceBreakdown: analyzeSentenceEmbedded(trimmed, neonLookup),
    };
  } catch (err) {
    console.error("Neon sentence analysis error, serving embedded fallback:", err);
    return {
      query: trimmed,
      wordCount: tokens.length,
      dataSource: "embedded-corpus",
      sentenceBreakdown: analyzeSentenceEmbedded(trimmed, fallbackLookup),
    };
  }
}
