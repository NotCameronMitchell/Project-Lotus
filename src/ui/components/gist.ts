/**
 * P5-PROD-05 (WP-20): the compact face's summary (plan LR-12), a terse gist of the card's first
 * rules line in at most two lines at 11 px.
 *
 * The gist is the card's own rules text (`describeCard`, which the templates build from the
 * card's effect data) made shorter by fixed rewrites: short trigger labels for small cards
 * ("Arrives:", "After a rite:", "At dawn:"; the Almanac's Labels entry names them), "Deal 2 to
 * an enemy spirit", digits for counts, no "permanently" (a buff without "this turn" lasts).
 * Every rewrite keeps the meaning; the full text is one tap away (the preview and the details).
 *
 * Words keep one meaning (P10-PROD-02): "enemy" alone is a spirit or the player, as on the
 * card ("Deal 4 to an enemy"); the tighter wording says "foe spirit" for a spirit and "foe"
 * for the player, never a bare "enemy" for a spirit.
 *
 * It is set from the face's width alone, with a table of the UI font's advances (no measuring,
 * so a re-render never reads layout, PF-01). The tries, in order: the terse line; a tighter
 * line (shorter phrases, sentences joined by commas); the tighter first sentence with every
 * cost and drawback kept ("You lose 2 life", "Offer up …", "foe gains 3 life"; a first
 * sentence that is a cost keeps the effect it pays for); and last, the tighter line cut at a
 * word with an ellipsis, its drawbacks still kept whole after the cut. A drawback on a later
 * rules line ("Enters exhausted", "At dawn: Offer up …") follows the gist after a " · " on
 * every try (CONTENT-02); a Spur's cost on a later line does not (the Spur is a choice). CSS
 * clamps the box as a safety net, in case a phone's font runs wider than the table.
 */
import { cardTypeLine, describeCard, orderedKeywords } from '../../data';
import { KEYWORD_INFO } from '../../engine';
import type { CardDef } from '../../engine';

/** The summary's size and weight (card.css `.card-summary`: 11 px, 650) and its usual lines. */
export const GIST_PX = 11;
export const GIST_LINES = 2;

/**
 * Advance widths (em) of the UI sans at weight 650, measured in Chromium from Inter (system-ui
 * here; SF Pro on iPhone runs a touch narrower). Unknown characters count as wide.
 */
const ADVANCE: Readonly<Record<string, number>> = {
  a: 0.58, b: 0.63, c: 0.59, d: 0.63, e: 0.6, f: 0.4, g: 0.63, h: 0.62, i: 0.27, j: 0.27, k: 0.58, l: 0.27, m: 0.91,
  n: 0.62, o: 0.61, p: 0.63, q: 0.63, r: 0.41, s: 0.56, t: 0.37, u: 0.62, v: 0.6, w: 0.85, x: 0.58, y: 0.6, z: 0.57,
  A: 0.75, B: 0.66, C: 0.74, D: 0.72, E: 0.61, F: 0.59, G: 0.75, H: 0.75, I: 0.28, J: 0.58, K: 0.72, L: 0.57, M: 0.93,
  N: 0.76, O: 0.77, P: 0.65, Q: 0.78, R: 0.66, S: 0.65, T: 0.67, U: 0.73, V: 0.75, W: 1.04, X: 0.74, Y: 0.73, Z: 0.66,
  '0': 0.67, '1': 0.43, '2': 0.63, '3': 0.65, '4': 0.68, '5': 0.64, '6': 0.65, '7': 0.58, '8': 0.65, '9': 0.65,
  ' ': 0.24, '-': 0.47, "'": 0.34, '’': 0.31, ',': 0.33, '.': 0.33, '!': 0.34, '?': 0.56, ':': 0.33, '/': 0.39,
  '+': 0.68, '−': 0.68, '(': 0.38, ')': 0.38, '&': 0.67, '·': 0.33, '…': 0.9,
};
const WIDE = 0.72;
/** The estimate's margin over the table (rounding, kerning, a slightly wider phone font). */
const SAFETY = 1.03;

/** A text's width (px) at `px` in the summary's face. */
export function gistTextWidth(text: string, px = GIST_PX): number {
  let em = 0;
  for (const ch of text) em += ADVANCE[ch] ?? WIDE;
  return em * px * SAFETY;
}

/** The width of a compact face whose width the CSS sets (the dev gallery's grid): the narrowest phone's. */
export const GIST_DEFAULT_CARD_W = 104;

/**
 * The summary's text room (px) on a compact face `cardW` wide: the frame's content box (93.2%
 * of the card, card.css), less the plate's margins (2cqw a side) and padding (1.6cqw a side),
 * less the timing frame's 3 px bar when the face has one.
 */
export function gistRoom(cardW: number, timingBar: boolean): number {
  const box = cardW * 0.932;
  return box - (box / 100) * (4 + 3.2) - (timingBar ? 3 : 0);
}

/** The lines a text wraps to in `room` px (greedy, between words), at `px`; a word wider than a line takes one. */
export function wrapGist(text: string, room: number, lead = 0, px = GIST_PX): string[] {
  const words = text.split(' ').filter(Boolean);
  const lines: string[] = [];
  let line = '';
  let used = lead;
  const space = gistTextWidth(' ', px);
  for (const w of words) {
    const ww = gistTextWidth(w, px);
    if (line && used + space + ww > room) {
      lines.push(line);
      line = w;
      used = ww;
    } else {
      used += (line ? space : 0) + ww;
      line = line ? `${line} ${w}` : w;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** Whether a text fits the summary's two lines (and no word is wider than a line). */
export function gistFits(text: string, room: number, lead = 0, px = GIST_PX, maxLines = GIST_LINES): boolean {
  const lines = wrapGist(text, room, lead, px);
  if (lines.length > maxLines) return false;
  return lines.every((l, i) => (i === 0 ? lead : 0) + gistTextWidth(l, px) <= room + 0.01);
}

/**
 * Short trigger labels for small cards (the Bud rows say "On arrival", "At dawn"…; the
 * Almanac's Labels entry names these short forms, P10-PROD-08). "At dawn" stays whole: a bare
 * "Dawn" reads as the step.
 */
const LABELS: Array<[RegExp, string]> = [
  [/^On arrival and whenever (?:another|a) spirit you control falls:/, 'Arrives, spirit falls:'],
  [/^On arrival:/, 'Arrives:'],
  [/^On fall:/, 'Falls:'],
  [/^On strike:/, 'Strikes:'],
  [/^When attacking:/, 'Attacks:'],
  [/^At dawn:/, 'At dawn:'],
  [/^After each rite you cast unfurls:/, 'After a rite:'],
  [/^Whenever (?:another|a) spirit arrives under your control:/, 'Spirit joins:'],
  [/^Whenever (?:another|a) spirit you control falls:/, 'Spirit falls:'],
];

/** The trigger labels the summary uses (for the copy tests and R2's names list). */
export const GIST_LABELS: readonly string[] = LABELS.map(([, l]) => l);

/** A rules line's trigger label (as printed, before shortening) and a Spur's cost label. */
const LABEL_RE = /^((?:On|When|Whenever|At|After)\b[^:]{0,70}:|Spur[^:]{0,40}:)\s*/u;

const NUMBERS: Record<string, string> = { two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10' };
const NUM = '(two|three|four|five|six|seven|eight|nine|ten)';

/**
 * Phrases the terse line shortens (both tries). Each keeps the meaning: the full text is in the
 * preview and the details.
 */
const TERSE: Array<[RegExp, string]> = [
  [/^Exhaust it for 1 /, 'Gives 1 '],
  [/\bDeal (\d+) damage to\b/g, 'Deal $1 to'],
  [/\btarget exhausted enemy spirit\b/g, 'an exhausted enemy spirit'],
  [/\btarget (enemy|friendly) spirit\b/g, 'a $1 spirit'],
  [/\btarget spirit\b/g, 'a spirit'],
  [/\btarget enemy\b/g, 'an enemy'],
  [/\bany target\b/g, 'anything'],
  [/\bTarget (enemy|friendly) spirit\b/g, 'A $1 spirit'],
  [/\bTarget spirit\b/g, 'A spirit'],
  [/\bTarget exhausted enemy spirit\b/g, 'An exhausted enemy spirit'],
  [/\ba enemy\b/g, 'an enemy'],
  [/\bA enemy\b/g, 'An enemy'],
  [/\btarget budding\b/g, 'a budding'],
  [/ (\d+\/\d+) (?:Bloom|Tide|Shade|Ember|Stone) (\w+) token(s?)\b/g, ' $1 $2$3'],
  [/ (\d+\/\d+) (\w+) token(s?)\b/g, ' $1 $2$3'],
  [/\bEach other spirit you control gets\b/g, 'Your other spirits get'],
  [/\bEach spirit you control gets\b/g, 'Your spirits get'],
  [/\bEach other spirit you control gains\b/g, 'Your other spirits gain'],
  [/\bEach spirit you control gains\b/g, 'Your spirits gain'],
  [/\b(Your (?:other )?spirits get [^.]*?) and gains\b/g, '$1 and gain'],
  [/\beach other spirit you control\b/g, 'your other spirits'],
  [/\beach spirit you control\b/g, 'your spirits'],
  [/^Other (\w+ )?spirits you control get\b/, 'Your other $1spirits get'],
  [/^(\w+ )?[Ss]pirits you control get\b/, 'Your $1spirits get'],
  [/ permanently\b/g, ''],
  [/\bPut a random (\w+) card and a random (\w+) card from your deck into your hand\b/g, 'Find a random $1 and a random $2'],
  [/\bPut a random (\w+) card from your deck into your hand\b/g, 'Find a random $1 in your deck'],
  [/\bReturn a random spirit card from your Fallen pile to your hand\b/g, 'Return a random spirit from your Fallen pile to hand'],
  [/\bOffer up your weakest (other )?spirit \(tokens first\)/g, 'Offer up your weakest $1spirit'],
  [/\bOffer up your (\w+) weakest (other )?spirits \(tokens first\)/g, 'Offer up your $1 weakest $2spirits'],
  [/\bto its owner's hand\b/g, 'to hand'],
  [/\bYour opponent loses (\d+) life and you gain \1 life\b/g, 'Opponent loses $1, you gain $1'],
  [/\bYour opponent\b/g, 'Opponent'],
  [/\byour opponent\b/g, 'the opponent'],
  [/\bunless its caster stakes (\d+)\b/g, 'unless its caster stakes $1'],
];

/**
 * Shorter still, for the tighter tries: one sentence at a time, each to the shortest wording
 * that still says what the card does. Counts become digits afterwards.
 */
const TIGHT: Array<[RegExp, string]> = [
  // energy lines (shrines and energy talismans)
  [/^Gives 1 (\w+ or \w+ energy|energy of any element)$/, '1 $1'],
  // cards and life
  [new RegExp(`^Draw ${NUM} cards$`), 'Draw $1'],
  [/^You lose (\d+) life$/, 'Lose $1 life'],
  [/^Opponent loses (\d+), you gain \1$/, 'Steal $1 life'],
  [/^Opponent loses (\d+) life$/, 'Foe loses $1'],
  [/^Opponent discards a card at random$/, 'Foe discards a card'],
  [new RegExp(`^Opponent discards ${NUM} cards at random$`), 'Foe discards $1'],
  [/^Deal (\d+) to the opponent$/, 'Deal $1 to foe'],
  [/^Opponent gains (\d+) life$/, 'Foe gains $1 life'],
  // spirits made
  [new RegExp(`\\bSummon ${NUM} (\\d+/\\d+) \\w+? with (\\w+)\\b`, 'g'), 'Summon $1 $3 $2s'],
  [/\bSummon a (\d+\/\d+) \w+ with (\w+)\b/g, 'Summon a $2 $1'],
  [new RegExp(`\\b${NUM} (\\d+/\\d+) \\w+?s with (\\w+)\\b`, 'g'), '$1 $3 $2s'],
  [/\ba (\d+\/\d+) \w+ with (\w+)\b/g, 'a $2 $1'],
  [new RegExp(`\\bSummon ${NUM} (\\d+/\\d+) \\w+?s\\b`, 'g'), 'Summon $1 $2s'],
  [/\bSummon a (\d+\/\d+) \w+\b/g, 'Summon a $1'],
  // stats
  [/^A friendly spirit gets /, 'Friendly spirit '],
  [/^A friendly spirit gains /, 'Friendly spirit gains '],
  [/^An enemy spirit gets /, 'Foe spirit '],
  [/^Your spirits get /, 'Your spirits '],
  [/^Your other spirits get /, 'Your others '],
  [/^Your other spirits gain /, 'Your others gain '],
  [/^Your other (\w+) spirits get /, 'Your other $1 '],
  [/^Your (\w+) spirits get /, 'Your $1 spirits '],
  [/^Each spirit gets /, 'Every spirit '],
  [/^This spirit gets /, 'Gets '],
  [/^This spirit gains /, 'Gains '],
  [/^(\S+(?: \S+)* [+-]\d+\/[+-]\d+) and gains? (\w+)/, '$1, $2'],
  // spirits moved, exhausted, destroyed (headline style: no article)
  // A spirit of the foe stays a "foe spirit": a bare "enemy" is a spirit or the player
  // ("Deal 4 to an enemy"), so the tight wording never drops "spirit" (P10-PROD-02).
  [/^Return an enemy spirit to hand$/, 'Return foe spirit to hand'],
  [/^Exhaust an enemy spirit$/, 'Exhaust foe spirit'],
  [/^Exhaust a random enemy spirit$/, 'Exhaust random foe spirit'],
  [/^Destroy an enemy spirit with power (\d+) or less$/, 'Destroy foe spirit, power ≤$1'],
  [/^Destroy an enemy spirit$/, 'Destroy foe spirit'],
  [/^Destroy an exhausted enemy spirit$/, 'Destroy exhausted foe spirit'],
  [/^Deal (\d+) to an enemy spirit$/, 'Deal $1 to foe spirit'],
  [/^Deal (\d+) to a random enemy spirit$/, 'Deal $1 to random foe spirit'],
  [/^Deal (\d+) to a random enemy spirit, twice$/, 'Deal $1 to random foe spirit, twice'],
  [/^Deal (\d+) to an exhausted enemy spirit$/, 'Deal $1 to exhausted foe spirit'],
  [/^Deal (\d+) to each enemy spirit$/, 'Deal $1 to each foe spirit'],
  [/^Exhaust each enemy spirit$/, 'Exhaust each foe spirit'],
  [/^Return each enemy spirit to hand$/, 'Return each foe spirit to hand'],
  [/^An exhausted enemy spirit gets /, 'Exhausted foe spirit '],
  // cards found and returned
  [/^Find a random (\w+) in your deck$/, 'Find a random $1'],
  [/^Return a random spirit from your Fallen pile to hand$/, 'Fallen pile spirit to hand'],
  [/^Put a shrine from your deck into play exhausted$/, 'Extra shrine, exhausted'],
  [/^Put a shrine from your deck into play$/, 'Extra shrine from deck'],
  [new RegExp(`^Put ${NUM} shrines from your deck into play exhausted$`), '$1 extra shrines, exhausted'],
  [/^Offer up your weakest (other )?spirit$/, 'Offer up weakest'],
  [new RegExp(`^Offer up your ${NUM} weakest (other )?spirits$`), 'Offer up $1 weakest'],
  // the rest
  [/^Nip a budding rite unless its caster stakes (\d+)$/, 'Nip a rite (Stake $1)'],
  [/^Nip a budding rite that costs (\d+) or less$/, 'Nip a rite costing $1 or less'],
  [/^Take an extra turn after this one$/, 'Take an extra turn'],
  [/^Gain (\d+) (\w+) energy and (\d+) (\w+) energy this turn$/, 'Gain $1 $2 and $3 $4 energy'],
  [/^Nip a budding rite that targets a spirit you control$/, 'Nip a rite aimed at your spirit'],
  [/^Find a random (\w+) and a random (\w+)$/, 'Find random $1 and $2'],
  [/^(Gain \d+ (?:\w+ )?energy(?: of any element)?) this turn$/, '$1'],
  [/^Each player shuffles their hand and Fallen pile into their deck, then draws (\w+) cards$/, 'All reshuffle, draw $1'],
];

/** Words a later sentence may start with lowercase when sentences are joined by commas. */
const LOWER_OK = /^(Draw|Gain|Deal|Exhaust|Destroy|Return|Summon|Find|You|Your|Opponent|Foe|Each|Put|Take|Offer|Nip|Heal|Lose|Gets|Gains|Steal|Extra|A|An|This|It|Its|They|Their)\b/;

/**
 * A drawback a summary keeps even when it drops a rider: a cost you pay, or a gift to the
 * opponent (P10-PROD-02).
 */
const DRAWBACK = /^(?:You lose|Lose \d|Offer up|Foe gains|Opponent gains)/;

/**
 * The shortest wordings, tried before a cut (CONTENT-02, CONTENT-03): a gift to the foe, and a
 * dual shrine's energy (its face shows the elements; "energy" is what a shrine gives).
 */
const SHORTEST: Array<[RegExp, string]> = [
  [/^Foe gains (\d+) life$/, 'Foe +$1 life'],
  [/^1 (\w+ or \w+) energy$/, '1 $1'],
];

/** A later rules line that is a drawback on its own. */
const ENTERS_EXHAUSTED = /^Enters exhausted\.?$/;

function rewrite(text: string, rules: ReadonlyArray<[RegExp, string]>): string {
  let out = text;
  for (const [re, to] of rules) out = out.replace(re, to);
  return out;
}

const digits = (s: string): string => s.replace(new RegExp(`\\b${NUM}\\b`, 'g'), (w) => NUMBERS[w] ?? w);

const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** A summary's parts: its label ("Arrives:", a Spur's cost) and its sentences, made terse. */
interface GistParts {
  label: string;
  terse: string[];
  tight: string[];
}

/**
 * The line a compact face sums up: the first rules line that isn't the keyword line (the face
 * shows keywords as icons); else the keyword names (a keyword-only spirit); else the type line.
 */
export function gistSource(def: CardDef): string {
  const kwLine = keywordLine(def);
  const lines = describeCard(def).filter((l) => l !== kwLine);
  if (lines.length > 0) return lines[0];
  if (kwLine) return kwLine;
  return cardTypeLine(def);
}

/**
 * The drawbacks on a card's later rules lines, which the gist keeps after a " · "
 * (CONTENT-02): "Enters exhausted" (dual shrines), "At dawn: Offer up weakest" (The Hungering
 * Standard), "At dawn: Draw a card, lose 1 life". `full` is each such line made tight; `short`
 * keeps only its drawbacks, for a gist that cannot fit the whole line. A Spur's line is left
 * out: its cost is paid only if you use it. Null when there is none.
 */
export function gistTail(def: CardDef): { full: string; short: string } | null {
  const kwLine = keywordLine(def);
  const later = describeCard(def)
    .filter((l) => l !== kwLine)
    .slice(1);
  const full: string[] = [];
  const short: string[] = [];
  for (const line of later) {
    if (ENTERS_EXHAUSTED.test(line)) {
      full.push('Enters exhausted');
      short.push('Enters exhausted');
      continue;
    }
    const p = gistParts(line);
    if (/^Spur/u.test(p.label)) continue;
    const draws = p.tight.filter((t) => DRAWBACK.test(t));
    if (draws.length === 0) continue;
    full.push(withLabel(p.label, capital(commaJoin(p.tight))));
    short.push(withLabel(p.label, capital(commaJoin(draws))));
  }
  return full.length ? { full: full.join(' · '), short: short.join(' · ') } : null;
}

function keywordLine(def: CardDef): string {
  const kws = def.type !== 'shrine' ? orderedKeywords(def.keywords ?? []) : [];
  return kws.map((k) => KEYWORD_INFO[k].name).join(', ');
}

/**
 * A spirit whose only rules are keywords: its summary repeats the icon rail, so it never takes
 * a third line from the art (P10-ART-01). Too many names for two lines cut at a name.
 */
export function gistIsKeywords(def: CardDef): boolean {
  const kwLine = keywordLine(def);
  return kwLine !== '' && gistSource(def) === kwLine;
}

function gistParts(line: string): GistParts {
  const m = LABEL_RE.exec(line);
  let label = '';
  let body = line;
  if (m) {
    body = line.slice(m[0].length);
    label = m[1];
    for (const [re, short] of LABELS) {
      if (re.test(label)) {
        label = short;
        break;
      }
    }
  }
  const sentences = body
    .split(/(?<=\.)\s+/)
    .map((s) => s.replace(/\.$/, ''))
    .filter(Boolean);
  const terse = sentences.map((s) => rewrite(s, TERSE));
  const tight = terse.map((s) => digits(rewrite(s, TIGHT)));
  return { label, terse, tight };
}

const withLabel = (label: string, body: string): string => (label ? `${label} ${body}` : body);

/** Sentences joined by commas, a later one starting lowercase where that reads right. */
function commaJoin(sentences: readonly string[]): string {
  return sentences.map((s, i) => (i > 0 && LOWER_OK.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s)).join(', ');
}

/** The terse line, untrimmed (the first try; also what the old one-line summary showed, shortened). */
export function terseRules(line: string): string {
  const p = gistParts(line);
  return capital(withLabel(p.label, p.terse.join('. ')));
}

/** The tighter line, whole (what a cut gist is the start of). */
export function tightRules(line: string): string {
  const p = gistParts(line);
  return withLabel(p.label, capital(commaJoin(p.tight)));
}

export interface Gist {
  /** The text to show (a Spur's cost label is left at its start: the face draws it as a chip). */
  text: string;
  /** The lines it takes: 2, or 3 when only that shows it whole (the plate grows into the art; never for keywords alone). */
  lines: 2 | 3;
  /** Cut at a word, ending in an ellipsis (the last try). */
  cut: boolean;
  /**
   * Which try fit: 0 terse, 1 tighter, 2 tighter in three lines, 3 the first sentence (with any
   * drawback), 4 that in three lines, 5 cut.
   */
  tier: 0 | 1 | 2 | 3 | 4 | 5;
}

const gistCache = new Map<string, Gist>();

/**
 * A card's compact summary for a text room of `room` px, with `lead` px already taken on its
 * first line (a Spur's cost chip).
 */
export function compactGist(def: CardDef, room: number, lead = 0): Gist {
  const key = `${def.id}|${Math.round(room * 2) / 2}|${Math.round(lead)}`;
  const hit = gistCache.get(key);
  if (hit) return hit;
  const g = makeGist(gistSource(def), room, lead, gistIsKeywords(def) ? 2 : GIST_MAX_LINES, gistTail(def));
  if (gistCache.size > 2000) gistCache.clear();
  gistCache.set(key, g);
  return g;
}

/** The Spur label a summary starts with, if any ("Spur 1🔥, lose 2 life:"). */
const SPUR_LABEL = /^Spur[^:]*:$/u;

/** Words a cut gist never ends on: the ellipsis would hang off a word that says nothing. */
const WEAK_END = /^(?:this|that|a|an|the|to|and|or|of|with|your|its|their|from|into|for|at|on|in|gets?|gains?|random|foe)$/i;

/** The most lines a gist may take (the plate grows by one line into the art). */
export const GIST_MAX_LINES = 3;

function makeGist(line: string, room: number, lead: number, maxLines: 2 | 3, tail: { full: string; short: string } | null = null): Gist {
  const p = gistParts(line);
  // A Spur's label is drawn as a chip (`lead` px): it is not measured as text.
  const spur = SPUR_LABEL.test(p.label);
  const after = (t: string | null) => (t ? ` · ${t}` : '');
  const shown = (body: string, t: string | null) => withLabel(p.label, capital(body)) + after(t);
  const fits = (body: string, n: number, t: string | null) =>
    gistFits(spur ? capital(body) + after(t) : shown(body, t), room, lead, GIST_PX, n);
  const make = (body: string, lines: 2 | 3, tier: Gist['tier'], t: string | null, cut = false): Gist => ({ text: shown(body, t), lines, cut, tier });
  const terse = p.terse.join('. ');
  const tight = commaJoin(p.tight);
  // The first sentence, with any drawback that follows it (riders go: the preview has them).
  // A first sentence that is a cost ("Offer up your weakest") keeps the effect it pays for.
  const head = DRAWBACK.test(p.tight[0]) ? p.tight.findIndex((s, i) => i > 0 && !DRAWBACK.test(s)) : 0;
  const kept = p.tight.filter((s, i) => i <= Math.max(0, head) || DRAWBACK.test(s));
  const first = commaJoin(kept);
  const shortest = commaJoin(kept.map((s) => rewrite(s, SHORTEST)));
  // A later line's drawbacks come along on every try: whole, then only its drawbacks.
  const tails = tail ? [...new Set([tail.full, tail.short])] : [null];
  for (const t of tails) {
    if (t === tails[0] && fits(terse, 2, t)) return make(terse, 2, 0, t);
    if (fits(tight, 2, t)) return make(tight, 2, 1, t);
    if (maxLines === 3 && fits(tight, 3, t)) return make(tight, 3, 2, t);
    for (const body of [...new Set([first, shortest])]) {
      if (body === tight) continue;
      if (fits(body, 2, t)) return make(body, 2, 3, t);
      if (maxLines === 3 && fits(body, 3, t)) return make(body, 3, 4, t);
    }
  }
  // A later line's drawback cut at a word, the main line whole: "At dawn: Offer up…" still
  // says what it costs (never a bare verb, never ending on a number).
  if (tail) {
    const m = /^([^:]*:\s)?(.*)$/u.exec(tail.short);
    const tLabel = m?.[1] ?? '';
    const tWords = (m?.[2] ?? tail.short).split(' ');
    for (const body of [...new Set([tight, first, shortest])]) {
      for (let n = tWords.length - 1; n >= 2; n--) {
        if (WEAK_END.test(tWords[n - 1]) || /\d/.test(tWords[n - 1])) continue;
        const t = `${tLabel}${tWords.slice(0, n).join(' ').replace(/[,.:]$/, '')}…`;
        if (fits(body, maxLines, t)) return make(body, maxLines, 5, t, true);
      }
    }
  }
  // Cut at a word, ending in an ellipsis (never on a small word like "this" or "a"). Drawbacks
  // stay whole after the cut, and a later line's drawbacks after its " · " (CONTENT-03).
  const t = tail ? tail.short : null;
  const draws = kept.filter((s, i) => i > 0 && DRAWBACK.test(s));
  const core = draws.length ? commaJoin(kept.filter((s, i) => i === 0 || !DRAWBACK.test(s))) : tight;
  const drawSets = draws.length ? [draws, draws.map((d) => rewrite(d, SHORTEST))] : [[]];
  const words = core.split(' ');
  for (const ds of drawSets) {
    for (let n = words.length - 1; n > 0; n--) {
      if (n > 1 && WEAK_END.test(words[n - 1])) continue;
      // Never "random foe…" for "random foe spirit": a bare foe is the player (P10-PROD-02).
      if (n > 1 && /^spirits?,?$/.test(words[n] ?? '') && /^(?:foe|enemy|random|exhausted|friendly)$/i.test(words[n - 1])) continue;
      const cutCore = `${words.slice(0, n).join(' ').replace(/[,.:]$/, '')}…`;
      const body = commaJoin([cutCore, ...ds]);
      if (fits(body, maxLines, t)) return make(body, maxLines, 5, t, true);
    }
  }
  return make(commaJoin([`${words[0].replace(/[,.:]$/, '')}…`, ...drawSets[drawSets.length - 1]]), maxLines, 5, t, true);
}
