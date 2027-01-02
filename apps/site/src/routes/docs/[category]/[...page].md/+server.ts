import { canonicalDocUrl, docsByKey } from '$lib/server/docs';
import { expandOpenTelemetryDoc } from '$lib/server/opentelemetry-docs';
import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

const prerender = false;

const GET: RequestHandler = ({ params }) => {
  const doc = docsByKey.get(`${params.category}/${params.page}`);
  if (!doc) error(404, 'Page not found');

  return new Response(doc.frontMatter + expandOpenTelemetryDoc(doc.key, doc.content), {
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      Link: `<${canonicalDocUrl(doc.key)}>; rel="canonical"`
    }
  });
};

export { GET, prerender };
