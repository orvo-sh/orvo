import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const fromRoot = (relativePath: string) => fileURLToPath(new URL(relativePath, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      $lib: fromRoot('../../apps/app/src/lib'),
      '@app': fromRoot('../../apps/app/src'),
      '@repo/storage': fromRoot('../../packages/storage/src/index.ts')
    }
  }
});
