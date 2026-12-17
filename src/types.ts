import type { ImageMetadata } from 'astro';

export interface Link {
  label: string;
  url: string;
}

export interface PostSummary {
  slug: string;
  title: string;
  description: string;
  pubDate: Date;
  updatedDate?: Date;
  tags: string[];
}

export interface ProjectSummary {
  slug: string;
  title: string;
  summary: string;
  period?: string;
  role?: string;
  status?: string;
  tags: string[];
  links: Link[];
  cover?: ImageMetadata;
  coverAlt?: string;
}

export interface SiteConfig {
  name: string;
  title: string;
  tagline: string;
  url: string;
  nav: Link[];
  social: Link[];
  defaultOgImage: string;
  /** Public link to the Google Form used for messages. Empty until the form exists. */
  contactFormUrl: string;
}
