import type { SiteConfig } from './types';

// Published as a GitHub Pages user site (repo: nonsvntLeoneshaec/nonsvntLeoneshaec.github.io).
export const site: SiteConfig = {
  name: 'ZHU HONGYU',
  title: 'PhD student in cognitive psychology',
  tagline: 'I study how prediction and confidence shape what we see, feel, and come to know.',
  url: 'https://nonsvntleoneshaec.github.io',
  nav: [
    { label: 'Blog', url: '/blog/' },
    { label: 'Projects', url: '/projects/' },
    { label: 'Photos', url: '/photos/' },
    { label: 'About', url: '/about/' },
  ],
  social: [],
  defaultOgImage: '/og-default.png',
};
