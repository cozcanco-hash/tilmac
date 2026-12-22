import type { NextConfig } from "next";

// Partial prerendering streams inline scripts. Keep the static shell cacheable
// and forbid external scripts, eval, inline handlers and embedding.
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "script-src-attr 'none'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "object-src 'none'",
  "frame-src 'none'",
  "frame-ancestors 'none'",
  "base-uri 'none'",
  "form-action 'self'",
].join("; ");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  cacheComponents: true,
  partialPrefetching: true,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
          ...(process.env.NODE_ENV === "production"
            ? [{ key: "Content-Security-Policy", value: csp }]
            : []),
        ],
      },
      {
        source: "/api/:path*",
        headers: [
          { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
    ];
  },
  async redirects() {
    return [
      { source: "/tr-en/:slug", destination: "/cevir/:slug", permanent: true },
      { source: "/en-tr/:slug", destination: "/cevir/:slug", permanent: true },
      ...["/baglam", "/alistirma", "/kategori/:path*"].map(source => ({
        source,
        destination: "/",
        permanent: true,
      })),
    ];
  },
  outputFileTracingIncludes: {
    "/**": ["./data/tilmac-reviewed.sqlite.pack"],
  },
  outputFileTracingExcludes: {
    "/**": ["./data/tilmac-lexicon.sqlite", "./data/tilmac-lexicon.sqlite.gz"],
  },
};

export default nextConfig;
