import {
  CATEGORIES,
  POS_MAP,
  SEED_PAIRS,
  type CategoryDef,
  type LanguageCode,
  type PosCode,
  type SeedPair,
} from "@/data/seed-lexicon";
import { foldTurkish, guessFoldedStems, stringSimilarity } from "./turkish";
import {
  getCategoryDefById,
  getPosAbbrByCode,
  isSqliteLexiconAvailable,
  sqliteGetCategoryCatalog,
  sqliteGetCategoryEntries,
  sqliteCategoryLetters,
  sqliteGetDailyPools,
  sqliteGetRelatedTerms,
  sqliteLookupByEnFold,
  sqliteLookupByTrFold,
} from "./sqlite-lexicon";

export interface DailyPick {
  dateKey: string;
  word: {
    term: string;
    lang: "tr" | "en";
    ipa?: string;
    posAbbr: string;
    categoryTr: string;
    targetTerm: string;
    exampleEn?: string;
    exampleTr?: string;
  };
  idiom: {
    term: string;
    targetTerm: string;
    categoryTr: string;
    exampleEn?: string;
    exampleTr?: string;
  };
}

export interface CategorySummary {
  id: number;
  slug: string;
  nameTr: string;
  nameEn: string;
  count: number;
  sampleTerms: string[];
  letterCounts?: Record<string, number>;
}

export interface CategoryEntry {
  id: string;
  en: string;
  enPosAbbr: string;
  enIpa?: string;
  tr: string;
  trPosAbbr: string;
  popularity: number;
  exampleEn?: string;
  exampleTr?: string;
}

export interface RelatedTermItem {
  term: string;
  previewTarget: string;
  categoryTr: string;
  lang: "tr" | "en";
}

interface CatalogCache {
  seedPairCount: number;
  categoriesBySlug: Map<string, CategoryDef>;
  catalog: CategorySummary[];
  entriesBySlug: Map<string, CategoryEntry[]>;
  wordPool: SeedPair[];
  idiomPool: SeedPair[];
  enFoldIndex: Map<string, SeedPair[]>;
  trFoldIndex: Map<string, SeedPair[]>;
  tokenIndex: Map<string, SeedPair[]>;
  uniqueTerms: Array<{
    term: string;
    fold: string;
    previewTarget: string;
    categorySlug: string;
    categoryTr: string;
    lang: LanguageCode;
    popularity: number;
  }>;
}

const GENERIC_CATEGORIES = new Set(["common", "general"]);

let _catalogCache: CatalogCache | null = null;

function cleanHeadword(term: string): string {
  return term.replace(/\s*\([^)]*\)\s*/g, "").trim() || term.trim();
}

function getPosAbbr(pos: PosCode | number, lang: LanguageCode): string {
  const safeCode = (pos >= 1 && pos <= 10 ? pos : 1) as PosCode;
  return lang === "tr" ? POS_MAP[safeCode].abbrTr : POS_MAP[safeCode].abbrEn;
}

function fnv1a32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Formats a Date into Europe/Istanbul calendar date (`YYYY-MM-DD`).
 */
export function getIstanbulDateKey(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Istanbul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const year = parts.find((p) => p.type === "year")?.value ?? "2026";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

function getCatalogCache(): CatalogCache {
  if (_catalogCache && _catalogCache.seedPairCount === SEED_PAIRS.length) {
    return _catalogCache;
  }

  const orderedCategories = [...CATEGORIES].sort(
    (a, b) => a.displayOrder - b.displayOrder
  );
  const categoriesBySlug = new Map<string, CategoryDef>(
    orderedCategories.map((c) => [c.slug, c])
  );

  const rawBySlug = new Map<string, Array<{ pair: SeedPair; idx: number }>>();
  for (const cat of orderedCategories) {
    rawBySlug.set(cat.slug, []);
  }

  const enFoldIndex = new Map<string, SeedPair[]>();
  const trFoldIndex = new Map<string, SeedPair[]>();
  const tokenIndex = new Map<string, SeedPair[]>();
  const uniqueTermMap = new Map<
    string,
    {
      term: string;
      fold: string;
      previewTarget: string;
      categorySlug: string;
      categoryTr: string;
      lang: LanguageCode;
      popularity: number;
    }
  >();

  const richWordPool: SeedPair[] = [];
  const exampleWordPool: SeedPair[] = [];
  const fallbackWordPool: SeedPair[] = [];

  const richIdiomPool: SeedPair[] = [];
  const fallbackIdiomPool: SeedPair[] = [];

  SEED_PAIRS.forEach((pair, idx) => {
    const cat = categoriesBySlug.get(pair.cat) ?? orderedCategories[1];
    const bucket = rawBySlug.get(cat.slug);
    if (bucket) {
      bucket.push({ pair, idx });
    }

    const isIdiomOrPhrasal =
      pair.cat === "idiom" ||
      pair.cat === "phrasal" ||
      pair.enPos === 5 ||
      pair.enPos === 6;

    const hasExamples = Boolean(pair.exEn && pair.exTr);

    if (isIdiomOrPhrasal) {
      if (pair.cat === "idiom" && pair.enPos === 6 && pair.en.includes(" ")) {
        if (hasExamples) richIdiomPool.push(pair);
        fallbackIdiomPool.push(pair);
      }
    } else {
      if (hasExamples && pair.enIpa) {
        richWordPool.push(pair);
      } else if (hasExamples) {
        exampleWordPool.push(pair);
      }
      fallbackWordPool.push(pair);
    }

    const enFold = foldTurkish(pair.en);
    const cleanTr = cleanHeadword(pair.tr);
    const trFold = foldTurkish(pair.tr);
    const trBaseFold = foldTurkish(cleanTr);
    const pop = pair.popularity ?? 850;

    if (enFold) {
      const list = enFoldIndex.get(enFold) ?? [];
      list.push(pair);
      enFoldIndex.set(enFold, list);

      const enKey = `en:${enFold}`;
      const existingEn = uniqueTermMap.get(enKey);
      if (!existingEn || pop > existingEn.popularity) {
        uniqueTermMap.set(enKey, {
          term: pair.en,
          fold: enFold,
          previewTarget: cleanTr,
          categorySlug: cat.slug,
          categoryTr: cat.nameTr,
          lang: "en",
          popularity: pop,
        });
      }
    }

    if (trBaseFold) {
      const list = trFoldIndex.get(trBaseFold) ?? [];
      list.push(pair);
      trFoldIndex.set(trBaseFold, list);

      const trKey = `tr:${trBaseFold}`;
      const existingTr = uniqueTermMap.get(trKey);
      if (!existingTr || pop > existingTr.popularity) {
        uniqueTermMap.set(trKey, {
          term: cleanTr,
          fold: trBaseFold,
          previewTarget: pair.en,
          categorySlug: cat.slug,
          categoryTr: cat.nameTr,
          lang: "tr",
          popularity: pop,
        });
      }
    }

    if (trFold && trFold !== trBaseFold) {
      const list = trFoldIndex.get(trFold) ?? [];
      list.push(pair);
      trFoldIndex.set(trFold, list);
    }

    const tokens = new Set<string>();
    for (const tok of enFold.split(/[\s-]+/)) {
      if (tok.length >= 3) tokens.add(tok);
    }
    for (const tok of trBaseFold.split(/[\s-]+/)) {
      if (tok.length >= 3) tokens.add(tok);
    }
    for (const tok of tokens) {
      const tList = tokenIndex.get(tok);
      if (tList) {
        tList.push(pair);
      } else {
        tokenIndex.set(tok, [pair]);
      }
    }
  });

  const catalog: CategorySummary[] = [];
  const entriesBySlug = new Map<string, CategoryEntry[]>();

  for (const cat of orderedCategories) {
    const items = rawBySlug.get(cat.slug) ?? [];
    const sorted = [...items].sort((a, b) => {
      const popDiff = (b.pair.popularity ?? 850) - (a.pair.popularity ?? 850);
      if (popDiff !== 0) return popDiff;
      return a.pair.en.localeCompare(b.pair.en, "en");
    });

    const entries: CategoryEntry[] = sorted.map(({ pair, idx }) => ({
      id: `cat-${cat.slug}-${idx}`,
      en: pair.en,
      enPosAbbr: getPosAbbr(pair.enPos, "en"),
      enIpa: pair.enIpa,
      tr: pair.tr,
      trPosAbbr: getPosAbbr(pair.trPos, "tr"),
      popularity: pair.popularity ?? 850,
      exampleEn: pair.exEn,
      exampleTr: pair.exTr,
    }));

    const sampleTerms: string[] = [];
    const seenSamples = new Set<string>();
    for (const entry of entries) {
      const fold = foldTurkish(entry.en);
      if (!fold || seenSamples.has(fold)) continue;
      seenSamples.add(fold);
      sampleTerms.push(entry.en);
      if (sampleTerms.length >= 4) break;
    }

    catalog.push({
      id: cat.id,
      slug: cat.slug,
      nameTr: cat.nameTr,
      nameEn: cat.nameEn,
      count: entries.length,
      sampleTerms,
    });

    entriesBySlug.set(cat.slug, entries);
  }

  const wordPool =
    richWordPool.length > 0
      ? richWordPool
      : exampleWordPool.length > 0
        ? exampleWordPool
        : fallbackWordPool.length > 0
          ? fallbackWordPool
          : SEED_PAIRS;

  const idiomPool =
    richIdiomPool.length > 0
      ? richIdiomPool
      : fallbackIdiomPool.length > 0
        ? fallbackIdiomPool
        : SEED_PAIRS;

  _catalogCache = {
    seedPairCount: SEED_PAIRS.length,
    categoriesBySlug,
    catalog,
    entriesBySlug,
    wordPool,
    idiomPool,
    enFoldIndex,
    trFoldIndex,
    tokenIndex,
    uniqueTerms: Array.from(uniqueTermMap.values()).sort(
      (a, b) => b.popularity - a.popularity || a.term.localeCompare(b.term, "tr")
    ),
  };

  return _catalogCache;
}

/**
 * Deterministically picks a rich Word of the Day and Idiom/Phrasal Verb of the Day
 * based on the Europe/Istanbul calendar date (`YYYY-MM-DD`).
 *
 * Accepts an explicit `dateKey` string (either as 2nd parameter or as 1st parameter)
 * so Next.js 16 `"use cache"` / static prerender callers avoid calling `new Date()` directly.
 */
export function getDailyPick(
  date?: Date | string,
  dateKey?: string
): DailyPick {
  const resolvedDateKey =
    dateKey?.trim() ||
    (typeof date === "string" && date.trim()
      ? date.trim()
      : getIstanbulDateKey(date instanceof Date ? date : new Date()));

  if (isSqliteLexiconAvailable()) {
    const pools = sqliteGetDailyPools();
    if (pools && pools.words.length > 0 && pools.idioms.length > 0) {
      const wIdx = fnv1a32(`tilmac:daily-word:${resolvedDateKey}`) % pools.words.length;
      const w = pools.words[wIdx];
      const wCat = getCategoryDefById(w.catId);

      let iIdx = fnv1a32(`tilmac:daily-idiom:${resolvedDateKey}`) % pools.idioms.length;
      let idm = pools.idioms[iIdx];
      if (pools.idioms.length > 1 && idm.enFold === w.enFold) {
        iIdx = (iIdx + 1) % pools.idioms.length;
        idm = pools.idioms[iIdx];
      }
      const iCat = getCategoryDefById(idm.catId);

      return {
        dateKey: resolvedDateKey,
        word: {
          term: w.en,
          lang: "en",
          ipa: w.enIpa ?? undefined,
          posAbbr: getPosAbbrByCode(w.enPos, "en"),
          categoryTr: wCat.nameTr,
          targetTerm: w.tr,
          exampleEn: w.exEn ?? undefined,
          exampleTr: w.exTr ?? undefined,
        },
        idiom: {
          term: idm.en,
          targetTerm: idm.tr,
          categoryTr: iCat.nameTr,
          exampleEn: idm.exEn ?? undefined,
          exampleTr: idm.exTr ?? undefined,
        },
      };
    }
  }

  const cache = getCatalogCache();

  const wordIdx = fnv1a32(`tilmac:daily-word:${resolvedDateKey}`) % cache.wordPool.length;
  const wordPair = cache.wordPool[wordIdx];
  const wordCat = cache.categoriesBySlug.get(wordPair.cat);

  let idiomIdx =
    fnv1a32(`tilmac:daily-idiom:${resolvedDateKey}`) % cache.idiomPool.length;
  let idiomPair = cache.idiomPool[idiomIdx];
  if (
    cache.idiomPool.length > 1 &&
    idiomPair.en === wordPair.en &&
    idiomPair.tr === wordPair.tr
  ) {
    idiomIdx = (idiomIdx + 1) % cache.idiomPool.length;
    idiomPair = cache.idiomPool[idiomIdx];
  }
  const idiomCat = cache.categoriesBySlug.get(idiomPair.cat);

  return {
    dateKey: resolvedDateKey,
    word: {
      term: wordPair.en,
      lang: "en",
      ipa: wordPair.enIpa,
      posAbbr: getPosAbbr(wordPair.enPos, "en"),
      categoryTr: wordCat?.nameTr ?? "Genel",
      targetTerm: wordPair.tr,
      exampleEn: wordPair.exEn,
      exampleTr: wordPair.exTr,
    },
    idiom: {
      term: idiomPair.en,
      targetTerm: idiomPair.tr,
      categoryTr: idiomCat?.nameTr ?? "Deyim",
      exampleEn: idiomPair.exEn,
      exampleTr: idiomPair.exTr,
    },
  };
}

/**
 * Returns all 18 specialized categories with real pair counts and 4 top sample terms.
 */
export function getCategoryCatalog(): CategorySummary[] {
  if (isSqliteLexiconAvailable()) {
    const sqCat = sqliteGetCategoryCatalog();
    if (sqCat && sqCat.length > 0) {
      return sqCat.map((c) => ({
        id: c.id,
        slug: c.slug,
        nameTr: c.nameTr,
        nameEn: c.nameEn,
        count: c.count,
        sampleTerms: c.sampleTerms,
      }));
    }
  }
  return getCatalogCache().catalog;
}

/**
 * Returns category metadata and top entries belonging to the given category slug.
 */
export function getCategoryDetails(
  slug: string
): { category: CategorySummary; entries: CategoryEntry[] } | null {
  const normalized = slug.trim().toLowerCase();
  if (!normalized) return null;

  if (isSqliteLexiconAvailable()) {
    const sq = sqliteGetCategoryEntries(normalized, { limit: 80 });
    if (sq) {
      return {
        category: {
          id: sq.category.id,
          slug: sq.category.slug,
          nameTr: sq.category.nameTr,
          nameEn: sq.category.nameEn,
          count: sq.category.count,
          sampleTerms: sq.category.sampleTerms,
          letterCounts: sqliteCategoryLetters(sq.category.id),
        },
        entries: sq.entries.map((p) => ({
          id: `sq-cat-${p.id}`,
          en: p.en,
          enPosAbbr: getPosAbbrByCode(p.enPos, "en"),
          enIpa: p.enIpa ?? undefined,
          tr: p.tr,
          trPosAbbr: getPosAbbrByCode(p.trPos, "tr"),
          popularity: p.popularity,
          exampleEn: p.exEn ?? undefined,
          exampleTr: p.exTr ?? undefined,
        })),
      };
    }
  }

  const cache = getCatalogCache();
  const category = cache.catalog.find((c) => c.slug === normalized);
  if (!category) return null;

  const entries = cache.entriesBySlug.get(normalized) ?? [];
  return { category, entries };
}

/**
 * Returns up to `limit` related terms sharing semantic domain, category, or lexical root.
 */
export function getRelatedTerms(
  rawQuery: string,
  limit = 8
): RelatedTermItem[] {
  const safeLimit = Math.max(1, Math.min(limit, 24));
  const trimmed = rawQuery.trim();
  const qFold = foldTurkish(trimmed);

  if (qFold && isSqliteLexiconAvailable()) {
    const enHits = sqliteLookupByEnFold(qFold, 12);
    const trHits = sqliteLookupByTrFold(qFold, 12);
    const catIds = Array.from(
      new Set([...enHits, ...trHits].map((p) => p.catId))
    ).sort((a, b) => (a <= 2 ? 1 : 0) - (b <= 2 ? 1 : 0));
    if (catIds.length > 0) {
      const sqRelated = sqliteGetRelatedTerms(qFold, catIds, safeLimit);
      if (sqRelated.length > 0) {
        return sqRelated;
      }
    }
  }

  const cache = getCatalogCache();

  if (!qFold) {
    return cache.uniqueTerms.slice(0, safeLimit).map((item) => ({
      term: item.term,
      previewTarget: item.previewTarget,
      categoryTr: item.categoryTr,
      lang: item.lang,
    }));
  }

  let effectiveFold = qFold;
  let directEn = cache.enFoldIndex.get(effectiveFold) ?? [];
  let directTr = cache.trFoldIndex.get(effectiveFold) ?? [];

  if (directEn.length === 0 && directTr.length === 0 && qFold.length >= 3) {
    const stems = guessFoldedStems(trimmed);
    for (const stem of stems) {
      const hitEn = cache.enFoldIndex.get(stem) ?? [];
      const hitTr = cache.trFoldIndex.get(stem) ?? [];
      if (hitEn.length > 0 || hitTr.length > 0) {
        effectiveFold = stem;
        directEn = hitEn;
        directTr = hitTr;
        break;
      }
    }
  }

  const matchedPairs = [...directEn, ...directTr];
  const preferredLang: LanguageCode | null =
    directTr.length > 0 && directEn.length === 0
      ? "tr"
      : directEn.length > 0 && directTr.length === 0
        ? "en"
        : null;

  const excludedFolds = new Set<string>([qFold, effectiveFold]);
  const matchedCats = new Set<string>();
  const sharedTokens = new Set<string>();
  const targetFolds = new Set<string>();

  for (const tok of effectiveFold.split(/[\s-]+/)) {
    if (tok.length >= 3) sharedTokens.add(tok);
  }

  for (const pair of matchedPairs) {
    matchedCats.add(pair.cat);
    const enF = foldTurkish(pair.en);
    const trF = foldTurkish(cleanHeadword(pair.tr));
    if (enF && enF !== effectiveFold) targetFolds.add(enF);
    if (trF && trF !== effectiveFold) targetFolds.add(trF);
    for (const tok of enF.split(/[\s-]+/)) {
      if (tok.length >= 4) sharedTokens.add(tok);
    }
    for (const tok of trF.split(/[\s-]+/)) {
      if (tok.length >= 4) sharedTokens.add(tok);
    }
  }

  interface CandidateScore {
    term: string;
    fold: string;
    previewTarget: string;
    categorySlug: string;
    categoryTr: string;
    lang: LanguageCode;
    score: number;
  }

  const scoredByKey = new Map<string, CandidateScore>();

  const registerCandidate = (
    pair: SeedPair,
    lang: LanguageCode,
    baseScore: number
  ) => {
    const cleanTr = cleanHeadword(pair.tr);
    const term = lang === "en" ? pair.en : cleanTr;
    const previewTarget = lang === "en" ? cleanTr : pair.en;
    const fold = foldTurkish(term);
    if (!fold || excludedFolds.has(fold)) return;

    const cat = cache.categoriesBySlug.get(pair.cat);
    const catTr = cat?.nameTr ?? "Genel";
    const key = `${lang}:${fold}`;
    const popBonus = (pair.popularity ?? 850) / 100;
    const langBonus = preferredLang === lang ? 6 : 0;
    const totalScore = baseScore + popBonus + langBonus;

    const existing = scoredByKey.get(key);
    if (!existing || totalScore > existing.score) {
      scoredByKey.set(key, {
        term,
        fold,
        previewTarget,
        categorySlug: pair.cat,
        categoryTr: catTr,
        lang,
        score: totalScore,
      });
    }
  };

  // 1. Direct lexical root / multi-word compounds containing query tokens
  for (const token of sharedTokens) {
    const hits = cache.tokenIndex.get(token) ?? [];
    for (const pair of hits) {
      const enFold = foldTurkish(pair.en);
      const trFold = foldTurkish(cleanHeadword(pair.tr));
      const isDirectRootEn =
        enFold !== effectiveFold &&
        (enFold.startsWith(`${effectiveFold} `) ||
          enFold.endsWith(` ${effectiveFold}`) ||
          enFold.includes(` ${effectiveFold} `));
      const isDirectRootTr =
        trFold !== effectiveFold &&
        (trFold.startsWith(`${effectiveFold} `) ||
          trFold.endsWith(` ${effectiveFold}`) ||
          trFold.includes(` ${effectiveFold} `));
      const inSameCat = matchedCats.has(pair.cat);

      if (isDirectRootEn) {
        registerCandidate(pair, "en", inSameCat ? 92 : 84);
      } else if (enFold.split(/[\s-]+/).includes(token) && inSameCat) {
        registerCandidate(pair, "en", 56);
      }

      if (isDirectRootTr) {
        registerCandidate(pair, "tr", inSameCat ? 92 : 84);
      } else if (trFold.split(/[\s-]+/).includes(token) && inSameCat) {
        registerCandidate(pair, "tr", 56);
      }
    }
  }

  // 2. Co-translations & synonym cluster (strongly favor same category to avoid accidental polysemy drift)
  for (const targetFold of targetFolds) {
    for (const pair of cache.enFoldIndex.get(targetFold) ?? []) {
      const inSameCat = matchedCats.has(pair.cat);
      registerCandidate(pair, "tr", inSameCat ? 76 : 34);
      registerCandidate(pair, "en", inSameCat ? 64 : 28);
    }
    for (const pair of cache.trFoldIndex.get(targetFold) ?? []) {
      const inSameCat = matchedCats.has(pair.cat);
      registerCandidate(pair, "en", inSameCat ? 76 : 34);
      registerCandidate(pair, "tr", inSameCat ? 64 : 28);
    }
  }

  // 3. Same domain / specialized categories
  for (const catSlug of matchedCats) {
    const catEntries = cache.entriesBySlug.get(catSlug) ?? [];
    const catScore = GENERIC_CATEGORIES.has(catSlug) ? 20 : 54;
    const sampleCap = Math.min(catEntries.length, 48);
    for (let i = 0; i < sampleCap; i++) {
      const entry = catEntries[i];
      const syntheticPair: SeedPair = {
        en: entry.en,
        enPos: 1,
        tr: entry.tr,
        trPos: 1,
        cat: catSlug,
        popularity: entry.popularity,
      };
      const targetLang: LanguageCode = preferredLang ?? "en";
      registerCandidate(syntheticPair, targetLang, catScore);
    }
  }

  // 4. Fallback fuzzy similarity when query isn't indexed directly
  if (scoredByKey.size < safeLimit) {
    for (const item of cache.uniqueTerms) {
      if (excludedFolds.has(item.fold)) continue;
      if (Math.abs(item.fold.length - effectiveFold.length) > 4) continue;
      const sim = stringSimilarity(effectiveFold, item.fold);
      if (sim >= 0.45) {
        const key = `${item.lang}:${item.fold}`;
        const score = sim * 50 + item.popularity / 120;
        const existing = scoredByKey.get(key);
        if (!existing || score > existing.score) {
          scoredByKey.set(key, {
            term: item.term,
            fold: item.fold,
            previewTarget: item.previewTarget,
            categorySlug: item.categorySlug,
            categoryTr: item.categoryTr,
            lang: item.lang,
            score,
          });
        }
      }
    }
  }

  const ranked = Array.from(scoredByKey.values()).sort(
    (a, b) => b.score - a.score || a.term.localeCompare(b.term, "tr")
  );

  // Deduplicate by folded term across both languages and encourage category variety
  const results: RelatedTermItem[] = [];
  const seenFold = new Set<string>(excludedFolds);
  const perCatCount = new Map<string, number>();
  const maxPerCat = matchedCats.size > 1 ? 3 : safeLimit;

  for (const item of ranked) {
    if (seenFold.has(item.fold)) continue;
    const catUsed = perCatCount.get(item.categorySlug) ?? 0;
    if (catUsed >= maxPerCat && ranked.length > safeLimit * 2) continue;
    seenFold.add(item.fold);
    perCatCount.set(item.categorySlug, catUsed + 1);
    results.push({
      term: item.term,
      previewTarget: item.previewTarget,
      categoryTr: item.categoryTr,
      lang: item.lang,
    });
    if (results.length >= safeLimit) break;
  }

  // Fill remainder if diversity cap held anything back
  if (results.length < safeLimit) {
    for (const item of ranked) {
      if (seenFold.has(item.fold)) continue;
      seenFold.add(item.fold);
      results.push({
        term: item.term,
        previewTarget: item.previewTarget,
        categoryTr: item.categoryTr,
        lang: item.lang,
      });
      if (results.length >= safeLimit) break;
    }
  }

  return results;
}
