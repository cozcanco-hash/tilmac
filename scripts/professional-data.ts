import { readFileSync } from "node:fs";
import { CATEGORIES, type PosCode, type SeedPair } from "../src/data/seed-lexicon";
import { foldTurkish } from "../src/lib/turkish";

type Origin = "editorial" | "microsoft" | "wikidata" | "tatoeba";
export type ProfessionalPair = SeedPair & { origin: Origin };
const categories = new Set(CATEGORIES.map(c => c.slug));

function rows(path: string, fields: string, optionalExample = false) {
  const [header, ...lines] = readFileSync(path, "utf8").trimEnd().split(/\r?\n/);
  if (!lines.length || header !== fields.replaceAll(" ", "\t")) throw new Error("Invalid header in " + path);
  const width = header.split("\t").length;
  return lines.map((line, i) => {
    const cols = line.split("\t");
    if ((cols.length !== width && !(optionalExample && cols.length === width - 2)) ||
      cols.some(s => !s || s.trim() !== s || s.normalize("NFC") !== s || /\s{2,}/.test(s)) ||
      !categories.has(cols[2]) || !foldTurkish(cols[0]) || !foldTurkish(cols[1])) {
      throw new Error(path + " line " + (i + 2) + " is invalid");
    }
    return cols;
  });
}

// Inputs are fixed snapshots with per-item credits. Never fetch them in a request.
export function readProfessionalData() {
  const pairs: ProfessionalPair[] = [];
  const seen = new Set<string>();
  function add(pair: ProfessionalPair) {
    const key = foldTurkish(pair.en) + "\t" + foldTurkish(pair.tr);
    if (seen.has(key)) throw new Error("Duplicate pair: " + key);
    seen.add(key);
    pairs.push(pair);
  }
  for (const [en, tr, cat, exEn, exTr] of rows("data/professional/editorial.tsv", "en tr category example_en example_tr", true)) {
    if (!["idiom", "phrasal", "trade"].includes(cat)) throw new Error("Check editorial category for " + en);
    const pos = cat === "phrasal" ? 5 : cat === "idiom" ? 6 : 7;
    add({ en, tr, cat, enPos: pos, trPos: pos === 5 ? 2 : pos, exEn, exTr, origin: "editorial",
      rank: exEn ? 2 : 5, popularity: exEn ? 890 : 820 });
  }
  for (const [en, tr, cat, code, id] of rows("data/professional/microsoft.tsv", "en tr category pos tbx_id")) {
    if (!/^[1-4]$/.test(code) || !/^\d+_\d+_\d+$/.test(id)) throw new Error("Check TBX entry for " + en);
    const pos = Number(code) as PosCode;
    add({ en, tr, cat, enPos: pos, trPos: pos, origin: "microsoft", rank: 7, popularity: 610 });
  }
  for (const [en, tr, cat, id] of rows("data/professional/wikidata.tsv", "en tr category wikidata_id")) {
    if (!/^Q\d+$/.test(id)) throw new Error("Missing Wikidata ID for " + en);
    add({ en, tr, cat, enPos: 1, trPos: 1, origin: "wikidata", rank: 9, popularity: 570 });
  }
  for (const group of ["trade", "daily"]) {
    const file = "public/kaynak/tatoeba-" + group + ".txt";
    for (const [en, tr, cat, enID, , trID] of rows(file, "en tr category en_sentence_id en_author tr_sentence_id tr_author")) {
      if (!/^\d+$/.test(enID) || !/^\d+$/.test(trID) || cat !== group) throw new Error("Check Tatoeba entry for " + en);
      add({ en, tr, cat, enPos: 7, trPos: 7, origin: "tatoeba", rank: 12, popularity: cat === "trade" ? 475 : 390 });
    }
  }
  return pairs;
}
