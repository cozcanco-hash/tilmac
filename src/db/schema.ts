import {
  pgTable,
  smallint,
  serial,
  bigserial,
  integer,
  bigint,
  varchar,
  text,
  boolean,
  index,
} from "drizzle-orm/pg-core";

/**
 * Compact 1 GB Neon Free-Tier optimized relational schema.
 * Uses smallint lookup codes for categories and parts of speech instead of repeated strings/JSONB.
 */

export const categories = pgTable("categories", {
  id: smallint("id").primaryKey(),
  slug: varchar("slug", { length: 32 }).notNull().unique(),
  nameTr: varchar("name_tr", { length: 64 }).notNull(),
  nameEn: varchar("name_en", { length: 64 }).notNull(),
  displayOrder: smallint("display_order").notNull().default(100),
});

export const terms = pgTable(
  "terms",
  {
    id: serial("id").primaryKey(),
    lang: varchar("lang", { length: 4 }).notNull(), // 'tr' | 'en' (extensible to 'de', 'fr', 'es')
    term: varchar("term", { length: 160 }).notNull(),
    termFold: varchar("term_fold", { length: 160 }).notNull(),
    pos: smallint("pos").notNull().default(1), // 1:n, 2:v, 3:adj, 4:adv, 5:phr.v, 6:idiom, 7:expr, 8:interj
    ipa: varchar("ipa", { length: 96 }),
    popularity: smallint("popularity").notNull().default(100),
    isCompound: boolean("is_compound").notNull().default(false),
  },
  (table) => [
    index("idx_terms_fold_lang").on(table.termFold, table.lang),
    index("idx_terms_term_lang").on(table.term, table.lang),
    index("idx_terms_popularity").on(table.lang, table.popularity),
  ]
);

export const translations = pgTable(
  "translations",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    sourceTermId: integer("source_term_id")
      .notNull()
      .references(() => terms.id, { onDelete: "cascade" }),
    targetTermId: integer("target_term_id")
      .notNull()
      .references(() => terms.id, { onDelete: "cascade" }),
    categoryId: smallint("category_id")
      .notNull()
      .references(() => categories.id),
    sortRank: smallint("sort_rank").notNull().default(1),
    confidence: smallint("confidence").notNull().default(100), // 100: verified corpus, 80: AI enriched
    usageNote: varchar("usage_note", { length: 140 }),
  },
  (table) => [
    index("idx_translations_source_rank").on(
      table.sourceTermId,
      table.sortRank
    ),
    index("idx_translations_target").on(table.targetTermId),
    index("idx_translations_category").on(table.categoryId),
  ]
);

export const termForms = pgTable(
  "term_forms",
  {
    id: serial("id").primaryKey(),
    inflectedFold: varchar("inflected_fold", { length: 160 }).notNull(),
    lang: varchar("lang", { length: 4 }).notNull(),
    lemmaTermId: integer("lemma_term_id")
      .notNull()
      .references(() => terms.id, { onDelete: "cascade" }),
    formNote: varchar("form_note", { length: 80 }),
  },
  (table) => [
    index("idx_term_forms_fold_lang").on(table.inflectedFold, table.lang),
  ]
);

export const examples = pgTable(
  "examples",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    translationId: bigint("translation_id", { mode: "number" })
      .notNull()
      .references(() => translations.id, { onDelete: "cascade" }),
    sentenceEn: text("sentence_en").notNull(),
    sentenceTr: text("sentence_tr").notNull(),
  },
  (table) => [index("idx_examples_translation").on(table.translationId)]
);
