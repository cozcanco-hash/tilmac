import type { VercelConfig } from "@vercel/config/v1";
import { bulkCrawlers } from "./src/lib/crawlers";

export const config: VercelConfig = {
  framework: "nextjs",
  buildCommand: "npm run build",
  // Free WAF deny rules run before the functions. Cache-Control lives on
  // successful responses only, so a 429 cannot be shared across visitors.
  routes: [
    {
      src: "/api/(analyze|category|context|daily)(/.*)?",
      mitigate: { action: "deny" },
    },
    {
      src: "/(api|cevir)/.*",
      methods: ["POST", "PUT", "PATCH", "DELETE"],
      mitigate: { action: "deny" },
    },
    {
      src: "/api/.*",
      has: [
        { type: "header", key: "sec-fetch-site", value: "cross-site" },
        { type: "header", key: "sec-fetch-mode", value: "(cors|no-cors)" },
      ],
      mitigate: { action: "deny" },
    },
    {
      src: "/(api|cevir|dizin)/.*",
      has: [{
        type: "header",
        key: "user-agent",
        value: `.*\\b(${bulkCrawlers.join("|")})\\b.*`,
      }],
      mitigate: { action: "deny" },
    },
  ],
};
