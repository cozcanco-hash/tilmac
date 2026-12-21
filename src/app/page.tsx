import Link from "next/link";
import { SearchBar } from "@/components/SearchBar";
import { toTermSlug } from "@/lib/turkish";

const POLYSEMOUS_WORDS = [
  "tilmaç",
  "tahliye",
  "clearance",
  "kur",
  "run",
  "settlement",
  "default",
  "açık",
] as const;

const SMART_ANALYSIS_LINKS = [
  { query: "kitaplarımızdan", label: "kitaplarımızdan" },
  { query: "gidiyor", label: "gidiyor" },
  { query: "took off", label: "took off" },
] as const;

const SAMPLE_SENTENCE =
  "The court granted a stay of execution pending customs clearance";

export default function HomePage() {
  return (
    <main className="home-workspace">
      <div className="home-center">
        <header className="home-header">
          <h1 className="home-title">
            Çok bağlamlı Türkçe ↔ İngilizce sözlük.
          </h1>
          <p className="home-subtitle">
            Kelime, çekimli ifade, deyim veya tam cümle yazın; uzmanlık
            alanlarına göre tüm karşılıkları inceleyin.
          </p>
        </header>

        <SearchBar autoFocus />

        <nav
          className="home-discovery"
          aria-label="Hızlı keşif ve cümle çözümleme örnekleri"
        >
          <div className="discovery-row">
            <span className="discovery-label">Çok anlamlı</span>
            <div className="discovery-tags">
              {POLYSEMOUS_WORDS.map((word) => (
                <Link
                  key={word}
                  id={`quick-word-${toTermSlug(word)}`}
                  href={`/cevir/${toTermSlug(word)}`}
                  prefetch={true}
                  className="mini-tag"
                >
                  {word}
                </Link>
              ))}
            </div>
          </div>

          <div className="discovery-row">
            <span className="discovery-label">Çözümleme</span>
            <div className="discovery-tags">
              {SMART_ANALYSIS_LINKS.map((item) => (
                <Link
                  key={item.query}
                  id={`quick-analysis-${toTermSlug(item.query)}`}
                  href={`/cevir/${toTermSlug(item.query)}`}
                  prefetch={true}
                  className="mini-tag"
                >
                  <span>{item.label}</span>
                  <span className="mini-tag-cue" aria-hidden="true">
                    ↗
                  </span>
                </Link>
              ))}

              <Link
                id="quick-sentence-sample"
                href={`/cevir/${toTermSlug(SAMPLE_SENTENCE)}`}
                prefetch={true}
                className="mini-tag mini-tag-sentence"
              >
                <span>&ldquo;{SAMPLE_SENTENCE}&rdquo;</span>
                <span className="mini-tag-cue" aria-hidden="true">
                  ↵
                </span>
              </Link>
            </div>
          </div>
        </nav>
      </div>
    </main>
  );
}
