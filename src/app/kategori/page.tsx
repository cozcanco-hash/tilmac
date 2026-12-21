import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Layers } from "lucide-react";
import { getCategoryCatalog } from "@/lib/word-of-day";
import { toTermSlug } from "@/lib/turkish";

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://tilmac.vercel.app";

export const metadata: Metadata = {
  title: "Uzmanlık Kategorileri — 18 Alanda Türkçe ↔ İngilizce Terimler",
  description:
    "Hukuk, bilişim, ticaret, denizcilik, tıp, havacılık, lojistik, mühendislik, deyim ve fiil öbekleri dahil 18 uzmanlık kategorisinde Türkçe - İngilizce terim atlası.",
  alternates: {
    canonical: `${SITE_URL}/kategori`,
  },
  openGraph: {
    title: "Uzmanlık Kategorileri Atlası | Tilmaç Sözlük",
    description:
      "18 uzmanlık alanında derlenmiş Türkçe ↔ İngilizce terimler, deyimler ve örnek kullanımlar.",
    url: `${SITE_URL}/kategori`,
    type: "website",
  },
};

export default function CategoryAtlasPage() {
  const categories = getCategoryCatalog();
  const totalEntries = categories.reduce((sum, cat) => sum + cat.count, 0);

  const collectionJsonLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: "Tilmaç Uzmanlık Kategorileri Atlası",
    description:
      "18 uzmanlık alanında Türkçe ve İngilizce çok bağlamlı terim koleksiyonu.",
    url: `${SITE_URL}/kategori`,
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: categories.length,
      itemListElement: categories.map((cat, index) => ({
        "@type": "ListItem",
        position: index + 1,
        name: `${cat.nameTr} (${cat.nameEn})`,
        url: `${SITE_URL}/kategori/${cat.slug}`,
      })),
    },
  };

  return (
    <main className="atlas-shell">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(collectionJsonLd) }}
      />

      <header className="atlas-header">
        <div>
          <span
            className="section-label"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "0.35rem",
              marginBottom: "0.45rem",
            }}
          >
            <Layers size={12} strokeWidth={1.8} />
            <span>Kategori Atlası</span>
          </span>
          <h1 className="atlas-title">18 Uzmanlık Kategorisi</h1>
          <p className="atlas-subtitle">
            Her alan kendi terminolojisi, bağlamsal karşılıkları ve sesli
            telaffuzuyla dizinlenmiştir. Toplam{" "}
            <strong
              className="tabular-nums"
              style={{ color: "var(--text-primary)", fontWeight: 600 }}
            >
              {totalEntries.toLocaleString("tr-TR")}
            </strong>{" "}
            terim eşleşmesi.
          </p>
        </div>

        <Link href="/alistirma" prefetch={true} className="icon-btn">
          <span>Alıştırma Stüdyosu</span>
          <ArrowRight size={13} strokeWidth={1.8} />
        </Link>
      </header>

      <section
        className="atlas-grid"
        aria-label="18 Uzmanlık Kategorisi Dizini"
      >
        {categories.map((cat, idx) => (
          <article key={cat.slug} className="atlas-row">
            <div className="atlas-row-top">
              <Link
                href={`/kategori/${cat.slug}`}
                prefetch={true}
                style={{ minWidth: 0, flex: 1 }}
              >
                <span className="atlas-row-title">
                  <span
                    className="mono-meta"
                    style={{ marginRight: "0.45rem", fontSize: "0.7rem" }}
                  >
                    {String(idx + 1).padStart(2, "0")}
                  </span>
                  {cat.nameTr}
                </span>
                <span className="atlas-row-en">{cat.nameEn}</span>
              </Link>

              <Link
                href={`/kategori/${cat.slug}`}
                prefetch={true}
                className="atlas-row-count tabular-nums"
                aria-label={`${cat.nameTr} kategorisinde ${cat.count} madde`}
              >
                {cat.count} madde
              </Link>
            </div>

            {cat.sampleTerms.length > 0 ? (
              <div
                className="atlas-row-samples"
                aria-label={`${cat.nameTr} örnek terimleri`}
              >
                {cat.sampleTerms.map((term) => (
                  <Link
                    key={`${cat.slug}-${term}`}
                    href={`/cevir/${toTermSlug(term)}`}
                    prefetch={true}
                    className="mini-tag"
                  >
                    {term}
                  </Link>
                ))}
              </div>
            ) : null}

            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                paddingTop: "0.45rem",
                borderTop: "1px solid var(--border-subtle)",
              }}
            >
              <Link
                href={`/kategori/${cat.slug}`}
                prefetch={true}
                className="mono-meta"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.3rem",
                  color: "var(--text-secondary)",
                }}
              >
                <span>Kategoriyi aç</span>
                <ArrowRight size={11} strokeWidth={1.8} />
              </Link>
            </div>
          </article>
        ))}
      </section>
    </main>
  );
}
