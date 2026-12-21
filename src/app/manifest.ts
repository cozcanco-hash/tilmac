import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Tilmaç — Çok Bağlamlı Türkçe ↔ İngilizce Sözlük",
    short_name: "Tilmaç",
    description:
      "Hukuk, bilişim, ticaret, denizcilik, tıp ve 18 uzmanlık alanında Türkçe ↔ İngilizce terim, deyim, cümle çözümleme ve alıştırma sözlüğü.",
    start_url: "/",
    display: "standalone",
    orientation: "portrait-primary",
    lang: "tr",
    dir: "ltr",
    theme_color: "#0C0D0F",
    background_color: "#FAF9F7",
    categories: ["education", "reference", "books"],
    icons: [
      {
        src: "/favicon.ico",
        sizes: "any",
        type: "image/x-icon",
      },
    ],
    shortcuts: [
      {
        name: "Kategoriler",
        short_name: "Kategoriler",
        description: "18 uzmanlık kategorisi atlası",
        url: "/kategori",
      },
      {
        name: "Alıştırma Stüdyosu",
        short_name: "Alıştırma",
        description: "Kart çevirme (SRS) ve hızlı quiz",
        url: "/alistirma",
      },
      {
        name: "Bağlam Stüdyosu",
        short_name: "Bağlam",
        description: "Cümle ve bağlam içi çeviri çözümleme",
        url: "/baglam",
      },
    ],
  };
}
