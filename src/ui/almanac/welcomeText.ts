/**
 * The welcome page's text (FC-01, 5.11): the 3-panel welcome for new players and "What's new
 * in the Bud" for players of v0.2 and v0.3.0. Main chunk (Home shows it on first launch), so
 * it imports nothing heavy; the Almanac repeats it in First steps.
 */
import type { IconName } from '../components/icons';

export interface Panel {
  title: string;
  line: string;
  icon: IconName;
}

/** The 3-panel welcome on a new player's first launch. */
export const WELCOME: readonly Panel[] = [
  {
    title: 'Welcome to the garden',
    line: 'Sow a deck of spirits and rites, then walk the Moonpath, one duel after another.',
    icon: 'lotus',
  },
  {
    title: 'Shrines give energy',
    line: 'Play one shrine each turn. Its energy pays for your spirits, rites and talismans.',
    icon: 'shrine',
  },
  {
    title: 'Cards bud first',
    line: 'A cast card waits in the Bud, so the other side can answer. Short notes guide your first duels.',
    icon: 'bud',
  },
];

/** "What's new in the Bud": four lines and a link to the Almanac, for players of v0.2 and v0.3.0. */
export const WHATS_NEW = {
  title: "What's new in the Bud",
  lines: [
    'Cast cards, Spurs and abilities bud before they happen. The other side may slip in on top.',
    'Windsown cards go whenever you have a say. Handsown ones wait for your main phase.',
    'Two or more spirits can block one attacker together: a Thicket. When you attack into one, you choose the Rake.',
    'New: fresh card art, and the Almanac with every rule and the notes you meet in play.',
  ],
  icons: ['bud', 'windsown', 'thicket', 'almanac'] as readonly IconName[],
} as const;

/** The welcome page's buttons and link (labels: at most three words and 12 characters). */
export const WELCOME_UI = {
  next: 'Next',
  begin: 'Begin',
  skip: 'Skip',
  gotIt: 'Got it',
  openAlmanac: 'Read Almanac',
  /** The short What's new banner's link (P10-PROD-09): opens the card's four lines. */
  read: 'Read',
  /** Accessible name of the pager dots: "Page 2 of 3". */
  page: (n: number, of: number): string => `Page ${n} of ${of}`,
} as const;
