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
  guessFoldedStems,
  stringSimilarity,
  toTurkishLower,
} from "./turkish";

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
  resolvedLemma: ResolvedLemmaInfo | null;
  diacriticCorrectedFrom: string | null;
  enToTr: TranslationRow[];
  trToEn: TranslationRow[];
  compoundsEnToTr: TranslationRow[];
  compoundsTrToEn: TranslationRow[];
  availableCategories: CategoryDef[];
  suggestions: string[];
  totalCount: number;
  dataSource: "neon-postgres" | "embedded-corpus";
}

// --- O(1) Pre-indexed Embedded Corpus (Build-time ISR + Pre-Neon Fallback) ---

interface IndexedCorpus {
  byFoldEn: Map<string, TranslationRow[]>;
  byFoldTr: Map<string, TranslationRow[]>;
  allRowsEnToTr: TranslationRow[];
  allRowsTrToEn: TranslationRow[];
  autocompletePool: AutocompleteItem[];
  inflectionsByFold: Map<string, { lemma: string; lang: LanguageCode; note: string }>;
  uniqueTerms: Array<{ term: string; fold: string; lang: LanguageCode; popularity: number }>;
}

let _corpus: IndexedCorpus | null = null;

function getPosAbbr(pos: number, lang: LanguageCode): string {
  const code = (pos >= 1 && pos <= 8 ? pos : 1) as PosCode;
  return lang === "tr" ? POS_MAP[code].abbrTr : POS_MAP[code].abbrEn;
}

function buildEmbeddedCorpus(): IndexedCorpus {
  if (_corpus) return _corpus;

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

    const enKey = `en:${enFold}`;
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

    const trKey = `tr:${trBaseFold}`;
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

  _corpus = {
    byFoldEn,
    byFoldTr,
    allRowsEnToTr,
    allRowsTrToEn,
    autocompletePool,
    inflectionsByFold,
    uniqueTerms: Array.from(uniqueTermMap.values()),
  };
  return _corpus;
}

function containsWholeWord(haystackFold: string, needleFold: string): boolean {
  if (!needleFold || haystackFold === needleFold) return false;
  const tokens = haystackFold.split(/[\s-]+/);
  return tokens.includes(needleFold);
}

function collectCategories(rows: TranslationRow[]): CategoryDef[] {
  const present = new Set(rows.map((r) => r.categorySlug));
  return CATEGORIES.filter((c) => present.has(c.slug));
}

function searchEmbeddedCorpus(rawQuery: string): DictionarySearchResult {
  const corpus = buildEmbeddedCorpus();
  const trimmed = rawQuery.trim();
  const qFold = foldTurkish(trimmed);
  const qLowerTr = toTurkishLower(trimmed);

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

  // Tier 4: Compound expressions, idioms & phrasal verbs containing the word
  const compoundsEnToTr = corpus.allRowsEnToTr
    .filter((row) => containsWholeWord(foldTurkish(row.sourceTerm), effectiveFold))
    .slice(0, 24);

  const compoundsTrToEn = corpus.allRowsTrToEn
    .filter((row) => containsWholeWord(foldTurkish(row.sourceTerm), effectiveFold))
    .slice(0, 24);

  const allMatched = [
    ...enToTr,
    ...trToEn,
    ...compoundsEnToTr,
    ...compoundsTrToEn,
  ];

  // Canonical display term & diacritic correction detection (e.g. "cagrisim" -> "çağrışım")
  const primaryHeadword =
    trToEn[0]?.sourceTerm ?? enToTr[0]?.sourceTerm ?? trimmed;
  const diacriticCorrectedFrom =
    !resolvedLemma &&
    (trToEn.length > 0 || enToTr.length > 0) &&
    toTurkishLower(primaryHeadword) !== qLowerTr
      ? trimmed
      : null;

  const primaryIpa =
    enToTr.find((r) => r.sourceIpa)?.sourceIpa ??
    trToEn.find((r) => r.targetIpa)?.targetIpa;

  // Fuzzy "Did you mean?" suggestions when zero results
  let suggestions: string[] = [];
  if (allMatched.length === 0 && qFold.length >= 2) {
    suggestions = corpus.uniqueTerms
      .map((item) => ({
        term: item.term,
        score: stringSimilarity(qFold, item.fold),
        popularity: item.popularity,
      }))
      .filter((x) => x.score >= 0.52)
      .sort((a, b) => b.score - a.score || b.popularity - a.popularity)
      .slice(0, 6)
      .map((x) => x.term);
  }

  return {
    query: trimmed,
    normalizedFold: effectiveFold,
    canonicalDisplayTerm: primaryHeadword,
    primaryIpa,
    resolvedLemma,
    diacriticCorrectedFrom,
    enToTr,
    trToEn,
    compoundsEnToTr,
    compoundsTrToEn,
    availableCategories: collectCategories(allMatched),
    suggestions,
    totalCount: allMatched.length,
    dataSource: "embedded-corpus",
  };
}

/**
 * Queries Neon Serverless Postgres when DATABASE_URL is configured;
 * seamlessly falls back to the embedded corpus when unconfigured or empty.
 */
export async function searchDictionary(
  rawQuery: string
): Promise<DictionarySearchResult> {
  const trimmed = rawQuery.trim();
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
      dataSource: getDb() ? "neon-postgres" : "embedded-corpus",
    };
  }

  const db = getDb();
  if (!db) {
    return searchEmbeddedCorpus(trimmed);
  }

  try {
    const sourceTerms = alias(schema.terms, "source_terms");
    const targetTerms = alias(schema.terms, "target_terms");
    const qFold = foldTurkish(trimmed);
    const qLowerTr = toTurkishLower(trimmed);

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
    const compoundDbRows = await db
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
        return searchEmbeddedCorpus(trimmed);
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

    const enToTr = mappedDirect.filter((r) => r.sourceLang === "en");
    const trToEn = mappedDirect.filter((r) => r.sourceLang === "tr");
    const compoundsEnToTr = mappedCompounds.filter((r) => r.sourceLang === "en");
    const compoundsTrToEn = mappedCompounds.filter((r) => r.sourceLang === "tr");

    const allMatched = [
      ...enToTr,
      ...trToEn,
      ...compoundsEnToTr,
      ...compoundsTrToEn,
    ];

    let suggestions: string[] = [];
    if (allMatched.length === 0 && qFold.length >= 2) {
      const fuzzyRows = await db
        .select({ term: schema.terms.term })
        .from(schema.terms)
        .where(sql`similarity(${schema.terms.termFold}, ${qFold}) > 0.38`)
        .orderBy(sql`similarity(${schema.terms.termFold}, ${qFold}) DESC`)
        .limit(6);
      suggestions = Array.from(new Set(fuzzyRows.map((r) => r.term)));
    }

    const primaryHeadword =
      trToEn[0]?.sourceTerm ?? enToTr[0]?.sourceTerm ?? trimmed;
    const diacriticCorrectedFrom =
      !resolvedLemma &&
      (trToEn.length > 0 || enToTr.length > 0) &&
      toTurkishLower(primaryHeadword) !== qLowerTr
        ? trimmed
        : null;

    const primaryIpa =
      enToTr.find((r) => r.sourceIpa)?.sourceIpa ??
      trToEn.find((r) => r.targetIpa)?.targetIpa;

    return {
      query: trimmed,
      normalizedFold: effectiveFold,
      canonicalDisplayTerm: primaryHeadword,
      primaryIpa,
      resolvedLemma,
      diacriticCorrectedFrom,
      enToTr,
      trToEn,
      compoundsEnToTr,
      compoundsTrToEn,
      availableCategories: collectCategories(allMatched),
      suggestions,
      totalCount: allMatched.length,
      dataSource: "neon-postgres",
    };
  } catch (err) {
    console.error("Neon query error, serving embedded fallback:", err);
    return searchEmbeddedCorpus(trimmed);
  }
}

/**
 * Bidirectional <20ms autocomplete matching prefix and Turkish diacritic-folded prefix.
 */
export async function autocompleteTerms(
  rawPrefix: string,
  limit = 8
): Promise<AutocompleteItem[]> {
  const prefixFold = foldTurkish(rawPrefix);
  if (!prefixFold) return [];

  const corpus = buildEmbeddedCorpus();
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
      // Fall through to embedded pool
    }
  }

  const startsWith: AutocompleteItem[] = [];
  const contains: AutocompleteItem[] = [];

  for (const item of corpus.autocompletePool) {
    const f = foldTurkish(item.term);
    if (f.startsWith(prefixFold)) {
      startsWith.push(item);
    } else if (prefixFold.length >= 2 && f.includes(prefixFold)) {
      contains.push(item);
    }
  }

  return [...startsWith, ...contains].slice(0, limit);
}

/**
 * Returns top headwords for static build-time prerendering (generateStaticParams) and sitemap.xml.
 */
export function getAllIndexedHeadwords(): Array<{
  term: string;
  lang: LanguageCode;
  popularity: number;
}> {
  const corpus = buildEmbeddedCorpus();
  return corpus.uniqueTerms
    .slice()
    .sort((a, b) => b.popularity - a.popularity);
}
