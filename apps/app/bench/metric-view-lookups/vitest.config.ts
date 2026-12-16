import { mergeConfig } from "vite";
import { defineConfig } from "vitest/config";

import viteConfig from "../../vite.config";

// Standalone config so the benchmark never joins the CI include globs.
export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: "node",
      hookTimeout: 600_000,
      testTimeout: 1_200_000,
      include: ["bench/metric-view-lookups/*.run.ts"],
      reporters: ["default"],
    },
  }),
);
