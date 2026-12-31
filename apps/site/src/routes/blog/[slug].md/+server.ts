import { blogSources, posts } from '$lib/server/blog';
import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

const prerender = false;

const GET: RequestHandler = ({ params }) => {
  const post = posts.find(({ slug }) => slug === params.slug);
  if (!post) error(404, 'Post not found');

  return new Response(blogSources[`/content/blog/${post.slug}.md`], {
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      Link: `<https://orvo.sh/blog/${post.slug}>; rel="canonical"`
    }
  });
};

export { GET, prerender };
