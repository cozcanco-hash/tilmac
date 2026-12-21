import { cache, Suspense } from "react";
import type { Metadata } from "next";
import { SearchBar } from "@/components/SearchBar";
import { DictionaryResultsClient } from "@/components/DictionaryResultsClient";
import {
  getCachedDictionaryResult,
  getCachedTopHeadwords,
} from "@/lib/dictionary-cached";
import { fromTermSlug, toTermSlug } from "@/lib/turkish";
import type { RelatedTermItem } from "@/lib/word-of-day";

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://tilmac.vercel.app";

type TermProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ lang?: string | string[] }>;
};

const loadTerm = cache(async (slug: string, language?: "en" | "tr") => {
  const term = fromTermSlug(slug);
  const result = await getCachedDictionaryResult(term, language);
  return { term, result };
});

async function readTerm({ params, searchParams }: TermProps) {
  const [{ slug }, { lang }] = await Promise.all([params, searchParams]);
  return loadTerm(slug, lang === "en" || lang === "tr" ? lang : undefined);
}

export async function generateStaticParams() {
  const top = await getCachedTopHeadwords(36);
  return top.map((item) => ({
    slug: item.term,
  }));
}

export async function generateMetadata(props: TermProps): Promise<Metadata> {
  const { term: rawTerm, result } = await readTerm(props);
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

  const direct = topTargets.length > 0;
  const sameTitle = result.alternatives?.some(item => item.term === display);
  const alternateLanguage = sameTitle &&
    (await getCachedDictionaryResult(display)).primaryLang !== result.primaryLang;
  const canonical = `${SITE_URL}/cevir/${toTermSlug(display)}` +
    (alternateLanguage ? `?lang=${result.primaryLang}` : "");
  return {
    robots: direct ? undefined : { index: false, follow: true },
    title: `${display} — Türkçe İngilizce Çeviri & Terim Karşılıkları`,
    description,
    alternates: direct ? { canonical } : undefined,
    openGraph: {
      title: `${display} | Tilmaç Sözlük`,
      description,
      url: direct ? canonical : undefined,
      type: "article",
    },
  };
}

async function TermResultsShell(props: TermProps) {
  const { term: rawQuery, result } = await readTerm(props);
  const relatedTerms: RelatedTermItem[] = [];
  const seen = new Set<string>();
  for (const row of [...result.compoundsEnToTr, ...result.compoundsTrToEn]) {
    if (seen.has(row.sourceTerm)) continue;
    seen.add(row.sourceTerm);
    relatedTerms.push({
      term: row.sourceTerm,
      lang: row.sourceLang,
      previewTarget: row.targetTerm,
      categoryTr: row.categoryTr,
    });
    if (relatedTerms.length === 4) break;
  }

  const directDesc = [
    ...result.enToTr.slice(0, 5).map((r) => `${r.categoryTr}: ${r.targetTerm}`),
    ...result.trToEn.slice(0, 5).map((r) => `${r.categoryTr}: ${r.targetTerm}`),
  ];

  const definedTermJsonLd = {
    "@context": "https://schema.org",
    "@type": "DefinedTerm",
    name: result.canonicalDisplayTerm || rawQuery,
    description: directDesc.join(", "),
    inDefinedTermSet: `${SITE_URL}/`,
  };

  return (
    <>
      {directDesc.length > 0 && <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(definedTermJsonLd).replace(/</g, "\\u003c") }}
      />}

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

export default function TermTranslationPage(props: TermProps) {
  return (
    <main style={{ flex: 1, display: "flex", flexDirection: "column" }}>
      <Suspense fallback={<ResultsFallback />}>
        <TermResultsShell {...props} />
      </Suspense>
    </main>
  );
}
