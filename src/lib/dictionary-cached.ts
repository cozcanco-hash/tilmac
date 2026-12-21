"use cache";

import { cacheLife, cacheTag } from "next/cache";
import {
  getAllIndexedHeadwords,
  searchDictionary,
  type DictionarySearchResult,
} from "./dictionary";
import { foldTurkish } from "./turkish";

/**
 * Next.js 16 Cache Components ISR wrapper.
 * Caches every dictionary term result at the CDN edge for days and tags by normalized term
 * so updates can purge individual words via revalidateTag(`term:${fold}`) without touching other pages.
 */
export async function getCachedDictionaryResult(
  rawQuery: string
): Promise<DictionarySearchResult> {
  const fold = foldTurkish(rawQuery) || "empty";
  cacheLife("days");
  cacheTag("dictionary", `term:${fold}`);
  return searchDictionary(rawQuery);
}

export async function getCachedTopHeadwords(limit = 40) {
  cacheLife("days");
  cacheTag("dictionary-headwords");
  return getAllIndexedHeadwords().slice(0, limit);
}
