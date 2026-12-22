import { isIP } from "node:net";

// Each warm function enforces its own budget. No timers, client cookies or
// external calls. Keep the four workloads independent, especially while typing.
const limits = { autocomplete: 60, search: 30, page: 30, health: 15 };
type Scope = keyof typeof limits;
const WINDOW_MS = 10_000;

export function clientAddress(headers: Pick<Headers, "get">): string {
  // Only trust the header supplied by the deployment platform. Outside
  // Vercel, forwarded headers may have come directly from the caller.
  if (process.env.VERCEL !== "1") return "local";
  const ip = (headers.get("x-vercel-forwarded-for") ?? headers.get("x-forwarded-for"))?.trim();
  return ip && isIP(ip) ? ip : "unknown";
}

export function createLimiter(maxKeys = 4096) {
  const windows = new Map<string, number[]>();
  return (scope: Scope, address: string, now = performance.now()): number => {
    const key = `${scope}:${address}`;
    const cutoff = now - WINDOW_MS;
    // Insertion order tracks the last accepted request. Prune idle addresses
    // on demand and cap memory even if all traffic comes from new addresses.
    for (const [oldKey, times] of windows) {
      if (times[times.length - 1] > cutoff) break;
      windows.delete(oldKey);
    }

    const times = windows.get(key) ?? [];
    while (times.length && times[0] <= cutoff) times.shift();
    if (times.length >= limits[scope]) {
      return Math.ceil((times[0] + WINDOW_MS - now) / 1000);
    }

    times.push(now);
    windows.delete(key);
    if (windows.size >= maxKeys) {
      const oldest = windows.keys().next();
      if (!oldest.done) windows.delete(oldest.value);
    }
    windows.set(key, times);
    return 0;
  };
}

export const retryAfter = createLimiter();
