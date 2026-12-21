import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { sql as dsql } from "drizzle-orm";
import * as schema from "../src/db/schema";
import {
  CATEGORIES,
  SEED_INFLECTIONS,
  SEED_PAIRS,
  type PosCode,
} from "../src/data/seed-lexicon";
import { foldTurkish } from "../src/lib/turkish";

/**
 * Seeds Neon Serverless Postgres with categories, normalized headwords,
 * bidirectional categorized translations, inflections, and example sentences.
 *
 * Usage:
 *   npm run db:push
 *   npm run db:seed
 */
async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error("ERROR: DATABASE_URL is missing in .env.local.");
    console.error(
      "Connect Neon Postgres via Vercel Storage tab first, then pull .env.local."
    );
    process.exit(1);
  }

  const client = neon(databaseUrl);
  const db = drizzle(client, { schema });

  console.log("Enabling pg_trgm extension on Neon Postgres...");
  await db.execute(dsql`CREATE EXTENSION IF NOT EXISTS pg_trgm;`);

  console.log(`Upserting ${CATEGORIES.length} Tureng-style categories...`);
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

  // Clear existing dictionary rows cleanly for idempotent re-seeding
  await db.delete(schema.examples);
  await db.delete(schema.translations);
  await db.delete(schema.termForms);
  await db.delete(schema.terms);

  const catMap = new Map(CATEGORIES.map((c) => [c.slug, c.id]));
  const termKeyToId = new Map<string, number>();

  async function ensureTerm(
    lang: "tr" | "en",
    termText: string,
    pos: PosCode,
    popularity: number,
    ipa?: string
  ): Promise<number> {
    const clean = termText.trim();
    const key = `${lang}:${clean.toLowerCase()}:${pos}`;
    const existing = termKeyToId.get(key);
    if (existing) return existing;

    const [inserted] = await db
      .insert(schema.terms)
      .values({
        lang,
        term: clean,
        termFold: foldTurkish(clean),
        pos,
        ipa: ipa ?? null,
        popularity,
        isCompound: clean.includes(" ") || clean.includes("-"),
      })
      .returning({ id: schema.terms.id });

    termKeyToId.set(key, inserted.id);
    return inserted.id;
  }

  console.log(`Seeding ${SEED_PAIRS.length} bidirectional categorized translation pairs...`);
  for (const pair of SEED_PAIRS) {
    const catId = catMap.get(pair.cat) ?? 2;
    const pop = pair.popularity ?? 850;
    const rank = pair.rank ?? 1;

    const enId = await ensureTerm("en", pair.en, pair.enPos, pop, pair.enIpa);
    const trId = await ensureTerm("tr", pair.tr, pair.trPos, pop);

    // EN -> TR row
    const [enToTr] = await db
      .insert(schema.translations)
      .values({
        sourceTermId: enId,
        targetTermId: trId,
        categoryId: catId,
        sortRank: rank,
        confidence: 100,
        usageNote: pair.note ?? null,
      })
      .returning({ id: schema.translations.id });

    // TR -> EN row
    const [trToEn] = await db
      .insert(schema.translations)
      .values({
        sourceTermId: trId,
        targetTermId: enId,
        categoryId: catId,
        sortRank: rank,
        confidence: 100,
        usageNote: pair.note ?? null,
      })
      .returning({ id: schema.translations.id });

    if (pair.exEn && pair.exTr) {
      await db.insert(schema.examples).values([
        {
          translationId: enToTr.id,
          sentenceEn: pair.exEn,
          sentenceTr: pair.exTr,
        },
        {
          translationId: trToEn.id,
          sentenceEn: pair.exEn,
          sentenceTr: pair.exTr,
        },
      ]);
    }
  }

  console.log(`Seeding ${SEED_INFLECTIONS.length} morphological inflection mappings...`);
  for (const infl of SEED_INFLECTIONS) {
    // Match first lemma term id
    const matchingEntry = Array.from(termKeyToId.entries()).find(([k]) =>
      k.startsWith(`${infl.lang}:${infl.lemma.toLowerCase()}:`)
    );
    if (matchingEntry) {
      await db.insert(schema.termForms).values({
        inflectedFold: foldTurkish(infl.form),
        lang: infl.lang,
        lemmaTermId: matchingEntry[1],
        formNote: infl.note,
      });
    }
  }

  console.log("Creating pg_trgm GIN index on terms.term_fold for fast fuzzy search...");
  await db.execute(
    dsql`CREATE INDEX IF NOT EXISTS idx_terms_fold_trgm ON terms USING gin (term_fold gin_trgm_ops);`
  );

  console.log("Seed completed successfully!");
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
