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
    { label: 'Contact', url: '/contact/' },
  ],
  social: [],
  defaultOgImage: '/og-default.png',
  // No email address on the site: messages go through a Google Form. Paste its share link (https://forms.gle/...) here.
  contactFormUrl: 'https://forms.gle/2wE1RGYp3xgd5NRD8',
};
