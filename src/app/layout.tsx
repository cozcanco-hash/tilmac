import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { SiteHeader } from "@/components/SiteHeader";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin", "latin-ext"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin", "latin-ext"],
});

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://tilmac.vercel.app";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "Tilmaç — Türkçe ↔ İngilizce Çok Bağlamlı Sözlük",
    template: "%s | Tilmaç Sözlük",
  },
  description:
    "Eski Türkçe 'tılmaç' (diller arası köprü kuran çevirmen) geleneğinden ilhamla; hukuk, bilişim, ticaret, denizcilik, tıp terimleri, deyimler ve US/UK/AU sesli telaffuz sözlüğü.",
  openGraph: {
    type: "website",
    locale: "tr_TR",
    url: SITE_URL,
    siteName: "Tilmaç Sözlük",
    title: "Tilmaç — Türkçe ↔ İngilizce Çok Bağlamlı Sözlük",
    description:
      "Tek kutudan çift yönlü Türkçe-İngilizce sektörel terim, deyim, fiil öbeği, cümle çözümleme ve US/UK/AU sesli telaffuz sözlüğü.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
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
    <html
      lang="tr"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable}`}
    >
      <body>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteJsonLd) }}
        />
        <SiteHeader />
        {children}
        <footer className="site-footer">
          <div className="container footer-inner">
            <span className="footer-brand">
              <strong>Tilmaç</strong>
              <span className="footer-sep" aria-hidden="true">
                ·
              </span>
              <span>
                Eski Türkçe <em>tılmaç</em>
              </span>
              <span className="footer-sep" aria-hidden="true">
                ·
              </span>
              <a href="/kaynaklar" style={{ textDecoration: "underline", textUnderlineOffset: "3px" }}>
                Kaynaklar ve lisanslar
              </a>
            </span>

            <span className="footer-shortcuts" aria-label="Klavye kısayolları">
              <span>
                <kbd className="footer-kbd">⌘K</kbd> Arama
              </span>
              <span className="footer-sep" aria-hidden="true">
                ·
              </span>
              <span>
                <kbd className="footer-kbd">↑↓</kbd> Seçim
              </span>
              <span className="footer-sep" aria-hidden="true">
                ·
              </span>
              <span>
                <kbd className="footer-kbd">↵</kbd> Git
              </span>
            </span>
          </div>
        </footer>
      </body>
    </html>
  );
}
