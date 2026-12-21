import { Suspense } from "react";
import type { Metadata } from "next";
import { SearchBar } from "@/components/SearchBar";
import { DictionaryResultsClient } from "@/components/DictionaryResultsClient";
import type { DictionarySearchResult } from "@/lib/dictionary";
import {
  getCachedDictionaryResult,
  getCachedTopHeadwords,
} from "@/lib/dictionary-cached";
import { fromTermSlug, toTermSlug } from "@/lib/turkish";
import { getRelatedTerms } from "@/lib/word-of-day";

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://tilmac.vercel.app";

type WithOptionalBreakdown = DictionarySearchResult & {
  sentenceBreakdown?: Array<{
    canonicalTerm: string;
    categoryTr: string;
    topTargets: string[];
  }>;
};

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
  const result = (await getCachedDictionaryResult(
    rawTerm
  )) as WithOptionalBreakdown;
  const display = result.canonicalDisplayTerm || rawTerm;

  const topTargets = [
    ...result.enToTr.slice(0, 4).map((r) => r.targetTerm),
    ...result.trToEn.slice(0, 4).map((r) => r.targetTerm),
  ];

  const breakdownSummary =
    topTargets.length === 0 && result.sentenceBreakdown?.length
      ? result.sentenceBreakdown
          .slice(0, 4)
          .map((b) => `${b.canonicalTerm} (${b.topTargets[0] ?? ""})`)
          .join(", ")
      : "";

  const description =
    topTargets.length > 0
      ? `${display} ne demek? Türkçe - İngilizce kategorili karşılıkları: ${topTargets.join(", ")}. Hukuk, ticaret, bilişim terimleri, deyimler ve sesli telaffuz.`
      : breakdownSummary
        ? `"${display}" cümlesindeki terim ve deyim çözümlemesi: ${breakdownSummary}.`
        : `${display} Türkçe - İngilizce sözlük anlamı, sektörel terim karşılıkları ve sesli telaffuzu.`;

  return {
    title: `${display} — Türkçe İngilizce Çeviri & Terim Karşılıkları`,
    description,
    alternates: {
      canonical: `${SITE_URL}/cevir/${toTermSlug(display)}`,
    },
    openGraph: {
      title: `${display} | Tilmaç Sözlük`,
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
  const result = (await getCachedDictionaryResult(
    rawQuery
  )) as WithOptionalBreakdown;
  const relatedTerms = getRelatedTerms(
    result.canonicalDisplayTerm || rawQuery,
    8
  );

  const directDesc = [
    ...result.enToTr.slice(0, 5).map((r) => `${r.categoryTr}: ${r.targetTerm}`),
    ...result.trToEn.slice(0, 5).map((r) => `${r.categoryTr}: ${r.targetTerm}`),
  ];

  const fallbackDesc =
    directDesc.length === 0 && result.sentenceBreakdown?.length
      ? result.sentenceBreakdown
          .slice(0, 5)
          .map((b) => `${b.canonicalTerm}: ${b.topTargets.join(", ")}`)
      : [];

  const definedTermJsonLd = {
    "@context": "https://schema.org",
    "@type": "DefinedTerm",
    name: result.canonicalDisplayTerm || rawQuery,
    description: [...directDesc, ...fallbackDesc].join("; "),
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
          <DictionaryResultsClient
            result={result}
            relatedTerms={relatedTerms}
          />
        </div>
      </div>
    </>
  );
}

const SKELETON_ROWS = ["01", "02", "03", "04", "05"] as const;

function ResultsFallback() {
  return (
    <>
      <section className="hero-compact">
        <div className="container">
          <SearchBar />
        </div>
      </section>

      <div
        className="results-main"
        aria-busy="true"
        aria-label="Sözlük maddeleri yükleniyor"
      >
        <div className="container">
          <div className="skeleton-block">
            <div className="term-header-card">
              <div className="term-headline-group">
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
                    style={{ width: `${90 + (idx % 3) * 18}px` }}
                  />
                  <div
                    className="skeleton-line"
                    style={{ width: `${140 + (idx % 2) * 36}px` }}
                  />
                  <div
                    className="skeleton-line"
                    style={{ flex: 1, maxWidth: `${210 + (idx % 3) * 28}px` }}
                  />
                </div>
              ))}
            </div>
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
