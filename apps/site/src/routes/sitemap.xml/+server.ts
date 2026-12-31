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

export const GET: RequestHandler = () => {
  const paths = [
    '/',
    '/pricing',
    ...products.map(({ slug }) => '/product/' + slug),
    '/blog',
    ...posts.filter(({ draft }) => !draft).map(({ slug }) => '/blog/' + slug),
    ...docs.filter(({ key }) => /^[^/]+\/[^/]+$/.test(key)).map(({ key }) => '/docs/' + key),
    ...legalDocuments.filter(({ draft }) => !draft).map(({ slug }) => '/legal/' + slug)
  ];
  const entries = [...new Set(paths)]
    .map((path) => '  <url><loc>' + escapeXml(new URL(path, siteOrigin).href) + '</loc></url>')
    .join('\n');

  return new Response(
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
      entries +
      '\n</urlset>\n',
    { headers: { 'Content-Type': 'application/xml; charset=utf-8' } }
  );
};
