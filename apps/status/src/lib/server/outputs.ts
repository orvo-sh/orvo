import type { ComponentStatus } from '@repo/uptime-core';

import { escapeHtml } from '../markdown';
import type { LoadedPage } from './page';
import { statusLabels } from '../labels';

const headers = (type: string) => ({
  'content-type': type,
  'cache-control': 'public, max-age=30',
  'access-control-allow-origin': '*',
  'x-content-type-options': 'nosniff'
});

/** Public JSON for scripts and other status aggregators. */
const statusJson = (page: LoadedPage) =>
  new Response(
    JSON.stringify(
      {
        page: { title: page.snapshot.page.title, updatedAt: page.snapshot.generatedAt },
        status: {
          indicator: page.overall,
          description: statusLabels[page.overall],
          delayed: page.delayed
        },
        components: page.components.map((component) => ({
          name: component.name,
          group: component.group,
          status: component.status,
          uptime: component.uptime
        })),
        incidents: page.snapshot.posts
          .filter((post) => post.resolvedAt === null && post.status !== 'completed')
          .map((post) => ({
            title: post.title,
            kind: post.kind,
            status: post.status,
            impact: post.impact,
            createdAt: post.createdAt,
            components: post.components,
            latestUpdate: post.updates[0] ?? null
          }))
      },
      null,
      2
    ),
    { headers: headers('application/json; charset=utf-8') }
  );

/** An Atom feed of incident and maintenance posts. */
const atomFeed = (page: LoadedPage, url: URL) => {
  const base = `${url.origin}${url.pathname.replace(/\/feed\.xml$/u, '')}`;
  const entries = page.snapshot.posts
    .map((post) => {
      const latest = post.updates[0];
      return `  <entry>
    <id>${escapeHtml(`${base}#${post.key}`)}</id>
    <title>${escapeHtml(`${post.title} (${post.status.replaceAll('_', ' ')})`)}</title>
    <link href="${escapeHtml(base || '/')}"/>
    <updated>${latest?.at ?? post.createdAt}</updated>
    <published>${post.createdAt}</published>
    <content type="text">${escapeHtml(post.updates.map((update) => `${update.status}: ${update.body}`).join('\n\n'))}</content>
  </entry>`;
    })
    .join('\n');
  const body = `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <id>${escapeHtml(base || url.origin)}</id>
  <title>${escapeHtml(page.snapshot.page.title)}</title>
  <updated>${page.snapshot.generatedAt}</updated>
  <link href="${escapeHtml(base || url.origin)}"/>
${entries}
</feed>
`;
  return new Response(body, { headers: headers('application/atom+xml; charset=utf-8') });
};

const badgeColors: Record<ComponentStatus, string> = {
  operational: '#16a34a',
  degraded: '#ca8a04',
  partial_outage: '#ea580c',
  major_outage: '#dc2626',
  maintenance: '#2563eb',
  unknown: '#6b7280'
};

/** A small SVG badge, e.g. for a README. */
const badge = (page: LoadedPage) => {
  const label = 'status';
  const value = page.delayed ? 'unknown' : statusLabels[page.overall].toLowerCase();
  const labelWidth = 6 * label.length + 12;
  const valueWidth = 6 * value.length + 12;
  const width = labelWidth + valueWidth;
  const body = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="20" role="img" aria-label="${label}: ${value}">
<rect width="${labelWidth}" height="20" fill="#555"/>
<rect x="${labelWidth}" width="${valueWidth}" height="20" fill="${badgeColors[page.delayed ? 'unknown' : page.overall]}"/>
<g fill="#fff" font-family="Verdana,DejaVu Sans,sans-serif" font-size="11" text-anchor="middle">
<text x="${labelWidth / 2}" y="14">${label}</text>
<text x="${labelWidth + valueWidth / 2}" y="14">${escapeHtml(value)}</text>
</g>
</svg>`;
  return new Response(body, { headers: headers('image/svg+xml') });
};

export { atomFeed, badge, statusJson };
