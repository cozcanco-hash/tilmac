import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Sparkles } from "lucide-react";
import {
  CATEGORIES,
  POS_MAP,
  SEED_PAIRS,
  type PosCode,
  type SeedPair,
} from "@/data/seed-lexicon";
import { foldTurkish } from "@/lib/turkish";
import {
  PracticeStudioClient,
  type PracticeCard,
  type PracticeDeck,
} from "@/components/PracticeStudioClient";

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://tilmac.vercel.app";

export const metadata: Metadata = {
  title: "Alıştırma Stüdyosu — Aralıklı Tekrar (SRS) ve Hızlı Quiz",
  description:
    "Kişisel kelime defterinizle veya Hukuk, Bilişim, Ticaret, Denizcilik, Fiil Öbekleri ve Akademik/YDS hazır desteleriyle kart çevirme ve 4 seçenekli hızlı test.",
  alternates: {
    canonical: `${SITE_URL}/alistirma`,
  },
  openGraph: {
    title: "Alıştırma & Aralıklı Tekrar Stüdyosu | Tilmaç Sözlük",
    description:
      "Klavye kısayollu kart çevirme (SRS) ve anlık geri bildirimli çoktan seçmeli terim alıştırmaları.",
    url: `${SITE_URL}/alistirma`,
    type: "website",
  },
};

const CATEGORY_NAME_BY_SLUG = new Map(CATEGORIES.map((c) => [c.slug, c.nameTr]));

interface PresetDeckConfig {
  id: string;
  title: string;
  subtitle: string;
  categorySlug?: string;
  predicate: (pair: SeedPair) => boolean;
}

const PRESET_DECK_CONFIGS: PresetDeckConfig[] = [
  {
    id: "law",
    title: "Hukuk",
    subtitle: "Sözleşme, icra, tahliye ve dava terminolojisi",
    categorySlug: "law",
    predicate: (p) => p.cat === "law",
  },
  {
    id: "comp",
    title: "Bilişim / Yazılım",
    subtitle: "Bulut, dağıtım, ağ, veritabanı ve yazılım mühendisliği",
    categorySlug: "comp",
    predicate: (p) => p.cat === "comp",
  },
  {
    id: "trade",
    title: "Ticaret / Ekonomi",
    subtitle: "Finans, muhasebe, teminat, kur ve dış ticaret",
    categorySlug: "trade",
    predicate: (p) => p.cat === "trade",
  },
  {
    id: "maritime",
    title: "Denizcilik",
    subtitle: "Konşimento, tahliye, demuraj ve liman terimleri",
    categorySlug: "maritime",
    predicate: (p) => p.cat === "maritime",
  },
  {
    id: "idioms-phrasals",
    title: "Fiil Öbekleri & Deyimler",
    subtitle: "Günlük ve profesyonel İngilizce deyim ve phrasal verb kalıpları",
    categorySlug: "phrasal",
    predicate: (p) =>
      p.cat === "idiom" || p.cat === "phrasal" || p.enPos === 5 || p.enPos === 6,
  },
  {
    id: "academic",
    title: "Akademik / YDS",
    subtitle: "Akademik okuma, araştırma ve sınav odaklı seçkin kelimeler",
    categorySlug: "academic",
    predicate: (p) => p.cat === "academic",
  },
];

function buildPresetDecks(): PracticeDeck[] {
  return PRESET_DECK_CONFIGS.map((cfg) => {
    const matched = SEED_PAIRS.filter(cfg.predicate);

    // Prefer rich pairs (with examples & IPA) and higher popularity
    const ranked = [...matched].sort((a, b) => {
      const aRich = (a.exEn && a.exTr ? 2 : 0) + (a.enIpa ? 1 : 0);
      const bRich = (b.exEn && b.exTr ? 2 : 0) + (b.enIpa ? 1 : 0);
      if (bRich !== aRich) return bRich - aRich;
      return (b.popularity ?? 850) - (a.popularity ?? 850);
    });

    const seenEn = new Set<string>();
    const cards: PracticeCard[] = [];

    for (let i = 0; i < ranked.length; i++) {
      const pair = ranked[i];
      const fold = foldTurkish(pair.en);
      if (!fold || seenEn.has(fold)) continue;
      seenEn.add(fold);

      const posCode = (
        pair.enPos >= 1 && pair.enPos <= 8 ? pair.enPos : 1
      ) as PosCode;

      cards.push({
        id: `${cfg.id}-${fold}-${i}`,
        term: pair.en,
        lang: "en",
        ipa: pair.enIpa,
        posAbbr: POS_MAP[posCode].abbrEn,
        targetTerm: pair.tr,
        categoryTr: CATEGORY_NAME_BY_SLUG.get(pair.cat) ?? cfg.title,
        exampleEn: pair.exEn,
        exampleTr: pair.exTr,
      });

      if (cards.length >= 36) break;
    }

    return {
      id: cfg.id,
      title: cfg.title,
      subtitle: cfg.subtitle,
      categorySlug: cfg.categorySlug,
      cards,
    };
  });
}

export default function PracticeStudioPage() {
  const presetDecks = buildPresetDecks();

  return (
    <main className="studio-shell">
      <header className="studio-header">
        <div>
          <span
            className="section-label"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "0.35rem",
              marginBottom: "0.42rem",
            }}
          >
            <Sparkles size={12} strokeWidth={1.8} />
            <span>Aralıklı Tekrar & Test</span>
          </span>
          <h1 className="atlas-title">Alıştırma Stüdyosu</h1>
          <p className="atlas-subtitle">
            Kişisel kelime defteriniz veya 6 uzmanlık destesiyle kart çevirerek
            pekiştirin, 4 seçenekli hızlı testte serinizi ölçün.
          </p>
        </div>

        <Link href="/kategori" prefetch={true} className="icon-btn">
          <span>Kategori Atlası</span>
          <ArrowRight size={13} strokeWidth={1.8} />
        </Link>
      </header>

      <PracticeStudioClient presetDecks={presetDecks} />
    </main>
  );
}
