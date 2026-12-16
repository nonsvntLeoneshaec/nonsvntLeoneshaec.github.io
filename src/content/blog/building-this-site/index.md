---
title: Building this site
description: Why this site is a plain static build, and how two AI assistants split the work.
pubDate: 2026-12-16
tags: [Astro, Web]
---

I wanted a place for research updates and notes that I could leave alone for months and pick back up without fixing anything. That ruled out most of the usual options.

## Why static

A static site has nothing to patch and nothing to keep running. Adding a post means adding a Markdown file, then pushing it to GitHub.[^1]

> The best maintenance plan is having very little to maintain.

### The stack

1. **Astro** turns Markdown into plain HTML pages
2. **Plain CSS** with design tokens: no framework to upgrade
3. **GitHub Pages** hosts it for free and redeploys on every push

The pages send no JavaScript to the browser at all. Dark mode follows your system setting, and the table of contents is a plain `<details>` element.

## Who did what

Design and implementation were split between two AI assistants:

| Part | Done by |
|---|---|
| Structure, content schema, routing | Claude (Claude Code) |
| Visual design, layout, CSS | Gemini (web app) |
| Wiring the two together, fixes | Claude |
| Decisions and content | Me |

I wrote the specification first, including the exact data each component receives. That let the design come back as files that dropped straight into place. The integration found two spacing bugs, both caused by CSS rules with the same specificity overriding each other.

## Tags

Tags are normalized, so `Time perception` and `time-perception` are the same tag:

```ts
export function tagSlug(tag: string): string {
  return tag.trim().toLowerCase().replace(/\s+/g, '-');
}
```

[^1]: A GitHub Actions workflow builds and publishes the site.
