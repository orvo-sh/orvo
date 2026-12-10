import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

const docs = import.meta.glob('/content/docs/**/*.md', {
  query: '?raw',
  import: 'default',
  eager: true
}) as Record<string, string>;

const GET: RequestHandler = ({ params }) => {
  const source = docs[`/content/docs/${params.category}/${params.page}.md`];
  if (source === undefined) error(404, 'Page not found');

  return new Response(source, {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8' }
  });
};

export { GET };
