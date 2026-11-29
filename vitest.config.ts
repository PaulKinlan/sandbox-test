import { defineConfig } from "vitest/config";
import { cloudflareTest } from "@cloudflare/vitest-pool-workers";

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: "./wrangler.jsonc" },
      miniflare: {
        // workerd@1.20260730.1 in @cloudflare/vitest-pool-workers@0.19.1 supports up to 2026-08-06.
        compatibilityDate: "2026-07-30",
      },
    }),
  ],
});
