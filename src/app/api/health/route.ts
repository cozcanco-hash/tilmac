import { NextResponse } from "next/server";
import { hasDatabaseConfigured } from "@/db";
import { hasRedisConfigured } from "@/lib/redis";
import { CATEGORIES, SEED_PAIRS } from "@/data/seed-lexicon";

export async function GET() {
  return NextResponse.json({
    status: "ok",
    app: "hepsi-bir-arada",
    integrations: {
      neonPostgresConfigured: hasDatabaseConfigured(),
      upstashRedisConfigured: hasRedisConfigured(),
    },
    corpus: {
      categoriesCount: CATEGORIES.length,
      seedPairsCount: SEED_PAIRS.length,
    },
  });
}
