import { adjacentDoc, canonicalDocUrl, docEntries, docsByKey } from '$lib/server/docs';
import { expandOpenTelemetryDoc } from '$lib/server/opentelemetry-docs';
import { slugify } from '$lib/utils/slugify';
import { error } from '@sveltejs/kit';
import hljs from 'highlight.js';
import { Marked, Renderer } from 'marked';
import { markedHighlight } from 'marked-highlight';

import { createMarkedCalloutExtension } from '../../_components/marked-callout-extension';

import type { PageServerLoad } from './$types';

const load: PageServerLoad = async ({ params }) => {
  const doc = docsByKey.get(`${params.category}/${params.page}`);
  if (!doc) error(404, 'Page not found');

  const toc: {
    level: number;
    text: string;
    slug: string;
  }[] = [];
  const marked = new Marked(
    markedHighlight({
      emptyLangClass: 'hljs',
      langPrefix: 'hljs language-',
      highlight(code: string, lang: string) {
        const language = hljs.getLanguage(lang) ? lang : 'plaintext';
        return hljs.highlight(code, { language }).value;
      }
    })
  );

  marked.use({
    extensions: [createMarkedCalloutExtension()]
  });

  const renderer = new Renderer();

  renderer.heading = function ({ depth, text, tokens }) {
    const id = slugify(text);
    toc.push({ level: depth, text, slug: id });
    return `<h${depth} data-track id="${id}">${this.parser.parseInline(tokens)}</h${depth}>`;
  };

  const html = await marked.parse(expandOpenTelemetryDoc(doc.key, doc.content), { renderer });

  return {
    content: html,
    toc,
    title: doc.title,
    seoTitle: doc.seoTitle,
    description: doc.description,
    canonicalUrl: canonicalDocUrl(doc.key),
    previous: adjacentDoc(doc, 'previous'),
    next: adjacentDoc(doc, 'next')
  };
};

export { docEntries as entries, load };
