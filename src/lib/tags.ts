/**
 * Tag rules (see docs/SKELETON.md §3):
 * trim → lowercase → spaces to hyphens → drop anything that is not a–z, 0–9 or "-".
 * "Astro" and "astro", "Machine Learning" and "machine-learning" are the same tag.
 */
export function tagSlug(tag: string): string {
  return tag
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

export function tagHref(tag: string): string {
  return `/tags/${tagSlug(tag)}/`;
}

export interface TagInfo {
  slug: string;
  /** Display label: the first spelling seen. */
  label: string;
  posts: number;
  projects: number;
}

/** Collect every tag with post / project counts, sorted by total count then label. */
export function collectTags(postTags: string[][], projectTags: string[][]): TagInfo[] {
  const map = new Map<string, TagInfo>();
  const add = (tags: string[], kind: 'posts' | 'projects') => {
    for (const tag of new Set(tags.map((t) => t.trim()))) {
      const slug = tagSlug(tag);
      if (!slug) continue;
      const info = map.get(slug) ?? { slug, label: tag, posts: 0, projects: 0 };
      info[kind] += 1;
      map.set(slug, info);
    }
  };
  postTags.forEach((tags) => add(tags, 'posts'));
  projectTags.forEach((tags) => add(tags, 'projects'));
  return [...map.values()].sort(
    (a, b) => b.posts + b.projects - (a.posts + a.projects) || a.label.localeCompare(b.label),
  );
}
