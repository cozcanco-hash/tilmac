import Link from "next/link";
import { cacheLife, cacheTag } from "next/cache";
import { SearchBar } from "@/components/SearchBar";
import { toTermSlug } from "@/lib/turkish";
import { getDailyPick } from "@/lib/word-of-day";
import { getSqliteLexiconStats } from "@/lib/sqlite-lexicon";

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

const STUDIO_PATHWAYS = [
  { href: "/kategori", label: "18 Uzmanlık Kategorisi" },
  { href: "/baglam", label: "Bağlam Stüdyosu" },
  { href: "/alistirma", label: "Alıştırma & SRS" },
] as const;

async function getCachedDailyPick() {
  "use cache";
  cacheLife("hours");
  cacheTag("daily-pick");
  return getDailyPick();
}

async function getCachedCorpusStats() {
  "use cache";
  cacheLife("days");
  cacheTag("dictionary");
  return getSqliteLexiconStats();
}

function stripParenthetical(term: string): string {
  return term.replace(/\s*\([^)]*\)\s*/g, "").trim() || term.trim();
}

export default async function HomePage() {
  const [daily, stats] = await Promise.all([
    getCachedDailyPick(),
    getCachedCorpusStats(),
  ]);

  const scaleLabel = stats
    ? `${stats.directionalSenses.toLocaleString("tr-TR")} yönlü anlam, ${stats.headwordsCount.toLocaleString("tr-TR")} madde başı ve 18 uzmanlık alanında arama yapın.`
    : "Kelime, çekimli ifade, deyim veya tam cümle yazın; uzmanlık alanlarına göre tüm karşılıkları inceleyin.";

  return (
    <main className="home-workspace">
      <div className="home-center">
        <header className="home-header">
          <h1 className="home-title">
            Çok bağlamlı Türkçe ↔ İngilizce sözlük.
          </h1>
          <p className="home-subtitle">{scaleLabel}</p>
        </header>

        <SearchBar autoFocus />

        <aside
          className="daily-whisper"
          aria-label="Günün kelimesi ve günün deyimi"
        >
          <span className="daily-whisper-item">
            <span className="daily-whisper-label">Günün kelimesi</span>
            <Link
              href={`/cevir/${toTermSlug(stripParenthetical(daily.word.term))}`}
              prefetch={true}
              className="daily-whisper-link"
            >
              {daily.word.term}
            </Link>
            <span className="daily-whisper-target">
              {stripParenthetical(daily.word.targetTerm)}
            </span>
          </span>

          <span className="daily-whisper-sep" aria-hidden="true">
            ·
          </span>

          <span className="daily-whisper-item">
            <span className="daily-whisper-label">Günün deyimi</span>
            <Link
              href={`/cevir/${toTermSlug(stripParenthetical(daily.idiom.term))}`}
              prefetch={true}
              className="daily-whisper-link"
            >
              {daily.idiom.term}
            </Link>
            <span className="daily-whisper-target">
              {stripParenthetical(daily.idiom.targetTerm)}
            </span>
          </span>
        </aside>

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

          <div className="home-pathways" aria-label="Stüdyo ve atlas geçişleri">
            {STUDIO_PATHWAYS.map((pathway) => (
              <Link
                key={pathway.href}
                href={pathway.href}
                prefetch={true}
                className="home-pathway-link"
              >
                <span>{pathway.label}</span>
                <span className="home-pathway-cue" aria-hidden="true">
                  →
                </span>
              </Link>
            ))}
          </div>
        </nav>
      </div>
    </main>
  );
}
