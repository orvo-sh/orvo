import { svelte } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const fromHere = (relativePath: string) => fileURLToPath(new URL(relativePath, import.meta.url));

export default defineConfig({
  root: fromHere('.'),
  plugins: [tailwindcss(), svelte({ configFile: false })],
  resolve: {
    alias: [
      { find: '$app/state', replacement: fromHere('./src/stubs/app-state.ts') },
      {
        find: '$app/navigation',
        replacement: fromHere('./src/stubs/app-navigation.ts')
      },
      { find: '$app/paths', replacement: fromHere('./src/stubs/app-paths.ts') },
      {
        find: '$app/environment',
        replacement: fromHere('./src/stubs/app-environment.ts')
      },
      {
        find: '$env/dynamic/public',
        replacement: fromHere('./src/stubs/env-public.ts')
      },
      // The real composer, with a draft from the query string instead of a live chat session.
      {
        find: '$lib/chat/chat-composer.svelte',
        replacement: fromHere('../../apps/app/src/lib/chat/chat-composer.svelte')
      },
      {
        find: './chat-state.svelte',
        replacement: fromHere('./src/stubs/chat-composer-state.svelte.ts')
      },
      { find: '$lib/chat', replacement: fromHere('./src/stubs/chat.ts') },
      {
        find: '$lib/left-rail',
        replacement: fromHere('./src/stubs/left-rail.ts')
      },
      {
        find: '$lib/auth-client',
        replacement: fromHere('./src/stubs/auth-client.ts')
      },
      {
        find: '$lib/preferences/deployment-markers',
        replacement: fromHere('./src/stubs/deployment-markers.ts')
      },
      {
        find: '$lib/browser/auto-refresh',
        replacement: fromHere('./src/stubs/auto-refresh.ts')
      },
      { find: '$lib/stores/now', replacement: fromHere('./src/stubs/now.ts') },
      { find: /^.*\.remote(\.ts)?$/, replacement: fromHere('./src/stubs/remote.ts') },
      { find: '$lib', replacement: fromHere('../../apps/app/src/lib') },
      { find: '@app', replacement: fromHere('../../apps/app/src') }
    ]
  },
  server: {
    host: '127.0.0.1',
    port: 4180,
    strictPort: true,
    fs: {
      allow: [fromHere('../..')]
    }
  },
  build: {
    outDir: 'node_modules/.cache/screenshots-bundle',
    emptyOutDir: true
  }
});
