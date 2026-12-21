import type { Metadata } from "next";
import { ContextAnalyzerPanel } from "@/components/ContextAnalyzerPanel";

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://tilmac.vercel.app";

export const metadata: Metadata = {
  title: "Bağlam Stüdyosu — AI & Derlem Cümle Çözümleme",
  description:
    "Türkçe ve İngilizce cümlelerdeki çok anlamlı kelimeleri, deyimleri, fiil öbeklerini ve sektörel tamlamaları bağlamına göre çözümleyin; hukuk, denizcilik, yazılım ve finans karşılıklarını nedenleriyle görün.",
  alternates: {
    canonical: `${SITE_URL}/baglam`,
  },
  openGraph: {
    title: "Bağlam Stüdyosu | Tilmaç Sözlük",
    description:
      "Cümle içindeki çok anlamlı terimleri uzmanlık alanına ve seçilen üsluba göre çözümleyen Türkçe ↔ İngilizce bağlam stüdyosu.",
    url: `${SITE_URL}/baglam`,
    type: "website",
  },
};

export default function ContextStudioPage() {
  return (
    <main className="context-shell">
      <header className="atlas-header">
        <div>
          <span className="section-label">Bağlam Stüdyosu</span>
          <h1 className="atlas-title" style={{ marginTop: "0.28rem" }}>
            Cümle içinde anlam ayrımı.
          </h1>
          <p className="atlas-subtitle">
            Türkçe veya İngilizce bir cümle girin; çok anlamlı sözcüklerin,
            deyimlerin ve sektörel tamlamaların bu bağlamda neden o karşılığı
            aldığını tek bakışta inceleyin.
          </p>
        </div>
      </header>

      <ContextAnalyzerPanel />
    </main>
  );
}
