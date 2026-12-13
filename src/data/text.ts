import { tryGetCardDef } from '../engine/db';
import { ELEMENT_INFO, KEYWORD_INFO } from '../engine/types';
import type { Ability, CardDef, Cost, Effect, Selector, TargetSpec, TriggerKind } from '../engine/types';
import { CARDS } from './cards';

/*
 * Rules text generated from card data, so the card face always matches what
 * the engine does. Player-facing vocabulary: energy, exhaust, Fallen pile,
 * spirit, rite, shrine.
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

/**
 * How a target spec reads in rules text, e.g. "target spirit", "target enemy spirit",
 * "any target", "target enemy", "target exhausted enemy spirit with power 2 or less".
 */
export function describeTarget(spec: TargetSpec | undefined): string {
  if (!spec) return 'the chosen target';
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
}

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
      return 'your opponent';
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

function statsText(power: number, toughness: number): string {
  return `${signed(power)}/${signed(toughness)}`;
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
      return `You lose ${effect.amount} life.`;
    case 'rampShrine':
      return `Put a shrine from your deck into play${effect.exhausted ? ' exhausted' : ''}.`;
    case 'recall':
      return 'Return a random spirit card from your Fallen pile to your hand.';
  }
}

/** One effect as text, e.g. "Deal 2 damage to target spirit." */
export function describeEffect(effect: Effect, def?: CardDef): string {
  return effectSentence(effect, { spec: def?.target, targetNamed: false });
}

/**
 * A list of effects as one sentence group. Repeated mentions of the chosen target
 * read "it", and a buff followed by a keyword grant to the same spirits with the
 * same duration is merged ("... gets +2/+2 and gains Lifebond this turn.").
 */
export function describeEffects(effects: Effect[], def?: CardDef): string {
  const ctx: TextContext = { spec: def?.target, targetNamed: false };
  const parts: string[] = [];
  for (let i = 0; i < effects.length; i++) {
    const e = effects[i];
    const next = effects[i + 1];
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

/** One ability as a line, e.g. "On arrival: Draw a card." or "Other Bloom spirits you control get +1/+1." */
export function describeAbility(ability: Ability, def?: CardDef): string {
  if (ability.kind === 'anthem') {
    const element = ability.element ? `${ELEMENT_INFO[ability.element].name} ` : '';
    return `Other ${element}spirits you control get ${statsText(ability.power, ability.toughness)}.`;
  }
  return `${TRIGGER_LABEL[ability.on]}: ${describeEffects(ability.effects, def)}`;
}

/** Rules-text lines for a card, generated from its keywords/abilities/effects. */
export function describeCard(def: CardDef): string[] {
  const lines: string[] = [];
  if (def.type === 'shrine') {
    const names = def.elements.map((e) => ELEMENT_INFO[e].name);
    lines.push(names.length ? `Exhaust: gain 1 ${names.join(' or ')} energy.` : 'Exhaust: gain 1 energy.');
    if (def.entersExhausted) lines.push('Enters exhausted.');
    return lines;
  }
  if (def.keywords?.length) lines.push(def.keywords.map((k) => KEYWORD_INFO[k].name).join(', '));
  for (const ability of def.abilities ?? []) lines.push(describeAbility(ability, def));
  if (def.effects?.length) lines.push(describeEffects(def.effects, def));
  return lines;
}

/** Compact cost text, e.g. "2🔥🔥", "🌸", "0". */
export function formatCost(cost: Cost): string {
  if (cost.generic + cost.pips.length === 0) return '0';
  const generic = cost.generic > 0 ? String(cost.generic) : '';
  return generic + cost.pips.map((e) => ELEMENT_INFO[e].glyph).join('');
}

/** e.g. "Spirit — Ember", "Rite — Tide · Shade", "Shrine — Bloom", "Token Spirit — Bloom". */
export function cardTypeLine(def: CardDef): string {
  const type = def.type === 'spirit' ? (def.token ? 'Token Spirit' : 'Spirit') : def.type === 'rite' ? 'Rite' : 'Shrine';
  const elements = def.elements.map((e) => ELEMENT_INFO[e].name).join(' · ');
  return elements ? `${type} — ${elements}` : type;
}
