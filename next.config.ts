import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  outputFileTracingIncludes: {
    "/**": ["./data/tilmac-lexicon.sqlite.gz"],
  },
  outputFileTracingExcludes: {
    "/**": ["./data/tilmac-lexicon.sqlite"],
  },
};

export default nextConfig;
