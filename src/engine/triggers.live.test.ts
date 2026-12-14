/**
 * WP-05 on live card data (plan 2.2's triggers list): the R-G8 order oracle, re-aiming with
 * Petalwing Moth and Whetclaw Badger, the Sister Seafoam + Teapot + Sapwell Dryad sheet, and The
 * Bell Left Unrung (the only Nip that can nip an ability, a prick included).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GAME_DB, initGameDb } from '../data';
import { applyAction, getCardDef, orderFree, targetLegal, whoMustAct } from './index';
import type { ApplyOptions, BudItem, CardDef, DuelState, Effect, GameEvent, PlayerId, TargetRef } from './index';
import { Rng } from './rng';
import { build, passAll, spiritRef, uidIn, useTestDb, type BuildSpec, type SpiritSpec } from './testkit';

beforeAll(initGameDb);
afterAll(useTestDb);

const CARDS: CardDef[] = Object.values(GAME_DB.cards);
const lots = (n = 12) => Array.from({ length: n }, (_, i) => ['shrine_ember', 'shrine_bloom', 'shrine_tide', 'shrine_shade', 'shrine_stone'][i % 5]);
const SHRINE = (CARDS.find((c) => c.type === 'shrine' && c.basic) ?? CARDS.find((c) => c.type === 'shrine'))!.id;
const BASICS = CARDS.filter((c) => c.type === 'shrine' && c.basic).map((c) => c.id);
const DECK = Array.from({ length: 8 }, () => 'kindle_newt');

function duel(spec: BuildSpec = {}): DuelState {
  return build({
    ...spec,
    player: { shrines: BASICS.length ? lots().map((_, i) => BASICS[i % BASICS.length]) : [SHRINE], deck: DECK, ...spec.player },
    enemy: { shrines: BASICS.length ? lots().map((_, i) => BASICS[i % BASICS.length]) : [SHRINE], deck: DECK, ...spec.enemy },
  });
}
const sp = (s: DuelState, p: PlayerId, defId: string, n = 0) => uidIn(s, p, 'spirits', defId, n);
const hand = (s: DuelState, p: PlayerId, defId: string, n = 0) => uidIn(s, p, 'hand', defId, n);
const ofType = <T extends GameEvent['type']>(s: DuelState, t: T) => s.events.filter((e): e is Extract<GameEvent, { type: T }> => e.type === t);
const logs = (s: DuelState) => s.log.map((l) => l.text);
function cast(s: DuelState, p: PlayerId, defId: string, target?: TargetRef, opts?: ApplyOptions): DuelState {
  return applyAction(s, { type: 'cast', player: p, uid: hand(s, p, defId), ...(target ? { target } : {}) }, opts);
}
function pass(s: DuelState, opts?: ApplyOptions): DuelState {
  return applyAction(s, { type: 'pass', player: whoMustAct(s)! }, opts);
}

// ---------------------------------------------------------------------------
// The order oracle (R-G8)
// ---------------------------------------------------------------------------

const triggerCards = () =>
  CARDS.filter(
    (c) => !c.token && (c.type === 'spirit' || c.type === 'talisman') && (c.abilities ?? []).some((a) => a.kind === 'trigger' && !(a.on === 'arrive' && c.target)),
  );

function permutations<T>(xs: readonly T[]): T[][] {
  if (xs.length <= 1) return [xs.slice()];
  const out: T[][] = [];
  xs.forEach((x, i) => {
    for (const rest of permutations([...xs.slice(0, i), ...xs.slice(i + 1)])) out.push([x, ...rest]);
  });
  return out;
}

/** The state compared by the oracle: hands sorted; log, events and the copy key of the last unfurl dropped; only the winner once the duel ended. */
function oracleView(s: DuelState): unknown {
  if (s.phase === 'ended') return { winner: s.winner };
  const c = JSON.parse(JSON.stringify(s)) as DuelState;
  const loose = c as unknown as Record<string, unknown>;
  delete loose.log;
  delete loose.events;
  delete loose.lastUnfurled;
  for (const p of ['player', 'enemy'] as const) c.players[p].hand.sort((a, b) => (a.defId + a.uid < b.defId + b.uid ? -1 : 1));
  return c;
}

/** Unfurl `order` (first = unfurls first) from a quiet Bud, both players assumed. */
function unfurlInOrder(s: DuelState, order: readonly BudItem[]): DuelState {
  const st: DuelState = { ...s, bud: order.slice().reverse(), priority: s.active, passedBy: null, lastAdd: null, resume: null, phase: 'main1' };
  return passAll(st, { assumePass: 'both' });
}

describe('R-G8: the order oracle (live data)', () => {
  it('every permutation of order-free batches of up to 5 live abilities in random states reaches the same state', () => {
    const rng = new Rng(20261214);
    const abilityCards = triggerCards();
    const spirits = CARDS.filter((c) => c.type === 'spirit' && !c.token).map((c) => c.id);
    const nettle = CARDS.filter((c) => c.type === 'spirit' && !c.token && (c.keywords ?? []).includes('thorns')).map((c) => c.id);
    const kindlers = CARDS.filter((c) => c.type === 'spirit' && !c.token && (c.keywords ?? []).includes('kindle')).map((c) => c.id);
    const perennials = CARDS.filter((c) => c.type === 'spirit' && !c.token && (c.keywords ?? []).includes('perennial')).map((c) => c.id);
    const anyCards = CARDS.filter((c) => !c.token && c.type !== 'shrine').map((c) => c.id);
    let tested = 0;
    let perms = 0;
    let skipped = 0;
    const kinds = new Set<string>();
    for (let round = 0; tested < 150 && round < 5000; round++) {
      const p: PlayerId = rng.next() < 0.5 ? 'player' : 'enemy';
      const q: PlayerId = p === 'player' ? 'enemy' : 'player';
      const k = 2 + rng.int(4);
      // Pick the batch's cards first (copies a third of the time), then build a state around them.
      const picks: CardDef[] = [];
      const copies = rng.next() < 0.33;
      for (let i = 0; i < k; i++) picks.push(copies && i > 0 ? picks[0] : rng.pick(abilityCards));
      const builtins: Array<'kindle' | 'perennial' | 'thorns'> = [];
      if (!copies) for (let i = 0; i < k; i++) if (rng.next() < 0.2) builtins.push(rng.pick(['kindle', 'perennial', 'thorns'] as const));
      const mine: SpiritSpec[] = [];
      const talismans: string[] = [];
      for (const c of picks) {
        if (rng.next() < 0.6) (c.type === 'spirit' ? mine : talismans).push(c.id);
      }
      for (let i = rng.int(3); i > 0; i--) mine.push(rng.pick(spirits));
      const kindler = kindlers.length ? rng.pick(kindlers) : null;
      if (builtins.includes('kindle') && kindler) mine.push(kindler);
      // Marked damage below toughness: a legal resting state (nothing falls at the first state check).
      const theirs: SpiritSpec[] = Array.from({ length: rng.int(4) }, () => {
        const defId = rng.pick(spirits);
        return { defId, damage: Math.min(rng.int(2), (getCardDef(defId).toughness ?? 1) - 1) };
      });
      const thorny = nettle.length ? rng.pick(nettle) : null;
      if (builtins.includes('thorns') && thorny) mine.push(thorny);
      const grave = builtins.includes('perennial') && perennials.length ? [rng.pick(perennials)] : [];
      const deck = Array.from({ length: rng.int(10) }, () => rng.pick(anyCards));
      const s = build({
        active: rng.next() < 0.5 ? 'player' : 'enemy',
        seed: rng.int(1_000_000),
        [p]: { life: 3 + rng.int(18), spirits: mine, talismans, deck, graveyard: grave, hand: [rng.pick(anyCards)] },
        [q]: { life: 3 + rng.int(18), spirits: theirs, deck: Array.from({ length: rng.int(6) }, () => rng.pick(anyCards)) },
      } as BuildSpec);
      // The items: each pick from a source on the battlefield (or one that left), plus the builtins.
      let n = 0;
      const item = (source: BudItem['source']): BudItem => ({ id: `o${++n}`, batch: 'o1', controller: p, source });
      const items: BudItem[] = [];
      const used = new Set<string>();
      for (const c of picks) {
        const ab = (c.abilities ?? []).find((a) => a.kind === 'trigger' && !(a.on === 'arrive' && c.target));
        if (!ab || ab.kind !== 'trigger') continue;
        const zone = c.type === 'spirit' ? s.players[p].spirits : s.players[p].talismans;
        const src = zone.find((x) => x.defId === c.id && (copies || !used.has(x.uid)));
        const uid = src?.uid ?? `gone${n}`;
        used.add(uid);
        items.push(item({ kind: 'trigger', on: ab.on, uid, defId: c.id }));
      }
      for (const b of builtins) {
        if (b === 'kindle' && kindler) items.push(item({ kind: 'trigger', on: 'riteCast', uid: sp(s, p, kindler), defId: kindler, builtin: 'kindle' }));
        if (b === 'perennial' && grave.length) {
          const g = s.players[p].graveyard[0];
          items.push(item({ kind: 'trigger', on: 'fall', uid: g.uid, defId: g.defId, builtin: 'perennial' }));
        }
        if (b === 'thorns' && thorny && s.players[q].spirits.length) {
          const hit = rng.pick(s.players[q].spirits).uid;
          items.push(item({ kind: 'trigger', on: 'prick', uid: sp(s, p, thorny), defId: thorny, builtin: 'thorns', prick: { hit, venom: false, heartsap: rng.next() < 0.5 } }));
        }
      }
      const batch = items.slice(0, 5);
      if (batch.length < 2 || !orderFree(s, batch)) {
        skipped++;
        continue;
      }
      tested++;
      for (const it of batch) {
        const src = it.source as Extract<BudItem['source'], { kind: 'trigger' }>;
        kinds.add(src.builtin ?? (getCardDef(src.defId).abilities ?? []).flatMap((a) => (a.kind === 'trigger' ? a.effects : [])).map((e: Effect) => e.kind).join('+'));
      }
      let reference: string | null = null;
      for (const order of permutations(batch)) {
        const view = JSON.stringify(oracleView(unfurlInOrder(s, order)));
        perms++;
        if (reference === null) reference = view;
        else expect(view, `round ${round}: ${batch.map((b) => (b.source as { defId: string }).defId).join(', ')}`).toBe(reference);
      }
    }
    console.log(`[oracle] ${tested} order-free batches, ${perms} permutations, ${skipped} batches with a sheet skipped; effect kinds: ${[...kinds].sort().join(', ')}`);
    expect(tested).toBe(150);
    for (const b of ['kindle', 'perennial', 'thorns']) expect(kinds.has(b), b).toBe(true);
  }, 120_000);
});

// ---------------------------------------------------------------------------
// R-G9 with live cards
// ---------------------------------------------------------------------------

describe('R-G9 with live cards', () => {
  it('Petalwing Moth on an empty board finds no target (never itself)', () => {
    let s = duel({ player: { hand: ['petalwing_moth'] } });
    s = passAll(cast(s, 'player', 'petalwing_moth'));
    const all = [...s.events];
    expect(s.players.player.spirits.map((x) => [x.defId, x.permPower])).toEqual([['petalwing_moth', 0]]);
    expect(logs(s)).toContain("Petalwing Moth's ability finds no target.");
    expect(all.some((e) => e.type === 'budAdded' && e.item.source.kind === 'trigger')).toBe(false);
  });

  it('Whetclaw Badger whose target was bounced re-aims at another friendly spirit, never at itself', () => {
    const run = (others: string[]) => {
      let s = duel({ player: { hand: ['ec_st_whetclaw_badger'], spirits: ['kindle_newt', ...others] }, enemy: { hand: ['receding_wave'] } });
      const newt = sp(s, 'player', 'kindle_newt');
      s = cast(s, 'player', 'ec_st_whetclaw_badger', spiritRef(newt));
      expect(s.priority).toBe('enemy');
      s = cast(s, 'enemy', 'receding_wave', spiritRef(newt));
      return passAll(s);
    };
    const one = run(['tidepool_oracle']);
    const oracle = one.players.player.spirits.find((x) => x.defId === 'tidepool_oracle')!;
    expect(oracle.permKeywords).toContain('twinstrike');
    expect(one.players.player.spirits.find((x) => x.defId === 'ec_st_whetclaw_badger')!.permKeywords).toEqual([]);
    const none = run([]);
    expect(logs(none)).toContain("Whetclaw Badger's ability finds no target.");
    expect(none.players.player.spirits.map((x) => [x.defId, x.permKeywords])).toEqual([['ec_st_whetclaw_badger', []]]);
  });
});

// ---------------------------------------------------------------------------
// R-G8: Sister Seafoam + Teapot + Sapwell Dryad
// ---------------------------------------------------------------------------

describe('R-G8 with live cards: a summon beside an allyArrive watcher', () => {
  const setup = (dryad: boolean) => {
    // Any live rite with no target and no effect on spirits: the first draw-only Handsown rite.
    const rite = CARDS.find((c) => c.type === 'rite' && !c.target && (c.effects ?? []).every((e) => e.kind === 'draw'))!;
    let s = duel({
      player: { hand: [rite.id], spirits: ['ti_foamcaller_mystic', ...(dryad ? ['bl_sapwell_dryad'] : [])], talismans: ['ta_teapot_of_second_steeping'] },
    });
    return cast(s, 'player', rite.id);
  };

  it('Sister Seafoam and the Teapot beside Sapwell Dryad open the sheet; without the Dryad they do not', () => {
    let s = setup(true);
    while (s.choices.length === 0 && s.priority !== null) s = pass(s);
    expect(s.choices).toEqual([expect.objectContaining({ kind: 'order', player: 'player' })]);
    const order = s.choices[0];
    if (order.kind !== 'order') return;
    expect(order.ids.map((id) => (s.bud.find((b) => b.id === id)!.source as { defId: string }).defId)).toEqual([
      'ti_foamcaller_mystic',
      'ta_teapot_of_second_steeping',
    ]);
    let t = setup(false);
    let sheets = 0;
    for (let i = 0; i < 50 && (t.choices.length > 0 || t.priority !== null); i++) {
      if (t.choices.length > 0) {
        sheets++;
        break;
      }
      t = pass(t);
    }
    expect(sheets).toBe(0);
    expect(t.players.player.spirits.map((x) => x.defId)).toContain('token_wisp');
  });
});

// ---------------------------------------------------------------------------
// The Bell Left Unrung
// ---------------------------------------------------------------------------

describe('The Bell Left Unrung', () => {
  it('nips an enemy ability (and draws); no other live Nip can target an ability', () => {
    let s = duel({ active: 'enemy', player: { hand: ['bd_the_bell_left_unrung', ...CARDS.filter((c) => c.id !== 'bd_the_bell_left_unrung' && (c.effects ?? []).some((e) => e.kind === 'nip')).map((c) => c.id)] }, enemy: { hand: ['tidepool_oracle'] } });
    s = cast(s, 'enemy', 'tidepool_oracle');
    s = pass(s); // the human passes on the card; the Oracle unfurls; its arrival ability buds
    const item = s.bud[s.bud.length - 1];
    expect(item?.source).toMatchObject({ kind: 'trigger', defId: 'tidepool_oracle' });
    expect(s.priority).toBe('player');
    // Every other live Nip refuses the ability; the Bell accepts it.
    for (const c of s.players.player.hand) {
      const def = getCardDef(c.defId);
      expect(targetLegal(s, 'player', def.target!, { kind: 'bud', id: item.id }), def.id).toBe(def.id === 'bd_the_bell_left_unrung');
    }
    const handBefore = s.players.player.hand.length;
    s = cast(s, 'player', 'bd_the_bell_left_unrung', { kind: 'bud', id: item.id });
    s = passAll(s);
    expect(s.bud).toEqual([]);
    expect(s.players.enemy.hand).toEqual([]); // the Oracle's draw never happened (its deck is untouched)
    expect(s.players.enemy.deck).toHaveLength(DECK.length);
    expect(s.players.player.hand).toHaveLength(handBefore - 1 + 1);
  });

  it('a prick nipped by the Bell deals nothing', () => {
    let s = duel({ player: { spirits: ['kindle_newt'], hand: ['bd_the_bell_left_unrung'] }, enemy: { spirits: ['ec_bl_needlecrown_saguaro'] } });
    const newt = sp(s, 'player', 'kindle_newt');
    s = applyAction(s, { type: 'goToCombat', player: 'player' });
    s = passAll(s);
    s = applyAction(s, { type: 'declareAttackers', player: 'player', attackers: [newt] });
    // Brink passes by (the Bell has nothing to aim at yet); damage; the Saguaro's prick buds.
    s = applyAction(s, { type: 'declareBlockers', player: 'enemy', blocks: { [sp(s, 'enemy', 'ec_bl_needlecrown_saguaro')]: newt } });
    const prick = s.bud[s.bud.length - 1];
    expect(prick.source).toMatchObject({ builtin: 'thorns', prick: { hit: newt } });
    expect([s.resume, s.priority]).toEqual(['main2', 'player']);
    expect(s.players.player.spirits[0].damage).toBe(1);
    s = cast(s, 'player', 'bd_the_bell_left_unrung', { kind: 'bud', id: prick.id });
    s = passAll(s);
    expect(ofType(s, 'prick')).toEqual([]);
    expect(s.players.player.spirits.map((x) => [x.defId, x.damage])).toEqual([['kindle_newt', 1]]);
    expect(logs(s).some((l) => l.endsWith('(Nettle).'))).toBe(false);
  });
});
