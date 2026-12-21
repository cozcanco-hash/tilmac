// Read only during compilation and tests. The client never imports the term lists.
import { readFileSync } from "node:fs";
import type { PosCode, SeedPair } from "../src/data/seed-lexicon";
import { foldTurkish, spelling } from "../src/lib/turkish";

const fields = "en\ttr\tpos\tsource\texample_en\texample_tr";
const examples = "en\ttr\texample_en\texample_tr\tcategory";
const credits = "\ten_url\ten_author\ttr_url\ttr_author";
const categories = ["common", "daily", "trade", "law", "comp", "eng"];
const origins = new Set([
  "office", "tcmb", "echr", "kvkk", "justice", "legal", "spoken",
  "platform", "software", "metrology", "engineering", "abbreviation",
]);
const primary = new Set(["severance pay", "two-factor authentication", "take your time", "change"]);

function readRows(file: string, header: string) {
  const [first, ...lines] = readFileSync(file, "utf8").trimEnd().split(/\r?\n/);
  if (first !== header || !lines.length) throw new Error("Missing fields in " + file);
  const width = header.split("\t").length;
  return lines.map((line, i) => {
    const row = line.split("\t");
    const hasWidth = row.length === width || (header === fields && row.length === 4);
    if (!hasWidth || row.some(s => !s || s.trim() !== s || s.normalize("NFC") !== s || /\s{2,}/.test(s))) {
      throw new Error(file + " line " + (i + 2) + " has invalid or incomplete fields");
    }
    if (header.endsWith(credits)) {
      for (const url of [row.at(-4), row.at(-2)]) {
        if (!url?.match(/^https:\/\/tatoeba\.org\/en\/sentences\/show\/\d+$/)) {
          throw new Error("Missing Tatoeba credit for " + row[0]);
        }
      }
    }
    return row;
  });
}

export function readDomainData() {
  const pairs: SeedPair[] = [];
  for (const cat of categories) {
    for (const [en, tr, code, source, exEn, exTr] of readRows("data/domains/" + cat + ".tsv", fields)) {
      if (!/^[12347]$/.test(code) || !(origins.has(source) || /^cldr-[\w-]+$/.test(source))) {
        throw new Error("Unknown part of speech or source for " + en);
      }
      const pos = Number(code) as PosCode;
      // Preserve the full term ahead of its abbreviation in reverse lookups.
      const short = source === "abbreviation";
      pairs.push({ en, tr, cat, enPos: pos, trPos: pos, exEn, exTr,
        rank: short ? 10 : primary.has(en) && pos !== 2 ? 0 : exEn ? 1 : 4,
        popularity: short ? 815 : exEn ? 920 : 855 });
    }
  }
  for (const [en, tr] of readRows("public/kaynak/tatoeba-talk.txt", "en\ttr" + credits)) {
    pairs.push({ en, tr, cat: "daily", enPos: 7, trPos: 7, rank: 6, popularity: 805 });
  }

  const supplements = readRows("public/kaynak/tatoeba-examples.txt", examples + credits)
    .map(([en, tr, exEn, exTr, cat]) => ({ en, tr, exEn, exTr, cat }));

  const seen = new Set<string>();
  for (const { en, tr } of [...pairs, ...supplements]) {
    const key = spelling(en, "en") + "\t" + spelling(tr, "tr");
    if (seen.has(key) || !foldTurkish(en) || !foldTurkish(tr)) {
      throw new Error("Duplicate or unusable domain entry " + key);
    }
    seen.add(key);
  }
  return { pairs, supplements };
}
