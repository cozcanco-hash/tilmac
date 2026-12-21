// Compile a separate, reproducible serving copy. Keep the upstream archive intact
// so rejected fragments can be checked against the source before reinstatement.
import { DatabaseSync } from "node:sqlite";
import { readFileSync, writeFileSync, mkdtempSync, rmSync, renameSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CATEGORIES } from "../src/data/seed-lexicon.ts";
import { REVIEWED_PAIRS } from "../src/data/reviewed.ts";
import { foldTurkish, spelling } from "../src/lib/turkish.ts";

const dir = mkdtempSync(join(tmpdir(), "tilmac-build-"));
const path = join(dir, "lexicon.sqlite");
const output = "data/tilmac-reviewed.sqlite.gz";
const exclude = [
  ["contiguous", ["telefon", "kitap", "elma", "ekmek", "yol", "yardım", "lütfen"]],
  ["is", ["satırsa", "yok", "olduğu gibi", "island"]], ["them", ["şu"]],
  ["a female given name", ["Su", "Günaydın"]], ["applewood", ["elma"]], ["waldorf salad", ["elma"]], ["bonjour", ["günaydın"]],
  ["revenue", ["kâr"]], ["renting", ["kâr"]], ["hire", ["kâr"]],
  ["benefit", ["kar"]], ["interest", ["kar"]], ["ie", ["iş"]], ["overrun", ["run"]],
];
const dbFile = gunzipSync(readFileSync("data/tilmac-lexicon.sqlite.gz"));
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

  const lookup = db.prepare("SELECT id,en_ipa FROM pairs WHERE en_fold=? AND tr_fold=? AND tr_clean=? AND en=?");
  const save = db.prepare("INSERT OR REPLACE INTO pairs VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
  const token = db.prepare("INSERT INTO compound_tokens VALUES (?,?,?,?)");
  const clearTokens = db.prepare("DELETE FROM compound_tokens WHERE pair_id=?");
  db.exec("CREATE INDEX idx_token_pair ON compound_tokens(pair_id)");
  for (const pair of REVIEWED_PAIRS) {
    const { en, tr, enPos, trPos, cat, rank, popularity, exEn, exTr } = pair;
    const enFold = foldTurkish(en), trFold = foldTurkish(tr);
    const old = lookup.get(enFold, trFold, tr, en);
    const category = CATEGORIES.find(c => c.slug === cat);
    if (!category || !enFold || !trFold) throw new Error("Invalid reviewed entry: " + en);
    const { lastInsertRowid: id } = save.run(old?.id ?? null, en, enFold, enPos, old?.en_ipa ?? null,
      tr, tr, trFold, trPos, category.id, rank, popularity, 1, exEn, exTr);
    if (old) clearTokens.run(id);
    for (const [lang, text] of [["en", enFold], ["tr", trFold]]) {
      if (!/[ -]/.test(text)) continue;
      for (const word of new Set(text.split(/[ -]+/))) {
        if (word.length >= 2 && !["of","the","to","in"].includes(word)) token.run(word, lang, id, popularity);
      }
    }
  }

  db.exec(`
    DROP INDEX idx_token_pair;
    DELETE FROM compound_tokens WHERE pair_id NOT IN (SELECT id FROM pairs);
    DELETE FROM headwords;
    CREATE TABLE sitemap_terms (term TEXT UNIQUE);
    CREATE TABLE category_letters AS SELECT cat_id, upper(substr(en_fold,1,1)) letter, count(*) n
      FROM pairs GROUP BY cat_id, letter;
    CREATE INDEX idx_cat_letter ON pairs(cat_id,en_fold);
    UPDATE categories SET entry_count = (SELECT count(*) FROM pairs WHERE cat_id=categories.id),
      sample_json = (SELECT json_group_array(en) FROM
        (SELECT DISTINCT en FROM pairs WHERE cat_id=categories.id ORDER BY tier, popularity DESC, id LIMIT 4));
  `);
  // The accent-free fold is only a lookup key. Index each spelling independently.
  const insert = db.prepare("INSERT INTO headwords (lang,term,term_fold,pos,preview_target,category_tr,popularity,is_compound) VALUES (?,?,?,?,?,?,?,?)");
  const sitemap = db.prepare("INSERT OR IGNORE INTO sitemap_terms VALUES (?)");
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
      insert.run(lang, term, fold, row[lang + "_pos"], lang === "en" ? row.tr_clean : row.en,
        row.name_tr, row.popularity, /[ -]/.test(fold) ? 1 : 0);
    }
  }
  db.exec(`
    INSERT OR REPLACE INTO meta VALUES('sitemap_count',(SELECT count(*) FROM sitemap_terms));
    UPDATE meta SET value='v5-reviewed' WHERE key='version';
    UPDATE meta SET value=(SELECT count(*) FROM pairs) WHERE key='pairs_count';
    UPDATE meta SET value=(SELECT count(*) * 2 FROM pairs) WHERE key='directional_senses';
    UPDATE meta SET value=(SELECT count(*) FROM headwords) WHERE key='headwords_count';
    UPDATE meta SET value=(SELECT count(*) FROM pairs WHERE ex_en IS NOT NULL AND ex_tr IS NOT NULL) WHERE key='examples_count';
    UPDATE meta SET value=(SELECT count(*) FROM pairs WHERE en_fold GLOB '*[ -]*' OR tr_fold GLOB '*[ -]*') WHERE key='compounds_count';
    COMMIT;
  `);
  const counts = Object.fromEntries(db.prepare("SELECT key,value FROM meta").all().map(row => [row.key,row.value]));
  if (Number(counts.pairs_count) < originalCount * 0.95 || db.prepare("PRAGMA quick_check").get().quick_check !== "ok") {
    throw new Error("Lexicon validation failed");
  }
  console.log("Reviewed lexicon:", counts.headwords_count, "headwords,", counts.pairs_count, "pairs");
  db.close();
  writeFileSync(output + ".tmp", gzipSync(readFileSync(path)));
  renameSync(output + ".tmp", output);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
