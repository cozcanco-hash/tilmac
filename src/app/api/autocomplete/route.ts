import { NextRequest, NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import { autocompleteTerms, type AutocompleteItem } from "@/lib/dictionary";
import { checkRateLimit, getRedis } from "@/lib/redis";
import { foldTurkish } from "@/lib/turkish";

export async function GET(request: NextRequest) {
  const startedAt = performance.now();
  const q = request.nextUrl.searchParams.get("q")?.trim() ?? "";

  if (!q) {
    return NextResponse.json({ items: [] });
  }

  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "anon";
  const rl = await checkRateLimit(`ac:${ip}`);

  if (!rl.allowed) {
    metric("autocomplete.queries", 1, { outcome: "rate_limited" });
    return NextResponse.json(
      { error: "Çok fazla istek gönderildi. Lütfen birkaç saniye bekleyin." },
      { status: 429 }
    );
  }

  const prefixFold = foldTurkish(q).slice(0, 32);
  const cacheKey = `tilmac:ac:v9.1:${q.normalize("NFC").slice(0, 120)}`;
  const redis = getRedis();

  try {
    if (redis && q.length <= 120 && prefixFold) {
      const cached = await redis.get<AutocompleteItem[]>(cacheKey);
      if (cached) {
        metric("autocomplete.queries", 1, {
          outcome: "success",
          cache: "redis_hit",
        });
        metric("autocomplete.duration_ms", performance.now() - startedAt, {
          cache: "redis_hit",
        });
        return NextResponse.json(
          { items: cached },
          {
            headers: {
              "Cache-Control":
                "public, max-age=60, s-maxage=600, stale-while-revalidate=3600",
            },
          }
        );
      }
    }

    const items = await autocompleteTerms(q, 8);

    if (redis && q.length <= 120 && prefixFold && items.length > 0) {
      redis.set(cacheKey, items, { ex: 3600 }).catch(() => {});
    }

    metric("autocomplete.queries", 1, {
      outcome: "success",
      cache: redis ? "redis_miss" : "no_redis",
    });
    metric("autocomplete.duration_ms", performance.now() - startedAt, {
      cache: redis ? "redis_miss" : "no_redis",
    });

    return NextResponse.json(
      { items },
      {
        headers: {
          "Cache-Control":
            "public, max-age=60, s-maxage=600, stale-while-revalidate=3600",
        },
      }
    );
  } catch {
    metric("autocomplete.queries", 1, { outcome: "error" });
    metric("autocomplete.duration_ms", performance.now() - startedAt, {
      cache: "error",
    });
    return NextResponse.json({ items: [] }, { status: 500 });
  }
}
