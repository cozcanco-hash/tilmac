import { NextRequest, NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { searchDictionary } from "@/lib/dictionary";
import { limitApi, readQuery } from "@/lib/api-request";

export async function GET(request: NextRequest) {
  const startedAt = performance.now();
  const limited = await limitApi(request, "search");
  if (limited) return limited;
  const q = readQuery(request.nextUrl.searchParams);
  if (typeof q !== "string") return q;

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
