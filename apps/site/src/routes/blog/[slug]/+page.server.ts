import { posts } from '$lib/server/blog';
import { slugify } from '$lib/utils/slugify';
import { error } from '@sveltejs/kit';
import hljs from 'highlight.js';
import { Marked, Renderer } from 'marked';
import { markedHighlight } from 'marked-highlight';

import type { PageServerLoad } from './$types';

const prerender = true;
const entries = () => posts.filter(({ draft }) => !draft).map(({ slug }) => ({ slug }));

const load: PageServerLoad = async ({ params }) => {
  const post = posts.find(({ slug }) => slug === params.slug);
  if (!post) error(404, 'Post not found');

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

  const toc: { id: string; text: string; level: number }[] = [];
  const ids = new Set<string>();
  const renderer = new Renderer();
  renderer.heading = function ({ depth, tokens }) {
    const text = this.parser.parseInline(tokens, this.parser.textRenderer);
    const baseId = slugify(text) || 'section';
    let id = baseId;
    let suffix = 2;
    while (ids.has(id)) id = `${baseId}-${suffix++}`;
    ids.add(id);

    if (depth === 2 || depth === 3) toc.push({ id, text, level: depth });

    return `<h${depth} id="${id}">${this.parser.parseInline(tokens)}</h${depth}>
`;
  };

  const { content, ...meta } = post;
  const html = await marked.parse(content, { renderer });

  return {
    ...meta,
    html,
    toc,
    canonicalUrl: new URL(`/blog/${post.slug}`, 'https://orvo.sh').href
  };
};

export { entries, load, prerender };
