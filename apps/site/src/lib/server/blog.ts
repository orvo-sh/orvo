import { dev } from '$app/environment';
import { parseFrontMatter } from '$lib/utils/parse-front-matter';

const BLOG_CATEGORIES = ['Engineering', 'Guides', 'Product'] as const;

// README.md documents the content workflow and is not a post.
const blogSources = import.meta.glob(['/content/blog/*.md', '!/content/blog/README.md'], {
  query: '?raw',
  import: 'default',
  eager: true
}) as Record<string, string>;

const posts = Object.entries(blogSources)
  .map(([path, source]) => {
    const { meta, content } = parseFrontMatter<{
      title: string;
      description: string;
      date: string;
      /** YYYY-MM-DD of the last meaningful edit after publishing. Published in the sitemap. */
      updated?: string;
      author: string;
      category: (typeof BLOG_CATEGORIES)[number];
      cover?: string;
      coverAlt?: string;
      coverWidth?: number;
      coverHeight?: number;
      featured?: boolean;
      draft?: boolean;
    }>(source);

    const { cover, coverAlt, coverWidth, coverHeight, ...post } = meta;
    const image =
      cover === 'trace'
        ? {
            src: '/docs/screenshots/product/traces-checkout.webp',
            alt: 'Orvo trace waterfall showing a checkout request across services and spans',
            width: 2810,
            height: 1600
          }
        : cover && coverAlt && coverWidth && coverHeight
          ? { src: cover, alt: coverAlt, width: coverWidth, height: coverHeight }
          : undefined;
    return {
      ...post,
      cover: image,
      featured: post.featured ?? false,
      draft: post.draft ?? false,
      slug: path.replace('/content/blog/', '').replace(/\.md$/, ''),
      readingMinutes: Math.max(1, Math.round(content.split(/\s+/).filter(Boolean).length / 225)),
      content
    };
  })
  // Drafts are local-only: production builds never list or render them.
  .filter(({ draft }) => dev || !draft)
  .sort(
    (left, right) => right.date.localeCompare(left.date) || left.slug.localeCompare(right.slug)
  );

export { BLOG_CATEGORIES, blogSources, posts };
