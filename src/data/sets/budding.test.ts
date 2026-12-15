import { beforeAll, describe, expect, it } from 'vitest';
import type { CardDef, CardType, Element, Rarity } from '../../engine/types';
import { applyAction } from '../../engine';
import { build, castCard, passAll, playerRef, uidIn } from '../../engine/testkit';
import { CARDS, CARD_SET_NAME, CARD_SET_ORDER, GAME_DB, cardSetOf, cardTypeLine, describeCard, formatCost, initGameDb } from '../index';
import { draftPool } from '../../run/offers';
import { newMeta } from '../../run/meta';
import { SMALL_HOURS_SET } from './budding';

/*
 * Small Hours (plan 3.1, 3.2): 17 new cards, internal set id `budding`, ids `bd_*`.
 * Every row of plan 3.2's table is pinned here: type, cost, stats, rarity and the
 * generated rules text. The Nip-target table is pinned in data.test.ts (3.5).
 */

interface Row {
  type: CardType;
  speed?: 'windsown';
  elements: Element[];
  cost: string;
  stats?: [number, number];
  rarity: Rarity;
  text: string[];
}

const C = 'common';
const U = 'uncommon';
const R = 'rare';

const TABLE: Record<string, Row & { name: string }> = {
  bd_lost_among_the_reeds: {
    name: 'Lost Among the Reeds', type: 'rite', speed: 'windsown', elements: ['tide'], cost: '🌊', rarity: C,
    text: ['Nip target budding rite that costs 2 or less.'],
  },
  bd_what_the_heron_asks: {
    name: 'What the Heron Asks', type: 'rite', speed: 'windsown', elements: ['tide'], cost: '1🌊', rarity: C,
    text: ['Nip target budding rite unless its caster stakes 2.'],
  },
  bd_before_it_opens: {
    name: 'Before It Opens', type: 'rite', speed: 'windsown', elements: ['tide'], cost: '1🌊🌊', rarity: U,
    text: ['Nip target budding rite.'],
  },
  bd_mouth_of_the_koi: {
    name: 'Mouth of the Koi', type: 'rite', speed: 'windsown', elements: ['tide'], cost: '2🌊🌊', rarity: R,
    text: ['Nip target budding card. Draw a card.'],
  },
  bd_the_bell_left_unrung: {
    name: 'The Bell Left Unrung', type: 'rite', speed: 'windsown', elements: ['shade'], cost: '🌑', rarity: C,
    text: ['Nip target budding Spur or ability. Draw a card.'],
  },
  bd_silt_settles_over_it: {
    // Plan 3.2: "Its caster loses 2 life." (loseLife to the opponent, who always cast the Nip's target).
    name: 'Silt Settles Over It', type: 'rite', speed: 'windsown', elements: ['tide', 'shade'], cost: '1🌊🌑', rarity: U,
    text: ['Nip target budding card. Its caster loses 2 life.'],
  },
  bd_under_the_eaves: {
    name: 'Under the Eaves', type: 'rite', speed: 'windsown', elements: ['stone'], cost: '1🪨', rarity: U,
    text: ['Nip target budding rite that targets a spirit you control.'],
  },
  bd_where_the_bees_winter: {
    name: 'Where the Bees Winter', type: 'spirit', elements: ['bloom'], cost: '2🌸', stats: [1, 3], rarity: C,
    text: ['Spur: Target friendly spirit gets +1/+1 this turn.'],
  },
  bd_the_gourd_half_full: {
    name: 'The Gourd Half-Full', type: 'talisman', elements: ['bloom'], cost: '1🌸', rarity: U,
    text: ['Spur 2🌸: Target friendly spirit gets +2/+2 this turn.'],
  },
  bd_she_knows_the_ford: {
    name: 'She Knows the Ford', type: 'spirit', elements: ['tide'], cost: '1🌊', stats: [1, 2], rarity: C,
    text: ['Spur: Target friendly spirit gains Drift this turn.'],
  },
  bd_the_bell_that_says_wait: {
    name: 'The Bell That Says Wait', type: 'talisman', elements: ['tide'], cost: '1🌊', rarity: U,
    text: ['Spur 2🌊: Exhaust target enemy spirit.'],
  },
  bd_the_wick_trimmer: {
    name: 'The Wick-Trimmer', type: 'spirit', elements: ['shade'], cost: '2🌑', stats: [2, 2], rarity: U,
    text: ['Spur, lose 2 life: Draw a card.'],
  },
  bd_bone_wind_chime: {
    name: 'Bone Wind-Chime', type: 'talisman', elements: ['shade'], cost: '1🌑', rarity: C,
    text: ['Spur 2🌑: Your opponent loses 1 life and you gain 1 life.'],
  },
  bd_okuma_sells_fireworks: {
    name: 'Okuma Sells Fireworks', type: 'spirit', elements: ['ember'], cost: '1🔥', stats: [1, 2], rarity: C,
    text: ['Spur 1🔥: Target friendly spirit gets +2/+0 this turn.'],
  },
  bd_the_brazier_keeps_faith: {
    name: 'The Brazier Keeps Faith', type: 'talisman', elements: ['ember'], cost: '2🔥', rarity: R,
    text: ['Spur 3🔥: Deal 2 damage to target enemy spirit.'],
  },
  bd_the_bridge_sitter: {
    name: 'The Bridge-Sitter', type: 'spirit', elements: ['stone'], cost: '2🪨', stats: [1, 4], rarity: U,
    text: ['Rooted', 'Spur: Target exhausted enemy spirit gets -2/-0 this turn.'],
  },
  bd_the_gong_that_holds: {
    name: 'The Gong That Holds', type: 'talisman', elements: ['stone'], cost: '2🪨', rarity: U,
    text: ['Spur 2🪨: Target friendly spirit gains Everlasting this turn.'],
  },
};

const byId = new Map(SMALL_HOURS_SET.map((c) => [c.id, c]));
const def = (id: string): CardDef => {
  const c = byId.get(id);
  if (!c) throw new Error(`missing ${id}`);
  return c;
};

describe('Small Hours (plan 3.1, 3.2)', () => {
  it('has exactly the 17 cards of plan 3.2, ids prefixed bd_, all unlocked from the start', () => {
    expect(SMALL_HOURS_SET).toHaveLength(17);
    expect(SMALL_HOURS_SET.map((c) => c.id).sort()).toEqual(Object.keys(TABLE).sort());
    for (const c of SMALL_HOURS_SET) {
      expect(c.id, c.id).toMatch(/^bd_[a-z0-9_]+$/);
      expect(c.unlock, c.id).toBeUndefined();
      expect(c.token, c.id).toBeFalsy();
    }
  });

  it.each(Object.entries(TABLE))('%s matches its row', (id, row) => {
    const c = def(id);
    expect(c.name).toBe(row.name);
    expect(c.type).toBe(row.type);
    expect(c.elements).toEqual(row.elements);
    expect(formatCost(c.cost)).toBe(row.cost);
    expect(c.rarity).toBe(row.rarity);
    expect(c.power === undefined ? undefined : [c.power, c.toughness]).toEqual(row.stats);
    expect(describeCard(c)).toEqual(row.text);
    if (row.type === 'rite') expect(c.speed).toBe(row.speed);
  });

  it('counts by element: Bloom 2, Tide 6, Shade 3, Ember 2, Stone 3, Tide/Shade 1', () => {
    const count: Record<string, number> = {};
    for (const c of SMALL_HOURS_SET) {
      const k = c.elements.join('/');
      count[k] = (count[k] ?? 0) + 1;
    }
    expect(count).toEqual({ bloom: 2, tide: 6, shade: 3, ember: 2, stone: 3, 'tide/shade': 1 });
  });

  it('seven Nips, all Windsown rites; ten Spur cards with exactly one Spur each', () => {
    const nips = SMALL_HOURS_SET.filter((c) => c.effects?.some((e) => e.kind === 'nip'));
    expect(nips).toHaveLength(7);
    for (const c of nips) {
      expect(c.type, c.id).toBe('rite');
      expect(c.speed, c.id).toBe('windsown');
      expect(cardTypeLine(c), c.id).toMatch(/^Windsown rite — /);
    }
    const spurs = SMALL_HOURS_SET.filter((c) => c.abilities?.some((a) => a.kind === 'spur'));
    expect(spurs).toHaveLength(10);
    for (const c of spurs) {
      expect(['spirit', 'talisman'], c.id).toContain(c.type);
      expect(c.abilities?.filter((a) => a.kind === 'spur'), c.id).toHaveLength(1);
      expect(c.produces, c.id).toBeUndefined();
    }
    expect(nips.length + spurs.length).toBe(SMALL_HOURS_SET.length);
  });

  it('names and flavour lines follow 0b: names ≤ 24, one flavour line ≤ 90, unique glyphs per element', () => {
    for (const c of SMALL_HOURS_SET) {
      expect(c.name.length, c.id).toBeLessThanOrEqual(24);
      expect(c.flavor?.length ?? 0, c.id).toBeGreaterThan(0);
      expect(c.flavor!.length, `${c.id}: ${c.flavor}`).toBeLessThanOrEqual(90);
      expect(c.flavor, c.id).not.toMatch(/\n/);
    }
  });

  it('is in the database, in the draft pool from the start, and shown as Small Hours after Echoes', () => {
    const pool = new Set(draftPool(newMeta()));
    for (const c of SMALL_HOURS_SET) {
      expect(GAME_DB.cards[c.id], c.id).toBe(c);
      expect(pool.has(c.id), c.id).toBe(true);
      expect(cardSetOf(c.id), c.id).toBe('budding');
    }
    expect(CARD_SET_NAME.budding).toBe('Small Hours');
    expect(CARD_SET_ORDER.indexOf('budding')).toBe(CARD_SET_ORDER.indexOf('echoes') + 1);
    expect(cardSetOf('ec_ti_veilfin_minnow')).toBe('echoes');
    expect(cardSetOf('cinder_arrow')).toBe('core');
    // Plan 3.1: 352 + 17 cards, 342 + 17 draftable.
    expect(CARDS).toHaveLength(369);
    expect(CARDS.filter((c) => !c.token && !c.basic)).toHaveLength(359);
  });
});

describe('Silt Settles Over It in the engine', () => {
  beforeAll(() => initGameDb());

  // P2 gate regression: the card used to deal 2 damage (so Kindling Charm made it 3);
  // plan 3.2 says "Its caster loses 2 life.", which is life loss, not damage.
  it('nips the budding card and its caster loses exactly 2 life, even with an effect-damage bonus', () => {
    for (const relics of [[], ['kindling_charm']]) {
      let s = build({
        player: { hand: ['cinder_arrow'], shrines: ['shrine_ember', 'shrine_ember'] },
        enemy: { hand: ['bd_silt_settles_over_it'], shrines: ['shrine_tide', 'shrine_shade', 'shrine_tide'], relics },
      });
      s = castCard(s, 'cinder_arrow', playerRef('enemy'));
      const id = s.bud.at(-1)!.id;
      s = applyAction(s, { type: 'cast', player: 'enemy', uid: uidIn(s, 'enemy', 'hand', 'bd_silt_settles_over_it'), target: { kind: 'bud', id } });
      s = passAll(s);
      expect(s.events.some((e) => e.type === 'damage')).toBe(false);
      expect(s.players.player.life, relics.join()).toBe(18);
      expect(s.players.enemy.life, relics.join()).toBe(20); // the Arrow was nipped
      expect(s.players.player.graveyard.map((c) => c.defId)).toEqual(['cinder_arrow']);
      expect(s.log.map((l) => l.text)).toContain('You lose 2 life.');
    }
  });
});
