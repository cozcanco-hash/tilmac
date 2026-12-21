import type { MetadataRoute } from "next";
import { getAllIndexedHeadwords } from "@/lib/dictionary";
import { toTermSlug } from "@/lib/turkish";

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://hepsi-bir-arada.vercel.app";

export default function sitemap(): MetadataRoute.Sitemap {
  const headwords = getAllIndexedHeadwords();

  return [
    {
      url: SITE_URL,
      changeFrequency: "daily",
      priority: 1,
    },
    ...headwords.map((item) => ({
      url: `${SITE_URL}/cevir/${toTermSlug(item.term)}`,
      changeFrequency: "weekly" as const,
      priority: 0.8,
    })),
  ];
}
