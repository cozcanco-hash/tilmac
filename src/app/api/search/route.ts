import { NextRequest, NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { searchDictionary } from "@/lib/dictionary";
import { checkRateLimit } from "@/lib/redis";

export async function GET(request: NextRequest) {
  const startedAt = performance.now();
  const q = request.nextUrl.searchParams.get("q")?.trim() ?? "";

  if (!q) {
    return NextResponse.json(
      { error: "Arama terimi gerekli (?q=...)" },
      { status: 400 }
    );
  }

  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "anon";
  const rl = await checkRateLimit(`search:${ip}`);
  if (!rl.allowed) {
    metric("dictionary.searches", 1, { outcome: "rate_limited" });
    return NextResponse.json(
      { error: "İstek sınırına ulaşıldı. Lütfen biraz bekleyin." },
      { status: 429 }
    );
  }

  try {
    const lang = request.nextUrl.searchParams.get("lang");
    const result = await searchDictionary(q, lang === "en" || lang === "tr" ? lang : undefined);
    metric("dictionary.searches", 1, {
      outcome: "success",
      has_results: result.totalCount > 0 ? "true" : "false",
      source: result.dataSource,
    });
    metric("dictionary.search_duration_ms", performance.now() - startedAt, {
      source: result.dataSource,
    });

    return NextResponse.json(result, {
      headers: {
        "Cache-Control":
          "public, max-age=120, s-maxage=3600, stale-while-revalidate=86400",
      },
    });
  } catch {
    metric("dictionary.searches", 1, { outcome: "error" });
    metric("dictionary.search_duration_ms", performance.now() - startedAt, {
      source: "error",
    });
    return NextResponse.json(
      { error: "Sözlük sorgusu sırasında beklenmeyen bir hata oluştu." },
      { status: 500 }
    );
  }
}
