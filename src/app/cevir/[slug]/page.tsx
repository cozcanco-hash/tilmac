import { cache, Suspense } from "react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { connection } from "next/server";
import Link from "next/link";
import { ArrowLeftRight, ChevronDown } from "lucide-react";
import { SearchBar } from "@/components/SearchBar";
import { CopyTranslation } from "@/components/CopyTranslation";
import { getCachedDictionaryResult, getCachedTopHeadwords } from "@/lib/dictionary-cached";
import type { WordExpression } from "@/lib/word-expressions";
import { fromTermSlug, isCircumflexVariant, termPath, validTerm } from "@/lib/turkish";
import { clientAddress, retryAfter } from "@/lib/request-limits";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://tilmac.vercel.app";

type TermProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ lang?: string | string[] }>;
};

const loadTerm = cache(async (slug: string, language?: "en" | "tr") => {
  // React shares this call between the metadata and the page for one request.
  // Never put the visitor's address or a denial inside the shared term cache.
  await connection();
  const seconds = retryAfter("page", clientAddress(await headers()));
  if (seconds) return { message: "Çok sık arama yapıldı. Birkaç saniye sonra tekrar deneyin." };
  const query = fromTermSlug(slug);
  if (!validTerm(query)) return { message: "Geçerli bir kelime veya ifade girin." };
  const result = await getCachedDictionaryResult(query, language);
  const term = result.canonicalDisplayTerm || query;
  const rows = result.primaryLang === "tr" ? result.trToEn : result.enToTr;
  const translations = [...new Set(rows.map(row => row.targetTerm))];
  const other = result.alternatives?.find(item => item.term === term && item.lang !== result.primaryLang);
  const variant = result.primaryLang === "tr" ? result.alternatives?.find(item =>
    item.lang === "tr" && isCircumflexVariant(term, item.term)) : undefined;
  return {
    query, term, language, translations, other, variant,
    source: result.primaryLang,
    suggestion: result.suggestions[0],
    expressions: result.expressions,
  };
});

async function readTerm({ params, searchParams }: TermProps) {
  const [{ slug }, { lang }] = await Promise.all([params, searchParams]);
  return loadTerm(slug, lang === "en" || lang === "tr" ? lang : undefined);
}

export async function generateStaticParams() {
  const top = await getCachedTopHeadwords(36);
  return top.map(item => ({ slug: item.term }));
}

export async function generateMetadata(props: TermProps): Promise<Metadata> {
  const data = await readTerm(props);
  if ("message" in data) return { robots: { index: false, follow: false } };
  const { term, translations, source, other } = data;
  if (!translations.length) {
    return { title: "Çeviri bulunamadı", robots: { index: false, follow: true } };
  }
  const title = `${term} — ${source === "en" ? "Türkçe" : "İngilizce"} çevirisi`;
  const description = `${term} — ${translations.slice(0, 4).join(", ")}`;
  const alternate = other && (await getCachedDictionaryResult(term)).primaryLang !== source;
  const canonical = SITE_URL + termPath(term, alternate ? source : undefined);
  return {
    title,
    description,
    alternates: { canonical },
    openGraph: { title, description, url: canonical, type: "article" },
  };
}

const VISIBLE_EXPRESSIONS = 8;

function ExpressionList({ items, source }: { items: WordExpression[]; source: "tr" | "en" }) {
  const target = source === "en" ? "tr" : "en";
  return (
    <ul className="expressions">
      {items.map(({ term, translations }) => (
        <li key={term}>
          <Link href={termPath(term, source)} prefetch={false}>
            <span lang={source}>{term}</span>
            <span lang={target}>{translations.join(", ")}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

async function TermResults(props: TermProps) {
  const data = await readTerm(props);
  if ("message" in data) {
    return (
      <SearchBar>
        <section className="empty-result" role="status"><p>{data.message}</p></section>
      </SearchBar>
    );
  }
  const { query, term, language, translations, source, other, variant, suggestion, expressions } = data;
  const [first, ...rest] = translations;
  const target = source === "en" ? "tr" : "en";
  const key = `${query}:${language ?? ""}`;

  if (!first) {
    return (
      <SearchBar key={key} initialQuery={query} language={language}>
        <section className="empty-result">
          <h1>Çeviri bulunamadı.</h1>
          {suggestion && (
            <p>
              Bunu mu demek istediniz?{" "}
              <Link prefetch={false} href={termPath(suggestion)}>{suggestion}</Link>
            </p>
          )}
        </section>
      </SearchBar>
    );
  }

  const direction = source === "en" ? "İngilizce → Türkçe" : "Türkçe → İngilizce";
  const switchLabel = source === "en" ? "Türkçeden İngilizceye çevir" : "İngilizceden Türkçeye çevir";
  const definedTerm = {
    "@context": "https://schema.org",
    "@type": "DefinedTerm",
    name: term,
    description: translations.slice(0, 5).join(", "),
    inDefinedTermSet: `${SITE_URL}/`,
  };

  return (
    <SearchBar key={key} initialQuery={query} language={language}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(definedTerm).replace(/</g, "\\u003c") }}
      />
      <section className="result" aria-label="Çeviri">
        <div className="result-heading">
          <h1 lang={source}>{term}</h1>
          {other ? (
            <Link
              href={termPath(other.term, other.lang)}
              prefetch={false}
              title={switchLabel}
              aria-label={switchLabel}
              className="other-lang"
            >
              {direction}
              <ArrowLeftRight size={14} aria-hidden="true" />
            </Link>
          ) : <span>{direction}</span>}
        </div>
        <div className="translation">
          <p lang={target}>{first}</p>
          <CopyTranslation text={first} />
        </div>
        {rest.length > 0 && <p className="alternates" lang={target}>{rest.slice(0, 3).join(", ")}</p>}
        {rest.length > 3 && (
          <details>
            <summary>Diğer karşılıklar <ChevronDown size={15} aria-hidden="true" /></summary>
            <ul lang={target}>
              {rest.slice(3).map(text => <li key={text}>{text}</li>)}
            </ul>
          </details>
        )}
        {variant && (
          <Link className="spelling-variant" href={termPath(variant.term, "tr")} prefetch={false}>
            <span>{variant.term}</span> → <span lang="en">{variant.target}</span>
          </Link>
        )}
        {source && expressions.length > 0 && (
          <section className="word-expressions" aria-label="Deyimler ve kalıplar">
            <h2>Deyimler ve kalıplar</h2>
            <ExpressionList items={expressions.slice(0, VISIBLE_EXPRESSIONS)} source={source} />
            {expressions.length > VISIBLE_EXPRESSIONS && (
              <details>
                <summary>Diğer ifadeler <ChevronDown size={15} aria-hidden="true" /></summary>
                <ExpressionList items={expressions.slice(VISIBLE_EXPRESSIONS)} source={source} />
              </details>
            )}
          </section>
        )}
      </section>
    </SearchBar>
  );
}

export default function TermTranslationPage(props: TermProps) {
  return (
    <main className="translation-page">
      <Suspense fallback={<div className="loading" role="status">Çevriliyor…</div>}>
        <TermResults {...props} />
      </Suspense>
    </main>
  );
}
