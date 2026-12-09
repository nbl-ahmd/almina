# Al Mina care & buying guides

A small static site: one Markdown file per guide, one list of guides, one page template.

```
guides.csv              the one list: slug, group, title, description, heading (row order = order on /guides)
blog/<slug>/index.md    the guide text (no front matter; the H1 comes from guides.csv)
blog/<slug>/*.webp      the guide's images
assets/                 Manrope font (OFL), logo, icons
tools/build-blog.py     the builder (Python 3.10+, standard library only)
tools/blog.css          the page styles, inlined into every page
public/                 build output, rebuilt from scratch on every run
```

## Build and preview

```bash
python3 guides-site/tools/build-blog.py --serve
```

That builds `public/` and serves it with clean URLs on http://localhost:8040/guides. Leave off `--serve` to build only.
The build stops with a clear error on a missing image, image without alt text, broken guide link, duplicate slug or a
slug that would shadow a storefront address (`/offers`, `/categories`, …). It warns about long titles and descriptions,
and about folders or images that aren't used.

## Add a guide

1. Add a row to `guides.csv`. Use an existing group to place it under that topic, or a new one to start a topic.
2. Create `blog/<slug>/index.md` and put its images next to it (WebP, about 480 px wide).
3. Run the build.

Markdown supports `##`/`###` headings, lists, tables, links, images, and three blocks:

```
::: products
![Product name](image.webp) /products/<product-path>
:::

::: tip Title          (green)    ::: warning Title   (amber)
Text                              Text
:::                               :::

-> [Shop sunscreens](/categories/sunscreen--6b0f04670ee7092514e26e47)
```

End each guide with a `## Common questions` section, one `### Question?` per entry with its answer below. The build
turns it into the page's FAQPage data (and warns when a guide has none). Every guide also gets BlogPosting data with
Al Mina Pharmacy as author and publisher, and a Home › Guides › guide breadcrumb.

Links starting with `/` go to the store unless they name a guide. Product cards link to the product page and don't
show prices, so a guide never shows a stale price.

## What the build writes

`public/<slug>.html` for each guide, `public/guides.html`, `public/sitemap.xml`, `public/robots.txt`,
`public/llms.txt`, and the images under `public/img/<slug>/`.

`robots.txt` welcomes search engines and the AI search and browsing bots (OAI-SearchBot, ChatGPT-User, Claude-SearchBot,
Claude-User, PerplexityBot, Perplexity-User) and refuses the training and bulk crawlers. The refused list is read from the
storefront's `refusedCrawlerTokens` (`apps/web/src/lib/security/search-bots.ts`), so add a crawler there once.
robots.txt only asks: the storefront's server enforces the list, a plain static host does not.

## Before publishing on alminapharmacy.com

The storefront (Next.js, `apps/web`) already serves `/sitemap.xml` and `/robots.txt` for the whole domain. If the
guides go on the same domain, don't copy this site's `sitemap.xml` or `robots.txt` over those: add the guide URLs to
the storefront sitemap (or list this one as a second sitemap) and keep the storefront's robots rules. The host must
serve `/guides/<slug>` from `guides/<slug>.html` (Vercel `cleanUrls: true`). The existing `/health-guides` page should then
link or redirect to `/guides`.

## Serving from the storefront

Run `python3 tools/build-blog.py --next` to export the pages into `apps/web`. See `docs/migration/GUIDES_2026-12-09.md`.
