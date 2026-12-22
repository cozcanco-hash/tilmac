import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Tilmaç — Türkçe ↔ İngilizce Çeviri",
    short_name: "Tilmaç",
    description: "Türkçe ve İngilizce kelimeleri ve ifadeleri iki yönde çevirin.",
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
  };
}
