import { sitemapPages } from "@/lib/sqlite-lexicon";

const site = process.env.NEXT_PUBLIC_SITE_URL ?? "https://tilmac.vercel.app";

export async function GET() {
  const parts = [{ id: "pages" }, ...sitemapPages()];
  const links = parts.map(({ id }) =>
    `<sitemap><loc>${site}/dizin/sitemap/${id}.xml</loc></sitemap>`
  );
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${links.join("")}</sitemapindex>`,
    { headers: { "Content-Type": "application/xml; charset=utf-8" } }
  );
}
