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
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://hepsi-bir-arada.vercel.app";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "Hepsi Bir Arada — Türkçe ↔ İngilizce Çok Bağlamlı Sözlük",
    template: "%s | Hepsi Bir Arada Sözlük",
  },
  description:
    "Hukuk, bilişim, ticaret, denizcilik, tıp, mühendislik terimleri, deyimler ve fiil öbekleriyle kategorize edilmiş çift yönlü Türkçe-İngilizce sözlük ve telaffuz rehberi.",
  openGraph: {
    type: "website",
    locale: "tr_TR",
    siteName: "Hepsi Bir Arada Sözlük",
    title: "Hepsi Bir Arada — Türkçe ↔ İngilizce Çok Bağlamlı Sözlük",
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
              <strong>Hepsi Bir Arada</strong> · Çok Bağlamlı Türkçe ↔ İngilizce
              Terim ve Deyim Sözlüğü
            </span>
            <span>
              Açık Lisanslı Sözlük Derlemi · Türkçe Ek & Karakter Çözümleyici ·
              US / UK / AU Telaffuz
            </span>
          </div>
        </footer>
      </body>
    </html>
  );
}
