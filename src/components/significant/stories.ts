/** The silly studies. `plural` is for the verb: "Purple socks boost", "Whale song boosts". */
export interface Story {
  question: string;
  groups: [string, string];
  cause: string;
  plural: boolean;
  measures: [string, string, string];
}

export const STORIES: Story[] = [
  {
    question: 'Does whale song make people better at arithmetic?',
    groups: ['Whale song', 'Silence'], cause: 'Whale song', plural: false,
    measures: ['mental arithmetic', 'calculation speed', 'confidence in math'],
  },
  {
    question: 'Do purple socks improve your memory?',
    groups: ['Purple socks', 'White socks'], cause: 'Purple socks', plural: true,
    measures: ['memory for faces', 'memory for names', 'memory for phone numbers'],
  },
  {
    question: 'Does lemon tea make you more patient?',
    groups: ['Lemon tea', 'Plain water'], cause: 'Lemon tea', plural: false,
    measures: ['patience', 'creativity', 'sense of humor'],
  },
  {
    question: 'Do round clocks make people more punctual?',
    groups: ['Round clocks', 'Square clocks'], cause: 'Round clocks', plural: true,
    measures: ['punctuality', 'trust in strangers', 'appetite'],
  },
  {
    question: 'Does sitting next to a fern make you more polite?',
    groups: ['A fern', 'No fern'], cause: 'Sitting next to a fern', plural: false,
    measures: ['politeness', 'typing speed', 'handwriting'],
  },
];
