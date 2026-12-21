import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { SearchBar } from "@/components/SearchBar";
import { CATEGORIES, FEATURED_SEARCHES } from "@/data/seed-lexicon";
import { toTermSlug } from "@/lib/turkish";

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://tilmac.vercel.app";

const MORPHOLOGY_EXAMPLES = [
  { query: "tilmac", label: "tilmac → tilmaç (Eski Türkçe Köken)" },
  { query: "cagrisim", label: "cagrisim → çağrışım (Karakter Toleransı)" },
  { query: "tahliyesine", label: "tahliyesine → tahliye (Çekim Eki)" },
  { query: "kitaplarımızdan", label: "kitaplarımızdan → kitap (Kök Bulma)" },
  { query: "went", label: "went → go (Düzensiz Fiil)" },
];

export default function HomePage() {
  const websiteJsonLd = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "Tilmaç Sözlük",
    url: SITE_URL,
    potentialAction: {
      "@type": "SearchAction",
      target: `${SITE_URL}/cevir/{search_term_string}`,
      "query-input": "required name=search_term_string",
    },
  };

  return (
    <main style={{ flex: 1 }}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteJsonLd) }}
      />

      <section className="hero-section">
        <div className="container">
          <div className="hero-heading">
            <h1 className="hero-title">
              Kelimenin tek anlamını değil, bağlı olduğu tüm dünyayı görün.
            </h1>
            <p className="hero-lead">
              Dil seçmeden Türkçe veya İngilizce yazın; hukuktan bilişime,
              denizcilikten günlük deyimlere kadar tüm bağlamsal karşılıkları,
              fiil öbeklerini ve US / UK / AU telaffuzlarını tek tabloda
              inceleyin.
            </p>
          </div>

          <SearchBar autoFocus />

          <div
            style={{
              marginTop: "0.95rem",
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              gap: "0.45rem",
              fontSize: "0.8rem",
            }}
          >
            <span style={{ color: "var(--text-muted)" }}>
              Akıllı çözümleme örnekleri:
            </span>
            {MORPHOLOGY_EXAMPLES.map((ex) => (
              <Link
                key={ex.query}
                href={`/cevir/${toTermSlug(ex.query)}`}
                prefetch={true}
                className="cat-badge"
              >
                {ex.label}
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section className="container" style={{ paddingBottom: "1rem" }}>
        <div
          style={{
            display: "flex",
            alignItems: "baseline",
            justifyContent: "space-between",
            gap: "1rem",
          }}
        >
          <span className="section-label">
            Çok Anlamlı Örnek Aramalar (TR ↔ EN)
          </span>
          <span style={{ fontSize: "0.78rem", color: "var(--text-muted)" }}>
            {CATEGORIES.length} uzmanlık kategorisi
          </span>
        </div>

        <div className="showcase-grid">
          {FEATURED_SEARCHES.map((item) => (
            <Link
              key={item.label}
              href={`/cevir/${toTermSlug(item.label)}`}
              prefetch={true}
              className="showcase-card"
            >
              <span className="showcase-word">
                <span>{item.label}</span>
                <ArrowUpRight size={16} color="var(--text-muted)" />
              </span>
              <span className="showcase-hint">{item.hint}</span>
            </Link>
          ))}
        </div>

        <div className="feature-strip">
          <article className="feature-item">
            <h2>18 Sektörel Kategori Matrisi</h2>
            <p>
              Tek bir çeviri satırı yerine; hukuk, dış ticaret, gümrük, yazılım,
              denizcilik, havacılık ve tıp terminolojisindeki tam karşılıkları
              kullanım sıklığına göre sıralar.
            </p>
          </article>

          <article className="feature-item">
            <h2>Türkçe Karakter & Ek Duyarlı Motor</h2>
            <p>
              İngilizce klavyeyle yazılan sorguları otomatik eşleştirir; çekim
              eki almış Türkçe kelimeleri ve İngilizce düzensiz fiilleri sözlük
              köküne çözümler.
            </p>
          </article>

          <article className="feature-item">
            <h2>Deyimler, Fiil Öbekleri & Sesli Aksan</h2>
            <p>
              Aranan kelimenin içinde geçtiği tüm bileşik terimleri ve phrasal
              verb yapılarını ayrı tabloda sunar; Amerikan, İngiliz ve
              Avustralya telaffuzlarını anında seslendirir.
            </p>
          </article>
        </div>
      </section>
    </main>
  );
}
