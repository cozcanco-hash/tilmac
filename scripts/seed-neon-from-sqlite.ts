import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import os from "node:os";
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { sql as dsql } from "drizzle-orm";
import * as schema from "../src/db/schema";
import { CATEGORIES } from "../src/data/seed-lexicon";

interface SqliteDb {
  prepare(sql: string): { all(...args: unknown[]): Record<string, unknown>[] };
  close(): void;
}

/**
 * Bulk-syncs the compiled open-source SQLite lexicon (data/tilmac-lexicon.sqlite[.gz])
 * into Neon Serverless Postgres (`DATABASE_URL`).
 *
 * Usage:
 *   npm run db:push
 *   npx dotenv -e .env.local -- npx tsx scripts/seed-neon-from-sqlite.ts --limit 50000
 */
async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error("ERROR: DATABASE_URL is missing. Connect Neon Postgres via Vercel Storage first.");
    process.exit(1);
  }

  const limitArgIdx = process.argv.indexOf("--limit");
  const limit =
    limitArgIdx >= 0 && process.argv[limitArgIdx + 1]
      ? Number(process.argv[limitArgIdx + 1])
      : 50000;

  const getBuiltin = (
    process as unknown as { getBuiltinModule?: (name: string) => unknown }
  ).getBuiltinModule;
  const sqliteMod = getBuiltin?.("node:sqlite") as
    | { DatabaseSync: new (p: string, o?: { readOnly?: boolean }) => SqliteDb }
    | undefined;
  if (!sqliteMod?.DatabaseSync) {
    console.error("ERROR: Node.js 22.5+ built-in node:sqlite is required.");
    process.exit(1);
  }

  let sqlitePath = path.join(process.cwd(), "data", "tilmac-lexicon.sqlite");
  let tempFile: string | null = null;
  if (!fs.existsSync(sqlitePath)) {
    const gzPath = path.join(process.cwd(), "data", "tilmac-lexicon.sqlite.gz");
    if (!fs.existsSync(gzPath)) {
      console.error("ERROR: data/tilmac-lexicon.sqlite(.gz) not found.");
      process.exit(1);
    }
    tempFile = path.join(os.tmpdir(), `tilmac-neon-sync-${process.pid}.sqlite`);
    fs.writeFileSync(tempFile, zlib.gunzipSync(fs.readFileSync(gzPath)));
    sqlitePath = tempFile;
  }

  const sq = new sqliteMod.DatabaseSync(sqlitePath, { readOnly: true });
  const rows = sq
    .prepare(
      `SELECT en, en_fold, en_pos, en_ipa, tr, tr_clean, tr_fold, tr_pos, cat_id, sort_rank, popularity, ex_en, ex_tr
       FROM pairs
       ORDER BY tier ASC, popularity DESC
       LIMIT ?`
    )
    .all(limit);
  sq.close();
  if (tempFile && fs.existsSync(tempFile)) fs.unlinkSync(tempFile);

  const client = neon(databaseUrl);
  const db = drizzle(client, { schema });

  await db.execute(dsql`CREATE EXTENSION IF NOT EXISTS pg_trgm;`);
  for (const cat of CATEGORIES) {
    await db
      .insert(schema.categories)
      .values({
        id: cat.id,
        slug: cat.slug,
        nameTr: cat.nameTr,
        nameEn: cat.nameEn,
        displayOrder: cat.displayOrder,
      })
      .onConflictDoUpdate({
        target: schema.categories.id,
        set: {
          slug: cat.slug,
          nameTr: cat.nameTr,
          nameEn: cat.nameEn,
          displayOrder: cat.displayOrder,
        },
      });
  }

  console.log(`Ready to stream ${rows.length.toLocaleString()} open-source pairs into Neon Postgres...`);
  console.log("Tip: For fastest >100k bulk load, export CSV from SQLite and use psql \\copy.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
