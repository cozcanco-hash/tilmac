// Compile a separate, reproducible serving copy. Keep the upstream archive intact
// so rejected fragments can be checked against the source before reinstatement.
import { DatabaseSync } from "node:sqlite";
import { readFileSync, writeFileSync, mkdtempSync, rmSync, renameSync } from "node:fs";
import zlib from "node:zlib";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CATEGORIES } from "../src/data/seed-lexicon.ts";
import { REVIEWED_PAIRS } from "../src/data/reviewed.ts";
import { foldTurkish, spelling, sameSpelling } from "../src/lib/turkish.ts";
import { readDomainData } from "./domain-data.ts";
import { readProfessionalData } from "./professional-data.ts";
import { readSectorData } from "./sector-data.ts";
import { normalizeSpellings } from "./turkish-spelling.mjs";

const { pairs: domains, supplements } = readDomainData();
const dir = mkdtempSync(join(tmpdir(), "tilmac-build-"));
const path = join(dir, "lexicon.sqlite");
const output = "data/tilmac-reviewed.sqlite.pack";
const exclude = [
  ["contiguous", ["telefon", "kitap", "elma", "ekmek", "yol", "yardım", "lütfen"]],
  ["is", ["satırsa", "yok", "olduğu gibi", "island"]], ["them", ["şu"]],
  ["a female given name", ["Su", "Günaydın"]], ["applewood", ["elma"]], ["waldorf salad", ["elma"]], ["bonjour", ["günaydın"]],
  ["revenue", ["kâr"]], ["renting", ["kâr"]], ["hire", ["kâr"]],
  ["benefit", ["kar"]], ["interest", ["kar"]], ["ie", ["iş"]], ["overrun", ["run"]],
  ["remedy", ["tıp"]], ["assets", ["(çog)"]],
  ["once in a blue moon", ["Hiçbir zaman", "kırkyılda bir", "kırkyılın başı"]],
  ["put up with", ["döymek", "taşımak"]], ["menstruate", ["ana vatan kan ağlamak"]],
  ["give up", ["atmak"]], ["look up", ["müracaat"]], ["call off", ["iptal"]],
  // Separate senses in REVIEWED_PAIRS so "söndürmek" appears just once.
  ["put out", ["söndürmek veya bildiri yayınlamak"]],
  ["let someone down", ["tekme atmak"]], ["pull someone's leg", ["dalga deçmek"]],
  ["a word of advice", ["hikmet"]], ["out of hand", ["kudurgan", "kuduruk"]],
  ["catch the bus", ["otobüsü yakalamak", "kendini öldürmek", "intihar etmek"]],
  ["synonym of bagitci", ["âkit"]], ["synonym of toprak", ["hâk"]],
  ["ascendantent", ["hâkim"]], ["payeble", ["karlı"]], ["heirer", ["varis"]],
  ["snowy all senses", ["karlı"]], ["cannot", ["ama"]], ["dukhan", ["dükkân"]],
  ["condign", ["Iayık"]], ["fit", ["Iâyık"]], ["wellworn", ["layık"]],
  ["unreligious", ["layik"]], ["lay", ["layik"]], ["secular", ["layik"]],
  ["gilt", ["âla"]], ["spankiny", ["ala"]], ["always", ["mani"]], ["everyday", ["mani"]],
  ["eloq", ["mani olmak", "mani olunmak"]], ["impeach", ["mani olmak", "mâni olmak"]],
  ["mania", ["engel"]], ["couplet", ["mani"]], ["deter", ["mani"]],
];
const dbFile = zlib.gunzipSync(readFileSync("data/tilmac-lexicon.sqlite.gz"));
writeFileSync(path, dbFile);
const db = new DatabaseSync(path);
try {
  db.exec("PRAGMA journal_mode=OFF; PRAGMA synchronous=OFF; BEGIN;");
  const originalCount = db.prepare("SELECT COUNT(*) n FROM pairs").get().n;
  // Broken dictionary fragments get split at commas inside parentheses upstream.
  db.exec(`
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
  `);
  const remove = db.prepare("DELETE FROM pairs WHERE en_fold=? AND tr_clean=?");
  for (const [en, words] of exclude) for (const tr of words) remove.run(en, tr);
  normalizeSpellings(db);

  // These spelling corrections preserve the lookup key. Reuse the original IDs.
  db.exec(`
    UPDATE pairs SET tier=2 WHERE (en='court' AND tr_clean='kort')
      OR (en='bandwidth' AND cat_id=5) OR (en='power of attorney' AND cat_id=6);
    UPDATE pairs SET cat_id=7, tier=1, sort_rank=12 WHERE en='contract' AND tr_clean='akit';
    UPDATE pairs SET cat_id=2 WHERE en='server' AND tr_clean='hizmetçi';
  `);
  const save = db.prepare("INSERT OR REPLACE INTO pairs VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
  const token = db.prepare("INSERT INTO compound_tokens VALUES (?,?,?,?)");
  const clearTokens = db.prepare("DELETE FROM compound_tokens WHERE pair_id=?");
  db.exec("CREATE INDEX idx_token_pair ON compound_tokens(pair_id)");
  // Repair a corrupt suffix in the archive. The idiom index is rebuilt below.
  const proverb = db.prepare("SELECT id FROM pairs WHERE en=? AND tr_clean=?")
    .get("The tree bearing fruit, gets stonedgehfydhtyjtyjnghndgfng", "meyve veren ağaç taşlanır");
  if (proverb) {
    const text = "A tree that bears fruit gets stoned";
    clearTokens.run(proverb.id);
    db.prepare("UPDATE pairs SET en=?, en_fold=? WHERE id=?").run(text, foldTurkish(text), proverb.id);
  }
  const candidates = db.prepare(`SELECT * FROM pairs
    WHERE en_fold=? AND tr_fold=? ORDER BY tier, cat_id, sort_rank, popularity DESC, id`);
  const findPair = (en, tr) => candidates.all(foldTurkish(en), foldTurkish(tr))
    .find(row => sameSpelling(row.en, en, "en") && sameSpelling(row.tr_clean, tr, "tr"));
  function writePair(pair, domain = false, tier = 1) {
    const { en, tr, enPos, trPos, cat, rank, popularity, exEn, exTr } = pair;
    const enFold = foldTurkish(en), trFold = foldTurkish(tr);
    const old = domain ? findPair(en, tr) : candidates.all(enFold, trFold)
      .find(row => row.en === en && row.tr_clean === tr);
    const category = CATEGORIES.find(c => c.slug === cat);
    if (!category || !enFold || !trFold) throw new Error("Invalid reviewed entry: " + en);
    if (domain && old && !exEn) throw new Error("Duplicate domain pair: " + en + " / " + tr);
    if (pair.origin && old?.ex_en) throw new Error("Would overwrite example for " + en);
    // Keep established editorial glosses, IDs and pronunciation when adding context.
    const keep = domain && old?.tier === 1;
    const score = keep ? old.popularity : popularity;
    const { lastInsertRowid: id } = save.run(old?.id ?? null, en, enFold, keep ? old.en_pos : enPos, old?.en_ipa ?? null,
      keep ? old.tr : tr, tr, trFold, keep ? old.tr_pos : trPos, keep ? old.cat_id : category.id,
      keep ? old.sort_rank : rank, score, tier, exEn ?? null, exTr ?? null);
    if (old) clearTokens.run(id);
    for (const [lang, text] of [["en", enFold], ["tr", trFold]]) {
      if (!/[ -]/.test(text)) continue;
      for (const word of new Set(text.split(/[ -]+/))) {
        if (word.length >= 2 && !["of","the","to","in"].includes(word)) token.run(word, lang, id, score);
      }
    }
  }

  for (const pair of REVIEWED_PAIRS) writePair(pair);
  const initial = db.prepare("SELECT COUNT(*) n FROM pairs").get().n;
  for (const pair of domains) writePair(pair, true);
  const added = db.prepare("SELECT COUNT(*) n FROM pairs").get().n - initial;

  // Attach corpus examples only to the correct sense, without displacing any existing example.
  const attach = db.prepare("UPDATE pairs SET ex_en=?, ex_tr=?, cat_id=? WHERE id=?");
  for (const { en, tr, exEn, exTr, cat } of supplements) {
    const row = findPair(en, tr);
    const category = CATEGORIES.find(c => c.slug === cat);
    if (!category || !row || row.ex_en || row.ex_tr) throw new Error("Check example target: " + en + " / " + tr);
    attach.run(exEn, exTr, row.tier === 1 ? row.cat_id : category.id, row.id);
  }
  console.log("New domain pairs:", added, "existing pairs enriched:", domains.length - added + supplements.length);

  // Keep established senses first. Treat imported phrases as expressions, not
  // example sentences or extra meanings of each individual word.
  const batch = readProfessionalData();
  for (const pair of batch) writePair(pair, true, pair.origin === "editorial" ? 1 : 5);
  const newCount = db.prepare("SELECT COUNT(*) n FROM pairs").get().n - initial - added;
  console.log("New professional terms and expressions:", newCount, "enriched:", batch.length - newCount);

  const sectors = readSectorData();
  for (const pair of sectors) writePair(pair, true, pair.tier);
  console.log("New sector pairs:", sectors.length);

  db.exec(`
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
    DROP INDEX idx_headwords_p1_pop;
    DROP INDEX idx_headwords_p2_pop;
    DROP INDEX idx_headwords_p3_pop;
    DELETE FROM headwords;
    CREATE TABLE inner_prefixes (
      prefix TEXT, id INTEGER, PRIMARY KEY(prefix,id)
    ) WITHOUT ROWID;
    CREATE TABLE sitemap_terms (term TEXT UNIQUE);
    CREATE TABLE category_letters AS SELECT cat_id, upper(substr(en_fold,1,1)) letter, count(*) n
      FROM pairs GROUP BY cat_id, letter;
    CREATE INDEX idx_cat_letter ON pairs(cat_id,en_fold);
    UPDATE categories SET entry_count = (SELECT count(*) FROM pairs WHERE cat_id=categories.id),
      sample_json = (SELECT json_group_array(en) FROM
        (SELECT DISTINCT en FROM pairs WHERE cat_id=categories.id ORDER BY tier, popularity DESC, id LIMIT 4));
  `);
  // The upstream index skips frequent words, including "el" in "el kaldırmak".
  // Fill the gaps once at build time for dictionary entries and idioms.
  const addToken = db.prepare("INSERT OR IGNORE INTO compound_tokens VALUES (?,?,?,?,?)");
  const expressions = db.prepare(`SELECT id,en_fold,tr_fold,tier,popularity FROM pairs
    WHERE tier <= 2 OR (tier=3 AND cat_id IN (3,4))`);
  for (const row of expressions.iterate()) {
    for (const lang of ["en", "tr"]) {
      const phrase = row[lang + "_fold"];
      if (!/[ -]/.test(phrase)) continue;
      for (const word of new Set(phrase.split(/[ -]+/))) {
        if (word) addToken.run(word, lang, row.tier, row.popularity, row.id);
      }
    }
  }

  // The accent-free fold is only a lookup key. Index each spelling independently.
  const insert = db.prepare("INSERT INTO headwords (lang,term,term_fold,pos,preview_target,category_tr,popularity,is_compound) VALUES (?,?,?,?,?,?,?,?)");
  const sitemap = db.prepare("INSERT OR IGNORE INTO sitemap_terms VALUES (?)");
  const inner = db.prepare("INSERT OR IGNORE INTO inner_prefixes VALUES (?,?)");
  for (const lang of ["en", "tr"]) {
    const seen = new Set();
    const rows = db.prepare(`
      SELECT en, tr_clean, en_fold, tr_fold, en_pos, tr_pos, popularity, name_tr, tier
      FROM pairs JOIN categories ON cat_id=categories.id
      ORDER BY tier, display_order, sort_rank, popularity DESC, pairs.id
    `).iterate();
    for (const row of rows) {
      const term = lang === "en" ? row.en : row.tr_clean;
      const key = spelling(term, lang);
      if (seen.has(key)) continue;
      seen.add(key);
      const fold = row[lang + "_fold"];
      if (row.tier <= 2 && /^[\p{L}][\p{L} \u2019'-]*$/u.test(term) && foldTurkish(term) === fold) {
        sitemap.run(term);
      }
      const { lastInsertRowid: id } = insert.run(lang, term, fold, row[lang + "_pos"], lang === "en" ? row.tr_clean : row.en,
        row.name_tr, row.popularity, /[ -]/.test(fold) ? 1 : 0);
      // The fallback matches a prefix anywhere after a space, even across words.
      for (let i = fold.indexOf(" "); i >= 0 && i + 3 < fold.length; i = fold.indexOf(" ", i + 1)) {
        inner.run(fold.slice(i + 1, i + 4), id);
      }
    }
  }
  db.exec(`
    INSERT OR REPLACE INTO meta VALUES('sitemap_count',(SELECT count(*) FROM sitemap_terms));
    CREATE TABLE short_prefixes (
      prefix TEXT, popularity INTEGER, id INTEGER,
      PRIMARY KEY(prefix, popularity DESC, id)
    ) WITHOUT ROWID;
    INSERT INTO short_prefixes
      SELECT prefix, popularity, id FROM (
        SELECT substr(term_fold,1,n) AS prefix, popularity, id,
          row_number() OVER (PARTITION BY substr(term_fold,1,n) ORDER BY popularity DESC, id) AS rn
        FROM headwords CROSS JOIN (SELECT 1 AS n UNION ALL SELECT 2)
        WHERE length(term_fold)>=n
      ) WHERE rn<=16;
    UPDATE meta SET value='v10-sectors' WHERE key='version';
    UPDATE meta SET value=value || ' + Tilmaç alan terimleri ve kalıplar + Unicode CLDR 48 (Unicode-3.0) + Tatoeba / ManyThings (CC BY 2.0 FR) + Microsoft Terminology + Wikidata (CC0) + Tilmaç hukuk ve teknik İngilizce seçkisi' WHERE key='sources';
    UPDATE meta SET value=value || ' + Tilmaç 24 alan + DergiPark (CC BY, CC BY-SA) + Odoo Community (LGPL v3)' WHERE key='sources';
    UPDATE meta SET value=(SELECT count(*) FROM pairs) WHERE key='pairs_count';
    UPDATE meta SET value=(SELECT count(*) * 2 FROM pairs) WHERE key='directional_senses';
    UPDATE meta SET value=(SELECT count(*) FROM headwords) WHERE key='headwords_count';
    UPDATE meta SET value=(SELECT count(*) FROM pairs WHERE ex_en IS NOT NULL AND ex_tr IS NOT NULL) WHERE key='examples_count';
    UPDATE meta SET value=(SELECT count(*) FROM pairs WHERE en_fold GLOB '*[ -]*' OR tr_fold GLOB '*[ -]*') WHERE key='compounds_count';
    COMMIT;
    VACUUM;
  `);
  const counts = Object.fromEntries(db.prepare("SELECT key,value FROM meta").all().map(row => [row.key,row.value]));
  if (Number(counts.pairs_count) < originalCount * 0.95 || db.prepare("PRAGMA quick_check").get().quick_check !== "ok") {
    throw new Error("Lexicon validation failed");
  }
  console.log("Reviewed lexicon:", counts.headwords_count, "headwords,", counts.pairs_count, "pairs,", counts.examples_count, "examples");
  db.close();
  const raw = readFileSync(path);
  const packed = zlib.zstdCompressSync
    ? zlib.zstdCompressSync(raw, { params: { [zlib.constants.ZSTD_c_compressionLevel]: 12 } })
    : zlib.gzipSync(raw, { level: 7 });
  writeFileSync(output + ".tmp", packed);
  renameSync(output + ".tmp", output);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
