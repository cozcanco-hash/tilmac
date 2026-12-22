import { readFileSync } from "node:fs";
import type { PosCode, SeedPair } from "../src/data/seed-lexicon";
import { foldTurkish } from "../src/lib/turkish";

// These IDs belong to the source files. Keep the existing, broader search categories.
const categories = [
  "", "law", "eng", "trade", "daily", "logistics", "comp", "trade", "med",
  "eng", "eng", "eng", "eng", "trade", "trade", "trade", "trade", "trade",
  "trade", "maritime", "aviation", "eng", "eng", "academic", "politics",
];

const sources = [
  ["alanlar", "pos", /^[127]$/, 1, 820],
  ["odoo", "source", /^[a-z][a-z0-9_]*$/, 1, 595],
  ["microsoft-alan", "source", /^\d+_\d+_\d+$/, 1, 610],
  ["vikiveri-alan", "source", /^Q\d+$/, 1, 570],
  ...["teknik", "meslek", "egitim-saglik", "sa"].map(group => [
    "dergipark-" + group, "source", /^[a-z0-9._-]+\/\d+(?:,[a-z0-9._-]+\/\d+)?$/, 1, 535,
  ] as const),
  ...["konusma", "is-seyahat"].map(group => [
    "tatoeba-" + group, "en_id en_author tr_id tr_author", /^\d+\t[\w.-]+\t\d+\t[\w.-]+$/, 7, 375,
  ] as const),
] as const;

export type SectorPair = SeedPair & { sector: number; tier: number };

// Keep a mix of short terms and verbs ahead of longer sector-specific variants.
const featured = new Set([
  "bearing preload", "meeting recap", "move the deadline up", "runway excursion",
  "berth allocation", "policy exclusion", "request landing clearance", "seam allowance",
  "inference latency", "roll back a deployment", "customs valuation method", "concrete cover",
  "debt service coverage ratio", "residual current device", "brake pad wear", "reconcile the accounts",
  "limitation of liability clause", "settle an insurance claim", "check the tire pressure",
  "I'll take your word for it", "I enjoyed your company", "late check-out fee",
]);

export function readSectorData(): SectorPair[] {
  const records: SectorPair[] = [];
  const seen = new Set<string>();
  for (const [source, fields, reference, defaultPos, popularity] of sources) {
    const file = "public/kaynak/" + source + ".txt";
    const [header, ...lines] = readFileSync(file, "utf8").trimEnd().split(/\r?\n/);
    if (!lines.length || header !== ("en tr sector " + fields).replaceAll(" ", "\t")) {
      throw new Error("Check header in " + file);
    }
    const editorial = source === "alanlar";
    for (const [index, line] of lines.entries()) {
      const [en, tr, code, ...ref] = line.split("\t");
      const sector = Number(code);
      const key = foldTurkish(en).replace(/[ '-]/g, "");
      if (!key || !tr || !foldTurkish(tr) || seen.has(key) || !categories[sector] ||
        code !== String(sector) || !reference.test(ref.join("\t")) ||
        line.normalize("NFC") !== line || [en, tr].some(s => s.trim() !== s || /\s{2,}/.test(s))) {
        throw new Error(file + " line " + (index + 2) + " is invalid or repeated: " + en);
      }
      seen.add(key);
      const pos = (editorial ? Number(ref[0]) : defaultPos) as PosCode;
      records.push({
        en, tr, cat: categories[sector], sector, enPos: pos, trPos: pos,
        rank: editorial ? 7 : 12, tier: editorial ? 1 : 5,
        popularity: editorial && featured.has(en) ? 875 : editorial && pos === 2 ? 815 : popularity,
      });
    }
  }
  return records;
}
