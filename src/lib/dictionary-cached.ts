"use cache";

import { cacheLife, cacheTag } from "next/cache";
import {
  getAllIndexedHeadwords,
  searchDictionary,
} from "./dictionary";
import { getWordExpressions } from "./word-expressions";
import { foldTurkish } from "./turkish";

/**
 * Next.js 16 Cache Components ISR wrapper.
 * Caches every dictionary term result at the CDN edge for days and tags by normalized term
 * so updates can purge individual words via revalidateTag(`term:${fold.slice(0, 180)}`) without touching other pages.
 */
export async function getCachedDictionaryResult(
  rawQuery: string,
  language?: "en" | "tr"
) {
  const fold = foldTurkish(rawQuery) || "empty";
  cacheLife("days");
  cacheTag("dictionary", `term:${fold.slice(0, 180)}`);
  const result = await searchDictionary(rawQuery, language, "translation");
  return { ...result, expressions: await getWordExpressions(result) };
}

export async function getCachedTopHeadwords(limit = 40) {
  cacheLife("days");
  cacheTag("dictionary-headwords");
  return getAllIndexedHeadwords(limit);
}
