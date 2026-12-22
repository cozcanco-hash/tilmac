import assert from "node:assert/strict";
import test from "node:test";
import { clientAddress, createLimiter } from "../src/lib/request-limits";
import { limitApi, readQuery } from "../src/lib/api-request";
import { MAX_TERM_LENGTH } from "../src/lib/turkish";
import { config } from "../vercel";
import robots from "../src/app/robots";

test("ten-second windows expire individually and do not mix visitors or workloads", () => {
  const check = createLimiter();
  for (let n = 0; n < 30; n++) assert.equal(check("page", "a", n * 100), 0);
  assert.equal(check("page", "a", 3_000), 7);
  assert.equal(check("page", "b", 3_000), 0);
  assert.equal(check("autocomplete", "a", 3_000), 0);
  assert.equal(check("page", "a", 9_999), 1);
  assert.equal(check("page", "a", 10_000), 0);
  assert.equal(check("page", "a", 10_000), 1);
  assert.equal(check("page", "a", 10_100), 0);
});

test("a full address table discards the least recently used window", () => {
  const check = createLimiter(2);
  for (let n = 0; n < 15; n++) {
    assert.equal(check("health", "a", n), 0);
    assert.equal(check("health", "b", n), 0);
  }
  assert.equal(check("health", "c", 30), 0);
  assert.ok(check("health", "b", 31) > 0);
  assert.equal(check("health", "a", 32), 0);
});

test("only Vercel's validated address is used in production", t => {
  const env = process.env;
  t.after(() => { process.env = env; });
  process.env = { ...env, VERCEL: "1" };
  const headers = new Headers({
    "x-vercel-forwarded-for": "2001:db8::1",
    "x-forwarded-for": "192.0.2.1",
  });
  assert.equal(clientAddress(headers), "2001:db8::1");
  headers.delete("x-vercel-forwarded-for");
  assert.equal(clientAddress(headers), "192.0.2.1");
  headers.set("x-forwarded-for", "invalid");
  assert.equal(clientAddress(headers), "unknown");
  process.env.VERCEL = "0";
  assert.equal(clientAddress(headers), "local");
});

test("API throttling works without Redis and cannot be cached for another visitor", async t => {
  const env = process.env;
  t.after(() => { process.env = env; });
  process.env = { ...env, VERCEL: "1", UPSTASH_REDIS_REST_URL: "", UPSTASH_REDIS_REST_TOKEN: "" };
  const request = new Request("https://example.test/api/search", {
    headers: { "x-vercel-forwarded-for": "192.0.2.10" },
  });
  for (let n = 0; n < 30; n++) assert.equal(await limitApi(request, "search"), null);
  const denied = await limitApi(request, "search");
  assert.equal(denied?.status, 429);
  assert.match(denied.headers.get("Cache-Control") ?? "", /no-store/);
  assert.ok(Number(denied.headers.get("Retry-After")) > 0);
  assert.equal(await limitApi(request, "autocomplete"), null);
  request.headers.set("x-vercel-forwarded-for", "192.0.2.11");
  assert.equal(await limitApi(request, "search"), null);
});

test("bounded queries preserve Turkish spelling and reject ambiguous input", () => {
  for (const q of ["şu", "kâr", "İstanbul", "get in touch", "a".repeat(MAX_TERM_LENGTH)]) {
    assert.equal(readQuery(new URLSearchParams({ q })), q);
  }
  for (const query of ["", "q=", "q=su&q=kar", "q=ab%00", "q=" + "a".repeat(MAX_TERM_LENGTH + 1)]) {
    const response = readQuery(new URLSearchParams(query));
    assert.ok(response instanceof Response);
    assert.equal(response.status, 400);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
  }
});

test("edge rules preserve dictionary reads, discovery and static files", () => {
  function blocked(path: string, method = "GET", headers: Record<string, string> = {}) {
    return config.routes?.some(rule =>
      new RegExp(`^${rule.src}$`).test(path) &&
      (!rule.methods || rule.methods.includes(method)) &&
      (!rule.has || rule.has.every(({ key, value }: { key: string; value: string }) =>
        new RegExp(`^${value}$`).test(headers[key] ?? ""))) &&
      rule.mitigate.action === "deny");
  }
  for (const path of ["/", "/cevir/su", "/sitemap.xml", "/dizin/sitemap/0.xml", "/_next/static/file.js", "/api/search", "/api/health", "/api/autocomplete"]) {
    assert.equal(blocked(path, "GET", { "user-agent": "Googlebot/2.1" }), false);
    assert.equal(blocked(path, "HEAD"), false);
  }
  assert.ok(blocked("/api/search", "POST"));
  assert.ok(blocked("/api/context"));
  assert.ok(blocked("/api/category/general"));
  assert.ok(blocked("/api/autocomplete", "GET", { "sec-fetch-site": "cross-site", "sec-fetch-mode": "no-cors" }));
  assert.ok(blocked("/cevir/su", "GET", { "user-agent": "CCBot/2.0" }));
  assert.equal(blocked("/robots.txt", "GET", { "user-agent": "CCBot/2.0" }), false);
  assert.ok(robots().sitemap);
});
