import { beforeAll, describe, expect, it } from 'vitest';
import {
  applyAction,
  canPayCost,
  planCostPayment,
  getCastableCards,
  getEnergy,
  getLegalActions,
  getSpiritView,
  getValidTargets,
  needsTarget,
  validateAction,
} from './index';
import type { DuelState, PlayerId } from './index';
import { getCardDef } from './db';
import { build, castCard, playerRef, spiritRef, uidIn, useTestDb } from './testkit';

beforeAll(useTestDb);

const sp = (s: DuelState, p: PlayerId, defId: string, n = 0) => uidIn(s, p, 'spirits', defId, n);
const tl = (s: DuelState, p: PlayerId, defId: string, n = 0) => uidIn(s, p, 'talismans', defId, n);
const readyShrines = (s: DuelState, p: PlayerId = 'player') => s.players[p].shrines.filter((x) => !x.exhausted).map((x) => x.defId);
const endTurn = (s: DuelState) => applyAction(s, { type: 'endTurn', player: s.active });
const deck = ['pebble', 'pebble', 'pebble', 'pebble'];

describe('talismans: casting', () => {
  it('are cast in the main phase like spirits: pay the cost, enter ready, emit talismanArrived', () => {
    let s = build({ player: { hand: ['banner_charm'], shrines: ['shrine_stone', 'shrine_ember', 'shrine_bloom'] } });
    const uid = uidIn(s, 'player', 'hand', 'banner_charm');
    expect(getCastableCards(s, 'player')).toEqual([uid]);
    expect(getLegalActions(s, 'player')).toContainEqual({ type: 'cast', player: 'player', uid });
    s = castCard(s, 'banner_charm');
    // WP-03 pin rewrite: the talisman arrives with a fresh uid (R-B4), mapped by talismanArrived.fromUid,
    // and the events now show the cast budding and unfurling (2.3); the talismanArrived event is found by type.
    const fresh = s.players.player.talismans[0]?.uid;
    expect(fresh).not.toBe(uid);
    expect(s.players.player.talismans).toEqual([{ uid: fresh, defId: 'banner_charm', owner: 'player', exhausted: false }]);
    expect(s.players.player.spirits).toEqual([]);
    expect(s.players.player.hand).toEqual([]);
    expect(readyShrines(s)).toHaveLength(1);
    expect(s.events.map((e) => e.type).filter((t) => t === 'cast' || t === 'talismanArrived')).toEqual(['cast', 'talismanArrived']);
    expect(s.events.find((e) => e.type === 'talismanArrived')).toEqual({
      type: 'talismanArrived',
      player: 'player',
      uid: fresh,
      defId: 'banner_charm',
      fromUid: uid,
    });
    expect(s.log.map((l) => l.text)).toContain('You cast Banner Charm.');
    // Casting a talisman doesn't use the shrine drop.
    expect(s.players.player.shrinePlayedThisTurn).toBe(false);
  });

  it('can only be cast by the active player in a main phase, when affordable', () => {
    const s = build({ player: { hand: ['banner_charm'], shrines: ['shrine_stone'] } });
    const uid = uidIn(s, 'player', 'hand', 'banner_charm');
    expect(getCastableCards(s, 'player')).toEqual([]);
    expect(validateAction(s, { type: 'cast', player: 'player', uid })).toMatch(/energy/i);
    const c = build({ phase: 'declareAttackers', player: { hand: ['ember_charm'] } });
    expect(validateAction(c, { type: 'cast', player: 'player', uid: uidIn(c, 'player', 'hand', 'ember_charm') })).not.toBeNull();
  });

  it('a free talisman can be cast with no energy at all', () => {
    let s = build({ player: { hand: ['ember_charm', 'ember_charm'] } });
    s = castCard(s, 'ember_charm');
    s = castCard(s, 'ember_charm');
    expect(s.players.player.talismans.map((t) => t.defId)).toEqual(['ember_charm', 'ember_charm']);
  });

  it('firstSpiritBuff does not apply to talismans (the next spirit still gets it)', () => {
    let s = build({
      player: { hand: ['ember_charm', 'cinder_pup'], shrines: ['shrine_ember', 'shrine_ember'], relics: ['first_buff'] },
    });
    s = castCard(s, 'ember_charm');
    expect(s.players.player.hasCastSpirit).toBe(false);
    expect(s.events.some((e) => e.type === 'buff')).toBe(false);
    s = castCard(s, 'cinder_pup');
    expect(getSpiritView(s, sp(s, 'player', 'cinder_pup'))).toMatchObject({ power: 3, toughness: 3 });
  });

  it('targeted arrival: same rules as spirits (target required when one exists, fizzles when none)', () => {
    const def = getCardDef('bolt_charm');
    expect(needsTarget(def)).toBe(true);
    let s = build({ player: { hand: ['bolt_charm'], shrines: ['shrine_ember'], deck }, enemy: { spirits: ['cinder_pup'] } });
    const uid = uidIn(s, 'player', 'hand', 'bolt_charm');
    expect(getValidTargets(s, 'player', uid)).toEqual([spiritRef(sp(s, 'enemy', 'cinder_pup')), playerRef('enemy')]);
    expect(validateAction(s, { type: 'cast', player: 'player', uid })).toMatch(/target/i);
    s = castCard(s, 'bolt_charm', playerRef('enemy'));
    expect(s.players.enemy.life).toBe(18);
    expect(s.players.player.hand.map((c) => c.defId)).toEqual(['pebble']);
    expect(s.events.find((e) => e.type === 'cast')).toMatchObject({ target: playerRef('enemy') });


    // A spirit-only arrival target: no legal target (none, or only Veiled spirits) => cast without one, nothing happens.
    let w = build({ player: { hand: ['snare_charm'], shrines: ['shrine_ember'], deck }, enemy: { spirits: ['ward_owl'] } });
    const wuid = uidIn(w, 'player', 'hand', 'snare_charm');
    expect(getValidTargets(w, 'player', wuid)).toEqual([]);
    expect(getLegalActions(w, 'player')).toContainEqual({ type: 'cast', player: 'player', uid: wuid });
    w = castCard(w, 'snare_charm');
    expect(w.players.player.talismans.map((t) => t.defId)).toEqual(['snare_charm']);
    expect(w.players.enemy.spirits).toHaveLength(1);
    expect(w.players.player.hand).toEqual([]); // the draw didn't happen either
    // Round 2 (R-G9): its ability finds no target when it would bud, so it never buds.
    expect(w.events).toContainEqual({ type: 'noTarget', player: 'player', defId: 'snare_charm' });
    expect(w.log.map((l) => l.text)).toContain("Snare Charm's ability finds no target.");
    expect(w.events.filter((e) => e.type === 'budAdded' && e.item.source.kind === 'trigger')).toEqual([]);
  });

  it('cannot attack, block, be damaged or be selected by spirit effects', () => {
    let s = build({
      player: { talismans: ['banner_charm'], hand: ['ripple', 'purge'], shrines: ['shrine_ember', 'shrine_shade'], deck },
      enemy: { talismans: ['ember_charm'], deck },
    });
    s = castCard(s, 'ripple'); // 1 damage to each spirit
    s = castCard(s, 'purge'); // destroy each enemy spirit
    expect(s.players.player.talismans).toHaveLength(1);
    expect(s.players.enemy.talismans).toHaveLength(1);
    expect(s.events.filter((e) => e.type === 'damage')).toEqual([]);
    s = applyAction(s, { type: 'goToCombat', player: 'player' });
    expect(validateAction(s, { type: 'declareAttackers', player: 'player', attackers: [tl(s, 'player', 'banner_charm')] })).not.toBeNull();
  });

  it('talismans never leave play: wheel, sacrifice and board wipes leave them', () => {
    let s = build({
      player: { talismans: ['dawn_charm'], spirits: ['pebble'], hand: ['offering', 'kill_self_spirits', 'whirl'], shrines: ['shrine_shade', 'shrine_shade', 'shrine_tide', 'shrine_tide'], deck },
      enemy: { deck },
    });
    s = castCard(s, 'offering');
    s = castCard(s, 'kill_self_spirits');
    s = castCard(s, 'whirl');
    expect(s.players.player.talismans.map((t) => t.defId)).toEqual(['dawn_charm']);
  });
});

describe('talismans: energy', () => {
  it('pay costs like shrines and refresh at their controller dawn', () => {
    let s = build({ player: { hand: ['ember_charm', 'cinder_pup'], shrines: ['shrine_stone'], deck }, enemy: { deck } });
    expect(canPayCost(s, 'player', { generic: 1, pips: ['ember'] })).toBe(false);
    s = castCard(s, 'ember_charm');
    expect(canPayCost(s, 'player', { generic: 1, pips: ['ember'] })).toBe(true);
    expect(getEnergy(s, 'player')).toMatchObject({ total: 2, talismans: 1, pool: 0 });
    expect(getEnergy(s, 'player').byElement).toMatchObject({ ember: 1, stone: 1 });
    s = castCard(s, 'cinder_pup');
    expect(s.players.player.talismans[0].exhausted).toBe(true);
    expect(readyShrines(s)).toEqual([]);
    s = endTurn(s);
    expect(s.players.player.talismans[0].exhausted).toBe(true); // only the active player refreshes
    s = endTurn(s);
    expect(s.players.player.talismans[0].exhausted).toBe(false);
  });

  it('a talisman producing all five elements pays any pip and counts as flexible', () => {
    let s = build({ player: { talismans: ['prism_charm'], hand: ['three_pips'], shrines: ['shrine_ember', 'shrine_tide', 'shrine_bloom'] } });
    expect(getEnergy(s, 'player')).toMatchObject({ total: 4, flexible: 1, talismans: 1 });
    // {1 Ember Tide Stone}: the Prism must pay Stone; the Bloom shrine pays generic.
    expect(canPayCost(s, 'player', { generic: 1, pips: ['ember', 'tide', 'stone'] })).toBe(true);
    s = castCard(s, 'three_pips');
    expect(s.players.player.talismans[0].exhausted).toBe(true);
    expect(readyShrines(s)).toEqual([]);
  });

  it('flexible talismans are kept ready when a basic shrine can pay instead', () => {
    let s = build({ player: { talismans: ['prism_charm'], hand: ['pebble'], shrines: ['shrine_stone'] } });
    s = castCard(s, 'pebble');
    expect(s.players.player.talismans[0].exhausted).toBe(false);
    expect(readyShrines(s)).toEqual([]);
  });

  it('a two-element talisman pays either element', () => {
    const s = build({ player: { talismans: ['duo_charm'], shrines: ['shrine_bloom'] } });
    expect(canPayCost(s, 'player', { generic: 0, pips: ['bloom', 'tide'] })).toBe(true);
    expect(canPayCost(s, 'player', { generic: 0, pips: ['tide', 'tide'] })).toBe(false);
    expect(getEnergy(s, 'player')).toMatchObject({ total: 2, flexible: 1 });
  });

  it('talismans without produces give no energy', () => {
    const s = build({ player: { talismans: ['banner_charm', 'dawn_charm'] } });
    expect(getEnergy(s, 'player')).toMatchObject({ total: 0, talismans: 0 });
    expect(canPayCost(s, 'player', { generic: 1, pips: [] })).toBe(false);
  });
});

describe('talismans: abilities', () => {
  it('anthem applies to all spirits you control (and only yours), element filter respected', () => {
    let s = build({
      player: { spirits: ['cinder_pup', 'moss_bear'], hand: ['banner_charm', 'ember_banner'], shrines: ['shrine_ember', 'shrine_ember', 'shrine_ember', 'shrine_ember'] },
      enemy: { spirits: ['cinder_pup'] },
    });
    s = castCard(s, 'banner_charm');
    expect(getSpiritView(s, sp(s, 'player', 'cinder_pup'))).toMatchObject({ power: 3, toughness: 3 });
    expect(getSpiritView(s, sp(s, 'player', 'moss_bear'))).toMatchObject({ power: 4, toughness: 4 });
    expect(getSpiritView(s, sp(s, 'enemy', 'cinder_pup'))).toMatchObject({ power: 2, toughness: 2 });
    s = castCard(s, 'ember_banner');
    expect(getSpiritView(s, sp(s, 'player', 'cinder_pup'))).toMatchObject({ power: 4, toughness: 3 });
    expect(getSpiritView(s, sp(s, 'player', 'moss_bear'))).toMatchObject({ power: 4, toughness: 4 });
  });

  it('dawn triggers at its controller dawn (after spirit dawn triggers, before the draw)', () => {
    let s = build({ player: { talismans: ['dawn_charm'], spirits: ['dawn_lily'], deck, life: 10 }, enemy: { talismans: ['dawn_charm'], deck, life: 10 } });
    s = endTurn(s);
    expect(s.players.enemy.life).toBe(11);
    expect(s.players.player.life).toBe(10);
    s = endTurn(s);
    expect(s.players.player.life).toBe(12);
    const types = s.events.map((e) => e.type);
    expect(types.indexOf('heal')).toBeLessThan(types.indexOf('draw'));
  });

  it('riteCast, allyArrive and allyFall triggers on talismans', () => {
    let s = build({
      player: {
        talismans: ['rite_charm', 'arrival_charm', 'grief_charm'],
        hand: ['flare', 'cinder_pup'],
        shrines: ['shrine_ember', 'shrine_ember', 'shrine_ember'],
        deck,
        life: 10,
      },
    });
    s = castCard(s, 'cinder_pup');
    expect(s.players.player.life).toBe(11); // allyArrive: a spirit arrived under your control
    s = castCard(s, 'flare', spiritRef(sp(s, 'player', 'cinder_pup')));
    expect(s.players.enemy.life).toBe(19); // riteCast
    expect(s.players.player.hand.map((c) => c.defId)).toEqual(['pebble']); // allyFall drew a card
  });
});

describe('energy pool', () => {
  it('addEnergy fills the pool (any or one element) and emits energyAdded', () => {
    let s = build({ player: { hand: ['lotus_flash', 'ember_flash'] } });
    s = castCard(s, 'lotus_flash');
    expect(s.players.player.pool).toEqual(['any', 'any', 'any']);
    expect(s.events).toContainEqual({ type: 'energyAdded', player: 'player', amount: 3 });
    expect(s.log.map((l) => l.text)).toContain('You gain 3 energy of any element.');
    s = castCard(s, 'ember_flash');
    expect(s.players.player.pool).toEqual(['any', 'any', 'any', 'ember', 'ember']);
    expect(s.events).toContainEqual({ type: 'energyAdded', player: 'player', amount: 2, element: 'ember' });
    expect(getEnergy(s, 'player')).toEqual({
      byElement: { bloom: 0, tide: 0, shade: 0, ember: 2, stone: 0 },
      flexible: 3,
      total: 5,
      pool: 5,
      talismans: 0,
    });
  });

  it('is spent before shrines: element entries on matching pips, then any, then generic', () => {
    // Cinder Pup {1 Ember}: pool [Ember] pays the pip, pool [any] pays generic; shrines untouched.
    let s = build({ player: { hand: ['cinder_pup'], shrines: ['shrine_ember', 'shrine_ember'], pool: ['any', 'ember'] } });
    s = castCard(s, 'cinder_pup');
    expect(s.players.player.pool).toEqual([]);
    expect(readyShrines(s)).toEqual(['shrine_ember', 'shrine_ember']);
    // Pool smaller than the cost: the rest comes from shrines.
    s = build({ player: { hand: ['big_oak'], shrines: ['shrine_bloom', 'shrine_bloom', 'shrine_tide', 'shrine_ember'], pool: ['bloom'] } });
    s = castCard(s, 'big_oak');
    expect(s.players.player.pool).toEqual([]);
    expect(readyShrines(s)).toEqual([]);
  });

  it('non-matching element entries only pay generic; unspent entries stay in the pool', () => {
    let s = build({ player: { hand: ['moss_bear'], shrines: ['shrine_bloom'], pool: ['tide', 'tide', 'tide'] } });
    s = castCard(s, 'moss_bear'); // {2 Bloom}: Bloom shrine pays the pip, two Tide entries pay generic
    expect(s.players.player.pool).toEqual(['tide']);
    expect(readyShrines(s)).toEqual([]);
    // Element entries alone can't pay a pip of another element.
    const t = build({ player: { hand: ['cinder_pup'], pool: ['tide', 'tide'] } });
    expect(canPayCost(t, 'player', { generic: 1, pips: ['ember'] })).toBe(false);
    expect(getCastableCards(t, 'player')).toEqual([]);
  });

  it("'any' entries cover the pips the shrines can't", () => {
    // {1 Ember Tide Stone} with one 'any' and Ember/Stone/Bloom shrines: 'any' must pay Tide.
    let s = build({ player: { hand: ['three_pips'], shrines: ['shrine_ember', 'shrine_stone', 'shrine_bloom'], pool: ['any'] } });
    expect(canPayCost(s, 'player', getCardDef('three_pips').cost)).toBe(true);
    s = castCard(s, 'three_pips');
    expect(s.players.player.pool).toEqual([]);
    expect(readyShrines(s)).toEqual([]);
    // Same with the 'any' needed for Stone.
    s = build({ player: { hand: ['three_pips'], shrines: ['shrine_ember', 'shrine_tide', 'shrine_ember'], pool: ['any'] } });
    s = castCard(s, 'three_pips');
    expect(readyShrines(s)).toEqual([]);
    // Impossible: two pips nobody can pay with a single 'any'.
    s = build({ player: { hand: ['three_pips'], shrines: ['shrine_ember', 'shrine_bloom', 'shrine_bloom'], pool: ['any'] } });
    expect(canPayCost(s, 'player', getCardDef('three_pips').cost)).toBe(false);
  });

  it('pool + shrine + talisman payment together', () => {
    // Big Oak {3 Bloom Bloom}: pool Bloom + any, a Bloom shrine and the Ember Charm + Stone shrine for generic.
    let s = build({
      player: { hand: ['big_oak'], talismans: ['ember_charm'], shrines: ['shrine_stone', 'shrine_bloom', 'shrine_tide'], pool: ['bloom', 'any'] },
    });
    expect(getEnergy(s, 'player').total).toBe(6);
    s = castCard(s, 'big_oak');
    expect(s.players.player.pool).toEqual([]);
    const spent = s.players.player.shrines.filter((x) => x.exhausted).length + s.players.player.talismans.filter((x) => x.exhausted).length;
    expect(spent).toBe(3);
  });

  it('a free energy rite can pay for the next card the same turn (lotus into a big spell)', () => {
    let s = build({ player: { hand: ['lotus_flash', 'big_oak'], shrines: ['shrine_bloom', 'shrine_bloom'] } });
    expect(getCastableCards(s, 'player')).toEqual([uidIn(s, 'player', 'hand', 'lotus_flash')]);
    s = castCard(s, 'lotus_flash');
    expect(getCastableCards(s, 'player')).toEqual([uidIn(s, 'player', 'hand', 'big_oak')]);
    s = castCard(s, 'big_oak');
    expect(s.players.player.spirits.map((x) => x.defId)).toEqual(['big_oak']);
  });

  it('planCostPayment previews exactly what casting spends', () => {
    const s = build({
      player: { hand: ['big_oak', 'cinder_pup'], talismans: ['prism_charm', 'ember_charm'], shrines: ['shrine_bloom', 'shrine_stone', 'shrine_ember'], pool: ['bloom', 'tide'] },
    });
    const uid = uidIn(s, 'player', 'hand', 'big_oak');
    const plan = planCostPayment(s, 'player', getCardDef('big_oak').cost, uid)!;
    expect(plan.pool).toEqual([0, 1]);
    const after = castCard(s, 'big_oak');
    const exhausted = [...after.players.player.shrines, ...after.players.player.talismans].filter((x) => x.exhausted).map((x) => x.uid);
    expect(plan.sources.map((x) => x.uid).sort()).toEqual(exhausted.sort());
    expect(s.players.player.pool).toEqual(['bloom', 'tide']); // the preview changed nothing
    expect(planCostPayment(s, 'player', { generic: 9, pips: [] })).toBeNull();
  });

  it('empties at end of turn (both players)', () => {
    let s = build({ player: { deck, pool: ['any', 'ember'] }, enemy: { deck, pool: ['tide'] } });
    s = endTurn(s);
    expect(s.players.player.pool).toEqual([]);
    expect(s.players.enemy.pool).toEqual([]);
  });
});
