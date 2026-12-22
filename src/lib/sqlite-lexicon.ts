import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { CATEGORIES, POS_MAP, type CategoryDef, type LanguageCode, type PosCode } from "@/data/seed-lexicon";
import { foldTurkish, lookupText, spellingPriority, spelling, isCircumflexVariant } from "./turkish";

interface SqliteStatement {
  all(...params: unknown[]): Record<string, unknown>[];
  get(...params: unknown[]): Record<string, unknown> | undefined;
}

interface SqliteDatabase {
  prepare(sql: string): SqliteStatement;
  exec(sql: string): void;
  close(): void;
}

interface NodeSqliteModule {
  DatabaseSync: new (
    location: string,
    options?: { readOnly?: boolean }
  ) => SqliteDatabase;
}

export interface SqlitePairRecord {
  id: number;
  en: string;
  enFold: string;
  enPos: number;
  enIpa: string | null;
  tr: string;
  trClean: string;
  trFold: string;
  trPos: number;
  catId: number;
  sortRank: number;
  popularity: number;
  tier: number;
  exEn: string | null;
  exTr: string | null;
}

export interface SqliteLexiconStats {
  version: string;
  pairsCount: number;
  directionalSenses: number;
  headwordsCount: number;
  sitemapCount: number;
  compoundsCount: number;
  examplesCount: number;
  inflectionsCount: number;
  sources: string;
}

export interface SqliteHeadwordRecord {
  term: string;
  termFold: string;
  lang: LanguageCode;
  pos: number;
  previewTarget: string;
  categoryTr: string;
  popularity: number;
  isCompound: boolean;
}

export interface SqliteCategorySummary {
  id: number;
  slug: string;
  nameTr: string;
  nameEn: string;
  displayOrder: number;
  count: number;
  sampleTerms: string[];
}

const CAT_BY_ID = new Map<number, CategoryDef>(CATEGORIES.map((c) => [c.id, c]));

let _db: SqliteDatabase | null | undefined = undefined;
let _stmts: {
  metaAll: SqliteStatement;
  byEnFold: SqliteStatement;
  byTrFold: SqliteStatement;
  compounds: SqliteStatement;
  inflectionAny: SqliteStatement;
  autocompleteShort: SqliteStatement | null;
  autocompleteRange: SqliteStatement;
  exactTerms: SqliteStatement;
  autocompleteContains: SqliteStatement;
  fuzzyPrefix2: SqliteStatement;
  fuzzyPrefix1: SqliteStatement;
  categoriesAll: SqliteStatement;
  categoryBySlug: SqliteStatement;
  topHeadwords: SqliteStatement;
  relatedByCat: SqliteStatement;
  dailyWords: SqliteStatement;
  dailyIdioms: SqliteStatement;
} | null = null;

function resolveSqlitePath(): string | null {
  const cwd = process.cwd();
  const gzCandidates = [
    path.join(cwd, "data", "tilmac-reviewed.sqlite.pack"),
    path.join(cwd, "data", "tilmac-reviewed.sqlite.gz"),
    path.join(cwd, "data", "tilmac-lexicon.sqlite.gz"),
    path.join(cwd, ".next", "server", "data", "tilmac-lexicon.sqlite.gz"),
  ];
  const gzPath = gzCandidates.find((p) =>
    fs.existsSync(/*turbopackIgnore: true*/ p)
  );
  if (!gzPath) return null;

  const stat = fs.statSync(/*turbopackIgnore: true*/ gzPath);
  const tmpTarget = path.join(
    os.tmpdir(),
    `tilmac-lexicon-v10-${stat.size}-${Math.trunc(stat.mtimeMs)}.sqlite`
  );
  if (fs.existsSync(/*turbopackIgnore: true*/ tmpTarget)) {
    return tmpTarget;
  }

  // Atomic decompression to /tmp so concurrent Fluid Compute cold-start requests stay safe
  const tmpStaging = `${tmpTarget}.${process.pid}.${Date.now()}.tmp`;
  try {
    const compressed = fs.readFileSync(/*turbopackIgnore: true*/ gzPath);
    // The build and runtime use the same Node version. Older releases and
    // original archives use gzip. Node 22.15+ can use the smaller Zstd copy.
    const raw = compressed[0] === 0x1f
      ? zlib.gunzipSync(compressed)
      : (zlib as typeof zlib & { zstdDecompressSync: (input: Buffer) => Buffer }).zstdDecompressSync(compressed);
    fs.writeFileSync(/*turbopackIgnore: true*/ tmpStaging, raw);
    fs.renameSync(/*turbopackIgnore: true*/ tmpStaging, tmpTarget);
    return tmpTarget;
  } catch (err) {
    try {
      if (fs.existsSync(/*turbopackIgnore: true*/ tmpStaging)) {
        fs.unlinkSync(/*turbopackIgnore: true*/ tmpStaging);
      }
    } catch {
      // ignore cleanup error
    }
    if (fs.existsSync(/*turbopackIgnore: true*/ tmpTarget)) return tmpTarget;
    console.error("SQLite lexicon decompression failed:", err);
    return null;
  }
}

function getSqliteDb(): SqliteDatabase | null {
  if (_db !== undefined) return _db;

  try {
    const getBuiltin = (
      process as unknown as {
        getBuiltinModule?: (name: string) => unknown;
      }
    ).getBuiltinModule;
    if (typeof getBuiltin !== "function") {
      _db = null;
      return null;
    }
    const sqliteMod = getBuiltin("node:sqlite") as NodeSqliteModule | undefined;
    if (!sqliteMod?.DatabaseSync) {
      _db = null;
      return null;
    }

    const dbPath = resolveSqlitePath();
    if (!dbPath) {
      _db = null;
      return null;
    }

    const db = new sqliteMod.DatabaseSync(dbPath, { readOnly: true });
    _db = db;
    const indexed = db.prepare("SELECT 1 FROM sqlite_schema WHERE name='short_prefixes'").get();
    const innerPrefixes = db.prepare("SELECT 1 FROM sqlite_schema WHERE name='inner_prefixes'").get();

    _stmts = {
      metaAll: db.prepare("SELECT key, value FROM meta"),
      byEnFold: db.prepare(`
        SELECT p.id, p.en, p.en_fold, p.en_pos, p.en_ipa, p.tr, p.tr_clean, p.tr_fold, p.tr_pos,
               p.cat_id, p.sort_rank, p.popularity, p.tier, p.ex_en, p.ex_tr
        FROM pairs p
        JOIN categories c ON c.id = p.cat_id
        WHERE p.en_fold = ?
        ORDER BY p.tier ASC, c.display_order ASC, p.sort_rank ASC, p.popularity DESC
        LIMIT ?
      `),
      byTrFold: db.prepare(`
        SELECT p.id, p.en, p.en_fold, p.en_pos, p.en_ipa, p.tr, p.tr_clean, p.tr_fold, p.tr_pos,
               p.cat_id, p.sort_rank, p.popularity, p.tier, p.ex_en, p.ex_tr
        FROM pairs p
        JOIN categories c ON c.id = p.cat_id
        WHERE p.tr_fold = ?
        ORDER BY p.tier ASC, c.display_order ASC, p.sort_rank ASC, p.popularity DESC
        LIMIT ?
      `),
      compounds: db.prepare(`
        SELECT p.id, p.en, p.en_fold, p.en_pos, p.en_ipa, p.tr, p.tr_clean, p.tr_fold, p.tr_pos,
               p.cat_id, p.sort_rank, p.popularity, p.tier, p.ex_en, p.ex_tr
        FROM compound_tokens ct
        JOIN pairs p ON p.id = ct.pair_id
        WHERE ct.token_fold = ? AND ct.lang = ?
        ORDER BY ${indexed ? "ct.tier, ct.popularity DESC, ct.pair_id" : "p.tier, ct.popularity DESC, p.id"}
        LIMIT ?
      `),
      inflectionAny: db.prepare(`
        SELECT inflected_fold, lang, lemma_fold, lemma_term, note
        FROM inflections
        WHERE inflected_fold = ?
        LIMIT 2
      `),
      autocompleteShort: indexed ? db.prepare(`
        SELECT h.* FROM short_prefixes s JOIN headwords h ON h.id = s.id
        WHERE s.prefix = ?
        ORDER BY s.popularity DESC, s.id
        LIMIT ?
      `) : null,
      autocompleteRange: db.prepare(`
        SELECT term, term_fold, lang, pos, preview_target, category_tr, popularity, is_compound
        FROM headwords
        WHERE term_fold >= ? AND term_fold < ?
        ORDER BY popularity DESC, id
        LIMIT ?
      `),
      exactTerms: db.prepare(`
        SELECT term, term_fold, lang, pos, preview_target, category_tr, popularity, is_compound
        FROM headwords WHERE term_fold = ? ORDER BY popularity DESC
      `),
      autocompleteContains: innerPrefixes ? db.prepare(`
        WITH query(q) AS (SELECT ?)
        SELECT h.* FROM query
        JOIN inner_prefixes s ON s.prefix = substr(q,1,3)
        JOIN headwords h ON h.id = s.id
        WHERE instr(h.term_fold, ' ' || q) > 0
        ORDER BY h.popularity DESC, length(h.term), h.id
        LIMIT ?
      `) : db.prepare(`
        SELECT term, term_fold, lang, pos, preview_target, category_tr, popularity, is_compound
        FROM headwords
        WHERE instr(term_fold, ' ' || ?) > 0
        ORDER BY popularity DESC, length(term), id
        LIMIT ?
      `),
      fuzzyPrefix2: db.prepare(`
        SELECT term, term_fold, lang, popularity
        FROM headwords
        WHERE term_fold >= ? AND term_fold < ? AND length(term_fold) BETWEEN ? AND ?
        ORDER BY popularity DESC
        LIMIT 300
      `),
      fuzzyPrefix1: db.prepare(`
        SELECT term, term_fold, lang, popularity
        FROM headwords
        WHERE term_fold >= ? AND term_fold < ? AND length(term_fold) BETWEEN ? AND ?
        ORDER BY popularity DESC
        LIMIT 400
      `),
      categoriesAll: db.prepare(`
        SELECT id, slug, name_tr, name_en, display_order, entry_count, sample_json
        FROM categories
        ORDER BY display_order ASC
      `),
      categoryBySlug: db.prepare(`
        SELECT id, slug, name_tr, name_en, display_order, entry_count, sample_json
        FROM categories
        WHERE slug = ?
        LIMIT 1
      `),
      topHeadwords: db.prepare(`
        SELECT term, term_fold, lang, pos, preview_target, category_tr, popularity, is_compound
        FROM headwords
        ORDER BY popularity DESC, length(term) ASC
        LIMIT ?
      `),
      relatedByCat: db.prepare(`
        SELECT DISTINCT p.en, p.en_fold, p.tr_clean, p.tr_fold, p.cat_id, p.popularity
        FROM pairs p
        WHERE p.cat_id = ? AND p.en_fold != ? AND p.tr_fold != ?
        ORDER BY p.tier ASC, p.popularity DESC
        LIMIT ?
      `),
      dailyWords: db.prepare(`
        SELECT p.id, p.en, p.en_fold, p.en_pos, p.en_ipa, p.tr, p.tr_clean, p.tr_fold, p.tr_pos,
               p.cat_id, p.sort_rank, p.popularity, p.tier, p.ex_en, p.ex_tr
        FROM pairs p
        WHERE p.ex_en IS NOT NULL AND p.ex_tr IS NOT NULL AND p.tier = 1 AND p.cat_id NOT IN (3, 4) AND p.popularity >= 750
        ORDER BY p.tier ASC, p.popularity DESC, p.id ASC
        LIMIT 400
      `),
      dailyIdioms: db.prepare(`
        SELECT p.id, p.en, p.en_fold, p.en_pos, p.en_ipa, p.tr, p.tr_clean, p.tr_fold, p.tr_pos,
               p.cat_id, p.sort_rank, p.popularity, p.tier, p.ex_en, p.ex_tr
        FROM pairs p
        WHERE p.cat_id = 3 AND p.tier = 1 AND p.en_pos = 6 AND instr(p.en, ' ') > 0 AND p.ex_en IS NOT NULL AND p.ex_tr IS NOT NULL
        ORDER BY p.tier ASC, p.popularity DESC, p.id ASC
        LIMIT 250
      `),
    };

    return db;
  } catch (err) {
    console.error("Failed to open SQLite lexicon:", err);
    _db = null;
    return null;
  }
}

function mapPair(row: Record<string, unknown>): SqlitePairRecord {
  return {
    id: Number(row.id),
    en: String(row.en),
    enFold: String(row.en_fold),
    enPos: Number(row.en_pos),
    enIpa: row.en_ipa ? String(row.en_ipa) : null,
    tr: String(row.tr),
    trClean: String(row.tr_clean),
    trFold: String(row.tr_fold),
    trPos: Number(row.tr_pos),
    catId: Number(row.cat_id),
    sortRank: Number(row.sort_rank),
    popularity: Number(row.popularity),
    tier: Number(row.tier),
    exEn: row.ex_en ? String(row.ex_en) : null,
    exTr: row.ex_tr ? String(row.ex_tr) : null,
  };
}

function mapHeadword(row: Record<string, unknown>): SqliteHeadwordRecord {
  return {
    term: String(row.term),
    termFold: String(row.term_fold),
    lang: row.lang === "tr" ? "tr" : "en",
    pos: Number(row.pos),
    previewTarget: String(row.preview_target),
    categoryTr: String(row.category_tr),
    popularity: Number(row.popularity),
    isCompound: Number(row.is_compound) === 1,
  };
}

/**
 * Computes strict ASCII B-Tree upper bound for prefix range queries:
 * "cagri" -> "cagrj"
 */
function nextPrefixBound(prefix: string): string {
  if (!prefix) return "\uffff";
  const lastCode = prefix.charCodeAt(prefix.length - 1);
  return prefix.slice(0, -1) + String.fromCharCode(lastCode + 1);
}

export function isSqliteLexiconAvailable(): boolean {
  return getSqliteDb() !== null;
}

let _cachedStats: SqliteLexiconStats | null = null;

export function getSqliteLexiconStats(): SqliteLexiconStats | null {
  if (_cachedStats) return _cachedStats;
  if (!getSqliteDb() || !_stmts) return null;

  const rows = _stmts.metaAll.all();
  const map = new Map(rows.map((r) => [String(r.key), String(r.value)]));
  _cachedStats = {
    version: map.get("version") ?? "v4-open-lexicon",
    pairsCount: Number(map.get("pairs_count") ?? 0),
    directionalSenses: Number(map.get("directional_senses") ?? 0),
    headwordsCount: Number(map.get("headwords_count") ?? 0),
    sitemapCount: Number(map.get("sitemap_count") ?? 0),
    compoundsCount: Number(map.get("compounds_count") ?? 0),
    examplesCount: Number(map.get("examples_count") ?? 0),
    inflectionsCount: Number(map.get("inflections_count") ?? 0),
    sources: map.get("sources") ?? "Open-Source TR-EN Lexicon",
  };
  return _cachedStats;
}

export function sqliteLookupByEnFold(fold: string, limit = 60): SqlitePairRecord[] {
  if (!getSqliteDb() || !_stmts || !fold) return [];
  return _stmts.byEnFold.all(fold, limit).map(mapPair);
}

export function sqliteLookupByTrFold(fold: string, limit = 60): SqlitePairRecord[] {
  if (!getSqliteDb() || !_stmts || !fold) return [];
  return _stmts.byTrFold.all(fold, limit).map(mapPair);
}

export function sqliteLookupCompounds(
  tokenFold: string,
  lang: "en" | "tr",
  limit = 28
): SqlitePairRecord[] {
  if (!getSqliteDb() || !_stmts || !tokenFold) return [];
  return _stmts.compounds.all(tokenFold, lang, limit).map(mapPair);
}

export function sqliteLookupInflection(
  inflectedFold: string
): Array<{
  inflectedFold: string;
  lang: LanguageCode;
  lemmaFold: string;
  lemmaTerm: string;
  note: string;
}> {
  if (!getSqliteDb() || !_stmts || !inflectedFold) return [];
  return _stmts.inflectionAny.all(inflectedFold).map((r) => ({
    inflectedFold: String(r.inflected_fold),
    lang: r.lang === "tr" ? "tr" : "en",
    lemmaFold: String(r.lemma_fold),
    lemmaTerm: String(r.lemma_term),
    note: String(r.note),
  }));
}

export function sqliteAutocomplete(
  query: string,
  limit = 8
): SqliteHeadwordRecord[] {
  const prefixFold = foldTurkish(query);
  if (!getSqliteDb() || !_stmts || !prefixFold) return [];

  const exactPrefix = prefixFold.length <= 2 && limit <= 16 && _stmts.autocompleteShort
    ? _stmts.autocompleteShort.all(prefixFold, limit).map(mapHeadword)
    : _stmts.autocompleteRange.all(prefixFold, nextPrefixBound(prefixFold), limit).map(mapHeadword);

  const exact = _stmts.exactTerms.all(prefixFold).map(mapHeadword);
  const loanword = exact.some(item => item.lang === "en" && isCircumflexVariant(query, item.previewTarget));
  const priority = (item: SqliteHeadwordRecord) => {
    const match = spellingPriority(query, item.term, item.lang);
    return match * 4 + (loanword && item.lang === "tr" && match ? 12 : 0) +
      (item.term === query ? 2 : 0) + (item.categoryTr === "Yaygın Kullanım" ? 1 : 0);
  };
  exact.sort((a, b) => priority(b) - priority(a));
  const results: SqliteHeadwordRecord[] = [];
  const seen = new Set<string>();
  const append = (rows: SqliteHeadwordRecord[]) => {
    for (const item of rows) {
      const key = item.lang + ":" + spelling(item.term, item.lang);
      if (seen.has(key)) continue;
      seen.add(key);
      results.push(item);
      if (results.length >= limit) break;
    }
  };
  append([...exact, ...exactPrefix]);
  // Use inner-word matches only if the leading words leave room for suggestions.
  // Keep the infix fallback for individual words and otherwise empty results.
  if (results.length < limit && prefixFold.length >= 3 && (!results.length || !prefixFold.includes(" "))) {
    append(_stmts.autocompleteContains.all(prefixFold, limit * 2).map(mapHeadword));
  }
  return results;
}

export function sqliteFuzzyCandidates(
  qFold: string
): Array<{ term: string; fold: string; lang: LanguageCode; popularity: number }> {
  if (!getSqliteDb() || !_stmts || qFold.length < 2) return [];
  const minLen = Math.max(2, qFold.length - 2);
  const maxLen = qFold.length + 2;

  const p2 = qFold.slice(0, 2);
  const rows2 = _stmts.fuzzyPrefix2.all(p2, nextPrefixBound(p2), minLen, maxLen);
  const out = rows2.map((r) => ({
    term: String(r.term),
    fold: String(r.term_fold),
    lang: (r.lang === "tr" ? "tr" : "en") as LanguageCode,
    popularity: Number(r.popularity),
  }));

  if (out.length < 40) {
    const p1 = qFold.slice(0, 1);
    const seen = new Set(out.map((x) => `${x.lang}:${x.fold}`));
    const rows1 = _stmts.fuzzyPrefix1.all(p1, nextPrefixBound(p1), minLen, maxLen);
    for (const r of rows1) {
      const lang = (r.lang === "tr" ? "tr" : "en") as LanguageCode;
      const fold = String(r.term_fold);
      if (!seen.has(`${lang}:${fold}`)) {
        seen.add(`${lang}:${fold}`);
        out.push({
          term: String(r.term),
          fold,
          lang,
          popularity: Number(r.popularity),
        });
      }
    }
  }
  return out;
}

/**
 * Single batched SQLite query for multi-word sentence n-gram disambiguation across the entire lexicon.
 */
export function sqliteBatchMatchFolds(
  folds: string[]
): {
  byEn: Map<string, SqlitePairRecord[]>;
  byTr: Map<string, SqlitePairRecord[]>;
} {
  const byEn = new Map<string, SqlitePairRecord[]>();
  const byTr = new Map<string, SqlitePairRecord[]>();
  const db = getSqliteDb();
  if (!db || folds.length === 0) return { byEn, byTr };

  const unique = Array.from(new Set(folds.filter(Boolean))).slice(0, 120);
  if (unique.length === 0) return { byEn, byTr };

  const placeholders = unique.map(() => "?").join(",");
  const enRows = db
    .prepare(
      `SELECT p.id, p.en, p.en_fold, p.en_pos, p.en_ipa, p.tr, p.tr_clean, p.tr_fold, p.tr_pos,
              p.cat_id, p.sort_rank, p.popularity, p.tier, p.ex_en, p.ex_tr
       FROM pairs p
       JOIN categories c ON c.id = p.cat_id
       WHERE p.en_fold IN (${placeholders})
       ORDER BY p.tier ASC, c.display_order ASC, p.sort_rank ASC, p.popularity DESC`
    )
    .all(...unique)
    .map(mapPair);

  for (const r of enRows) {
    const list = byEn.get(r.enFold) ?? [];
    if (list.length < 50) {
      list.push(r);
      byEn.set(r.enFold, list);
    }
  }

  const trRows = db
    .prepare(
      `SELECT p.id, p.en, p.en_fold, p.en_pos, p.en_ipa, p.tr, p.tr_clean, p.tr_fold, p.tr_pos,
              p.cat_id, p.sort_rank, p.popularity, p.tier, p.ex_en, p.ex_tr
       FROM pairs p
       JOIN categories c ON c.id = p.cat_id
       WHERE p.tr_fold IN (${placeholders})
       ORDER BY p.tier ASC, c.display_order ASC, p.sort_rank ASC, p.popularity DESC`
    )
    .all(...unique)
    .map(mapPair);

  for (const r of trRows) {
    const list = byTr.get(r.trFold) ?? [];
    if (list.length < 50) {
      list.push(r);
      byTr.set(r.trFold, list);
    }
  }

  return { byEn, byTr };
}

export function sqliteGetCategoryCatalog(): SqliteCategorySummary[] | null {
  if (!getSqliteDb() || !_stmts) return null;
  return _stmts.categoriesAll.all().map((r) => {
    let sampleTerms: string[] = [];
    try {
      sampleTerms = JSON.parse(String(r.sample_json));
    } catch {
      sampleTerms = [];
    }
    return {
      id: Number(r.id),
      slug: String(r.slug),
      nameTr: String(r.name_tr),
      nameEn: String(r.name_en),
      displayOrder: Number(r.display_order),
      count: Number(r.entry_count),
      sampleTerms,
    };
  });
}

export function sqliteCategoryLetters(id: number): Record<string, number> {
  const db = getSqliteDb();
  if (!db) return {};
  const rows = db.prepare("SELECT 1 FROM sqlite_schema WHERE name='category_letters'").get()
    ? db.prepare("SELECT letter, n FROM category_letters WHERE cat_id=?").all(id)
    : db.prepare("SELECT upper(substr(en_fold,1,1)) letter, count(*) n FROM pairs WHERE cat_id=? GROUP BY letter").all(id);
  return Object.fromEntries(rows.map(row => [String(row.letter), Number(row.n)]));
}

export function sqliteGetCategoryEntries(
  slug: string,
  options?: {
    query?: string;
    letter?: string;
    sort?: "popularity" | "en" | "tr";
    limit?: number;
    offset?: number;
  }
): {
  category: SqliteCategorySummary;
  entries: SqlitePairRecord[];
  totalMatched: number;
} | null {
  const db = getSqliteDb();
  if (!db || !_stmts) return null;

  const catRow = _stmts.categoryBySlug.get(slug);
  if (!catRow) return null;

  let sampleTerms: string[] = [];
  try {
    sampleTerms = JSON.parse(String(catRow.sample_json));
  } catch {
    sampleTerms = [];
  }

  const category: SqliteCategorySummary = {
    id: Number(catRow.id),
    slug: String(catRow.slug),
    nameTr: String(catRow.name_tr),
    nameEn: String(catRow.name_en),
    displayOrder: Number(catRow.display_order),
    count: Number(catRow.entry_count),
    sampleTerms,
  };

  const whereParts = ["cat_id = ?"];
  const params: unknown[] = [category.id];

  const qFold = options?.query ? foldTurkish(lookupText(options.query)) : "";
  if (qFold) {
    whereParts.push("(en_fold LIKE ? OR tr_fold LIKE ?)");
    params.push(`%${qFold}%`, `%${qFold}%`);
  }

  const letterFold = options?.letter ? foldTurkish(options.letter).slice(0, 1) : "";
  if (letterFold) {
    whereParts.push("en_fold >= ? AND en_fold < ?");
    params.push(letterFold, nextPrefixBound(letterFold));
  }

  const whereSql = whereParts.join(" AND ");
  const sortSql =
    options?.sort === "en"
      ? "en_fold ASC, popularity DESC"
      : options?.sort === "tr"
        ? "tr_fold ASC, popularity DESC"
        : "tier ASC, popularity DESC, sort_rank ASC";

  const limit = Math.min(600, Math.max(10, options?.limit ?? 400));
  const offset = Math.max(0, options?.offset ?? 0);

  const countRow = params.length === 1 ? undefined : db
    .prepare(`SELECT COUNT(*) AS cnt FROM pairs WHERE ${whereSql}`)
    .get(...params);
  const totalMatched = Number(countRow?.cnt ?? category.count);

  const rows = db
    .prepare(
      `SELECT id, en, en_fold, en_pos, en_ipa, tr, tr_clean, tr_fold, tr_pos,
              cat_id, sort_rank, popularity, tier, ex_en, ex_tr
       FROM pairs
       WHERE ${whereSql}
       ORDER BY ${sortSql}, id ASC
       LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset)
    .map(mapPair);

  return { category, entries: rows, totalMatched };
}

export function sqliteGetTopHeadwords(limit = 500): SqliteHeadwordRecord[] | null {
  if (!getSqliteDb() || !_stmts) return null;
  return _stmts.topHeadwords.all(limit).map(mapHeadword);
}

export function sqliteGetRelatedTerms(
  baseFold: string,
  catIds: number[],
  limit = 8
): Array<{ term: string; previewTarget: string; categoryTr: string; lang: LanguageCode }> {
  if (!getSqliteDb() || !_stmts || catIds.length === 0) return [];
  const results: Array<{
    term: string;
    previewTarget: string;
    categoryTr: string;
    lang: LanguageCode;
  }> = [];
  const seen = new Set<string>([baseFold]);

  for (const cid of catIds.slice(0, 3)) {
    const catDef = CAT_BY_ID.get(cid);
    const catTr = catDef?.nameTr ?? "Genel";
    const rows = _stmts.relatedByCat.all(cid, baseFold, baseFold, limit);
    for (const r of rows) {
      const enFold = String(r.en_fold);
      if (!seen.has(enFold)) {
        seen.add(enFold);
        results.push({
          term: String(r.en),
          previewTarget: String(r.tr_clean),
          categoryTr: catTr,
          lang: "en",
        });
        if (results.length >= limit) return results;
      }
    }
  }
  return results;
}

export function sqliteGetDailyPools(): {
  words: SqlitePairRecord[];
  idioms: SqlitePairRecord[];
} | null {
  if (!getSqliteDb() || !_stmts) return null;
  return {
    words: _stmts.dailyWords.all().map(mapPair),
    idioms: _stmts.dailyIdioms.all().map(mapPair),
  };
}

export function getCategoryDefById(catId: number): CategoryDef {
  return CAT_BY_ID.get(catId) ?? CATEGORIES[1];
}

export function getPosAbbrByCode(pos: number, lang: LanguageCode): string {
  const code = (pos >= 1 && pos <= 10 ? pos : 1) as PosCode;
  return lang === "tr" ? POS_MAP[code].abbrTr : POS_MAP[code].abbrEn;
}

export const SITEMAP_SIZE = 25_000;

export function sitemapPages() {
  const count = getSqliteLexiconStats()?.sitemapCount ?? 0;
  return Array.from({ length: Math.ceil(count / SITEMAP_SIZE) }, (_, id) => ({ id }));
}

export function sitemapTerms(id: number): string[] {
  const db = getSqliteDb();
  if (!db || !Number.isInteger(id) || id < 0 || id >= sitemapPages().length) return [];
  return db.prepare("SELECT term FROM sitemap_terms ORDER BY rowid LIMIT ? OFFSET ?")
    .all(SITEMAP_SIZE, id * SITEMAP_SIZE).map(row => String(row.term));
}
