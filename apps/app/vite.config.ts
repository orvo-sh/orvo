import { sveltekit } from "@sveltejs/kit/vite";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

export default defineConfig({
  // This lazy chart export dependency otherwise triggers a mid-navigation
  // optimizer reload during a fresh browser test session.
  optimizeDeps: { include: ["html-to-image"] },
  resolve: {
    alias: {
      "@repo/storage": fileURLToPath(
        new URL("../../packages/storage/src/index.ts", import.meta.url),
      ),
    },
  },
  plugins: [tailwindcss(), sveltekit()],
  server: {
    port: 5173,
    strictPort: true,
    allowedHosts: ["decie2.local"],
  },
});
