import { NextRequest, NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { checkRateLimit } from "@/lib/redis";
import {
  getPosAbbrByCode,
  isSqliteLexiconAvailable,
  sqliteGetCategoryEntries,
} from "@/lib/sqlite-lexicon";
import { getCategoryDetails } from "@/lib/word-of-day";
import { foldTurkish } from "@/lib/turkish";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const startedAt = performance.now();
  const { slug } = await context.params;
  const cleanSlug = slug.trim().toLowerCase();

  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "anon";
  const rl = await checkRateLimit(`cat:${ip}`);
  if (!rl.allowed) {
    metric("category.queries", 1, { outcome: "rate_limited", slug: cleanSlug });
    return NextResponse.json(
      { error: "Çok fazla istek gönderildi. Lütfen biraz bekleyin." },
      { status: 429 }
    );
  }

  const sp = request.nextUrl.searchParams;
  const q = sp.get("q")?.trim() ?? "";
  const letter = sp.get("letter")?.trim() ?? "";
  const sortParam = sp.get("sort");
  const sort: "popularity" | "en" | "tr" =
    sortParam === "en" || sortParam === "tr" ? sortParam : "popularity";
  const limit = Math.min(200, Math.max(10, parseInt(sp.get("limit") ?? "", 10) || 100));
  const offset = Math.min(1_000_000, Math.max(0, parseInt(sp.get("offset") ?? "", 10) || 0));

  if (isSqliteLexiconAvailable()) {
    const sq = sqliteGetCategoryEntries(cleanSlug, {
      query: q || undefined,
      letter: letter || undefined,
      sort,
      limit,
      offset,
    });
    if (!sq) {
      metric("category.queries", 1, { outcome: "not_found", slug: cleanSlug });
      return NextResponse.json({ error: "Kategori bulunamadı" }, { status: 404 });
    }

    metric("category.queries", 1, { outcome: "success", slug: cleanSlug });
    metric("category.duration_ms", performance.now() - startedAt, {
      slug: cleanSlug,
    });

    return NextResponse.json(
      {
        category: sq.category,
        totalMatched: sq.totalMatched,
        limit,
        offset,
        entries: sq.entries.map((p) => ({
          id: `sq-cat-${p.id}`,
          en: p.en,
          enPosAbbr: getPosAbbrByCode(p.enPos, "en"),
          enIpa: p.enIpa ?? undefined,
          tr: p.tr,
          trPosAbbr: getPosAbbrByCode(p.trPos, "tr"),
          popularity: p.popularity,
          exampleEn: p.exEn ?? undefined,
          exampleTr: p.exTr ?? undefined,
        })),
      },
      {
        headers: {
          "Cache-Control":
            "public, max-age=120, s-maxage=3600, stale-while-revalidate=86400",
        },
      }
    );
  }

  const fallback = getCategoryDetails(cleanSlug);
  if (!fallback) {
    return NextResponse.json({ error: "Kategori bulunamadı" }, { status: 404 });
  }
  const qFold = foldTurkish(q);
  const filtered = fallback.entries.filter((e) => {
    if (qFold && !foldTurkish(e.en).includes(qFold) && !foldTurkish(e.tr).includes(qFold)) {
      return false;
    }
    if (letter && !foldTurkish(e.en).startsWith(foldTurkish(letter).slice(0, 1))) {
      return false;
    }
    return true;
  });

  if (sort === "en" || sort === "tr") filtered.sort((a, b) => a[sort].localeCompare(b[sort], sort));
  metric("category.queries", 1, { outcome: "success", slug: cleanSlug });
  return NextResponse.json({
    category: fallback.category,
    totalMatched: filtered.length,
    limit,
    offset,
    entries: filtered.slice(offset, offset + limit),
  });
}
