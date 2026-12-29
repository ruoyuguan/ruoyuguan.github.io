# ruoyuguan.github.io

Source code of Ruo-Yu Guan's personal website: <https://ruoyuguan.github.io>

Built with [Jekyll](https://jekyllrb.com/) using the [Academic Pages](https://github.com/academicpages/academicpages.github.io) template, hosted on GitHub Pages.

**Maintenance entry:** [网站维护指南 / MAINTENANCE.md](MAINTENANCE.md) — includes photography drafts, source editing links, local preview, publication metadata, image generation and CV export.

## Content structure

| Directory | Content |
|---|---|
| `_pages/about.md` | Homepage: personal introduction |
| `_pages/research.md` | Research overview |
| `_pages/cv.md` | CV |
| `_publications/` | Journal articles (`category: manuscripts`) and preprints (`category: preprints`) |
| `_talks/` | Oral and poster presentations |
| `_posts/` | Blog posts |
| `_portfolio/` | Photography archive (temporarily offline; local preview retained) |
| `files/` | Downloadable files (PDFs, BibTeX) — served at `/files/` |
| `images/` | Images |
| [_pages/lab.html](_pages/lab.html), [_data/lab.yml](_data/lab.yml) | Lab and project links |
| [cosmic-sound-archive/](cosmic-sound-archive/) | Static files for The Milky Way |
| [_includes/styles/](_includes/styles/) | Native styles assembled into the existing theme stylesheet |
| `_data/navigation.yml` | Header navigation links |
| `_config.yml` | Site-wide settings (author, analytics, SEO) |

## Updating content

- **New publication**: add a Markdown file to `_publications/` following the existing entries' front matter (`category: manuscripts` for journal articles, `category: preprints` for arXiv preprints). Put the BibTeX file in `files/` and reference it with `bibtexurl`.
- **New presentation**: add a Markdown file to `_talks/` (filename must start with the presentation date, `YYYY-MM-DD-...`). Slides/posters go to `files/`, preview images to `images/`.
- **New blog post**: add a Markdown file to `_posts/` (filename `YYYY-MM-DD-....md`).
- **Photography**: the public section is temporarily offline. Its pages, originals and WebP assets are excluded from production; source files and local preview remain available. An entry's `published: true` does not override the collection-wide exclusion. See the [maintenance, preview and restoration guide](MAINTENANCE.md#photography). Files in this public repository remain publicly accessible.

## Deployment

[GitHub Actions](.github/workflows/pages.yml) validates pushes and pull requests. Only the latest verified commit on the master branch can publish to GitHub Pages. The deployment uses the artifact that passed validation. Keep the publishing source set to GitHub Actions.

## Analytics & search

- Google Analytics 4 is configured but only loads after a visitor opts in on the Privacy page.
- Google Search Console verification file: `google0e0d4fbd93fdf402.html` in the repo root — **do not delete** (needed to keep the Search Console verification valid).

## Notes

- Do not commit `files/IMG_0042.JPG` (full-resolution original photo; excluded via `.gitignore`).
- Math in posts/publications: use `$...$` / `$$...$$` delimiters (MathJax 3). Publications enable math by default; other pages need `math: true`. Avoid `\(...\)` which kramdown mangles.
