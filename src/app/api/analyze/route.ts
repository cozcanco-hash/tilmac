import { NextRequest, NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { analyzeSentence } from "@/lib/sentence-analyzer";
import { checkRateLimit } from "@/lib/redis";

export async function GET(request: NextRequest) {
  const startedAt = performance.now();
  const q = request.nextUrl.searchParams.get("q")?.trim() ?? "";

  if (!q) {
    return NextResponse.json(
      { error: "Çözümlenecek cümle veya ifade gerekli (?q=...)" },
      { status: 400 }
    );
  }

  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "anon";
  const rl = await checkRateLimit(`analyze:${ip}`);
  if (!rl.allowed) {
    metric("sentence.analyses", 1, { outcome: "rate_limited" });
    return NextResponse.json(
      { error: "İstek sınırına ulaşıldı. Lütfen biraz bekleyin." },
      { status: 429 }
    );
  }

  try {
    const normalizedQuery = q.slice(0, 600);
    const analysis = await analyzeSentence(normalizedQuery);

    metric("sentence.analyses", 1, {
      outcome: "success",
      has_hits: analysis.sentenceBreakdown.length > 0 ? "true" : "false",
      source: analysis.dataSource,
    });
    metric("sentence.analysis_duration_ms", performance.now() - startedAt, {
      source: analysis.dataSource,
    });

    return NextResponse.json(
      {
        query: analysis.query,
        wordCount: analysis.wordCount,
        hitCount: analysis.sentenceBreakdown.length,
        dataSource: analysis.dataSource,
        sentenceBreakdown: analysis.sentenceBreakdown,
      },
      {
        headers: {
          "Cache-Control":
            "public, max-age=120, s-maxage=3600, stale-while-revalidate=86400",
        },
      }
    );
  } catch {
    metric("sentence.analyses", 1, { outcome: "error" });
    metric("sentence.analysis_duration_ms", performance.now() - startedAt, {
      source: "error",
    });
    return NextResponse.json(
      { error: "Cümle çözümlemesi sırasında beklenmeyen bir hata oluştu." },
      { status: 500 }
    );
  }
}
