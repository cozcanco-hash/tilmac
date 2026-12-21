import { connection, NextResponse } from "next/server";
import { hasDatabaseConfigured } from "@/db";
import { hasRedisConfigured } from "@/lib/redis";
import { CATEGORIES, SEED_PAIRS } from "@/data/seed-lexicon";
import {
  getSqliteLexiconStats,
  isSqliteLexiconAvailable,
} from "@/lib/sqlite-lexicon";

export async function GET() {
  await connection();
  const sqliteStats = getSqliteLexiconStats();

  return NextResponse.json({
    status: "ok",
    app: "tilmac",
    integrations: {
      neonPostgresConfigured: hasDatabaseConfigured(),
      upstashRedisConfigured: hasRedisConfigured(),
      openLexiconSqliteActive: isSqliteLexiconAvailable(),
    },
    corpus: {
      version: sqliteStats?.version ?? "embedded",
      categoriesCount: CATEGORIES.length,
      curatedSeedPairsCount: SEED_PAIRS.length,
      pairsCount: sqliteStats?.pairsCount ?? SEED_PAIRS.length,
      directionalSenses:
        sqliteStats?.directionalSenses ?? SEED_PAIRS.length * 2,
      headwordsCount: sqliteStats?.headwordsCount ?? 0,
      compoundsCount: sqliteStats?.compoundsCount ?? 0,
      examplesCount: sqliteStats?.examplesCount ?? 0,
      inflectionsCount: sqliteStats?.inflectionsCount ?? 0,
      sources: sqliteStats?.sources ?? "embedded-curated",
    },
  });
}
