import { readFileSync } from "node:fs";
import { CATEGORIES, type PosCode, type SeedPair } from "../src/data/seed-lexicon";
import { termSources } from "../src/data/term-sources";
import { foldTurkish } from "../src/lib/turkish";

type Origin = "editorial" | "microsoft" | "wikidata" | "tatoeba";
export type ProfessionalPair = SeedPair & { origin: Origin };
const categories = new Set(CATEGORIES.map(c => c.slug));
const topics = new Set([
  "social", "plans", "requests", "food", "shopping", "travel", "routine",
  "meeting", "agreement", "calls", "video", "arrangements", "mail", "project", "negotiate", "payment", "jobs",
]);
// Highlight everyday senses on crowded lists such as "out", "take" and "mind".
const featuredExpressions = new Set([
  "out of the woods", "it slipped my mind", "split the bill", "on the house", "I'm running a bit late",
  "call in sick", "set a deadline", "take notes", "keep me in the loop", "You're on mute", "Let's touch base",
]);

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

// The reference documents English usage or the lesson topic, not the Turkish translation.
export function readExpressions() {
  const seen = new Set<string>();
  return rows("public/kaynak/ifadeler.txt", "en tr category area reference").map(([en, tr, cat, area, ref]) => {
    const key = foldTurkish(en);
    if (!key.includes(" ") || seen.has(key)) throw new Error("Invalid or repeated expression: " + en);
    seen.add(key);
    if (!["daily", "work"].includes(area) || !["idiom", "phrasal", area === "work" ? "trade" : "daily"].includes(cat)) {
      throw new Error("Check expression group for " + en);
    }
    if (ref !== "loop" && !/^cambridge:[a-z0-9-]+$/.test(ref) && !/^tatoeba:\d+:[\w.-]+$/.test(ref)
      && !(ref.startsWith("topic:") && topics.has(ref.slice(6)))) {
      throw new Error("Check expression source for " + en);
    }
    const pos = cat === "idiom" ? 6 : cat === "phrasal" ? 5 : 7;
    // Keep idioms and short collocations visible ahead of full messages.
    const popularity = featuredExpressions.has(en) ? 950 : pos === 6 || en.split(" ").length <= 3 ? 885 : 865;
    return { en, tr, cat, enPos: pos, trPos: pos === 5 ? 2 : pos, origin: "editorial",
      rank: 4, popularity } satisfies ProfessionalPair;
  });
}

// Prefer common collocations to long specialist phrases on busy word pages.
const featuredTerms = new Set([
  "breach of contract", "conclude a contract", "file a motion", "grant a motion", "pay damages",
  "lodge a complaint", "present evidence", "enter into force", "unless otherwise agreed",
  "pressure drop", "reduce the pressure", "open the valve", "emergency stop", "electrical circuit",
  "send a request", "establish a connection", "raise an exception", "trigger a workflow", "create a new branch",
]);

export function readSpecialistTerms() {
  const seen = new Set<string>();
  const terms = rows("public/kaynak/terimler.txt", "en tr category pos source form");
  return terms.map(([en, tr, cat, code, ref, form]) => {
    const key = foldTurkish(en);
    if (seen.has(key) || !/^[12347]$/.test(code)) throw new Error("Repeated or invalid term: " + en);
    seen.add(key);
    if (!Object.hasOwn(termSources, ref) || termSources[ref as keyof typeof termSources].category !== cat ||
        (form !== "=" && !/^[a-z]+( [a-z]+)*$/.test(form))) {
      throw new Error("Check reference for " + en);
    }
    const pos = Number(code) as PosCode;
    const popularity = featuredTerms.has(en) ? 925 : pos === 2 ? 850 : en.split(" ").length <= 3 ? 835 : 810;
    return { en, tr, cat, enPos: pos, trPos: pos, origin: "editorial", rank: 6, popularity } satisfies ProfessionalPair;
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
  for (const expression of readExpressions()) add(expression);
  for (const term of readSpecialistTerms()) add(term);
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
      // Retain original attribution in the snapshot. Use the reviewed Turkish
      // equivalent for "Thank you for your cooperation" instead of a mismatched possessive.
      if (enID === "54488" && trID === "1383248") continue;
      add({ en, tr, cat, enPos: 7, trPos: 7, origin: "tatoeba", rank: 12, popularity: cat === "trade" ? 475 : 390 });
    }
  }
  return pairs;
}
