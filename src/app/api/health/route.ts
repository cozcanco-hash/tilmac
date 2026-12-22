import { connection, NextResponse } from "next/server";
import { limitApi } from "@/lib/api-request";
import { CATEGORIES, SEED_PAIRS } from "@/data/seed-lexicon";
import { getSqliteLexiconStats } from "@/lib/sqlite-lexicon";

export async function GET(request: Request) {
  await connection();
  const limited = await limitApi(request, "health");
  if (limited) return limited;
  const sqliteStats = getSqliteLexiconStats();

  return NextResponse.json({
    status: "ok",
    app: "tilmac",
    corpus: {
      version: sqliteStats?.version ?? "embedded",
      categoriesCount: CATEGORIES.length,
      pairsCount: sqliteStats?.pairsCount ?? SEED_PAIRS.length,
      directionalSenses:
        sqliteStats?.directionalSenses ?? SEED_PAIRS.length * 2,
      headwordsCount: sqliteStats?.headwordsCount ?? 0,
      compoundsCount: sqliteStats?.compoundsCount ?? 0,
      examplesCount: sqliteStats?.examplesCount ?? 0,
      inflectionsCount: sqliteStats?.inflectionsCount ?? 0,
    },
  }, { headers: { "Cache-Control": "public, max-age=0, s-maxage=60" } });
}
