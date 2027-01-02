import { parseFrontMatter } from '$lib/utils/parse-front-matter';

type DocLink = { title: string; href: string; children: DocLink[] };

const categoryLabels: Record<string, string> = {
  'getting-started': 'Getting started',
  concepts: 'Concepts',
  product: 'Product',
  opentelemetry: 'OpenTelemetry',
  guides: 'Guides',
  integrations: 'Integrations',
  reference: 'Reference'
};

const docs = Object.entries(
  import.meta.glob('/content/docs/**/*.md', {
    query: '?raw',
    import: 'default',
    eager: true
  }) as Record<string, string>
)
  .map(([path, source]) => {
    const { meta, content } = parseFrontMatter<{
      title: string;
      seoTitle: string;
      description: string;
      /** YYYY-MM-DD of the last meaningful content change. Published in the sitemap. */
      updated: string;
      order: number;
      previous?: string;
      next?: string;
    }>(source);
    const key = path.replace(/^\/content\/docs\//, '').replace(/\.md$/, '');
    const parts = key.split('/');
    return {
      ...meta,
      key,
      parts,
      content,
      frontMatter: source.slice(0, source.length - content.length)
    };
  })
  .sort((left, right) => left.order - right.order || left.key.localeCompare(right.key));

const docsByKey = new Map(docs.map((doc) => [doc.key, doc]));
const grouped = Map.groupBy(docs, ({ parts }) => parts.slice(0, -1).join('/'));
const docPath = (key: string) => '/docs/' + key;
const canonicalDocUrl = (key: string) => new URL(docPath(key), 'https://orvo.sh').href;
const docLink = ({ key, title }: (typeof docs)[number]) => ({ title, href: docPath(key) });

const childrenOf = (key: string): DocLink[] =>
  (grouped.get(key) ?? []).map((doc) => ({ ...docLink(doc), children: childrenOf(doc.key) }));

const categories = [
  ...new Set([...Object.keys(categoryLabels), ...docs.map(({ parts }) => parts[0])])
];
const groups = categories.flatMap((category) => {
  const links = childrenOf(category);
  return links.length
    ? [{ label: categoryLabels[category] ?? category.replaceAll('-', ' '), links }]
    : [];
});

const orderedKeys = (links: DocLink[]): string[] =>
  links.flatMap(({ href, children }) => [href.slice('/docs/'.length), ...orderedKeys(children)]);
const readingOrder = orderedKeys(groups.flatMap(({ links }) => links));

const adjacentDoc = (doc: (typeof docs)[number], direction: 'previous' | 'next') => {
  const neighbor = docsByKey.get(
    doc[direction] ?? readingOrder[readingOrder.indexOf(doc.key) + (direction === 'next' ? 1 : -1)]
  );
  return neighbor ? docLink(neighbor) : null;
};

const docEntries = () =>
  docs.map(({ parts: [category, ...page] }) => ({ category, page: page.join('/') }));

export {
  adjacentDoc,
  canonicalDocUrl,
  childrenOf,
  docEntries,
  docs,
  docsByKey,
  groups,
  type DocLink
};
