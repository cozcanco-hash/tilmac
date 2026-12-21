import { NextRequest, NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { getDailyPick } from "@/lib/word-of-day";

const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(request: NextRequest) {
  const startedAt = performance.now();

  try {
    const requestedDate = request.nextUrl.searchParams.get("date")?.trim();
    const safeDateKey =
      requestedDate && DATE_KEY_PATTERN.test(requestedDate)
        ? requestedDate
        : undefined;

    const daily = getDailyPick(undefined, safeDateKey);

    metric("daily.requests", 1, { outcome: "success" });
    metric("daily.duration_ms", performance.now() - startedAt, {
      outcome: "success",
    });

    return NextResponse.json(daily, {
      headers: {
        "Cache-Control": "public, max-age=300, s-maxage=3600",
      },
    });
  } catch {
    metric("daily.requests", 1, { outcome: "error" });
    metric("daily.duration_ms", performance.now() - startedAt, {
      outcome: "error",
    });
    return NextResponse.json(
      { error: "Günün kelimesi getirilirken beklenmeyen bir hata oluştu." },
      { status: 500 }
    );
  }
}
