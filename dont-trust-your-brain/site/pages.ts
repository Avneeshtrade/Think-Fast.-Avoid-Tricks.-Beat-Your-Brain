/**
 * The website pages around the game. Each one is a real, crawlable HTML file
 * (about.html, privacy.html …) built by site/plugin.ts from site/pages/<slug>.html.
 * Ads are only ever placed on `guide` pages, never on `info` pages.
 */
export interface SitePage {
  slug: string;
  kind: 'info' | 'guide';
  title: string;
  description: string;
}

export const INFO_PAGES: readonly SitePage[] = [
  { slug: 'about', kind: 'info', title: 'About Us', description: "What Don't Trust Your Brain is, how a round works and how the questions are made." },
  { slug: 'contact', kind: 'info', title: 'Contact Us', description: 'Report a wrong question, ask about your account or send feedback.' },
  { slug: 'privacy', kind: 'info', title: 'Privacy Policy', description: 'What data the game stores, why, how advertising cookies work and what you can ask us to do.' },
  { slug: 'terms', kind: 'info', title: 'Terms of Use', description: 'The simple rules for playing the game and using the leaderboard.' },
  { slug: 'guides', kind: 'info', title: 'Brain Guides', description: 'Short reads on trick questions, illusions, memory and mental maths.' },
];

export const GUIDES: readonly SitePage[] = [
  {
    slug: 'guide-trick-questions',
    kind: 'guide',
    title: 'Why Smart People Fall for Trick Questions',
    description: 'How a quick first answer sneaks past careful thinking, and a five-second habit that catches it.',
  },
  {
    slug: 'guide-optical-illusions',
    kind: 'guide',
    title: 'Seven Optical Illusions and What They Reveal',
    description: 'Müller-Lyer, Ponzo, Ebbinghaus, café wall and more, with a way to check each one.',
  },
  {
    slug: 'guide-memory-chunking',
    kind: 'guide',
    title: 'How to Remember a Sequence in Three Seconds',
    description: 'Chunking, rhythm and anchors: practical ways to hold numbers and words in your head.',
  },
  {
    slug: 'guide-mental-maths-traps',
    kind: 'guide',
    title: 'Mental Maths Traps and How to Avoid Them',
    description: 'Order of operations, percentages, rates and doubling: four traps with worked examples.',
  },
  {
    slug: 'guide-scoring-strategy',
    kind: 'guide',
    title: 'How Scoring Works and How to Score More',
    description: 'Points, streak bonuses and why two players with nine right answers can get different scores.',
  },
];

export const ALL_PAGES: readonly SitePage[] = [...INFO_PAGES, ...GUIDES];
