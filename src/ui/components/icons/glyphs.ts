/**
 * Which icon stands for which keyword, element and emoji glyph (AU-03). The game's data and
 * copy keep their emoji (they are the frozen Drop 1 strings: KEYWORD_INFO, ELEMENT_INFO, the
 * copy module); the UI draws the icon instead wherever it shows one of them.
 */
import type { Element, Keyword } from '../../../engine/types';
import type { IconName } from './iconData';

/** The icon of each keyword (all 18). */
export const KEYWORD_ICON: Record<Keyword, IconName> = {
  swift: 'swift',
  drift: 'drift',
  canopy: 'canopy',
  rooted: 'rooted',
  overgrow: 'overgrow',
  venom: 'blightsting',
  lifebond: 'heartsap',
  vigil: 'unbowed',
  quickstrike: 'whipcrack',
  ward: 'veiled',
  twinstrike: 'shears',
  everlasting: 'everlasting',
  phantom: 'phantom',
  dread: 'looming',
  thorns: 'nettle',
  kindle: 'riteflare',
  perennial: 'perennial',
  windsown: 'windsown',
};

/** The icon of each element. */
export const ELEMENT_ICON: Record<Element, IconName> = {
  bloom: 'bloom',
  tide: 'tide',
  shade: 'shade',
  ember: 'ember',
  stone: 'stone',
};

/**
 * Emoji (and a few text symbols) the UI shows as icons, by what they mean in this game (0b's
 * glyph column, 5.5's reason glyphs, the duel bars and the meta screens). Keys are written
 * without the emoji variation selector (U+FE0F); lookups strip it.
 */
const GLYPH_ICON: Record<string, IconName> = {
  // the Bud, timing and stops (0b)
  '🌬': 'windsown',
  '✴': 'spur',
  '🤏': 'nip',
  '🍂': 'drop',
  '✋': 'slipIn',
  '🌙': 'tillDawn',
  '☀': 'handsown',
  '💤': 'arrived',
  // reason glyphs (5.5)
  '💧': 'thirst',
  '🎯': 'target',
  // keyword glyphs that show outside a keyword chip
  '🌵': 'nettle',
  '🔁': 'perennial',
  '🕯': 'riteflare',
  // elements (ELEMENT_INFO)
  '🌸': 'bloom',
  '🌊': 'tide',
  '🌑': 'shade',
  '🔥': 'ember',
  '🪨': 'stone',
  // counters, bars and duel notices
  '❤': 'life',
  '✨': 'energy',
  '🥀': 'fallen',
  '🪷': 'lotus',
  '⛩': 'shrine',
  '◈': 'talisman',
  '✦': 'rite',
  '⏳': 'extraTurn',
  '📜': 'log',
  '☰': 'menu',
  '⚔': 'attack',
  '🛡': 'block',
  '🎴': 'deck',
  '🏡': 'home',
  '🔍': 'search',
  '🩸': 'offer',
  '🌀': 'whirl',
  // meta screens
  '📖': 'herbarium',
  '⚙': 'settings',
  '🌱': 'sprout',
  '🏆': 'cup',
  '🎲': 'reseed',
  '🎁': 'gift',
  '✂': 'prune',
  '🔒': 'lock',
  '🔓': 'unlock',
  '👑': 'crown',
  '🃏': 'cards',
  '↶': 'undo',
};

const VS16 = /\uFE0F/g;

/** The icon drawn for an emoji glyph, or null when the glyph keeps its emoji (relics, opponents, card art). */
export function glyphIcon(glyph: string): IconName | null {
  return GLYPH_ICON[glyph.replace(VS16, '')] ?? null;
}

/** Every glyph the UI draws as an icon (for tests and the smoke's emoji check). */
export function iconGlyphs(): string[] {
  return Object.keys(GLYPH_ICON);
}

const GLYPH_RE = new RegExp(
  `(${Object.keys(GLYPH_ICON)
    .sort((a, b) => b.length - a.length)
    .map((g) => g.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|')})\\uFE0F?`,
  'gu',
);

/** A string split into text and icons: "Elk falls 🥀" → ["Elk falls ", { icon: 'fallen' }]. */
export function iconParts(text: string): Array<string | { icon: IconName }> {
  const out: Array<string | { icon: IconName }> = [];
  let last = 0;
  GLYPH_RE.lastIndex = 0;
  for (let m = GLYPH_RE.exec(text); m; m = GLYPH_RE.exec(text)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push({ icon: GLYPH_ICON[m[1]] });
    last = m.index + m[0].length;
  }
  if (last < text.length || out.length === 0) out.push(text.slice(last));
  return out;
}
