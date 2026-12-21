import type { MetadataRoute } from "next";
import { CATEGORIES } from "@/data/seed-lexicon";
import { getAllIndexedHeadwords } from "@/lib/dictionary";
import { toTermSlug } from "@/lib/turkish";

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://tilmac.vercel.app";

export default function sitemap(): MetadataRoute.Sitemap {
  const headwords = getAllIndexedHeadwords();
  const seenUrls = new Set<string>();
  const headwordEntries: MetadataRoute.Sitemap = [];

  for (const item of headwords) {
    const slug = toTermSlug(item.term);
    if (!slug) continue;
    const url = `${SITE_URL}/cevir/${slug}`;
    if (seenUrls.has(url)) continue;
    seenUrls.add(url);
    headwordEntries.push({
      url,
      changeFrequency: "weekly",
      priority: 0.8,
    });
  }

  return [
    {
      url: SITE_URL,
      changeFrequency: "daily",
      priority: 1,
    },
    {
      url: `${SITE_URL}/kategori`,
      changeFrequency: "weekly",
      priority: 0.9,
    },
    {
      url: `${SITE_URL}/baglam`,
      changeFrequency: "weekly",
      priority: 0.9,
    },
    {
      url: `${SITE_URL}/alistirma`,
      changeFrequency: "weekly",
      priority: 0.85,
    },
    ...CATEGORIES.map((cat) => ({
      url: `${SITE_URL}/kategori/${cat.slug}`,
      changeFrequency: "weekly" as const,
      priority: 0.85,
    })),
    ...headwordEntries,
  ];
}
