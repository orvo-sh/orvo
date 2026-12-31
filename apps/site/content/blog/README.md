# Blog content

Each `*.md` file in this directory (except this README, which the loader excludes) is one post at `/blog/<file-name>`. The raw source (including front matter) is available at `/blog/<file-name>.md`, with the same draft visibility rules. Posts use the same front matter parser and `marked` + `highlight.js` pipeline as the docs.

## Front matter

```yaml
---
title: Example post title
description: One or two sentences shown on the index and in metadata.
date: 2026-01-15
author: Orvo team
category: Engineering
cover: trace
featured: true
draft: true
---
```

| Field         | Required | Notes                                                                                                                  |
| ------------- | -------- | ---------------------------------------------------------------------------------------------------------------------- |
| `title`       | Yes      | Sentence case. Rendered as the page `h1`; don't repeat it as a Markdown heading.                                       |
| `description` | Yes      | Used for the index summary and `<meta name="description">`.                                                            |
| `date`        | Yes      | `YYYY-MM-DD`. Posts sort newest first.                                                                                 |
| `updated`     | No       | `YYYY-MM-DD`. Set it when you meaningfully edit a published post. The sitemap uses it instead of `date`.               |
| `author`      | Yes      | A real name or `Orvo team`.                                                                                            |
| `category`    | Yes      | One of `Engineering`, `Guides`, or `Product`. Anything else won't appear under a category filter.                      |
| `featured`    | No       | `true` puts the post in the large slot on the unfiltered index. Otherwise the newest post is featured.                 |
| `draft`       | No       | `true` shows the post only in local dev (`pnpm --filter site dev`). Production builds omit it and its URL returns 404. |

A post can use a cover image from `static/blog/images/` with its actual dimensions and descriptive alt text:

```yaml
cover: /blog/images/example.webp
coverAlt: A concise description of the illustration.
coverWidth: 2400
coverHeight: 1260
```

The cover appears on the featured card and article. The optional shorthand `cover: trace` retains the existing product screenshot. Posts with no cover use the same text-only layout.

For editorial artwork, draw the cover with [`tools/illustrations`](../../../../tools/illustrations/README.md) and follow its art direction: vary the pastel wash and subject, use a few chunky textured marks, and keep illustrated diagrams distinct from actual product captures. Use real product UI for screenshots. Prefer 2400 × 1260 artwork exported to WebP, preserve the texture, and describe cover diagrams as illustrations rather than measured traces.

## Workflow

To add the first post (or any new post), create a `*.md` file in this directory with the front matter above. Like the docs: write the post on a branch with `draft: true`, preview it locally at `/blog`, ground every product claim in the current docs or code, then open a PR for review. Remove `draft` (or set it to `false`) in the PR that should publish it; the post goes live when that change merges and the site deploys.
