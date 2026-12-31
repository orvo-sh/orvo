import cloudflare from '@sveltejs/adapter-cloudflare';
import node from '@sveltejs/adapter-node';

/**
 * Hosted Orvo runs status pages as a Cloudflare Worker; self-hosters build a Node server
 * with STATUS_ADAPTER=node. Both read the same bucket.
 */
const useNode = process.env.STATUS_ADAPTER === 'node';

/** @type {import('@sveltejs/kit').Config} */
const config = {
  compilerOptions: {
    runes: ({ filename }) => (filename.split(/[/\\]/).includes('node_modules') ? undefined : true)
  },
  kit: {
    adapter: useNode ? node() : cloudflare(),
    // Pages are rendered on the server with no client script at all.
    csp: {
      directives: {
        'default-src': ['none'],
        'style-src': ['self', 'unsafe-inline'],
        'img-src': ['https:', 'data:'],
        'font-src': ['self'],
        'base-uri': ['none'],
        'form-action': ['none'],
        'frame-ancestors': ['none']
      }
    }
  }
};

export default config;
