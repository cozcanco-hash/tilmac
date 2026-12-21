import type { MetadataRoute } from "next";
import { CATEGORIES } from "@/data/seed-lexicon";
import { sitemapPages, sitemapTerms } from "@/lib/sqlite-lexicon";
import { toTermSlug } from "@/lib/turkish";

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://tilmac.vercel.app";

export async function generateSitemaps() {
  return [{ id: "pages" }, ...sitemapPages()];
}

export default async function sitemap({ id }: { id: Promise<string> }): Promise<MetadataRoute.Sitemap> {
  const key = await id;
  if (key !== "pages") {
    return sitemapTerms(Number(key)).map(term => ({ url: `${SITE_URL}/cevir/${toTermSlug(term)}` }));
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
      url: `${SITE_URL}/kaynaklar`,
      changeFrequency: "monthly",
      priority: 0.4,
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
  ];
}
