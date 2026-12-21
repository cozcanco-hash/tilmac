import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cacheLife, cacheTag } from "next/cache";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { CATEGORIES } from "@/data/seed-lexicon";
import { getCategoryCatalog, getCategoryDetails } from "@/lib/word-of-day";
import { toTermSlug } from "@/lib/turkish";
import { CategoryExplorerClient } from "@/components/CategoryExplorerClient";

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://tilmac.vercel.app";

async function getCachedCategoryDetails(slug: string) {
  "use cache";
  cacheLife("days");
  cacheTag("categories", `category:${slug}`);
  return getCategoryDetails(slug);
}

export async function generateStaticParams() {
  return CATEGORIES.map((cat) => ({
    slug: cat.slug,
  }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  "use cache";
  const { slug } = await params;
  const details = await getCachedCategoryDetails(slug);

  if (!details) {
    return {
      title: "Kategori Bulunamadı",
      description: "İstenen uzmanlık kategorisi Tilmaç sözlüğünde bulunamadı.",
    };
  }

  const { category } = details;
  const samplePreview = category.sampleTerms.join(", ");
  const description = `${category.nameTr} (${category.nameEn}) alanında ${category.count} Türkçe - İngilizce terim ve örnek cümle. Örnek maddeler: ${samplePreview}.`;

  return {
    title: `${category.nameTr} (${category.nameEn}) Terimleri Sözlüğü`,
    description,
    alternates: {
      canonical: `${SITE_URL}/kategori/${category.slug}`,
    },
    openGraph: {
      title: `${category.nameTr} Terimleri | Tilmaç Sözlük`,
      description,
      url: `${SITE_URL}/kategori/${category.slug}`,
      type: "website",
    },
  };
}

async function CategoryDetailShell({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const details = await getCachedCategoryDetails(slug);

  if (!details) {
    notFound();
  }

  const { category, entries } = details;
  const allCategories = getCategoryCatalog().map((c) => ({
    slug: c.slug,
    nameTr: c.nameTr,
    count: c.count,
  }));

  const definedTermSetJsonLd = {
    "@context": "https://schema.org",
    "@type": "DefinedTermSet",
    name: `${category.nameTr} — ${category.nameEn} Sözlüğü`,
    description: `${category.nameTr} alanında ${category.count} Türkçe ve İngilizce terim eşleşmesi.`,
    url: `${SITE_URL}/kategori/${category.slug}`,
    inLanguage: ["tr", "en"],
    hasDefinedTerm: entries.slice(0, 30).map((entry) => ({
      "@type": "DefinedTerm",
      name: entry.en,
      description: entry.tr,
      url: `${SITE_URL}/cevir/${toTermSlug(entry.en)}`,
    })),
  };

  return (
    <div className="atlas-shell">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(definedTermSetJsonLd),
        }}
      />

      <nav
        aria-label="Sayfa yolu"
        style={{
          display: "flex",
          alignItems: "center",
          gap: "0.45rem",
          marginBottom: "1rem",
        }}
      >
        <Link
          href="/kategori"
          prefetch={true}
          className="mono-meta"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "0.3rem",
            color: "var(--text-secondary)",
          }}
        >
          <ArrowLeft size={12} strokeWidth={1.8} />
          <span>Tüm Kategoriler</span>
        </Link>
        <span className="mono-meta" aria-hidden="true">
          /
        </span>
        <span className="mono-meta">{category.nameTr}</span>
      </nav>

      <header className="atlas-header">
        <div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              flexWrap: "wrap",
              gap: "0.6rem",
            }}
          >
            <h1 className="atlas-title">{category.nameTr}</h1>
            <span className="atlas-row-count tabular-nums">
              {category.count} madde
            </span>
          </div>
          <p className="atlas-subtitle">
            {category.nameEn} — Baş harfe göre süzün, Türkçe karakter duyarsız
            arayın, sesli telaffuz dinleyin veya kelime defterinize kaydedin.
          </p>
        </div>

        <Link href="/alistirma" prefetch={true} className="icon-btn">
          <span>Alıştırma Yap</span>
          <ArrowRight size={13} strokeWidth={1.8} />
        </Link>
      </header>

      <CategoryExplorerClient
        category={category}
        entries={entries}
        siblingCategories={allCategories}
      />
    </div>
  );
}

const SKELETON_ROWS = ["01", "02", "03", "04", "05", "06"] as const;

function CategoryFallback() {
  return (
    <div
      className="atlas-shell"
      aria-busy="true"
      aria-label="Kategori maddeleri yükleniyor"
    >
      <div className="skeleton-block">
        <div className="atlas-header">
          <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
            <div className="skeleton-title" />
            <div className="skeleton-meta" />
          </div>
        </div>
        <div style={{ borderTop: "1px solid var(--border-strong)" }}>
          {SKELETON_ROWS.map((num, idx) => (
            <div key={num} className="skeleton-row">
              <span className="mono-meta" style={{ width: "32px" }}>
                {num}
              </span>
              <div
                className="skeleton-line"
                style={{ width: `${110 + (idx % 3) * 24}px` }}
              />
              <div
                className="skeleton-line"
                style={{ flex: 1, maxWidth: `${200 + (idx % 2) * 48}px` }}
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function CategoryDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <main style={{ flex: 1, display: "flex", flexDirection: "column" }}>
      <Suspense fallback={<CategoryFallback />}>
        <CategoryDetailShell params={params} />
      </Suspense>
    </main>
  );
}
