/**
 * The Almanac's text (FC-01): the gardener's rulebook, offline, in the Herbarium. Its lines
 * follow docs/DESIGN.md in 0b's words. Where the duel screen already shows a line (the Bud
 * reminder, the ability reminder, the APNAP tip, the order instruction, the 0b reminders of
 * Spurs, Slip in, Till dawn and Tailwind), the Almanac reads the same `copy.ts` key, so the
 * two never drift apart.
 *
 * This module loads with the Almanac chunk, never the main one.
 */
import { ELEMENT_INFO, ELEMENTS, KEYWORD_INFO, KEYWORDS, getGameDb } from '../../engine';
import type { CardDef, Element, Keyword } from '../../engine';
import type { IconName } from '../components/icons';
import { HINT, NOTE, NOTE_IDS, RESUME_HINT, ROUND2, SPUR_EFFECT, STATIC, TRIGGER_LABEL, WAKE_REMINDER } from '../duel/copy';
import type { NoteId } from '../duel/copy';
import { shrineRuleText } from '../screens/parts/deckInfo';
import { ALMANAC_LABEL } from './nav';
import type { SectionId } from './nav';
import { NOTE_ICON } from './noteIcons';
import { WELCOME, WELCOME_UI, WHATS_NEW } from './welcomeText';

export { WELCOME, WELCOME_UI, WHATS_NEW };

export interface Entry {
  id: string;
  title: string;
  icon?: IconName;
  lines: string[];
  /** A real card to show beside the text (the keyword entries). */
  card?: string;
  /** The note this entry repeats (the Notes section). */
  note?: NoteId;
}

export interface Section {
  id: SectionId;
  title: string;
  icon: IconName;
  intro: string;
  entries: Entry[];
}

export const ALMANAC_TITLE = ALMANAC_LABEL;
export const ALMANAC_SUB = "The gardener's rulebook";

/** Small labels of the Almanac view. */
export const ALMANAC_UI = {
  /** On a note the player hasn't met in play yet. */
  notMet: 'Not met yet',
  /** Accessible name of the section chips. */
  sections: 'Almanac sections',
} as const;

// ---------------------------------------------------------------------------
// Sections
// ---------------------------------------------------------------------------

const ELEMENT_LINE: Record<Element, string> = {
  bloom: 'Growth and renewal. Sturdy spirits, lasting boosts, Greenling tokens and extra energy.',
  tide: 'Flow and trickery. Card draw, rites that feed each other, returning spirits to hand, and most Nips.',
  shade: 'Decay and bargains. Destroying spirits, draining life, offerings and calling cards back.',
  ember: 'Passion and speed. Direct damage, Swift and Whipcrack spirits, and cheap attackers.',
  stone: 'Endurance and order. Tough walls, Unbowed and Veiled spirits, Pebble tokens and team boosts.',
};

/**
 * The Light sleep entry: R-A3's table in the player's words, its rows in the same order.
 *
 * R-A3a's record of the narrowing steps: none was applied. The AI-proxy wake metric stayed
 * under one pause per round, so these are the rules as first set (docs/BALANCE.md). The
 * record lives here and in BALANCE.md, not in the player's text (P10-PROD-05).
 */
export const LIGHT_SLEEP_FULL = 'These are the full rules for Light sleep.';
export const LIGHT_SLEEP_LINES: readonly string[] = [
  WAKE_REMINDER.light,
  'It wakes you when they cast a card or use a Spur and you hold a play.',
  'Once when any enemy ability buds, if you hold a Nip that can hit it.',
  'Once when their ability that harms your spirits buds, if you hold a play that can protect them.',
  'Otherwise your own abilities and harmless enemy ones never wake you.',
  'At their Rustle, only if you hold a play that targets an enemy spirit.',
  'It wakes you at every Brink where you hold a play.',
  'At their Dusk, only if you hold a Windsown spirit, an untargeted Windsown rite or a usable Spur.',
  LIGHT_SLEEP_FULL,
];

/** The short trigger labels of small cards' summaries (gist.ts), named once (P10-PROD-08). */
export const SMALL_LABELS = 'Small cards shorten four of them: Arrives, Falls, Strikes and Attacks mean On arrival, On fall, On strike and When attacking.';

/** The real card each keyword entry shows: the most common, cheapest card that has it. */
export function keywordCard(k: Keyword): string | undefined {
  const rank = { common: 0, uncommon: 1, rare: 2, mythic: 3 } as const;
  let best: CardDef | undefined;
  for (const def of Object.values(getGameDb().cards)) {
    if (def.token || !(def.keywords ?? []).includes(k)) continue;
    if (!best) {
      best = def;
      continue;
    }
    const a = [rank[def.rarity], costOf(def), def.id];
    const b = [rank[best.rarity], costOf(best), best.id];
    if (a[0] < b[0] || (a[0] === b[0] && (a[1] < b[1] || (a[1] === b[1] && a[2] < b[2])))) best = def;
  }
  return best?.id;
}

function costOf(def: CardDef): number {
  return (def.cost?.generic ?? 0) + (def.cost?.pips?.length ?? 0);
}

/** Every section, in reading order. Built on demand: the keyword cards come from the game data. */
export function sections(): Section[] {
  return [
    {
      id: 'start',
      title: 'First steps',
      icon: 'sprout',
      intro: 'How a run goes, and the pages you saw on your first launch.',
      entries: [
        {
          id: 'welcome',
          title: 'Welcome',
          icon: 'lotus',
          lines: WELCOME.map((p) => p.line),
        },
        {
          id: 'whatsNew',
          title: WHATS_NEW.title,
          icon: 'bud',
          lines: [...WHATS_NEW.lines],
        },
        {
          id: 'run',
          title: 'A run',
          icon: 'moonpath',
          lines: [
            'Sow a deck in the Sowing: pick 23 cards from small offers. The game adds shrines to match: about 40 cards in all.',
            'Walk the Moonpath: duel after duel, with a Harvest between them.',
            'Petals you win grow the Lotus Tree, which helps every run after.',
          ],
        },
      ],
    },
    {
      id: 'elements',
      title: 'The five elements',
      icon: 'lotus',
      intro: 'Every card belongs to one or two elements, or to none.',
      entries: [
        ...ELEMENTS.map((e) => ({
          id: e,
          title: ELEMENT_INFO[e].name,
          icon: e as IconName,
          lines: [ELEMENT_LINE[e]],
        })),
        {
          id: 'wheel',
          title: 'The wheel',
          icon: 'whirl',
          lines: ['Bloom → Tide → Shade → Ember → Stone → Bloom. Neighbours on the wheel are allies.', 'Dual shrines make either of two elements.'],
        },
      ],
    },
    {
      id: 'cards',
      title: 'Cards and costs',
      icon: 'cards',
      intro: 'Five kinds of card, and how you pay for them.',
      entries: [
        {
          id: 'shrine',
          title: 'Shrines',
          icon: 'shrine',
          lines: [
            'Play at most one each turn, in your own main phase. Exhaust it for 1 energy of its element.',
            'Dual shrines make either of two elements and arrive exhausted. Playing a shrine never buds.',
          ],
        },
        {
          id: 'spirit',
          title: 'Spirits',
          icon: 'sprout',
          lines: ['Power / toughness, keywords and abilities. A spirit stays until it falls or returns to hand.'],
        },
        {
          id: 'rite',
          title: 'Rites',
          icon: 'rite',
          lines: ['A one-shot effect. Then the card goes to the Fallen pile.', 'Every rite is Windsown or Handsown, as its card shows.'],
        },
        {
          id: 'windsownRite',
          title: 'Windsown rites',
          icon: 'windsown',
          lines: [NOTE.windsown.line],
        },
        {
          id: 'handsownRite',
          title: 'Handsown rites',
          icon: 'handsown',
          lines: [NOTE.handsown.line, NOTE.handsown.more ?? ''],
        },
        {
          id: 'talisman',
          title: 'Talismans',
          icon: 'talisman',
          lines: ["An object that stays for the whole duel. It can't attack, block or be hurt. Some make energy."],
        },
        {
          id: 'token',
          title: 'Tokens',
          icon: 'sprout',
          lines: ['A spirit made by a card. It never goes to a hand, a deck or the Fallen pile.'],
        },
        {
          id: 'pips',
          title: 'Costs and pips',
          icon: 'energy',
          lines: [
            'A cost is energy of any element plus element pips. 2🔥🔥 means 2 of any element and 2 Ember: 4 in all.',
            'The game pays for you, and keeps flexible shrines ready when it can.',
            'Costs are paid when a card buds and never come back, even if it is nipped or drops.',
            shrineRuleText(),
          ],
        },
        {
          id: 'rarity',
          title: 'Rarity',
          icon: 'crown',
          lines: ['Common, uncommon, rare and mythic. A deck holds one copy of each mythic, and up to three of other cards.'],
        },
      ],
    },
    {
      id: 'turn',
      title: 'A turn',
      icon: 'sunrise',
      intro: 'Each turn runs Dawn → main → combat → main → Dusk.',
      entries: [
        {
          id: 'dawn',
          title: 'Dawn',
          icon: 'sunrise',
          lines: ['Ready your shrines, spirits and talismans, then draw a card.', 'The player who goes first skips the first draw.'],
        },
        {
          id: 'main',
          title: 'Main',
          icon: 'hand',
          lines: ['Play one shrine, cast what you can pay for, and use Spurs. Every card you cast buds first.'],
        },
        {
          id: 'rustle',
          title: 'Rustle',
          icon: 'attack',
          lines: ["Rustle: they're about to attack. Last chance before attackers are chosen; the defender acts first."],
        },
        {
          id: 'attackers',
          title: 'Attackers',
          icon: 'attack',
          lines: ['Send ready spirits. Attacking exhausts a spirit, unless it is Unbowed.'],
        },
        {
          id: 'blocks',
          title: 'Blocks',
          icon: 'block',
          lines: ['The defender blocks. Each spirit blocks at most one attacker.'],
        },
        {
          id: 'brink',
          title: 'Brink',
          icon: 'duel',
          lines: [NOTE.brink.line, NOTE.brink.more ?? ''],
        },
        {
          id: 'blows',
          title: 'Blows',
          icon: 'attack',
          lines: ['Damage lands. A spirit falls when its damage reaches its toughness.'],
        },
        {
          id: 'main2',
          title: 'Second main',
          icon: 'hand',
          lines: ["Play cards again, and a shrine if you haven't played one this turn."],
        },
        {
          id: 'dusk',
          title: 'Dusk',
          icon: 'moon',
          lines: [
            "Dusk: last chance to act this turn. The player whose turn it isn't acts first.",
            'Then damage wears off and "this turn" effects end.',
          ],
        },
        {
          id: 'winning',
          title: 'Winning',
          icon: 'crown',
          lines: ['A player at 0 life loses.', 'Drawing from an empty deck costs 1 life, then 2, then 3, and so on.'],
        },
      ],
    },
    {
      id: 'bud',
      title: 'The Bud',
      icon: 'bud',
      intro: 'Where cards, Spurs and abilities wait before they happen.',
      entries: [
        {
          id: 'bud',
          title: 'The Bud',
          icon: 'bud',
          lines: [STATIC.budReminder, NOTE.bud.more ?? ''],
        },
        {
          id: 'slipIn',
          title: 'Slip in',
          icon: 'slipIn',
          lines: ['Cast a Windsown card or use a Spur while something is budding: yours goes on top and unfurls first.', STATIC.slipInReminder],
        },
        {
          id: 'unfurl',
          title: 'Unfurl',
          icon: 'bud',
          lines: ["Let everything budding unfurl, newest first. You're asked again only if something new buds that you can answer."],
        },
        {
          id: 'nip',
          title: 'Nips',
          icon: 'nip',
          lines: [NOTE.nip.line, 'Each Nip names what it can hit: a rite, a card, a Spur or an ability.', 'Costs stay paid.'],
        },
        {
          id: 'stake',
          title: 'Stakes',
          icon: 'lock',
          lines: ['Nip it unless its caster stakes N: they may pay N to keep it budding.', NOTE.stake.more ?? ''],
        },
        {
          id: 'drop',
          title: 'Drops',
          icon: 'drop',
          lines: [
            'If the target of a rite, Spur or ability is gone or no longer legal when it unfurls, it drops and does nothing.',
            'A spirit always arrives; only its ability can drop.',
          ],
        },
        {
          id: 'offering',
          title: 'Offerings',
          icon: 'offer',
          lines: [STATIC.offeringDetail, NOTE.offering.more ?? '', 'You need enough spirits to offer.'],
        },
        {
          id: 'cap',
          title: 'How much fits',
          icon: 'bud',
          lines: ["The Bud holds at most 12 cards and Spurs. Abilities don't count."],
        },
        {
          id: 'glimpse',
          title: 'Glimpse',
          icon: 'search',
          lines: ['What the fight does if nobody adds more: 🥀 falls, −N damage taken, ? left to chance.'],
        },
      ],
    },
    {
      id: 'abilities',
      title: 'Abilities',
      icon: 'ability',
      intro: 'What cards do on their own, and the order it happens in.',
      entries: [
        {
          id: 'ability',
          title: 'Abilities',
          icon: 'ability',
          lines: [STATIC.abilityReminder],
        },
        {
          id: 'labels',
          title: 'Labels',
          icon: 'log',
          lines: [
            'A ribbon on each Bud row says when it happens:',
            Object.values(TRIGGER_LABEL).join(' · '),
            SMALL_LABELS,
          ],
        },
        {
          id: 'both',
          title: 'Both sides',
          icon: 'whirl',
          lines: [STATIC.apnapTip],
        },
        {
          id: 'order',
          title: 'Which unfurls first?',
          icon: 'log',
          lines: [ROUND2.orderInstruction, NOTE.order.more ?? ''],
        },
        {
          id: 'reaim',
          title: 'A new target',
          icon: 'target',
          lines: [`When an ability's target is gone before it buds, you pick another: "${ROUND2.reaim}".`],
        },
        {
          id: 'pause',
          title: 'Short pauses',
          icon: 'sunrise',
          // Five stops; the phase bar's "Dawn · before the draw" reads as two here (CONTENT-07).
          lines: [NOTE.resumeSay.line, Object.values(RESUME_HINT).map((h) => h.replace(' · ', ', ')).join(' · ')],
        },
      ],
    },
    {
      id: 'combat',
      title: 'Combat',
      icon: 'attack',
      intro: 'Attacking, blocking, Thickets and the Rake.',
      entries: [
        {
          id: 'attack',
          title: 'Attacking',
          icon: 'attack',
          lines: [NOTE.attack.line, NOTE.attack.more ?? ''],
        },
        {
          id: 'block',
          title: 'Blocking',
          icon: 'block',
          lines: [NOTE.block.line, HINT.blockHow],
        },
        {
          id: 'thicket',
          title: 'Thickets',
          icon: 'thicket',
          lines: [NOTE.thicket.line],
        },
        {
          id: 'rake',
          title: 'The Rake',
          icon: 'thicket',
          lines: [NOTE.rake.line, NOTE.rake.more ?? '', 'The Rake chip shows at your Brink when the split can change who falls.'],
        },
        {
          id: 'steps',
          title: 'Two damage steps',
          icon: 'whipcrack',
          lines: [
            'With Whipcrack or Shears in the fight, damage comes in two steps.',
            'Whipcrack and Shears spirits strike first. Then the rest strike, and Shears spirits strike again.',
          ],
        },
        {
          id: 'blocked',
          title: 'Blocked stays blocked',
          icon: 'block',
          lines: ['An attacker whose blockers are all gone deals no damage, unless it has Overgrow.'],
        },
      ],
    },
    {
      id: 'spurs',
      title: 'Spurs',
      icon: 'spur',
      intro: 'Exhaust a card and pay its cost to use its Spur, whenever you have a say.',
      entries: [
        {
          id: 'spur',
          title: 'Spurs',
          icon: 'spur',
          lines: ['"Spur 1🔥: …" means: whenever you have a say, exhaust this card and pay 1🔥.', SPUR_EFFECT],
        },
        {
          id: 'arrived',
          title: 'Just arrived',
          icon: 'arrived',
          lines: [NOTE.arrived.line, 'A shimmer at the base of its tile shows it, until your next Dawn.'],
        },
        {
          id: 'tailwind',
          title: 'Tailwind',
          icon: 'tailwind',
          lines: [STATIC.tailwindReminder, NOTE.tailwind.more ?? ''],
        },
      ],
    },
    {
      id: 'keywords',
      title: 'Keywords',
      icon: 'cards',
      intro: 'Each keyword is shown beside a card that has it. Tap a card for its details.',
      entries: KEYWORDS.map((k) => ({
        id: k,
        title: KEYWORD_INFO[k].name,
        lines: [KEYWORD_INFO[k].text],
        card: keywordCard(k),
      })),
    },
    {
      id: 'pauses',
      title: 'Pauses',
      icon: 'moon',
      intro: 'The game asks for your say only when it matters.',
      entries: [
        {
          id: 'light',
          title: 'Light sleep',
          icon: 'moon',
          lines: [...LIGHT_SLEEP_LINES],
        },
        {
          id: 'wide',
          title: 'Wide awake',
          icon: 'sunrise',
          lines: [WAKE_REMINDER.wide, 'A run of identical copies counts once.'],
        },
        {
          id: 'slipIn',
          title: 'Slip in',
          icon: 'slipIn',
          lines: [STATIC.slipInReminder],
        },
        {
          id: 'tillDawn',
          title: 'Till dawn',
          icon: 'tillDawn',
          lines: [STATIC.tillDawnReminder],
        },
        {
          id: 'rakeStop',
          title: 'Your Rake',
          icon: 'thicket',
          lines: ['At your Brink the game also stops when the Rake can change who falls.'],
        },
        {
          id: 'slept',
          title: 'While you slept',
          icon: 'moon',
          lines: ['A one-line summary of what the enemy did on their turn, shown at your Dawn.'],
        },
        {
          id: 'pace',
          title: 'Their pace',
          icon: 'duel',
          lines: ['Whenever the enemy could answer, "… considers…" shows for the same short time, so its pace never gives its hand away.'],
        },
      ],
    },
    {
      id: 'notes',
      title: 'Notes',
      icon: 'almanac',
      intro: 'The one-time notes from your duels. Tips in Settings turns them on or off.',
      entries: NOTE_IDS.map((id) => ({
        id: `note-${id}`,
        title: NOTE[id].title,
        icon: NOTE_ICON[id],
        note: id,
        lines: NOTE[id].more ? [NOTE[id].line, NOTE[id].more] : [NOTE[id].line],
      })),
    },
  ];
}

/** Every player-facing string of the Almanac, for the copy test. */
export function almanacText(): string[] {
  const out: string[] = [ALMANAC_TITLE, ALMANAC_SUB, ...Object.values(ALMANAC_UI), WHATS_NEW.title, ...WHATS_NEW.lines, WELCOME_UI.page(2, 3)];
  for (const p of WELCOME) out.push(p.title, p.line);
  for (const v of Object.values(WELCOME_UI)) if (typeof v === 'string') out.push(v);
  for (const s of sections()) {
    out.push(s.title, s.intro);
    for (const e of s.entries) out.push(e.title, ...e.lines);
  }
  return out.filter((t) => t.length > 0);
}
