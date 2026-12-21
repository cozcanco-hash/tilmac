import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  outputFileTracingIncludes: {
    "/**": ["./data/tilmac-reviewed.sqlite.gz"],
  },
  outputFileTracingExcludes: {
    "/**": ["./data/tilmac-lexicon.sqlite", "./data/tilmac-lexicon.sqlite.gz"],
  },
};

export default nextConfig;
