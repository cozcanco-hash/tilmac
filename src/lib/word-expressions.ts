import { searchDictionary, type DictionarySearchResult } from "./dictionary";
import { getCategoryDefById, sqliteLookupCompounds } from "./sqlite-lexicon";
import { foldTurkish, lookupText, spelling } from "./turkish";

export type WordExpression = {
  term: string;
  translations: string[];
};

type Candidate = {
  term: string;
  target: string;
  category: string;
  tier: number;
  rank: number;
};

type Headword = Pick<DictionarySearchResult, "primaryLang" | "canonicalDisplayTerm" | "dataSource">;

// Keep the full-search API independent of the shorter list shown on a word page.
async function candidates(word: string, lang: "tr" | "en", source: Headword["dataSource"]): Promise<Candidate[]> {
  if (source !== "open-lexicon-sqlite") {
    const full = await searchDictionary(word, lang);
    const rows = lang === "en" ? full.compoundsEnToTr : full.compoundsTrToEn;
    return rows.map(row => ({
      term: row.sourceTerm, target: row.targetTerm, category: row.categorySlug,
      tier: 1, rank: row.sortRank,
    }));
  }

  // The token index returns editorial entries first, then other sources by
  // popularity. Skip raw glosses and the corpus of complete sentences.
  return sqliteLookupCompounds(foldTurkish(word), lang, 128)
    .filter(p => p.tier !== 4 && !(p.tier === 5 && p.enPos === 7))
    .map(p => ({
      term: lang === "en" ? p.en : p.trClean,
      target: lang === "en" ? p.trClean : p.en,
      category: getCategoryDefById(p.catId).slug,
      tier: p.tier,
      rank: p.sortRank,
    }));
}

export async function getWordExpressions(head: Headword): Promise<WordExpression[]> {
  const { primaryLang: lang, canonicalDisplayTerm: word } = head;
  if (!lang || !/^[\p{L}\p{N}]+(?:['’][\p{L}]+)?$/u.test(word)) return [];

  const key = spelling(lookupText(word), lang);
  const groups = new Map<string, Candidate[]>();
  for (const row of await candidates(word, lang, head.dataSource)) {
    const phrase = spelling(lookupText(row.term), lang);
    const words: string[] = phrase.match(/[\p{L}\p{N}]+(?:'[\p{L}]+)?/gu) ?? [];
    // The index folds accents. Match whole words again to keep su/şu and kar/kâr separate.
    if (words.length < 2 || words.length > 8 || !words.includes(key)) continue;
    if (/[()[\]{}:/;=]/.test(phrase) || row.target.length > 85) continue;
    if (row.tier === 3 && row.category !== "idiom" && row.category !== "phrasal") continue;
    const id = phrase.replace(/[?!.…]+$/, "");
    const group = groups.get(id) ?? [];
    group.push(row);
    groups.set(id, group);
  }

  // Some sources also list an infinitive, e.g. "to smile from ear to ear".
  if (lang === "en") {
    for (const [id, rows] of groups) {
      if (!id.startsWith("to ")) continue;
      const bare = groups.get(id.slice(3));
      if (bare && rows.every(row => bare.some(other => other.target === row.target))) groups.delete(id);
    }
  }

  const expressions = [...groups.values()].map(group => {
    const first = group[0];
    const best = group.filter(row => row.tier === first.tier).sort((a, b) => a.rank - b.rank);
    const targets = [...new Set(best.map(row => row.target))];
    const idiom = best.some(row => row.category === "idiom");
    const phrasal = best.some(row => row.category === "phrasal");
    return {
      term: first.term,
      translations: targets.slice(0, first.tier === 1 ? 2 : 1),
      idiom,
      priority: first.tier === 1 ? 0 : idiom || phrasal ? 1 : 2,
    };
  });

  // Surface idioms even when one popular verb has many phrasal verbs.
  expressions.sort((a, b) => a.priority - b.priority);
  const lead = expressions.filter(item => item.idiom).slice(0, 4);
  return [...lead, ...expressions.filter(item => !lead.includes(item))]
    .slice(0, 40)
    .map(({ term, translations }) => ({ term, translations }));
}
