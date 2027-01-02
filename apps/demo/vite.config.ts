import { svelte } from "@sveltejs/vite-plugin-svelte";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";
import { defineConfig, transformWithOxc, type Plugin } from "vite";

const fromHere = (relativePath: string) =>
  fileURLToPath(new URL(relativePath, import.meta.url));

const demoAnchorImporter = fromHere("./src/main.ts");

const resolveFromDemoRoot = (): Plugin => ({
  name: "orvo-demo-external-deps",
  enforce: "pre",
  async resolveId(source, importer, options) {
    if (
      !importer ||
      source.startsWith(".") ||
      source.startsWith("/") ||
      source.startsWith("\0") ||
      source.startsWith("virtual:") ||
      source.startsWith("$") ||
      source.startsWith("@app/") ||
      source.startsWith("@screenshots/")
    ) {
      return null;
    }
    // Shared app code reports real product use. In the demo it reports nothing;
    // the demo sends its own events instead.
    if (source === "@repo/analytics" && importer.includes("/apps/app/")) {
      return fromHere("./src/stubs/analytics.ts");
    }
    // The app's own chat state runs unchanged; only its network transport is
    // replaced, by one that replays recorded answers.
    if (source === "ai" && importer.endsWith("/lib/chat/chat-state.svelte.ts")) {
      return fromHere("./src/scout/transport.ts");
    }
    if (
      importer.includes("/apps/app/") ||
      importer.includes("/tools/screenshots/")
    ) {
      return this.resolve(source, demoAnchorImporter, {
        ...options,
        skipSelf: true,
      });
    }
    return null;
  },
});

/** The page may reach PostHog only, and only in builds that enable it. */
const allowAnalytics = (): Plugin => {
  let sources = "";
  return {
    name: "orvo-demo-analytics-csp",
    configResolved({ env }) {
      if (env.VITE_POSTHOG_ENABLED !== "true" || !env.VITE_POSTHOG_HOST) return;
      const host = new URL(env.VITE_POSTHOG_HOST);
      const assets = new URL(host);
      // PostHog Cloud serves project settings from a sibling host.
      assets.hostname = host.hostname.replace(
        /^(eu|us)\.i\.posthog\.com$/,
        "$1-assets.i.posthog.com",
      );
      sources = [...new Set([host.origin, assets.origin])].join(" ");
    },
    transformIndexHtml: (html) =>
      sources
        ? html.replace("connect-src 'none'", `connect-src ${sources}`)
        : html,
  };
};

const standaloneTsTransform = (): Plugin => ({
  name: "orvo-demo-ts-transform",
  async transform(code, id) {
    const cleanId = id.split("?")[0] ?? id;
    if (!/\.(m?ts|tsx)$/.test(cleanId) || cleanId.endsWith(".d.ts")) {
      return null;
    }
    return transformWithOxc(code, cleanId, {
      lang: cleanId.endsWith("x") ? "tsx" : "ts",
      tsconfig: false,
    } as never);
  },
});

export default defineConfig({
  root: fromHere("."),
  appType: "spa",
  oxc: false,
  plugins: [
    resolveFromDemoRoot(),
    allowAnalytics(),
    standaloneTsTransform(),
    tailwindcss(),
    svelte({
      configFile: false,
      compilerOptions: {
        warningFilter: (w) =>
          ![
            "state_referenced_locally",
            "a11y_label_has_associated_control",
            "a11y_no_noninteractive_tabindex",
          ].includes(w.code),
      },
    }),
  ],
  resolve: {
    alias: [
      {
        find: "$app/state",
        replacement: fromHere("./src/stubs/app-state.svelte.ts"),
      },
      {
        find: "$app/navigation",
        replacement: fromHere("./src/stubs/app-navigation.ts"),
      },
      { find: "$app/paths", replacement: fromHere("./src/stubs/app-paths.ts") },
      {
        find: "$app/environment",
        replacement: fromHere("./src/stubs/app-environment.ts"),
      },
      {
        find: "$env/dynamic/public",
        replacement: fromHere("./src/stubs/env-public.ts"),
      },
      {
        find: "$lib/navigation/catalog",
        replacement: fromHere("./src/stubs/navigation-catalog.ts"),
      },
      {
        find: "@repo/components/ui/sonner",
        replacement: fromHere("./src/stubs/sonner.ts"),
      },
      {
        find: /^\.\/chat-tool-part\.svelte$/,
        replacement: fromHere("./src/scout/scout-tool-part.svelte"),
      },
      {
        find: "$lib/left-rail",
        replacement: fromHere("./src/stubs/left-rail.ts"),
      },
      {
        find: "$lib/auth-client",
        replacement: fromHere("./src/stubs/auth-client.ts"),
      },
      {
        find: "$lib/feedback",
        replacement: fromHere("./src/stubs/feedback.ts"),
      },
      {
        find: "$lib/upload-file",
        replacement: fromHere("./src/stubs/upload-file.ts"),
      },
      {
        find: "$lib/components/app-switcher.svelte",
        replacement: fromHere("./src/stubs/sidebar/demo-app-badge.svelte"),
      },
      {
        find: /^.*app-sidebar-organization-switcher\.svelte$/,
        replacement: fromHere("./src/stubs/sidebar/demo-org-header.svelte"),
      },
      {
        find: /^.*app-sidebar-usage-card\.svelte$/,
        replacement: fromHere("./src/stubs/sidebar/demo-sign-up.svelte"),
      },
      {
        find: /^.*app-sidebar-trial-card\.svelte$/,
        replacement: fromHere("./src/stubs/sidebar/demo-empty.svelte"),
      },
      {
        find: /^.*app-sidebar-feedback\.svelte$/,
        replacement: fromHere("./src/stubs/sidebar/demo-empty.svelte"),
      },
      {
        find: /^.*app-sidebar-user-nav\.svelte$/,
        replacement: fromHere("./src/stubs/sidebar/demo-theme-nav.svelte"),
      },
      {
        find: "$lib/preferences/deployment-markers",
        replacement: fromHere("./src/stubs/deployment-markers.ts"),
      },
      {
        find: "$lib/browser/auto-refresh",
        replacement: fromHere("./src/stubs/auto-refresh.ts"),
      },
      { find: "$lib/stores/now", replacement: fromHere("./src/stubs/now.ts") },
      {
        find: /^.*\.remote(\.ts)?$/,
        replacement: fromHere("./src/stubs/remote.ts"),
      },
      { find: "$lib", replacement: fromHere("../../apps/app/src/lib") },
      { find: "@app", replacement: fromHere("../../apps/app/src") },
      {
        find: "@screenshots",
        replacement: fromHere("../../tools/screenshots/src"),
      },
    ],
  },
  server: {
    host: "127.0.0.1",
    port: 4185,
    strictPort: true,
    fs: {
      allow: [fromHere("../..")],
    },
  },
  preview: {
    host: "127.0.0.1",
    port: 4185,
    strictPort: true,
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    sourcemap: false,
    rolldownOptions: {
      tsconfig: fromHere("./tsconfig.json"),
    },
  },
});
