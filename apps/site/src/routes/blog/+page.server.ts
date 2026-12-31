import { BLOG_CATEGORIES, posts } from '$lib/server/blog';

import type { PageServerLoad } from './$types';

// Like documentation, blog content is prerendered from repository Markdown.
const prerender = true;

const load: PageServerLoad = () => {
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
  const featured = summaries.find(({ featured }) => featured) ?? summaries[0];

  return {
    categories,
    allCategories: BLOG_CATEGORIES,
    featured: featured ?? null,
    posts: summaries,
    canonicalUrl: new URL('/blog', 'https://orvo.sh').href
  };
};

export { load, prerender };
