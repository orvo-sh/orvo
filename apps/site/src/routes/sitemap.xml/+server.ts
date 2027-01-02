import { products } from '$lib/products';
import { posts } from '$lib/server/blog';
import { docs } from '$lib/server/docs';
import { legalDocuments } from '$lib/server/legal';

import type { RequestHandler } from './$types';

export const prerender = true;

const siteOrigin = 'https://orvo.sh';
const escapeXml = (value: string) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');

// Bump these when the page's content meaningfully changes. Other pages take `updated` from their front matter.
const homeUpdated = '2026-12-31';
const pricingUpdated = '2026-12-31';
const productsUpdated = '2027-01-02';

export const GET: RequestHandler = () => {
  const publishedPosts = posts
    .filter(({ draft }) => !draft)
    .map(({ slug, date, updated }) => ({ path: '/blog/' + slug, updated: updated ?? date }));
  const pages = [
    { path: '/', updated: homeUpdated },
    { path: '/pricing', updated: pricingUpdated },
    ...products.map(({ slug }) => ({ path: '/product/' + slug, updated: productsUpdated })),
    {
      path: '/blog',
      updated: publishedPosts
        .map(({ updated }) => updated)
        .sort()
        .at(-1)
    },
    ...publishedPosts,
    ...docs.map(({ key, updated }) => ({ path: '/docs/' + key, updated })),
    ...legalDocuments
      .filter(({ draft }) => !draft)
      .map(({ slug, updated }) => ({ path: '/legal/' + slug, updated }))
  ];
  const entries = pages
    .map(
      ({ path, updated }) =>
        '  <url><loc>' +
        escapeXml(new URL(path, siteOrigin).href) +
        '</loc>' +
        (updated ? '<lastmod>' + escapeXml(updated) + '</lastmod>' : '') +
        '</url>'
    )
    .join('\n');

  return new Response(
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
      entries +
      '\n</urlset>\n',
    { headers: { 'Content-Type': 'application/xml; charset=utf-8' } }
  );
};
