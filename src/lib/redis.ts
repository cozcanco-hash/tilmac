import { Redis } from "@upstash/redis";
import { Ratelimit } from "@upstash/ratelimit";

let _redis: Redis | null = null;
let _ratelimit: Ratelimit | null = null;

export function hasRedisConfigured(): boolean {
  return Boolean(
    process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
  );
}

export function getRedis(): Redis | null {
  if (!hasRedisConfigured()) return null;
  if (!_redis) {
    _redis = new Redis({
      url: process.env.UPSTASH_REDIS_REST_URL!,
      token: process.env.UPSTASH_REDIS_REST_TOKEN!,
    });
  }
  return _redis;
}

export function getSearchRatelimit(): Ratelimit | null {
  const redis = getRedis();
  if (!redis) return null;
  if (!_ratelimit) {
    _ratelimit = new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(60, "10 s"),
      prefix: "tilmac:rl",
      analytics: false,
    });
  }
  return _ratelimit;
}

export async function checkRateLimit(identifier: string): Promise<{
  allowed: boolean;
  remaining?: number;
}> {
  const limiter = getSearchRatelimit();
  if (!limiter) return { allowed: true };
  try {
    const res = await limiter.limit(identifier);
    return { allowed: res.success, remaining: res.remaining };
  } catch {
    // Fail-open if Redis experiences transient network issues
    return { allowed: true };
  }
}
