import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

// Each entry lives in its own folder: src/content/<collection>/<slug>/index.md
// (images sit next to index.md). A flat <slug>.md also works.
const idFromPath = ({ entry }: { entry: string }) =>
  entry.replace(/\\/g, '/').replace(/\/index\.mdx?$/, '').replace(/\.mdx?$/, '');

const blog = defineCollection({
  loader: glob({ pattern: '**/*.{md,mdx}', base: './src/content/blog', generateId: idFromPath }),
  schema: ({ image }) =>
    z.object({
      title: z.string(),
      description: z.string(),
      pubDate: z.coerce.date(),
      updatedDate: z.coerce.date().optional(),
      tags: z.array(z.string()).default([]),
      heroImage: image().optional(),
      heroImageAlt: z.string().optional(),
      draft: z.boolean().default(false),
    }),
});

const projects = defineCollection({
  loader: glob({ pattern: '**/*.{md,mdx}', base: './src/content/projects', generateId: idFromPath }),
  schema: ({ image }) =>
    z.object({
      title: z.string(),
      summary: z.string(),
      period: z.string().optional(),
      role: z.string().optional(),
      /** Short progress label, e.g. "Data collection", "Analysis", "Writing up". */
      status: z.string().optional(),
      tags: z.array(z.string()).default([]),
      links: z.array(z.object({ label: z.string(), url: z.string() })).default([]),
      cover: image().optional(),
      coverAlt: z.string().optional(),
      featured: z.boolean().default(false),
      order: z.number().default(0),
      draft: z.boolean().default(false),
    }),
});

export const collections = { blog, projects };
