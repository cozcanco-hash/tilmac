import type { MetadataRoute } from "next";
import { bulkCrawlers } from "@/lib/crawlers";

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL ?? "https://tilmac.vercel.app";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: bulkCrawlers, disallow: "/" },
      { userAgent: "*", allow: ["/", "/cevir/"], disallow: "/api/" },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
