/**
 * When the Almanac notes fire (plan 5.11): each of items 1–18, FC-20's "just arrived" note and
 * LR-22's first-block note, from duel states built with the test kit over the real cards.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { applyAction, whoMustAct } from '../../engine';
import type { Action, DuelState, PlayerId } from '../../engine';
import { build } from '../../engine/testkit';
import type { BuildSpec } from '../../engine/testkit';
import { initGameDb } from '../../data';
import { NOTE_IDS, REASON_TEXT } from './copy';
import type { NoteId } from './copy';
import { bothSidesBatch, byRank, canMakeThicket, fits, holds, NOTE_KIND, NOTE_RANK, notesFor, pickNote } from './notes';

beforeAll(initGameDb);

const shrines = (id: string, n: number) => Array.from({ length: n }, () => ({ defId: id }));
const deckOf = (id: string, n = 12) => Array.from({ length: n }, () => id);
const uidOf = (s: DuelState, side: PlayerId, defId: string, zone: 'hand' | 'spirits' = 'hand', nth = 0): string => {
  const list = zone === 'hand' ? s.players[side].hand : s.players[side].spirits;
  const found = list.filter((c) => c.defId === defId)[nth];
  if (!found) throw new Error(`no ${defId} in ${side}'s ${zone}`);
  return found.uid;
};
const act = (s: DuelState, a: Action): DuelState => {
  const next = applyAction(s, a);
  if (!next) throw new Error(`illegal: ${JSON.stringify(a)}`);
  return next;
};
/** Passes for whoever holds the say until `until` holds or nobody does. */
const passUntil = (s: DuelState, until: (s: DuelState) => boolean): DuelState => {
  let cur = s;
  for (let i = 0; i < 20 && !until(cur); i++) {
    const p = whoMustAct(cur);
    if (!p || cur.choices.length > 0) break;
    cur = act(cur, { type: 'pass', player: p });
  }
  return cur;
};
const fresh = (spec: BuildSpec): DuelState => build({ phase: 'main1', ...spec });

describe('note data', () => {
  it('every note has a kind and a rank, once', () => {
    expect(Object.keys(NOTE_KIND).sort()).toEqual([...NOTE_IDS].sort());
    expect([...NOTE_RANK].sort()).toEqual([...NOTE_IDS].sort());
    const ids: NoteId[] = ['bud', 'order', 'energy'];
    expect(ids.sort(byRank)).toEqual(['order', 'bud', 'energy']);
  });
});

describe('the basics on the first duel (item 13)', () => {
  const mine = fresh({
    player: {
      hand: ['mistveil_swan'],
      shrines: shrines('shrine_tide', 2),
      deck: deckOf('shrine_tide'),
      spirits: ['pillar_sage'],
    },
    enemy: { shrines: shrines('shrine_tide', 2), deck: deckOf('shrine_tide') },
  });

  it('energy and attacking in your own main phase', () => {
    const ids = notesFor(null, mine);
    expect(ids).toContain('energy');
    expect(ids).toContain('attack');
    expect(holds('attack', { ...mine, phase: 'main2' })).toBe(false);
  });

  it('no notes during the opening hand', () => {
    expect(notesFor(null, { ...mine, phase: 'mulligan' })).toEqual([]);
  });

  it('blocking when they attack (LR-22), and the Fallen pile when a spirit falls', () => {
    let s = fresh({
      active: 'enemy',
      player: {
        shrines: shrines('shrine_tide', 2),
        deck: deckOf('shrine_tide'),
        spirits: ['mistveil_swan'],
      },
      enemy: {
        shrines: shrines('shrine_tide', 2),
        deck: deckOf('shrine_tide'),
        spirits: ['mistveil_swan'],
      },
    });
    const theirs = uidOf(s, 'enemy', 'mistveil_swan', 'spirits');
    const swan = uidOf(s, 'player', 'mistveil_swan', 'spirits');
    s = act(s, { type: 'goToCombat', player: 'enemy' });
    s = passUntil(s, (x) => x.phase === 'declareAttackers');
    s = act(s, {
      type: 'declareAttackers',
      player: 'enemy',
      attackers: [theirs],
    });
    s = passUntil(s, (x) => x.phase === 'declareBlockers');
    expect(s.phase).toBe('declareBlockers');
    expect(notesFor(null, s)).toContain('block');
    expect(canMakeThicket(s)).toBe(false);
    const prev = s;
    s = act(s, {
      type: 'declareBlockers',
      player: 'player',
      blocks: { [swan]: theirs },
    });
    s = passUntil(s, (x) => x.phase === 'main2' || x.players.player.graveyard.length > 0);
    expect(s.players.player.graveyard.length + s.players.enemy.graveyard.length).toBeGreaterThan(0);
    expect(notesFor(prev, s)).toContain('fallen');
    expect(holds('block', s)).toBe(false);
  });
});

describe('the Bud (items 1, 2, 3, 7, 8, 10, 11, 12)', () => {
  const budSpec: BuildSpec = {
    player: {
      hand: ['cinder_arrow', 'ec_ti_tea_leaf_augury'],
      shrines: [...shrines('shrine_ember', 2), ...shrines('shrine_tide', 1)],
      deck: deckOf('shrine_ember'),
    },
    enemy: {
      hand: ['bd_lost_among_the_reeds'],
      shrines: shrines('shrine_tide', 2),
      deck: deckOf('shrine_tide'),
    },
  };

  it('something budding (1), a Windsown card in hand (2), then a Nip (8)', () => {
    const s0 = fresh(budSpec);
    expect(notesFor(null, s0)).toContain('windsown');
    expect(notesFor(null, s0)).not.toContain('bud');
    const s1 = act(s0, {
      type: 'cast',
      player: 'player',
      uid: uidOf(s0, 'player', 'cinder_arrow'),
      target: { kind: 'player', player: 'enemy' },
    });
    expect(s1.bud.length).toBe(1);
    expect(notesFor(s0, s1)).toContain('bud');
    const reeds = uidOf(s1, 'enemy', 'bd_lost_among_the_reeds');
    const s2 = act(s1, {
      type: 'cast',
      player: 'enemy',
      uid: reeds,
      target: { kind: 'bud', id: s1.bud[0].id } as never,
    });
    const s3 = passUntil(s2, (x) => x.events.some((e) => e.type === 'nipped'));
    expect(notesFor(s2, s3)).toContain('nip');
  });

  it('a Handsown card refused outside a main phase (3), from the toast', () => {
    const s = fresh(budSpec);
    expect(notesFor(s, s, { toast: REASON_TEXT.handsown })).toContain('handsown');
    expect(notesFor(s, s, { toast: REASON_TEXT.mainOnly })).toContain('handsown');
    expect(notesFor(s, s, { toast: 'Not enough energy.' })).not.toContain('handsown');
  });

  it('a Handsown card refused in its hand preview (3): a tap shows the reason inline, no toast (P10-ALM-02)', () => {
    const s = fresh(budSpec);
    expect(notesFor(s, s, { refused: REASON_TEXT.mainOnly })).toContain('handsown');
    expect(notesFor(s, s, { refused: REASON_TEXT.handsown })).toContain('handsown');
    expect(notesFor(s, s, { refused: 'Not enough energy.' })).not.toContain('handsown');
    expect(notesFor(s, s, { refused: null, toast: null })).not.toContain('handsown');
  });

  it('a drop (7) and an offering (12) come from the events', () => {
    const s = fresh(budSpec);
    const dropped = {
      ...s,
      events: [{ type: 'dropped', id: 'b1', player: 'player', defId: 'cinder_arrow' }],
    } as DuelState;
    expect(notesFor(s, dropped)).toContain('drop');
    const offered = {
      ...s,
      events: [{ type: 'offered', uid: 'c1', defId: 'pillar_sage', owner: 'player' }],
    } as DuelState;
    expect(notesFor(s, offered)).toContain('offering');
    // The same state seen again brings no event notes.
    expect(notesFor(dropped, dropped)).not.toContain('drop');
  });

  it('Tailwind (10) and Till dawn (11) on their turn', () => {
    const s = fresh({
      active: 'enemy',
      player: {
        hand: ['ember_flick'],
        shrines: shrines('shrine_ember', 2),
        deck: deckOf('shrine_ember'),
        spirits: ['mistveil_swan'],
      },
      enemy: {
        hand: ['cinder_arrow'],
        shrines: shrines('shrine_ember', 2),
        deck: deckOf('shrine_tide'),
      },
    });
    const ids = notesFor(null, s);
    expect(ids).toContain('tillDawn');
    // Tailwind shows only while you hold the say on their turn.
    expect(holds('tailwind', s)).toBe(false);
    const cast = act(s, {
      type: 'cast',
      player: 'enemy',
      uid: uidOf(s, 'enemy', 'cinder_arrow'),
      target: { kind: 'player', player: 'player' },
    });
    expect(whoMustAct(cast)).toBe('player');
    expect(notesFor(s, cast)).toContain('tailwind');
  });
});

describe('Spurs and arrivals (item 6, FC-20)', () => {
  it('a usable Spur, and a spirit that just arrived', () => {
    const s = fresh({
      player: {
        shrines: shrines('shrine_bloom', 1),
        deck: deckOf('shrine_bloom'),
        spirits: ['bd_where_the_bees_winter', { defId: 'mistveil_swan', arrivedThisTurn: true }],
      },
      enemy: {
        shrines: shrines('shrine_tide', 2),
        deck: deckOf('shrine_tide'),
      },
    });
    const ids = notesFor(null, s);
    expect(ids).toContain('spur');
    expect(ids).toContain('arrived');
    const settled = {
      ...s,
      players: {
        ...s.players,
        player: {
          ...s.players.player,
          spirits: s.players.player.spirits.map((x) => ({
            ...x,
            arrivedThisTurn: false,
          })),
        },
      },
    };
    expect(holds('arrived', settled)).toBe(false);
  });
});

describe('combat (items 4, 5, 9)', () => {
  it('a Thicket you can make (4)', () => {
    let s = fresh({
      active: 'enemy',
      player: {
        shrines: shrines('shrine_bloom', 2),
        deck: deckOf('shrine_bloom'),
        spirits: ['ec_bl_needlecrown_saguaro', 'ec_sh_hollowhorn_stalker', 'pillar_sage'],
      },
      enemy: {
        shrines: shrines('shrine_ember', 2),
        deck: deckOf('shrine_ember'),
        spirits: ['em_scorchhorn_bison', 'mistveil_swan'],
      },
    });
    const bison = uidOf(s, 'enemy', 'em_scorchhorn_bison', 'spirits');
    s = act(s, { type: 'goToCombat', player: 'enemy' });
    s = passUntil(s, (x) => x.phase === 'declareAttackers');
    s = act(s, {
      type: 'declareAttackers',
      player: 'enemy',
      attackers: [bison],
    });
    s = passUntil(s, (x) => x.phase === 'declareBlockers');
    expect(canMakeThicket(s)).toBe(true);
    expect(notesFor(null, s)).toEqual(expect.arrayContaining(['block', 'thicket']));
  });

  it('the Rake chip (5) and a Brink wake (9)', () => {
    let s = fresh({
      // Ember Flick in hand: a play that fits the Brink, so the game wakes you there.
      player: {
        hand: ['ember_flick'],
        shrines: shrines('shrine_ember', 2),
        deck: deckOf('shrine_ember'),
        spirits: ['wildfire_wyrm'],
      },
      enemy: {
        shrines: shrines('shrine_bloom', 2),
        deck: deckOf('shrine_bloom'),
        spirits: ['pillar_sage', 'pillar_sage', 'pillar_sage'],
      },
    });
    const wyrm = uidOf(s, 'player', 'wildfire_wyrm', 'spirits');
    s = act(s, { type: 'goToCombat', player: 'player' });
    s = passUntil(s, (x) => x.phase === 'declareAttackers');
    s = act(s, {
      type: 'declareAttackers',
      player: 'player',
      attackers: [wyrm],
    });
    s = passUntil(s, (x) => x.phase === 'declareBlockers');
    const blocks = Object.fromEntries(s.players.enemy.spirits.map((b) => [b.uid, wyrm]));
    s = act(s, { type: 'declareBlockers', player: 'enemy', blocks });
    s = passUntil(s, (x) => x.phase === 'brink' && x.bud.length === 0 && whoMustAct(x) === 'player');
    expect(s.phase).toBe('brink');
    const ids = notesFor(null, s);
    expect(ids).toContain('brink');
    expect(ids).toContain('rake');
  });
});

describe('round 2 (items 14–18)', () => {
  it('an ability buds (14)', () => {
    const s = fresh({
      player: {
        shrines: shrines('shrine_bloom', 2),
        deck: deckOf('shrine_bloom'),
      },
      enemy: { deck: deckOf('shrine_tide') },
    });
    const item = {
      id: 'b9',
      batch: 'b9',
      controller: 'enemy' as const,
      source: { kind: 'trigger', uid: 'c1', defId: 'pillar_sage', index: 0 },
    };
    const budded = {
      ...s,
      bud: [item],
      events: [{ type: 'budAdded', item, player: 'enemy' }],
    } as unknown as DuelState;
    expect(notesFor(s, budded)).toEqual(expect.arrayContaining(['bud', 'ability']));
    expect(bothSidesBatch(budded)).toBe(false);
  });

  it("both sides' abilities in one batch (16)", () => {
    const s = fresh({
      player: { deck: deckOf('shrine_bloom') },
      enemy: { deck: deckOf('shrine_tide') },
    });
    const mk = (id: string, controller: PlayerId) => ({
      id,
      batch: 'b1',
      controller,
      source: { kind: 'trigger', uid: 'c1', defId: 'pillar_sage', index: 0 },
    });
    const both = {
      ...s,
      bud: [mk('b1', 'player'), mk('b2', 'enemy')],
    } as unknown as DuelState;
    expect(bothSidesBatch(both)).toBe(true);
    expect(notesFor(s, both)).toContain('both');
  });

  it("both sides' abilities in one batch from real play: two spirits fall in one blow (16)", () => {
    // His Fuseling (2/1, falls: 1 damage to you) attacks; your Duskwing Bat (2/1, falls: drain 1)
    // blocks it. Both fall in one damage step, so both abilities bud in one batch.
    let s = fresh({
      active: 'enemy',
      player: { shrines: shrines('shrine_shade', 2), deck: deckOf('shrine_shade'), spirits: ['duskwing_bat'] },
      enemy: { shrines: shrines('shrine_ember', 2), deck: deckOf('shrine_ember'), spirits: ['fuseling'] },
    });
    const fuse = uidOf(s, 'enemy', 'fuseling', 'spirits');
    const bat = uidOf(s, 'player', 'duskwing_bat', 'spirits');
    s = act(s, { type: 'goToCombat', player: 'enemy' });
    s = passUntil(s, (x) => x.phase === 'declareAttackers');
    s = act(s, { type: 'declareAttackers', player: 'enemy', attackers: [fuse] });
    s = passUntil(s, (x) => x.phase === 'declareBlockers');
    let prev = s;
    s = act(s, { type: 'declareBlockers', player: 'player', blocks: { [bat]: fuse } });
    const seen = new Set<NoteId>(notesFor(prev, s));
    for (let i = 0; i < 20 && s.players.player.graveyard.length + s.players.enemy.graveyard.length < 2; i++) {
      const p = whoMustAct(s);
      if (!p || s.choices.length > 0) break;
      prev = s;
      s = act(s, { type: 'pass', player: p });
      for (const id of notesFor(prev, s)) seen.add(id);
    }
    expect(s.players.player.graveyard.map((c) => c.defId)).toContain('duskwing_bat');
    expect(s.players.enemy.graveyard.map((c) => c.defId)).toContain('fuseling');
    expect([...seen]).toEqual(expect.arrayContaining(['both', 'ability', 'fallen']));
  });

  it('the order sheet (15), the stake prompt (17) and a trigger-only say (18) are now-notes', () => {
    const s = fresh({
      player: { deck: deckOf('shrine_bloom') },
      enemy: { deck: deckOf('shrine_tide') },
    });
    const order = {
      ...s,
      choices: [{ kind: 'order', player: 'player', ids: ['b1', 'b2'] }],
    } as DuelState;
    expect(notesFor(s, order)).toContain('order');
    expect(holds('order', s)).toBe(false);
    const theirOrder = {
      ...s,
      choices: [{ kind: 'order', player: 'enemy', ids: ['b1', 'b2'] }],
    } as DuelState;
    expect(holds('order', theirOrder)).toBe(false);
    const stake = {
      ...s,
      choices: [{ kind: 'stake', player: 'player', id: 'b1', amount: 2, by: 'enemy' }],
    } as unknown as DuelState;
    expect(notesFor(s, stake)).toContain('stake');
  });

  it('a trigger-only say at Dawn (18)', () => {
    let s = build({
      active: 'enemy',
      phase: 'main2',
      player: {
        hand: ['sap_surge'],
        shrines: shrines('shrine_bloom', 2),
        deck: deckOf('shrine_bloom'),
        spirits: ['pillar_sage'],
      },
      enemy: {
        shrines: shrines('shrine_ember', 2),
        deck: deckOf('shrine_ember'),
      },
    });
    s = act(s, { type: 'endTurn', player: 'enemy' });
    s = passUntil(s, (x) => x.resume !== null || x.active === 'player');
    expect(s.resume).toBe('draw');
    expect(notesFor(null, s)).toContain('resumeSay');
  });
});

describe('a waiting note shows only where it fits (PLAY-02)', () => {
  const spec: BuildSpec = {
    player: {
      hand: ['cinder_arrow'],
      shrines: shrines('shrine_ember', 2),
      deck: deckOf('shrine_ember'),
      spirits: ['wildfire_wyrm'],
    },
    enemy: { shrines: shrines('shrine_tide', 2), deck: deckOf('shrine_tide') },
  };

  it('the Bud note waits while you choose attackers, and shows in your main phase or while something buds', () => {
    let s = fresh(spec);
    const s1 = act(s, { type: 'cast', player: 'player', uid: uidOf(s, 'player', 'cinder_arrow'), target: { kind: 'player', player: 'enemy' } });
    expect(notesFor(s, s1)).toContain('bud');
    expect(fits('bud', s1)).toBe(true);
    // The Arrow unfurls: your main phase again, nothing budding. The note fits here.
    s = passUntil(s1, (x) => x.bud.length === 0 && whoMustAct(x) === 'player');
    expect(s.phase).toBe('main1');
    expect(pickNote(['bud'], s, (id) => id === 'bud')).toBe('bud');
    // You tap Attack: choosing attackers. The waiting Bud note does not show here.
    s = act(s, { type: 'goToCombat', player: 'player' });
    s = passUntil(s, (x) => x.phase === 'declareAttackers');
    expect(whoMustAct(s)).toBe('player');
    expect(fits('bud', s)).toBe(false);
    expect(pickNote(['bud', 'ability', 'fallen'], s)).toBe(null);
    // After the blows, in your second main phase, it shows.
    s = act(s, { type: 'declareAttackers', player: 'player', attackers: [uidOf(s, 'player', 'wildfire_wyrm', 'spirits')] });
    s = passUntil(s, (x) => x.phase === 'main2' && whoMustAct(x) === 'player');
    expect(s.phase).toBe('main2');
    expect(pickNote(['bud'], s, (id) => id === 'bud')).toBe('bud');
  });

  it('info notes wait while you choose blockers; the block note shows', () => {
    let s = fresh({
      active: 'enemy',
      player: { shrines: shrines('shrine_tide', 2), deck: deckOf('shrine_tide'), spirits: ['mistveil_swan'] },
      enemy: { shrines: shrines('shrine_tide', 2), deck: deckOf('shrine_tide'), spirits: ['mistveil_swan'] },
    });
    s = act(s, { type: 'goToCombat', player: 'enemy' });
    s = passUntil(s, (x) => x.phase === 'declareAttackers');
    s = act(s, { type: 'declareAttackers', player: 'enemy', attackers: [uidOf(s, 'enemy', 'mistveil_swan', 'spirits')] });
    s = passUntil(s, (x) => x.phase === 'declareBlockers');
    expect(fits('fallen', s)).toBe(false);
    expect(fits('ability', s)).toBe(false);
    expect(pickNote(['fallen', 'bud'], s)).toBe('block');
    expect(pickNote(['fallen', 'bud'], s, (id) => id !== 'block')).toBe(null);
  });

  it('a seen note is never picked', () => {
    const s = fresh(spec);
    expect(pickNote(['fallen'], s, (id) => id !== 'fallen' && id !== 'energy' && id !== 'attack' && id !== 'windsown')).toBe(null);
  });
});
