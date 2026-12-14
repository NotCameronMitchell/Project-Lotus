import { tryGetCardDef } from '../engine/db';
import { ELEMENT_INFO, ELEMENTS, KEYWORD_INFO } from '../engine/types';
import type {
  Ability,
  CardDef,
  CardType,
  Cost,
  Effect,
  Element,
  Keyword,
  Rarity,
  RiteSpeed,
  Selector,
  TargetSpec,
  TriggerKind,
} from '../engine/types';
import { CARDS } from './cards';

/*
 * Rules text generated from card data, so the card face always matches what
 * the engine does. Player-facing vocabulary: energy, exhaust, Fallen pile,
 * spirit, rite, shrine, and the Bud words of plan 0b (budding, Nip, Stake,
 * Spur, Windsown, Handsown, ability).
 */

const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const countWord = (n: number): string => NUMBER_WORDS[n] ?? String(n);
const signed = (n: number): string => (n < 0 ? `-${Math.abs(n)}` : `+${n}`);
const capitalize = (s: string): string => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

const TRIGGER_LABEL: Record<TriggerKind, string> = {
  arrive: 'On arrival',
  fall: 'On fall',
  strike: 'On strike',
  attack: 'When attacking',
  dawn: 'At dawn',
  // Plan R-G2: riteCast happens once the rite has unfurled (never for a nipped or dropped rite).
  riteCast: 'After each rite you cast unfurls',
  allyArrive: 'Whenever another spirit arrives under your control',
  allyFall: 'Whenever another spirit you control falls',
};

/** On a talisman there is no "other" spirit: it isn't one. */
const TALISMAN_TRIGGER_LABEL: Partial<Record<TriggerKind, string>> = {
  allyArrive: 'Whenever a spirit arrives under your control',
  allyFall: 'Whenever a spirit you control falls',
};

/** Player-facing rarity names. */
export const RARITY_LABEL: Record<Rarity, string> = {
  common: 'Common',
  uncommon: 'Uncommon',
  rare: 'Rare',
  mythic: 'Mythic',
};

/** Player-facing rite speed names (plan 0b, R-S1). */
export const SPEED_LABEL: Record<RiteSpeed, string> = {
  windsown: 'Windsown',
  handsown: 'Handsown',
};

/** Player-facing card type names (singular). */
export const CARD_TYPE_LABEL: Record<CardType, string> = {
  shrine: 'Shrine',
  spirit: 'Spirit',
  rite: 'Rite',
  talisman: 'Talisman',
};

let localCards: Map<string, CardDef> | null = null;

/** Card lookup for token names: the registered game db first (tests may use fixtures), then our own CARDS. */
function lookupCard(id: string): CardDef | undefined {
  try {
    const fromDb = tryGetCardDef(id);
    if (fromDb) return fromDb;
  } catch {
    // game db not registered yet — fall back to the bundled content
  }
  if (!localCards) localCards = new Map(CARDS.map((c) => [c.id, c]));
  return localCards.get(id);
}

type BudType = NonNullable<TargetSpec['budTypes']>[number];
const CARD_BUD_TYPES: readonly BudType[] = ['rite', 'spirit', 'talisman'];

/**
 * What a Nip can hit, as a noun (plan 3.3 item 5, R-N6): `rite` alone → "rite";
 * `rite` + `spirit` + `talisman` → "card"; `spur` → "Spur"; `trigger` → "ability";
 * joined as "card, Spur or ability". Omitted `budTypes` means any card.
 * "Card" never covers abilities, and a Spur is never called an ability.
 */
export function budNoun(budTypes: TargetSpec['budTypes']): string {
  const types = budTypes?.length ? budTypes : CARD_BUD_TYPES;
  const parts: string[] = [];
  if (CARD_BUD_TYPES.every((t) => types.includes(t))) parts.push('card');
  else for (const t of CARD_BUD_TYPES) if (types.includes(t)) parts.push(t);
  if (types.includes('spur')) parts.push('Spur');
  if (types.includes('trigger')) parts.push('ability');
  return joinOr(parts);
}

/** "a", "a or b", "a, b or c". */
function joinOr(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} or ${items[items.length - 1]}`;
}

/**
 * How a target spec reads in rules text, e.g. "target spirit", "target enemy spirit",
 * "any target", "target enemy", "target exhausted enemy spirit with power 2 or less",
 * "target budding rite that costs 2 or less".
 */
export function describeTarget(spec: TargetSpec | undefined): string {
  if (!spec) return 'the chosen target';
  if (spec.kinds.includes('bud')) {
    // Nips only target the opponent's items (R-N1), so no side word is needed.
    const limits: string[] = [];
    if (spec.maxCost !== undefined) limits.push(`costs ${spec.maxCost} or less`);
    if (spec.budAimedAtYours) limits.push('targets a spirit you control');
    const that = limits.length ? ` that ${limits.join(' and ')}` : '';
    return `target budding ${budNoun(spec.budTypes)}${that}`;
  }
  const spirits = spec.kinds.includes('spirit');
  const players = spec.kinds.includes('player');
  const limitText = spec.maxPower !== undefined ? ` with power ${spec.maxPower} or less` : '';
  const exhausted = spec.exhaustedOnly ? 'exhausted ' : '';

  if (spirits && players) {
    const base = spec.side === 'any' ? 'any target' : spec.side === 'enemy' ? 'target enemy' : 'target friendly spirit or you';
    const spiritLimits = [spec.exhaustedOnly ? 'exhausted' : '', limitText.trim()].filter(Boolean);
    return spiritLimits.length ? `${base} (spirits must be ${spiritLimits.join(', ')})` : base;
  }
  if (players) {
    if (spec.side === 'enemy') return 'your opponent';
    if (spec.side === 'friendly') return 'you';
    return 'target player';
  }
  const side = spec.side === 'enemy' ? 'enemy ' : spec.side === 'friendly' ? 'friendly ' : '';
  return `target ${exhausted}${side}spirit${limitText}`;
}

interface TextContext {
  spec?: TargetSpec;
  /** Set once the chosen target has been named, so later mentions read "it". */
  targetNamed: boolean;
  /** The text is a spirit's ability (sacrifice never takes that spirit: "other"). */
  onSpirit: boolean;
  /** A Nip came first: "your opponent" reads "its caster" (a Nip only hits the opponent's items, R-N1). */
  nipped: boolean;
}

const textContext = (def?: CardDef, spec: TargetSpec | undefined = def?.target): TextContext => ({
  spec,
  targetNamed: false,
  onSpirit: def?.type === 'spirit',
  nipped: false,
});

/** Object form, e.g. "target enemy spirit", "each spirit you control", "your opponent". */
function objectPhrase(sel: Selector, ctx: TextContext): string {
  switch (sel) {
    case 'target':
      if (ctx.targetNamed) return 'it';
      ctx.targetNamed = true;
      return describeTarget(ctx.spec);
    case 'self':
      return 'this spirit';
    case 'you':
      return 'you';
    case 'opponent':
      return ctx.nipped ? 'its caster' : 'your opponent';
    case 'allFriendlySpirits':
      return 'each spirit you control';
    case 'otherFriendlySpirits':
      return 'each other spirit you control';
    case 'allEnemySpirits':
      return 'each enemy spirit';
    case 'allSpirits':
      return 'each spirit';
    case 'randomEnemySpirit':
      return 'a random enemy spirit';
  }
}

/** Third-person verb agreement ("gets" vs "get" for "you"). */
const verb = (sel: Selector, base: string, third: string): string => (sel === 'you' ? base : third);

/** "+2/+2", "+2/+0", "-1/-1"; a zero takes the other number's sign ("-2/-0", plan 3.2). */
function statsText(power: number, toughness: number): string {
  const part = (n: number, other: number) => (n === 0 && other < 0 ? '-0' : signed(n));
  return `${part(power, toughness)}/${part(toughness, power)}`;
}

function summonText(tokenId: string, count: number): string {
  const tok = lookupCard(tokenId);
  const plural = count === 1 ? '' : 's';
  const amount = count === 1 ? 'a' : countWord(count);
  if (!tok) return `Summon ${amount} ${tokenId} token${plural}.`;
  const element = tok.elements[0] ? `${ELEMENT_INFO[tok.elements[0]].name} ` : '';
  const kws = tok.keywords?.length ? ` with ${tok.keywords.map((k) => KEYWORD_INFO[k].name).join(' and ')}` : '';
  return `Summon ${amount} ${tok.power ?? 0}/${tok.toughness ?? 0} ${element}${tok.name} token${plural}${kws}.`;
}

/** "Ember energy" / "energy of any element". */
function energyText(element?: Element): string {
  return element ? `${ELEMENT_INFO[element].name} energy` : 'energy of any element';
}

function effectSentence(effect: Effect, ctx: TextContext): string {
  switch (effect.kind) {
    case 'damage':
      return `Deal ${effect.amount} damage to ${objectPhrase(effect.to, ctx)}.`;
    case 'heal':
      if (effect.to === 'you') return `Gain ${effect.amount} life.`;
      if (effect.to === 'opponent') return `Your opponent gains ${effect.amount} life.`;
      return `Heal ${objectPhrase(effect.to, ctx)} for ${effect.amount}.`;
    case 'draw':
      return effect.amount === 1 ? 'Draw a card.' : `Draw ${countWord(effect.amount)} cards.`;
    case 'discard':
      return effect.amount === 1
        ? 'Your opponent discards a card at random.'
        : `Your opponent discards ${countWord(effect.amount)} cards at random.`;
    case 'buff': {
      const subject = capitalize(objectPhrase(effect.to, ctx));
      const when = effect.duration === 'turn' ? 'this turn' : 'permanently';
      return `${subject} ${verb(effect.to, 'get', 'gets')} ${statsText(effect.power, effect.toughness)} ${when}.`;
    }
    case 'grantKeyword': {
      const subject = capitalize(objectPhrase(effect.to, ctx));
      const when = effect.duration === 'turn' ? ' this turn' : '';
      return `${subject} ${verb(effect.to, 'gain', 'gains')} ${KEYWORD_INFO[effect.keyword].name}${when}.`;
    }
    case 'destroy':
      return `Destroy ${objectPhrase(effect.to, ctx)}.`;
    case 'bounce':
      return `Return ${objectPhrase(effect.to, ctx)} to its owner's hand.`;
    case 'exhaust':
      return `Exhaust ${objectPhrase(effect.to, ctx)}.`;
    case 'summon':
      return summonText(effect.token, effect.count);
    case 'drain':
      return `Your opponent loses ${effect.amount} life and you gain ${effect.amount} life.`;
    case 'loseLife':
      if (effect.to === 'opponent') return `${capitalize(objectPhrase('opponent', ctx))} loses ${effect.amount} life.`;
      return `You lose ${effect.amount} life.`;
    case 'rampShrine':
      return `Put a shrine from your deck into play${effect.exhausted ? ' exhausted' : ''}.`;
    case 'recall':
      return 'Return a random spirit card from your Fallen pile to your hand.';
    case 'addEnergy':
      return `Gain ${effect.amount} ${energyText(effect.element)} this turn.`;
    case 'extraTurn':
      return 'Take an extra turn after this one.';
    case 'wheel': {
      const draws = effect.draw === 1 ? 'a card' : `${countWord(effect.draw)} cards`;
      return `Each player shuffles their hand and Fallen pile into their deck, then draws ${draws}.`;
    }
    case 'sacrifice': {
      const other = ctx.onSpirit ? 'other ' : '';
      // An offering is a cost: with too few spirits a rite can't be cast and an ability does nothing more.
      return effect.count === 1
        ? `Offer up your weakest ${other}spirit (tokens first).`
        : `Offer up your ${countWord(effect.count)} weakest ${other}spirits (tokens first).`;
    }
    case 'search':
      return `Put a random ${CARD_TYPE_LABEL[effect.cardType].toLowerCase()} card from your deck into your hand.`;
    case 'nip': {
      // Plan 3.3 item 5: "Nip target budding rite." / "… unless its caster stakes 2."
      const stake = effect.stake !== undefined ? ` unless its caster stakes ${effect.stake}` : '';
      const sentence = `Nip ${objectPhrase('target', ctx)}${stake}.`;
      ctx.nipped = true;
      return sentence;
    }
  }
}

/** Structural equality of two effects (all fields). */
function sameEffect(a: Effect, b: Effect): boolean {
  if (a.kind !== b.kind) return false;
  const ka = Object.keys(a) as Array<keyof Effect>;
  return ka.length === Object.keys(b).length && ka.every((k) => a[k] === b[k]);
}

/** Whether the effect refers to the card's chosen target (those never merge into "twice"). */
const mentionsTarget = (e: Effect): boolean => 'to' in e && e.to === 'target';

/** "a", "a and b", "a, b and c". */
function joinAnd(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/** One effect as text, e.g. "Deal 2 damage to target spirit." */
export function describeEffect(effect: Effect, def?: CardDef): string {
  return effectSentence(effect, textContext(def));
}

/**
 * A list of effects as one sentence group. Repeated mentions of the chosen target
 * read "it", and a buff followed by a keyword grant to the same spirits with the
 * same duration is merged ("... gets +2/+2 and gains Heartsap this turn.").
 */
export function describeEffects(effects: Effect[], def?: CardDef): string {
  return effectsText(effects, textContext(def));
}

function effectsText(effects: Effect[], ctx: TextContext): string {
  const parts: string[] = [];
  for (let i = 0; i < effects.length; i++) {
    const e = effects[i];
    const next = effects[i + 1];
    // Identical repeats read as one sentence: "Put two shrines ...", "..., twice."
    let repeats = 1;
    while (i + repeats < effects.length && sameEffect(effects[i + repeats], e)) repeats++;
    if (repeats > 1) {
      if (e.kind === 'rampShrine') {
        parts.push(`Put ${countWord(repeats)} shrines from your deck into play${e.exhausted ? ' exhausted' : ''}.`);
        i += repeats - 1;
        continue;
      }
      if (!mentionsTarget(e)) {
        const times = repeats === 2 ? 'twice' : `${countWord(repeats)} times`;
        parts.push(`${effectSentence(e, ctx).replace(/\.$/, '')}, ${times}.`);
        i += repeats - 1;
        continue;
      }
    }
    // "Gain 1 Ember energy and 1 Bloom energy this turn."
    if (e.kind === 'addEnergy' && next?.kind === 'addEnergy') {
      const runs: string[] = [];
      let j = i;
      while (effects[j]?.kind === 'addEnergy') {
        const a = effects[j] as Extract<Effect, { kind: 'addEnergy' }>;
        runs.push(`${a.amount} ${energyText(a.element)}`);
        j++;
      }
      parts.push(`Gain ${joinAnd(runs)} this turn.`);
      i = j - 1;
      continue;
    }
    // "Summon a 1/1 Shade Husk token and a 0/2 Stone Pebble token with Rooted."
    if (e.kind === 'summon' && next?.kind === 'summon') {
      const runs: string[] = [];
      let j = i;
      while (effects[j]?.kind === 'summon') {
        const m = effects[j] as Extract<Effect, { kind: 'summon' }>;
        runs.push(summonText(m.token, m.count).replace(/^Summon /, '').replace(/\.$/, ''));
        j++;
      }
      parts.push(`Summon ${joinAnd(runs)}.`);
      i = j - 1;
      continue;
    }
    // "Put a random spirit card and a random rite card from your deck into your hand."
    if (e.kind === 'search' && next?.kind === 'search') {
      const runs: string[] = [];
      let j = i;
      while (effects[j]?.kind === 'search') {
        const s = effects[j] as Extract<Effect, { kind: 'search' }>;
        runs.push(`a random ${CARD_TYPE_LABEL[s.cardType].toLowerCase()} card`);
        j++;
      }
      parts.push(`Put ${joinAnd(runs)} from your deck into your hand.`);
      i = j - 1;
      continue;
    }
    if (e.kind === 'buff' && next?.kind === 'grantKeyword' && next.to === e.to && next.duration === e.duration) {
      const subject = capitalize(objectPhrase(e.to, ctx));
      const when = e.duration === 'turn' ? ' this turn' : '';
      const buffWhen = e.duration === 'turn' ? '' : ' permanently';
      parts.push(
        `${subject} ${verb(e.to, 'get', 'gets')} ${statsText(e.power, e.toughness)}${buffWhen} and ` +
          `${verb(e.to, 'gain', 'gains')} ${KEYWORD_INFO[next.keyword].name}${when}.`,
      );
      i++;
      continue;
    }
    parts.push(effectSentence(e, ctx));
  }
  return parts.join(' ');
}

/**
 * A Spur's cost label (plan 3.3 item 5, R-S8): "Spur 1🔥", "Spur, lose 2 life", "Spur 3, lose 1 life"
 * or plain "Spur" (using a Spur always exhausts its card, so "Exhaust" is never written).
 */
export function spurLabel(ability: Extract<Ability, { kind: 'spur' }>): string {
  const energy = ability.cost.generic + ability.cost.pips.length > 0 ? ` ${formatCost(ability.cost)}` : '';
  const life = ability.life ? `, lose ${ability.life} life` : '';
  return `Spur${energy}${life}`;
}

/**
 * One ability as a line, e.g. "On arrival: Draw a card." or "Other Bloom spirits you
 * control get +1/+1." On a talisman: "Spirits you control get +1/+1." and
 * "Whenever a spirit you control falls: ...". A Spur: "Spur 1🔥: Deal 1 damage to target enemy spirit."
 */
export function describeAbility(ability: Ability, def?: CardDef): string {
  const talisman = def?.type === 'talisman';
  if (ability.kind === 'anthem') {
    const element = ability.element ? `${ELEMENT_INFO[ability.element].name} ` : '';
    const subject = talisman ? capitalize(`${element}spirits`) : `Other ${element}spirits`;
    return `${subject} you control get ${statsText(ability.power, ability.toughness)}.`;
  }
  if (ability.kind === 'spur') {
    // A Spur aims with its own target spec, never the card's arrival target.
    return `${spurLabel(ability)}: ${effectsText(ability.effects, textContext(def, ability.target))}`;
  }
  const label = (talisman && TALISMAN_TRIGGER_LABEL[ability.on]) || TRIGGER_LABEL[ability.on];
  return `${label}: ${describeEffects(ability.effects, def)}`;
}

/**
 * The energy line of shrines and energy talismans (plan 1.16 item 7: no "Exhaust:" label):
 * "Exhaust it for 1 Ember energy." / "… 1 Ember or Stone energy." / "… 1 energy of any element."
 */
function energyLine(elements: readonly Element[]): string {
  if (ELEMENTS.every((e) => elements.includes(e))) return 'Exhaust it for 1 energy of any element.';
  const names = elements.map((e) => ELEMENT_INFO[e].name);
  return names.length ? `Exhaust it for 1 ${names.join(' or ')} energy.` : 'Exhaust it for 1 energy.';
}

/** Keyword order on the card face: Windsown first (plan 3.3 item 5), then as printed. */
export function orderedKeywords(keywords: readonly Keyword[]): Keyword[] {
  return [...keywords.filter((k) => k === 'windsown'), ...keywords.filter((k) => k !== 'windsown')];
}

/** Rules-text lines for a card, generated from its keywords/abilities/effects. */
export function describeCard(def: CardDef): string[] {
  const lines: string[] = [];
  if (def.type === 'shrine') {
    lines.push(energyLine(def.elements));
    if (def.entersExhausted) lines.push('Enters exhausted.');
    return lines;
  }
  if (def.type === 'talisman' && def.produces?.length) lines.push(energyLine(def.produces));
  if (def.keywords?.length) lines.push(orderedKeywords(def.keywords).map((k) => KEYWORD_INFO[k].name).join(', '));
  lines.push(...abilityLines(def));
  if (def.effects?.length) lines.push(describeEffects(def.effects, def));
  return lines;
}

/**
 * One line per ability, except that an "On …" trigger and the trigger right after it
 * share one line when their effect text is the same (plan LR-13, so the card fits):
 * "On arrival and whenever another spirit you control falls: Return a random …".
 * They stay two abilities in play; only the printed text is shared.
 */
function abilityLines(def: CardDef): string[] {
  const out: Array<{ label: string; body: string; merged: boolean } | string> = [];
  for (const ability of def.abilities ?? []) {
    if (ability.kind !== 'trigger') {
      out.push(describeAbility(ability, def));
      continue;
    }
    const line = describeAbility(ability, def);
    const cut = line.indexOf(': ');
    const label = line.slice(0, cut);
    const body = line.slice(cut + 2);
    const prev = out[out.length - 1];
    if (prev && typeof prev !== 'string' && !prev.merged && prev.body === body && prev.label.startsWith('On ')) {
      prev.label = `${prev.label} and ${label.charAt(0).toLowerCase()}${label.slice(1)}`;
      prev.merged = true;
    } else {
      out.push({ label, body, merged: false });
    }
  }
  return out.map((l) => (typeof l === 'string' ? l : `${l.label}: ${l.body}`));
}

/** Compact cost text, e.g. "2🔥🔥", "🌸", "0". */
export function formatCost(cost: Cost): string {
  if (cost.generic + cost.pips.length === 0) return '0';
  const generic = cost.generic > 0 ? String(cost.generic) : '';
  return generic + cost.pips.map((e) => ELEMENT_INFO[e].glyph).join('');
}

/** A rite's speed; a rite without `speed` counts as Handsown (plan 2.2). */
export const speedOf = (def: CardDef): RiteSpeed => (def.speed === 'windsown' ? 'windsown' : 'handsown');

/** The type word of a type line: "Spirit", "Token Spirit", "Windsown rite", "Handsown rite", "Talisman", "Shrine". */
export function cardTypeLabel(def: CardDef): string {
  if (def.type === 'spirit' && def.token) return 'Token Spirit';
  if (def.type === 'rite') return `${SPEED_LABEL[speedOf(def)]} rite`;
  return CARD_TYPE_LABEL[def.type];
}

/**
 * e.g. "Spirit — Ember", "Windsown rite — Tide · Shade", "Handsown rite — Stone", "Shrine — Bloom",
 * "Token Spirit — Bloom", "Talisman — Tide", "Talisman — Colorless".
 */
export function cardTypeLine(def: CardDef): string {
  const type = cardTypeLabel(def);
  const elements = def.elements.map((e) => ELEMENT_INFO[e].name).join(' · ');
  return `${type} — ${elements || 'Colorless'}`;
}
