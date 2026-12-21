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
    siteName: "Tilmaç Sözlük",
    title: "Tilmaç — Türkçe ↔ İngilizce Çok Bağlamlı Sözlük",
    description:
      "Tek kutudan çift yönlü Türkçe-İngilizce sektörel terim, deyim, fiil öbeği ve US/UK/AU sesli telaffuz sözlüğü.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="tr"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable}`}
    >
      <body>
        <SiteHeader />
        {children}
        <footer className="site-footer">
          <div className="container footer-inner">
            <span>
              <strong>Tilmaç</strong> (Eski Türkçe <em>tılmaç</em>: çevirmen,
              diller arası aktarıcı) · Çok Bağlamlı Türkçe ↔ İngilizce Sözlük
            </span>
            <span>
              18 Uzmanlık Kategorisi · Türkçe Ek & Karakter Çözümleyici · US /
              UK / AU Telaffuz
            </span>
          </div>
        </footer>
      </body>
    </html>
  );
}
