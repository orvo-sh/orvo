import { svelte } from "@sveltejs/vite-plugin-svelte";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

// A client-only entrypoint: no SvelteKit hooks, auth, workers, or databases.
export default defineConfig({
  root: fileURLToPath(new URL("./marketing", import.meta.url)),
  plugins: [tailwindcss(), svelte({ configFile: false })],
  resolve: {
    alias: {
      "$app/state": fileURLToPath(
        new URL("./marketing/page.ts", import.meta.url),
      ),
      "$app/navigation": fileURLToPath(
        new URL("./marketing/shell-context.ts", import.meta.url),
      ),
      "$app/paths": fileURLToPath(
        new URL("./marketing/shell-context.ts", import.meta.url),
      ),
      "$app/environment": fileURLToPath(
        new URL("./marketing/shell-context.ts", import.meta.url),
      ),
      "$env/dynamic/public": fileURLToPath(
        new URL("./marketing/shell-context.ts", import.meta.url),
      ),
      "$lib/chat": fileURLToPath(
        new URL("./marketing/shell-context.ts", import.meta.url),
      ),
      "$lib/left-rail": fileURLToPath(
        new URL("./marketing/shell-context.ts", import.meta.url),
      ),
      "$lib/auth-client": fileURLToPath(
        new URL("./marketing/shell-context.ts", import.meta.url),
      ),

      "$lib/api/dashboards.remote": fileURLToPath(
        new URL("./marketing/remote.ts", import.meta.url),
      ),
      "$lib/api/deployments.remote": fileURLToPath(
        new URL("./marketing/remote.ts", import.meta.url),
      ),
      "$lib/api/app-search.remote": fileURLToPath(
        new URL("./marketing/remote.ts", import.meta.url),
      ),
      "$lib/api/scout-navigation.remote": fileURLToPath(
        new URL("./marketing/remote.ts", import.meta.url),
      ),
      $lib: fileURLToPath(new URL("./src/lib", import.meta.url)),
    },
  },
  server: { host: "127.0.0.1", port: 4180, strictPort: true },
  build: {
    outDir: "../node_modules/.cache/dashboard-marketing",
    emptyOutDir: true,
  },
});
