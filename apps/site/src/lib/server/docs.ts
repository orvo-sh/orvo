import { parseFrontMatter } from '$lib/utils/parse-front-matter';

const docs = Object.entries(import.meta.glob('/content/docs/**/*.md', {
  query: '?raw',
  import: 'default',
  eager: true
}) as Record<string, string>).map(([key, source]) => {
  const { meta, content } = parseFrontMatter<{
    title: string;
    description: string;
    order: number;
    previous?: string;
    next?: string;
  }>(source);
  return {
    key: key.replace(/^\/content\/docs\//, "").replace(/\.md$/, ""),
    content: content,
    ...meta
  }
}).sort((left, right) => {
  if (left.order !== right.order) return left.order - right.order;
  if (left.key !== right.key) {
    return left.key.localeCompare(right.key);
  }
  return left.title.localeCompare(right.title);
});

export { docs };
