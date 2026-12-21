import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import * as schema from "./schema";

function createDb() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL is not configured.");
  }
  const sql = neon(url);
  return drizzle(sql, { schema });
}

let _db: ReturnType<typeof createDb> | null = null;

/**
 * Build-time safe lazy Neon Postgres initializer (avoids top-level evaluation errors during next build).
 */
export function getDb() {
  if (!process.env.DATABASE_URL) {
    return null;
  }
  if (!_db) {
    _db = createDb();
  }
  return _db;
}

export function hasDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim());
}
