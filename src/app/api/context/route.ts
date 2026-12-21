import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { metric } from "@vercel/functions";
import {
  analyzeSentenceInContext,
  type ContextAnalysisResult,
  type ContextTone,
} from "@/lib/ai-context";
import { checkRateLimit, getRedis } from "@/lib/redis";

const ALLOWED_TONES = new Set<ContextTone>(["natural", "formal", "technical"]);
const CACHE_TTL_SECONDS = 86400; // 24 hours

function isAiConfigured(): boolean {
  return Boolean(
    process.env.GEMINI_API_KEY?.trim() || process.env.AI_GATEWAY_API_KEY?.trim()
  );
}

function buildCacheKey(tone: ContextTone, normalizedText: string): string {
  const hash = createHash("sha256").update(normalizedText).digest("hex");
  return `tilmac:ctx:v1:${tone}:${hash}`;
}

export async function GET() {
  const hasGemini = Boolean(process.env.GEMINI_API_KEY?.trim());
  const hasGateway = Boolean(process.env.AI_GATEWAY_API_KEY?.trim());
  const aiEnabled = hasGemini || hasGateway;

  return NextResponse.json(
    {
      aiEnabled,
      engine: aiEnabled ? "gemini-ai" : "tilmac-lexicon",
      cacheEnabled: Boolean(getRedis()),
      tones: ["natural", "formal", "technical"] as const,
    },
    {
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}

export async function POST(request: NextRequest) {
  const startedAt = performance.now();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    metric("ai.context_analyses", 1, {
      outcome: "invalid_json",
      engine: "none",
      tone: "natural",
    });
    return NextResponse.json(
      { error: "Geçersiz JSON istek gövdesi." },
      { status: 400 }
    );
  }

  if (!body || typeof body !== "object") {
    metric("ai.context_analyses", 1, {
      outcome: "invalid_body",
      engine: "none",
      tone: "natural",
    });
    return NextResponse.json(
      { error: "İstek gövdesi bir JSON nesnesi olmalıdır." },
      { status: 400 }
    );
  }

  const rawText = (body as { text?: unknown }).text;
  const rawTone = (body as { tone?: unknown }).tone;

  if (typeof rawText !== "string") {
    metric("ai.context_analyses", 1, {
      outcome: "invalid_text",
      engine: "none",
      tone: "natural",
    });
    return NextResponse.json(
      { error: "Çözümlenecek metin (text) gereklidir." },
      { status: 400 }
    );
  }

  const normalizedText = rawText.trim().replace(/\s+/g, " ");
  if (normalizedText.length < 2 || normalizedText.length > 500) {
    metric("ai.context_analyses", 1, {
      outcome: "invalid_length",
      engine: "none",
      tone: "natural",
    });
    return NextResponse.json(
      {
        error:
          "Metin uzunluğu en az 2, en fazla 500 karakter olmalıdır.",
      },
      { status: 400 }
    );
  }

  let tone: ContextTone = "natural";
  if (rawTone !== undefined && rawTone !== null) {
    if (
      typeof rawTone !== "string" ||
      !ALLOWED_TONES.has(rawTone as ContextTone)
    ) {
      metric("ai.context_analyses", 1, {
        outcome: "invalid_tone",
        engine: "none",
        tone: "natural",
      });
      return NextResponse.json(
        {
          error:
            "Geçersiz ton değeri. İzin verilenler: natural, formal, technical.",
        },
        { status: 400 }
      );
    }
    tone = rawTone as ContextTone;
  }

  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "anon";
  const rl = await checkRateLimit(`ctx:${ip}`);
  if (!rl.allowed) {
    metric("ai.context_analyses", 1, {
      outcome: "rate_limited",
      engine: "none",
      tone,
    });
    return NextResponse.json(
      { error: "İstek sınırına ulaşıldı. Lütfen biraz bekleyin." },
      { status: 429 }
    );
  }

  const aiEnabled = isAiConfigured();
  const redis = getRedis();
  const cacheKey = buildCacheKey(tone, normalizedText);

  if (redis) {
    try {
      const cached = await redis.get<ContextAnalysisResult>(cacheKey);
      if (
        cached &&
        typeof cached === "object" &&
        typeof cached.translation === "string" &&
        (!aiEnabled || cached.engine === "gemini-ai")
      ) {
        const duration = Math.round(performance.now() - startedAt);
        metric("ai.context_analyses", 1, {
          outcome: "cache_hit",
          engine: cached.engine,
          tone,
        });
        metric("ai.context_duration_ms", duration, { engine: cached.engine });

        return NextResponse.json({
          ...cached,
          cached: true,
        });
      }
    } catch {
      // Fail-open if Redis read experiences transient issues
    }
  }

  try {
    const result = await analyzeSentenceInContext(normalizedText, tone);
    const shouldCache = Boolean(
      redis && (result.engine === "gemini-ai" || !aiEnabled)
    );

    if (redis && shouldCache) {
      try {
        await redis.set(cacheKey, result, { ex: CACHE_TTL_SECONDS });
      } catch {
        // Fail-open if Redis write experiences transient issues
      }
    }

    const duration = Math.round(performance.now() - startedAt);
    metric("ai.context_analyses", 1, {
      outcome: "success",
      engine: result.engine,
      tone,
    });
    metric("ai.context_duration_ms", duration, { engine: result.engine });

    return NextResponse.json({
      ...result,
      cached: false,
    });
  } catch {
    const duration = Math.round(performance.now() - startedAt);
    metric("ai.context_analyses", 1, {
      outcome: "error",
      engine: "none",
      tone,
    });
    metric("ai.context_duration_ms", duration, { engine: "error" });

    return NextResponse.json(
      { error: "Bağlam analizi sırasında beklenmeyen bir hata oluştu." },
      { status: 500 }
    );
  }
}
