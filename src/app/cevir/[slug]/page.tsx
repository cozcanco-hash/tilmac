import { Suspense } from "react";
import type { Metadata } from "next";
import { SearchBar } from "@/components/SearchBar";
import { DictionaryResultsClient } from "@/components/DictionaryResultsClient";
import {
  getCachedDictionaryResult,
  getCachedTopHeadwords,
} from "@/lib/dictionary-cached";
import { fromTermSlug, toTermSlug } from "@/lib/turkish";

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://hepsi-bir-arada.vercel.app";

export async function generateStaticParams() {
  const top = await getCachedTopHeadwords(36);
  return top.map((item) => ({
    slug: toTermSlug(item.term),
  }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  "use cache";
  const { slug } = await params;
  const rawTerm = fromTermSlug(slug);
  const result = await getCachedDictionaryResult(rawTerm);
  const display = result.canonicalDisplayTerm || rawTerm;

  const topTargets = [
    ...result.enToTr.slice(0, 4).map((r) => r.targetTerm),
    ...result.trToEn.slice(0, 4).map((r) => r.targetTerm),
  ];

  const description =
    topTargets.length > 0
      ? `${display} ne demek? Türkçe - İngilizce kategorili karşılıkları: ${topTargets.join(", ")}. Hukuk, ticaret, bilişim terimleri, deyimler ve sesli telaffuz.`
      : `${display} Türkçe - İngilizce sözlük anlamı, sektörel terim karşılıkları ve sesli telaffuzu.`;

  return {
    title: `${display} — Türkçe İngilizce Çeviri & Terim Karşılıkları`,
    description,
    alternates: {
      canonical: `${SITE_URL}/cevir/${toTermSlug(display)}`,
    },
    openGraph: {
      title: `${display} | Hepsi Bir Arada Sözlük`,
      description,
      url: `${SITE_URL}/cevir/${toTermSlug(display)}`,
      type: "article",
    },
  };
}

async function TermResultsShell({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const rawQuery = fromTermSlug(slug);
  const result = await getCachedDictionaryResult(rawQuery);

  const definedTermJsonLd = {
    "@context": "https://schema.org",
    "@type": "DefinedTerm",
    name: result.canonicalDisplayTerm,
    description: [
      ...result.enToTr.slice(0, 5).map((r) => `${r.categoryTr}: ${r.targetTerm}`),
      ...result.trToEn.slice(0, 5).map((r) => `${r.categoryTr}: ${r.targetTerm}`),
    ].join("; "),
    inDefinedTermSet: `${SITE_URL}/`,
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(definedTermJsonLd) }}
      />

      <section className="hero-compact">
        <div className="container">
          <SearchBar initialQuery={rawQuery} />
        </div>
      </section>

      <div className="results-main">
        <div className="container">
          <DictionaryResultsClient result={result} />
        </div>
      </div>
    </>
  );
}

function ResultsFallback() {
  return (
    <>
      <section className="hero-compact">
        <div className="container">
          <SearchBar />
        </div>
      </section>
      <div className="results-main">
        <div className="container">
          <div className="empty-card" style={{ textAlign: "left" }}>
            <p style={{ color: "var(--text-muted)", fontSize: "0.92rem" }}>
              Sözlük maddeleri yükleniyor...
            </p>
          </div>
        </div>
      </div>
    </>
  );
}

export default function TermTranslationPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <main style={{ flex: 1, display: "flex", flexDirection: "column" }}>
      <Suspense fallback={<ResultsFallback />}>
        <TermResultsShell params={params} />
      </Suspense>
    </main>
  );
}
