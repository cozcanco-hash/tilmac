import { routes } from "@vercel/config/v1";
import type { VercelConfig } from "@vercel/config/v1";

export const config: VercelConfig = {
  framework: "nextjs",
  buildCommand: "npm run build",
  redirects: [
    {
      source: "/tr-en/:slug",
      destination: "/cevir/:slug",
      permanent: true,
    },
    {
      source: "/en-tr/:slug",
      destination: "/cevir/:slug",
      permanent: true,
    },
  ],
  headers: [
    routes.cacheControl("/api/autocomplete", {
      public: true,
      maxAge: "1 minute",
      sMaxAge: "10 minutes",
      staleWhileRevalidate: "1 hour",
    }),
  ],
};
