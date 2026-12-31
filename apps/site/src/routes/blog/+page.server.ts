import { BLOG_CATEGORIES, posts } from '$lib/server/blog';

import type { PageServerLoad } from './$types';

// The category filter lives in the query string, so the index renders on request.
const prerender = false;

const load: PageServerLoad = ({ url }) => {
  const category = BLOG_CATEGORIES.find(
    (name) => name.toLowerCase() === url.searchParams.get('category')?.toLowerCase()
  );
  const summaries = posts.map(
    ({
      slug,
      title,
      description,
      date,
      author,
      category: name,
      cover,
      featured,
      draft,
      readingMinutes
    }) => ({
      slug,
      title,
      description,
      date,
      author,
      category: name,
      cover,
      featured,
      draft,
      readingMinutes
    })
  );
  const categories = BLOG_CATEGORIES.filter((name) =>
    summaries.some((post) => post.category === name)
  );
  const featured = category
    ? undefined
    : (summaries.find(({ featured }) => featured) ?? summaries[0]);

  return {
    category: category ?? null,
    categories,
    featured: featured ?? null,
    posts: summaries.filter(
      (post) => post !== featured && (!category || post.category === category)
    ),
    canonicalUrl: new URL('/blog', 'https://orvo.sh').href
  };
};

export { load, prerender };
