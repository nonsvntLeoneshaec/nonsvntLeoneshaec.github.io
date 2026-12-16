import { getCollection, type CollectionEntry } from 'astro:content';
import type { PostSummary, ProjectSummary } from '../types';

/** Drafts show up in `astro dev` but never in the production build. */
const isVisible = (data: { draft: boolean }) => import.meta.env.DEV || !data.draft;

export type PostEntry = CollectionEntry<'blog'>;
export type ProjectEntry = CollectionEntry<'projects'>;

/** Posts, newest first. */
export async function getPosts(): Promise<PostEntry[]> {
  const posts = await getCollection('blog', ({ data }) => isVisible(data));
  return posts.sort((a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf());
}

/** Projects: by `order` (ascending), then title. */
export async function getProjects(): Promise<ProjectEntry[]> {
  const projects = await getCollection('projects', ({ data }) => isVisible(data));
  return projects.sort((a, b) => a.data.order - b.data.order || a.data.title.localeCompare(b.data.title));
}

export function toPostSummary(entry: PostEntry): PostSummary {
  const { title, description, pubDate, updatedDate, tags } = entry.data;
  return { slug: entry.id, title, description, pubDate, updatedDate, tags };
}

export function toProjectSummary(entry: ProjectEntry): ProjectSummary {
  const { title, summary, period, role, status, tags, links, cover, coverAlt } = entry.data;
  return { slug: entry.id, title, summary, period, role, status, tags, links, cover, coverAlt };
}
