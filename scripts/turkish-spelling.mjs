import { readFileSync } from "node:fs";
import { foldTurkish, toTurkishLower } from "../src/lib/turkish.ts";

// Only merge reviewed spellings. Unlisted pairs like kar/kâr and hala/hâlâ
// retain their own headwords, senses and expression lists.
const key = term => toTurkishLower(term).replaceAll("â", "a");
const preferred = new Map(readFileSync("data/domains/yazim.txt", "utf8").trim().split(/\s+/)
  .map(word => [key(word), word]));

function correctWord(word) {
  const match = preferred.get(key(word));
  if (!match || match === word) return word;
  const lower = toTurkishLower(word);
  if (lower === match) return word;
  if (word === lower) return match;
  if (word.slice(1) === toTurkishLower(word.slice(1))) return match[0].toLocaleUpperCase("tr") + match.slice(1);
  return word;
}

// Some upstream translations were attached to the wrong member of a pair.
const distinctions = [
  ["hakim", "hakîm", "wise|sage|wise man|philosopher|profound|savant"],
  ["adet", "âdet", "habit|heritage|custom|fashion|consuetude|menses|observance|practice|trick|way"],
  ["alem", "âlem", "world|realm|orgy|binge|debauch|revelry"],
  ["aşık", "âşık", "amorous|enamored|beau|paramour|jongleur|swain|wooer|singer"],
  ["aşık olmak", "âşık olmak", "fall for|love"],
  ["adet kesilmesi", "âdet kesilmesi", "climacteric"],
  ["haya", "hayâ", "modesty|chaste"],
  ["ama", "âmâ", "sightless"],
  // TDK: mani (mania), mâni (obstacle or folk poem), mâni olmak (hinder).
  ["mani", "mâni", "obstacle|hazard|obstruction|impediment|remora|fetter|poem|four liner"],
  ["ala", "âlâ", "bully|divine|fine"],
  ["ali", "âli", "high"],
  ["amin", "âmin", "amen"],
  ["âla", "âlâ", "superduper"],
  ["Kur'ân", "Kur'an", "Qur'an"],
  ["dahi", "dâhi", "clever|prodigy"],
  ["hal", "hâl", "status|bearing|fettle|mood|demeanor|predicament|shape|footing|posture|affair|occasion|feature|aspect|disposition"],
  ["kar etmek", "kâr etmek", "net"],
  ["karlı", "kârlı", "remunerative|fructuous"],
  ["vakıf", "vâkıf", "aware"],
  ["varis", "vâris", "successor|heritor"],
  ["vasi", "vâsi", "wide|large"],
  ["yar", "yâr", "lover|love|beloved"],
];

export function normalizeSpellings(db) {
  const fix = db.prepare("UPDATE pairs SET tr=replace(tr, tr_clean, ?), tr_clean=? WHERE tr_clean=? AND en=?");
  db.exec("CREATE INDEX spelling_cleanup ON pairs(tr_clean,en)");
  for (const [from, to, meanings] of distinctions) {
    if (foldTurkish(from) !== foldTurkish(to)) throw new Error("Changed lookup key: " + from);
    for (const en of meanings.split("|")) fix.run(to, to, from, en);
  }
  db.exec("DROP INDEX spelling_cleanup");

  // Restrict changes to the Turkish headword. Preserve notes in the display gloss,
  // original bilingual examples, IDs and the accent-free compound index.
  const replace = db.prepare("UPDATE pairs SET tr=replace(tr, tr_clean, ?), tr_clean=? WHERE id=?");
  const rows = db.prepare("SELECT id,tr_clean FROM pairs WHERE tr_clean GLOB '*[aAâÂ]*'");
  const changes = [];
  for (const { id, tr_clean: term } of rows.iterate()) {
    const next = term.replace(/\p{L}+/gu, (word) =>
      word === "mani" && term !== word ? "mâni" : correctWord(word));
    if (next === term) continue;
    if (key(term) !== key(next)) throw new Error("Changed more than a circumflex: " + term);
    changes.push([next, id]);
  }
  for (const [next, id] of changes) replace.run(next, next, id);
}
