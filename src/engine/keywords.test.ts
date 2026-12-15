/**
 * Engine tests for the second batch of v0.2 keywords: Shears (twinstrike), Everlasting,
 * Phantom, Looming (dread), Nettle (thorns), Riteflare and Perennial, and how they interact.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import {
  applyAction,
  canBlock,
  couldBlock,
  getSpiritView,
  getValidTargets,
  opponentOf,
  validateAction,
} from './index';
import type { DuelState, GameEvent, PlayerId } from './index';
import { build, castCard, spiritRef, uidIn, useTestDb } from './testkit';
import type { BuildSpec } from './testkit';

beforeAll(useTestDb);

const sp = (s: DuelState, p: PlayerId, defId: string, n = 0) => uidIn(s, p, 'spirits', defId, n);
const endTurn = (s: DuelState) => applyAction(s, { type: 'endTurn', player: s.active });
const deck = (n = 6) => Array.from({ length: n }, () => 'pebble');
const ALL_SHRINES = ['shrine_bloom', 'shrine_tide', 'shrine_shade', 'shrine_ember', 'shrine_stone'];
const lots = [...ALL_SHRINES, ...ALL_SHRINES, ...ALL_SHRINES];
const defIds = (list: Array<{ defId: string }>) => list.map((c) => c.defId);
const ofType = <T extends GameEvent['type']>(s: DuelState, type: T) =>
  s.events.filter((e): e is Extract<GameEvent, { type: T }> => e.type === type);
const logText = (s: DuelState) => s.log.map((l) => l.text);

function setup(spec: BuildSpec = {}): DuelState {
  return build({
    ...spec,
    player: { deck: deck(), shrines: lots, ...spec.player },
    enemy: { deck: deck(), ...spec.enemy },
  });
}

/** The active player attacks with `attackers`; the defender blocks with [blocker, attacker] pairs (uids). */
function combat(s: DuelState, attackers: string[], blocks: Array<[string, string]> = []): DuelState {
  const atk = s.active;
  s = applyAction(s, { type: 'goToCombat', player: atk });
  s = applyAction(s, { type: 'declareAttackers', player: atk, attackers });
  if (s.phase === 'declareBlockers') {
    s = applyAction(s, { type: 'declareBlockers', player: opponentOf(atk), blocks: Object.fromEntries(blocks) });
  }
  return s;
}

/** Player attacks with spirits by defId (first copy each); enemy blocks by defId pairs. */
function fight(spec: BuildSpec, attackers: string[], blocks: Array<[blocker: string, attacker: string]> = []): DuelState {
  const s = setup(spec);
  return combat(
    s,
    attackers.map((a) => sp(s, 'player', a)),
    blocks.map(([b, a]) => [sp(s, 'enemy', b), sp(s, 'player', a)]),
  );
}

// ---------------------------------------------------------------------------
// Shears (twinstrike)
// ---------------------------------------------------------------------------

describe('twinstrike', () => {
  it('unblocked: deals damage twice; lifebond heals each time', () => {
    const s = fight({ player: { spirits: ['twin_leech'], life: 10 } }, ['twin_leech']);
    expect(s.phase).toBe('main2');
    expect(s.players.enemy.life).toBe(16);
    expect(s.players.player.life).toBe(14);
    expect(ofType(s, 'damage').map((e) => e.amount)).toEqual([2, 2]);
    expect(ofType(s, 'heal').map((e) => e.amount)).toEqual([2, 2]);
  });

  it('strike triggers fire for each step in which it hits the player', () => {
    const s = fight({ player: { spirits: ['twin_raider'] } }, ['twin_raider']);
    // 1 + drain 1, twice.
    expect(s.players.enemy.life).toBe(16);
    expect(s.players.player.life).toBe(22);
  });

  it('a blocker that survives the first step is hit again; it strikes back in the normal step', () => {
    const s = fight({ player: { spirits: ['twin_blade'] }, enemy: { spirits: ['moss_bear'] } }, ['twin_blade'], [['moss_bear', 'twin_blade']]);
    expect(s.players.player.spirits).toEqual([]);
    expect(s.players.enemy.spirits).toEqual([]);
    expect(ofType(s, 'damage').map((e) => e.amount)).toEqual([2, 2, 3]);
    expect(s.players.enemy.life).toBe(20);
  });

  it('a blocker killed in the first step deals nothing, and the attacker deals nothing more (no overgrow)', () => {
    const s = fight({ player: { spirits: ['twin_blade'] }, enemy: { spirits: ['cinder_pup'] } }, ['twin_blade'], [['cinder_pup', 'twin_blade']]);
    expect(s.players.enemy.spirits).toEqual([]);
    expect(s.players.player.spirits[0].damage).toBe(0);
    expect(s.players.enemy.life).toBe(20);
    expect(ofType(s, 'damage')).toHaveLength(1);
  });

  it('with overgrow: excess in the first step, then everything to the player once the blocker is gone', () => {
    const s = fight({ player: { spirits: ['twin_boar'] }, enemy: { spirits: ['pebble'] } }, ['twin_boar'], [['pebble', 'twin_boar']]);
    expect(s.players.enemy.spirits).toEqual([]);
    expect(s.players.enemy.life).toBe(20 - 2 - 3);
    expect(s.players.player.spirits[0].damage).toBe(0);
  });

  it('vs a quickstrike blocker: both deal damage in the first step; only twinstrike deals again', () => {
    // Twin Leech (2/3) vs Quick Blade (2/1): the blade dies in step 1, the leech survives with 2 damage.
    const a = fight({ player: { spirits: ['twin_leech'] }, enemy: { spirits: ['quick_blade'] } }, ['twin_leech'], [['quick_blade', 'twin_leech']]);
    expect(a.players.enemy.spirits).toEqual([]);
    expect(a.players.player.spirits[0].damage).toBe(2);
    expect(a.players.player.life).toBe(22);
    expect(a.players.enemy.life).toBe(20);
    // Twin Blade (2/2) vs Quick Wall (1/4): step 1 both deal (2 and 1), step 2 only the blade (wall dies).
    const b = fight({ player: { spirits: ['twin_blade'] }, enemy: { spirits: ['quick_wall'] } }, ['twin_blade'], [['quick_wall', 'twin_blade']]);
    expect(b.players.enemy.spirits).toEqual([]);
    expect(b.players.player.spirits[0].damage).toBe(1);
    expect(ofType(b, 'damage').map((e) => e.amount)).toEqual([2, 1, 2]);
  });

  it('a twinstrike blocker deals damage in both steps', () => {
    let s = setup({ active: 'enemy', player: { spirits: ['twin_blade'] }, enemy: { spirits: ['big_oak'] } });
    s = combat(s, [sp(s, 'enemy', 'big_oak')], [[sp(s, 'player', 'twin_blade'), sp(s, 'enemy', 'big_oak')]]);
    expect(s.players.player.spirits).toEqual([]);
    expect(s.players.enemy.spirits[0].damage).toBe(4);
  });

  it('each damage step is announced by a damageStep event before its hits (step 2 too, with nothing budding between)', () => {
    const b = fight({ player: { spirits: ['twin_blade'] }, enemy: { spirits: ['quick_wall'] } }, ['twin_blade'], [['quick_wall', 'twin_blade']]);
    const seq = b.events.filter((e) => e.type === 'damageStep' || e.type === 'damage').map((e) => (e.type === 'damageStep' ? `step${e.step}` : e.amount));
    expect(seq).toEqual(['step1', 2, 1, 'step2', 2]);
    // One-step damage is step 1.
    const c = fight({ player: { spirits: ['cinder_pup'] } }, ['cinder_pup']);
    expect(ofType(c, 'damageStep')).toEqual([{ type: 'damageStep', step: 1 }]);
  });

  it('the duel can end after the first step (no second hit)', () => {
    const s = fight({ player: { spirits: ['twin_blade'] }, enemy: { life: 2 } }, ['twin_blade']);
    expect(s.phase).toBe('ended');
    expect(s.winner).toBe('player');
    expect(s.players.enemy.life).toBe(0);
    expect(ofType(s, 'damage')).toHaveLength(1);
  });

  it('twinstrike + quickstrike (granted) still deals damage twice', () => {
    let s = setup({ player: { spirits: ['quick_blade'], hand: ['bless_twin'] } });
    s = castCard(s, 'bless_twin', spiritRef(sp(s, 'player', 'quick_blade')));
    expect(getSpiritView(s, sp(s, 'player', 'quick_blade')).keywords).toEqual(['quickstrike', 'twinstrike']);
    s = combat(s, [sp(s, 'player', 'quick_blade')]);
    expect(s.players.enemy.life).toBe(16);
  });
});

// ---------------------------------------------------------------------------
// Phantom
// ---------------------------------------------------------------------------

describe('phantom', () => {
  it("can't be blocked by anything; with only phantom attackers the block step is skipped", () => {
    let s = setup({ player: { spirits: ['phantom_wisp'] }, enemy: { spirits: ['tall_willow', 'mist_heron', 'big_oak'] } });
    const wisp = sp(s, 'player', 'phantom_wisp');
    for (const b of s.players.enemy.spirits) expect(couldBlock(s, b.uid, wisp)).toBe(false);
    s = combat(s, [wisp]);
    expect(s.phase).toBe('main2');
    expect(s.players.enemy.life).toBe(18);
  });

  it('other attackers can still be blocked; blocking the phantom is illegal', () => {
    let s = setup({ player: { spirits: ['phantom_wisp', 'cinder_pup'] }, enemy: { spirits: ['big_oak'] } });
    const wisp = sp(s, 'player', 'phantom_wisp');
    const pup = sp(s, 'player', 'cinder_pup');
    const oak = sp(s, 'enemy', 'big_oak');
    s = applyAction(s, { type: 'goToCombat', player: 'player' });
    s = applyAction(s, { type: 'declareAttackers', player: 'player', attackers: [wisp, pup] });
    expect(s.phase).toBe('declareBlockers');
    expect(canBlock(s, oak, wisp)).toBe(false);
    expect(canBlock(s, oak, pup)).toBe(true);
    expect(validateAction(s, { type: 'declareBlockers', player: 'enemy', blocks: { [oak]: wisp } })).not.toBeNull();
    s = applyAction(s, { type: 'declareBlockers', player: 'enemy', blocks: { [oak]: pup } });
    expect(s.players.enemy.life).toBe(18);
  });

  it('granted phantom lasts this turn only and shows in the spirit view', () => {
    let s = setup({ player: { spirits: ['cinder_pup'], hand: ['bless_phantom'] }, enemy: { spirits: ['moss_bear'] } });
    const pup = sp(s, 'player', 'cinder_pup');
    const bear = sp(s, 'enemy', 'moss_bear');
    s = castCard(s, 'bless_phantom', spiritRef(pup));
    expect(getSpiritView(s, pup).keywords).toEqual(['phantom']);
    expect(logText(s)).toContain('Your Cinder Pup gains Phantom this turn.');
    expect(couldBlock(s, bear, pup)).toBe(false);
    s = endTurn(s);
    expect(getSpiritView(s, pup).keywords).toEqual([]);
    expect(couldBlock(s, bear, pup)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Looming (dread)
// ---------------------------------------------------------------------------

describe('dread', () => {
  it('only spirits with at least its power can block it', () => {
    const s = setup({ player: { spirits: ['dread_hound'] }, enemy: { spirits: ['cinder_pup', 'moss_bear', 'big_oak'] } });
    const hound = sp(s, 'player', 'dread_hound');
    expect(couldBlock(s, sp(s, 'enemy', 'cinder_pup'), hound)).toBe(false);
    expect(couldBlock(s, sp(s, 'enemy', 'moss_bear'), hound)).toBe(true);
    expect(couldBlock(s, sp(s, 'enemy', 'big_oak'), hound)).toBe(true);
  });

  it('the block step is skipped when no blocker is strong enough', () => {
    const s = fight({ player: { spirits: ['dread_hound'] }, enemy: { spirits: ['cinder_pup', 'pebble'] } }, ['dread_hound']);
    expect(s.phase).toBe('main2');
    expect(s.players.enemy.life).toBe(17);
  });

  it('uses current power: buffs on the attacker raise the bar, anthems on blockers lower it', () => {
    let s = setup({ player: { spirits: ['dread_hound'], hand: ['rally'] }, enemy: { spirits: ['moss_bear', 'big_oak'] } });
    const hound = sp(s, 'player', 'dread_hound');
    s = castCard(s, 'rally'); // hound 4/3 this turn
    expect(couldBlock(s, sp(s, 'enemy', 'moss_bear'), hound)).toBe(false);
    expect(couldBlock(s, sp(s, 'enemy', 'big_oak'), hound)).toBe(true);
    s = applyAction(s, { type: 'goToCombat', player: 'player' });
    s = applyAction(s, { type: 'declareAttackers', player: 'player', attackers: [hound] });
    expect(validateAction(s, { type: 'declareBlockers', player: 'enemy', blocks: { [sp(s, 'enemy', 'moss_bear')]: hound } })).not.toBeNull();
    expect(validateAction(s, { type: 'declareBlockers', player: 'enemy', blocks: { [sp(s, 'enemy', 'big_oak')]: hound } })).toBeNull();

    // Banner Stone: other spirits get +1/+0, so a Cinder Pup (3/2) can block the 3-power hound.
    const b = setup({ player: { spirits: ['dread_hound'] }, enemy: { spirits: ['cinder_pup', 'banner_stone'] } });
    expect(couldBlock(b, sp(b, 'enemy', 'cinder_pup'), sp(b, 'player', 'dread_hound'))).toBe(true);
    expect(couldBlock(b, sp(b, 'enemy', 'banner_stone'), sp(b, 'player', 'dread_hound'))).toBe(false);
  });

  it('dread + drift: the blocker needs drift/canopy and enough power', () => {
    const s = setup({ player: { spirits: ['dread_kite'] }, enemy: { spirits: ['tall_willow', 'mist_heron', 'big_oak'] } });
    const kite = sp(s, 'player', 'dread_kite');
    expect(couldBlock(s, sp(s, 'enemy', 'tall_willow'), kite)).toBe(false); // canopy, power 1
    expect(couldBlock(s, sp(s, 'enemy', 'mist_heron'), kite)).toBe(true); // drift, power 2
    expect(couldBlock(s, sp(s, 'enemy', 'big_oak'), kite)).toBe(false); // no drift/canopy
  });
});

// ---------------------------------------------------------------------------
// Nettle (thorns)
// ---------------------------------------------------------------------------

describe('thorns', () => {
  it('an attacker that damages a thorns blocker takes 1 damage back after the combat damage', () => {
    const s = fight({ player: { spirits: ['cinder_pup'] }, enemy: { spirits: ['thorn_hedge'] } }, ['cinder_pup'], [['thorn_hedge', 'cinder_pup']]);
    // Pup: 1 combat + 1 thorns = 2 -> falls. Hedge: 2 damage.
    expect(s.players.player.spirits).toEqual([]);
    expect(s.players.enemy.spirits[0].damage).toBe(2);
    const dmg = ofType(s, 'damage');
    const hedge = s.players.enemy.spirits[0].uid;
    expect(dmg.map((e) => [e.source === hedge ? 'hedge' : 'pup', e.amount])).toEqual([
      ['pup', 2],
      ['hedge', 1],
      ['hedge', 1],
    ]);
    expect(logText(s)).toContain("Enemy's Thorn Hedge pricks your Cinder Pup for 1 damage (Nettle).");
  });

  it('a thorns attacker pricks its blocker', () => {
    const s = fight({ player: { spirits: ['thorn_hedge'] }, enemy: { spirits: ['cinder_pup'] } }, ['thorn_hedge'], [['cinder_pup', 'thorn_hedge']]);
    expect(s.players.enemy.spirits).toEqual([]);
    expect(s.players.player.spirits[0].damage).toBe(2);
  });

  it('no prick without combat damage from a spirit: 0 power, unblocked, or rite damage', () => {
    const a = fight({ player: { spirits: ['thorn_hedge'] }, enemy: { spirits: ['stone_wall'] } }, ['thorn_hedge'], [['stone_wall', 'thorn_hedge']]);
    expect(a.players.enemy.spirits[0].damage).toBe(1);
    expect(a.players.player.spirits[0].damage).toBe(0);
    const b = fight({ player: { spirits: ['thorn_hedge'] } }, ['thorn_hedge']);
    expect(b.players.enemy.life).toBe(19);
    expect(ofType(b, 'damage')).toHaveLength(1);
    let c = setup({ player: { hand: ['flare'], spirits: ['cinder_pup'] }, enemy: { spirits: ['thorn_hedge'] } });
    c = castCard(c, 'flare', spiritRef(sp(c, 'enemy', 'thorn_hedge')));
    expect(ofType(c, 'damage')).toHaveLength(1);
    expect(c.players.player.spirits[0].damage).toBe(0);
  });

  it('a thorns spirit dealt lethal damage still pricks', () => {
    const s = fight({ player: { spirits: ['big_oak'] }, enemy: { spirits: ['thorn_hedge'] } }, ['big_oak'], [['thorn_hedge', 'big_oak']]);
    expect(s.players.enemy.spirits).toEqual([]);
    expect(s.players.player.spirits[0].damage).toBe(2);
  });

  it('thorns + venom: the prick destroys the attacker', () => {
    const s = fight({ player: { spirits: ['big_oak'] }, enemy: { spirits: ['venom_bramble'] } }, ['big_oak'], [['venom_bramble', 'big_oak']]);
    expect(s.players.player.spirits).toEqual([]);
    expect(s.players.enemy.spirits).toEqual([]);
  });

  it('thorns + venom vs everlasting: the attacker survives the venomous prick', () => {
    const s = fight({ player: { spirits: ['ever_golem'] }, enemy: { spirits: ['venom_bramble'] } }, ['ever_golem'], [['venom_bramble', 'ever_golem']]);
    const golem = s.players.player.spirits[0];
    expect(golem.defId).toBe('ever_golem');
    expect(golem.damage).toBe(1);
    expect(golem.venomed).toBe(false);
    expect(s.players.enemy.spirits[0].damage).toBe(2);
  });

  it('vs twinstrike: a prick buds after each damage step', () => {
    const s = fight({ player: { spirits: ['twin_blade'] }, enemy: { spirits: ['thorn_hedge'] } }, ['twin_blade'], [['thorn_hedge', 'twin_blade']]);
    // Step 1: blade 2 -> hedge; the prick buds and unfurls: blade 1. Step 2: blade 2 -> hedge (falls),
    // hedge 1 -> blade (falls with 2); the step's prick buds after the falls and finds its spirit gone (R-G10).
    expect(s.players.player.spirits).toEqual([]);
    expect(s.players.enemy.spirits).toEqual([]);
    const pricks = ofType(s, 'budAdded').filter((e) => e.item.source.kind === 'trigger' && e.item.source.builtin === 'thorns');
    expect(pricks).toHaveLength(2);
    expect(logText(s).filter((t) => t.includes('(Nettle)'))).toHaveLength(1);
  });

  it('vs quickstrike: the prick happens in the first step and can kill the attacker before the blocker strikes', () => {
    const s = fight({ player: { spirits: ['quick_blade'] }, enemy: { spirits: ['thorn_hedge'] } }, ['quick_blade'], [['thorn_hedge', 'quick_blade']]);
    expect(s.players.player.spirits).toEqual([]);
    expect(s.players.enemy.spirits[0].damage).toBe(2);
    expect(ofType(s, 'damage').map((e) => e.amount)).toEqual([2, 1]);
  });

  it('thorns + lifebond: the prick heals too (after the combat lifebond, when it unfurls)', () => {
    let s = setup({ active: 'enemy', player: { spirits: ['bond_bramble'], life: 10 }, enemy: { spirits: ['cinder_pup'] } });
    s = combat(s, [sp(s, 'enemy', 'cinder_pup')], [[sp(s, 'player', 'bond_bramble'), sp(s, 'enemy', 'cinder_pup')]]);
    expect(s.players.enemy.spirits).toEqual([]);
    expect(s.players.player.life).toBe(12);
    const heal = { type: 'heal', target: { kind: 'player', player: 'player' }, amount: 1 };
    expect(ofType(s, 'heal')).toEqual([heal, heal]);
  });

  it('thorns vs thorns: each pricks the other once (pricks are not combat damage)', () => {
    const s = fight({ player: { spirits: ['thorn_hedge'] }, enemy: { spirits: ['thorn_hedge'] } }, ['thorn_hedge'], [['thorn_hedge', 'thorn_hedge']]);
    expect(s.players.player.spirits[0].damage).toBe(2);
    expect(s.players.enemy.spirits[0].damage).toBe(2);
    expect(ofType(s, 'damage')).toHaveLength(4);
  });

  it('granted thorns work like printed thorns', () => {
    let s = setup({ player: { spirits: ['cinder_pup'], hand: ['bless_thorns'] }, enemy: { spirits: ['moss_bear'] } });
    s = castCard(s, 'bless_thorns');
    s = combat(s, [sp(s, 'player', 'cinder_pup')], [[sp(s, 'enemy', 'moss_bear'), sp(s, 'player', 'cinder_pup')]]);
    // Bear: 2 combat + 1 prick = 3 -> falls; pup: 3 -> falls.
    expect(s.players.enemy.spirits).toEqual([]);
    expect(s.players.player.spirits).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Everlasting
// ---------------------------------------------------------------------------

describe('everlasting', () => {
  it('lethal combat damage does not make it fall; damage clears at end of turn', () => {
    let s = fight({ player: { spirits: ['ever_golem'] }, enemy: { spirits: ['big_oak'] } }, ['ever_golem'], [['big_oak', 'ever_golem']]);
    const golem = sp(s, 'player', 'ever_golem');
    expect(getSpiritView(s, golem).damage).toBe(5);
    expect(s.players.enemy.spirits[0].damage).toBe(2);
    s = endTurn(s);
    expect(getSpiritView(s, golem).damage).toBe(0);
  });

  it('venom does not destroy it (the venom mark is cleared)', () => {
    const s = fight({ player: { spirits: ['ever_golem'] }, enemy: { spirits: ['night_asp'] } }, ['ever_golem'], [['night_asp', 'ever_golem']]);
    expect(defIds(s.players.player.spirits)).toEqual(['ever_golem']);
    expect(s.players.player.spirits[0].venomed).toBe(false);
    expect(s.players.enemy.spirits).toEqual([]);
  });

  it('destroy effects do nothing to it (it can still be targeted)', () => {
    let s = setup({ player: { hand: ['doom', 'purge'] }, enemy: { spirits: ['ever_golem', 'cinder_pup'] } });
    const golem = sp(s, 'enemy', 'ever_golem');
    expect(getValidTargets(s, 'player', uidIn(s, 'player', 'hand', 'doom'))).toContainEqual(spiritRef(golem));
    s = castCard(s, 'doom', spiritRef(golem));
    expect(defIds(s.players.enemy.spirits)).toEqual(['ever_golem', 'cinder_pup']);
    expect(logText(s)).toContain("Enemy's Ever Golem is Everlasting and can't be destroyed.");
    expect(ofType(s, 'spiritFell')).toEqual([]);
    s = castCard(s, 'purge');
    expect(defIds(s.players.enemy.spirits)).toEqual(['ever_golem']);
  });

  it('damage effects mark damage but do not make it fall', () => {
    let s = setup({ player: { hand: ['flare'] }, enemy: { spirits: ['ever_golem'] } });
    s = castCard(s, 'flare', spiritRef(sp(s, 'enemy', 'ever_golem')));
    expect(s.players.enemy.spirits[0].damage).toBe(3);
  });

  it('toughness 0 or less still makes it fall (fall triggers fire)', () => {
    let s = setup({ player: { hand: ['shrink'], spirits: ['ever_moth'] } });
    const handBefore = s.players.player.hand.length;
    s = castCard(s, 'shrink', spiritRef(sp(s, 'player', 'ever_moth')));
    expect(s.players.player.spirits).toEqual([]);
    expect(defIds(s.players.player.graveyard)).toEqual(['ever_moth', 'shrink']);
    expect(s.players.player.hand.length).toBe(handBefore - 1 + 1);
  });

  it('sacrifice still makes it fall', () => {
    let s = setup({ player: { hand: ['offering'], spirits: ['ever_moth'] } });
    s = castCard(s, 'offering');
    expect(s.players.player.spirits).toEqual([]);
    // Fall trigger draws 1, the rite draws 2.
    expect(s.players.player.hand).toHaveLength(3);
  });

  it('bounce still works', () => {
    let s = setup({ player: { hand: ['ebb'] }, enemy: { spirits: ['ever_golem'] } });
    s = castCard(s, 'ebb', spiritRef(sp(s, 'enemy', 'ever_golem')));
    expect(s.players.enemy.spirits).toEqual([]);
    expect(defIds(s.players.enemy.hand)).toEqual(['ever_golem']);
  });

  it('granted everlasting protects this turn only', () => {
    let s = setup({ player: { hand: ['bless_ever', 'flare', 'doom'], spirits: ['cinder_pup'] } });
    const pup = sp(s, 'player', 'cinder_pup');
    s = castCard(s, 'bless_ever', spiritRef(pup));
    s = castCard(s, 'flare', spiritRef(pup));
    expect(getSpiritView(s, pup).damage).toBe(3);
    s = castCard(s, 'doom', spiritRef(pup));
    expect(defIds(s.players.player.spirits)).toEqual(['cinder_pup']);
    s = endTurn(s);
    expect(getSpiritView(s, pup)).toMatchObject({ damage: 0, keywords: [] });
  });

  it('overgrow assigns lethal damage to an everlasting blocker and the rest to the player', () => {
    const s = fight({ player: { spirits: ['thorn_boar'] }, enemy: { spirits: ['ever_golem'] } }, ['thorn_boar'], [['ever_golem', 'thorn_boar']]);
    expect(s.players.enemy.life).toBe(17);
    expect(s.players.enemy.spirits[0].damage).toBe(2);
  });

  it('twinstrike + overgrow vs an everlasting blocker: lethal is at least 1, so step 2 assigns 1 to it again', () => {
    const s = fight({ player: { spirits: ['twin_boar'] }, enemy: { spirits: ['ever_golem'] } }, ['twin_boar'], [['ever_golem', 'twin_boar']]);
    // Step 1: 2 to the golem, 1 to the player. Step 2: the golem's lethal is 1 (R-K4: toughness minus
    // marked damage, at least 1): 1 to it, 2 to the player; the golem hits back for 2.
    expect(s.players.enemy.life).toBe(17);
    expect(s.players.enemy.spirits[0].damage).toBe(3);
    expect(s.players.player.spirits[0].damage).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// Riteflare
// ---------------------------------------------------------------------------

describe('kindle', () => {
  it('gets +1/+1 this turn whenever its controller casts a rite; stacks; expires at end of turn', () => {
    let s = setup({ player: { hand: ['free_draw', 'free_draw'], spirits: ['kindle_imp'] } });
    const imp = sp(s, 'player', 'kindle_imp');
    s = castCard(s, 'free_draw');
    expect(getSpiritView(s, imp)).toMatchObject({ power: 2, toughness: 2 });
    expect(ofType(s, 'buff')).toEqual([{ type: 'buff', uid: imp, power: 1, toughness: 1 }]);
    expect(logText(s)).toContain('Your Riteflare Imp gets +1/+1 this turn (Riteflare).');
    s = castCard(s, 'free_draw');
    expect(getSpiritView(s, imp)).toMatchObject({ power: 3, toughness: 3 });
    s = endTurn(s);
    expect(getSpiritView(s, imp)).toMatchObject({ power: 1, toughness: 1 });
  });

  it("doesn't trigger on spirit or talisman casts, or on the opponent's rites", () => {
    let s = setup({ player: { hand: ['cinder_pup', 'ember_charm', 'free_draw'], spirits: ['kindle_imp'] }, enemy: { spirits: ['kindle_imp'] } });
    s = castCard(s, 'cinder_pup');
    s = castCard(s, 'ember_charm');
    expect(getSpiritView(s, sp(s, 'player', 'kindle_imp')).power).toBe(1);
    s = castCard(s, 'free_draw');
    expect(getSpiritView(s, sp(s, 'player', 'kindle_imp')).power).toBe(2);
    expect(getSpiritView(s, sp(s, 'enemy', 'kindle_imp')).power).toBe(1);
  });

  it('resolves with riteCast triggers in battlefield order (kindle before its own riteCast trigger), then talismans', () => {
    let s = setup({
      player: { hand: ['free_draw'], spirits: ['rite_fox', 'kindle_scribe', 'kindle_imp'], talismans: ['rite_charm'] },
    });
    const [fox, scribe, imp] = ['rite_fox', 'kindle_scribe', 'kindle_imp'].map((d) => sp(s, 'player', d));
    s = castCard(s, 'free_draw');
    expect(ofType(s, 'buff').map((e) => [e.uid, e.power, e.toughness])).toEqual([
      [fox, 1, 1],
      [scribe, 1, 1],
      [scribe, 2, 0],
      [imp, 1, 1],
    ]);
    const types = s.events.map((e) => e.type);
    expect(types.lastIndexOf('buff')).toBeLessThan(types.indexOf('damage'));
    expect(getSpiritView(s, scribe)).toMatchObject({ power: 4, toughness: 3 });
  });

  it('a kindle spirit killed by the rite itself gets nothing', () => {
    let s = setup({ player: { hand: ['ripple'], spirits: ['kindle_imp', 'kindle_scribe'] } });
    s = castCard(s, 'ripple');
    expect(defIds(s.players.player.spirits)).toEqual(['kindle_scribe']);
    expect(getSpiritView(s, sp(s, 'player', 'kindle_scribe'))).toMatchObject({ power: 4, toughness: 3, damage: 1 });
  });
});

// ---------------------------------------------------------------------------
// Perennial
// ---------------------------------------------------------------------------

describe('perennial', () => {
  it('when it falls it goes to the Fallen pile, then returns to its owner hand (same card)', () => {
    let s = setup({ player: { hand: ['doom'], spirits: ['seed_bulb'] } });
    const bulb = sp(s, 'player', 'seed_bulb');
    s = castCard(s, 'doom', spiritRef(bulb));
    expect(s.players.player.spirits).toEqual([]);
    expect(defIds(s.players.player.graveyard)).toEqual(['doom']);
    expect(s.players.player.hand.map((c) => [c.uid, c.defId])).toEqual([[bulb, 'seed_bulb']]);
    const types = s.events.map((e) => e.type);
    expect(types.indexOf('spiritFell')).toBeLessThan(types.indexOf('recall'));
    expect(ofType(s, 'recall')).toEqual([{ type: 'recall', player: 'player', defId: 'seed_bulb' }]);
    expect(logText(s)).toContain("Your Seed Bulb returns to its owner's hand (Perennial).");
  });

  it('works in combat and for the enemy; it can be cast again', () => {
    let s = fight(
      { player: { spirits: ['cinder_pup'] }, enemy: { spirits: ['seed_bulb'], shrines: ['shrine_bloom', 'shrine_bloom'] } },
      ['cinder_pup'],
      [['seed_bulb', 'cinder_pup']],
    );
    expect(s.players.enemy.spirits).toEqual([]);
    expect(defIds(s.players.enemy.hand)).toEqual(['seed_bulb']);
    expect(s.players.enemy.graveyard).toEqual([]);
    expect(logText(s)).toContain("Enemy's Seed Bulb returns to its owner's hand (Perennial).");
    s = endTurn(s);
    s = castCard(s, 'seed_bulb');
    expect(defIds(s.players.enemy.spirits)).toEqual(['seed_bulb']);
  });

  it('tokens with perennial just vanish', () => {
    let s = setup({ player: { hand: ['seed_call', 'ripple'] } });
    s = castCard(s, 'seed_call');
    expect(defIds(s.players.player.spirits)).toEqual(['seed_sprout', 'seed_sprout']);
    s = castCard(s, 'ripple');
    expect(s.players.player.spirits).toEqual([]);
    expect(s.players.player.hand).toEqual([]);
    expect(defIds(s.players.player.graveyard)).toEqual(['seed_call', 'ripple']);
    expect(ofType(s, 'recall')).toEqual([]);
  });

  it('returns first: Perennial unfurls before its own fall ability and the allyFall abilities (R-G7)', () => {
    let s = setup({ player: { hand: ['doom'], spirits: ['mourner', 'seed_moth'] } });
    s = castCard(s, 'doom', spiritRef(sp(s, 'player', 'seed_moth')));
    const types = s.events.map((e) => e.type);
    // seed_moth falls: its Perennial, its fall ability (draw) and Mourner's allyFall (drain) bud as one
    // order-free batch (R-G8 (b): no sheet); Perennial unfurls first, then collection order.
    expect(s.choices).toEqual([]);
    expect(types.indexOf('recall')).toBeLessThan(types.indexOf('draw'));
    expect(types.indexOf('draw')).toBeLessThan(types.indexOf('lifeLoss'));
    expect(s.players.enemy.life).toBe(19);
    expect(defIds(s.players.player.hand)).toEqual(['seed_moth', 'pebble']);
  });

  it('Perennial and a recall of the same card: whichever unfurls first returns it, never twice', () => {
    // Default order (the sheet pre-filled, R-G7): Perennial first; the recall then finds no spirit card.
    let s = setup({ player: { hand: ['doom'], spirits: ['seed_keeper'] } });
    s = castCard(s, 'doom', spiritRef(sp(s, 'player', 'seed_keeper')));
    expect(defIds(s.players.player.hand)).toEqual(['seed_keeper']);
    expect(ofType(s, 'recall')).toHaveLength(1);
    expect(ofType(s, 'returned')).toHaveLength(1);
    expect(defIds(s.players.player.graveyard)).toEqual(['doom']);
    // The human moves the recall first (R-G8: Perennial beside a recall opens the sheet): the recall takes it.
    let t = setup({ player: { hand: ['doom'], spirits: ['seed_keeper'] } });
    t = applyAction(t, { type: 'cast', player: 'player', uid: uidIn(t, 'player', 'hand', 'doom'), target: spiritRef(sp(t, 'player', 'seed_keeper')) });
    const choice = t.choices[0];
    expect(choice?.kind).toBe('order');
    if (choice?.kind !== 'order') return;
    t = applyAction(t, { type: 'orderTriggers', player: 'player', ids: choice.ids.slice().reverse() });
    expect(defIds(t.players.player.hand)).toEqual(['seed_keeper']);
    expect(ofType(t, 'recall')).toHaveLength(1);
    expect(ofType(t, 'returned')).toHaveLength(0);
  });

  it('a wheel beside Perennial: by default Perennial returns it first and the wheel shuffles it in with the hand', () => {
    let s = setup({ player: { hand: ['doom', 'big_oak'], spirits: ['seed_wheel'], deck: ['pebble', 'pebble'] }, enemy: { deck: ['pebble'] } });
    s = castCard(s, 'doom', spiritRef(sp(s, 'player', 'seed_wheel')));
    const p = s.players.player;
    expect(ofType(s, 'recall')).toHaveLength(1);
    expect(p.hand).toHaveLength(1);
    // The rite is already in the Fallen pile when the wheel unfurls, so it is shuffled in too.
    expect(defIds([...p.hand, ...p.deck]).sort()).toEqual(['big_oak', 'doom', 'pebble', 'pebble', 'seed_wheel']);
    expect(p.graveyard).toEqual([]);
  });

  it('a wheel moved first takes the card out of the Fallen pile: Perennial then finds nothing', () => {
    let s = setup({ player: { hand: ['doom', 'big_oak'], spirits: ['seed_wheel'], deck: ['pebble', 'pebble'] }, enemy: { deck: ['pebble'] } });
    s = applyAction(s, { type: 'cast', player: 'player', uid: uidIn(s, 'player', 'hand', 'doom'), target: spiritRef(sp(s, 'player', 'seed_wheel')) });
    const choice = s.choices[0];
    expect(choice?.kind).toBe('order');
    if (choice?.kind !== 'order') return;
    s = applyAction(s, { type: 'orderTriggers', player: 'player', ids: choice.ids.slice().reverse() });
    const p = s.players.player;
    expect(ofType(s, 'recall')).toEqual([]);
    expect(p.hand).toHaveLength(1);
    expect(defIds([...p.hand, ...p.deck]).sort()).toEqual(['big_oak', 'doom', 'pebble', 'pebble', 'seed_wheel']);
    expect(p.graveyard).toEqual([]);
  });

  it('wheel after a perennial return shuffles it in with the rest of the hand', () => {
    let s = setup({ player: { hand: ['doom', 'whirl'], spirits: ['seed_bulb'], deck: ['pebble'] } });
    s = castCard(s, 'doom', spiritRef(sp(s, 'player', 'seed_bulb')));
    expect(defIds(s.players.player.hand)).toEqual(['whirl', 'seed_bulb']);
    s = castCard(s, 'whirl');
    const p = s.players.player;
    expect(defIds([...p.hand, ...p.deck]).sort()).toEqual(['doom', 'pebble', 'seed_bulb']);
    expect(defIds(p.graveyard)).toEqual(['whirl']);
  });

  it('sacrificed perennial spirits return too', () => {
    let s = setup({ player: { hand: ['offering'], spirits: ['seed_bulb'] } });
    s = castCard(s, 'offering');
    // WP-03 rewrite to plan R-B3/R-P3 (1.16 items 3 and 14): the offering is paid at cast, so the
    // offered spirit's Perennial returns it before the rite unfurls and draws.
    expect(defIds(s.players.player.hand)).toEqual(['seed_bulb', 'pebble', 'pebble']);
  });

  it('granted perennial works, and is lost once the card is back in hand', () => {
    let s = setup({ player: { hand: ['bless_perennial', 'doom'], spirits: ['cinder_pup'] } });
    const pup = sp(s, 'player', 'cinder_pup');
    s = castCard(s, 'bless_perennial', spiritRef(pup));
    s = castCard(s, 'doom', spiritRef(pup));
    expect(defIds(s.players.player.hand)).toEqual(['cinder_pup']);
    s = castCard(s, 'cinder_pup');
    // WP-03 pin rewrite: the re-cast spirit is a new object with a fresh uid (R-B4).
    const again = sp(s, 'player', 'cinder_pup');
    expect(again).not.toBe(pup);
    expect(getSpiritView(s, again).keywords).toEqual([]);
  });

  it('bounce is a plain return (no recall event)', () => {
    let s = setup({ player: { hand: ['ebb'], spirits: ['seed_bulb'] } });
    s = castCard(s, 'ebb', spiritRef(sp(s, 'player', 'seed_bulb')));
    expect(defIds(s.players.player.hand)).toEqual(['seed_bulb']);
    expect(ofType(s, 'recall')).toEqual([]);
    expect(ofType(s, 'bounced')).toHaveLength(1);
  });

  it('perennial + everlasting: shrinking it to 0 toughness still returns it', () => {
    let s = setup({ player: { hand: ['bless_perennial', 'shrink'], spirits: ['ever_golem'] } });
    const golem = sp(s, 'player', 'ever_golem');
    s = castCard(s, 'bless_perennial', spiritRef(golem));
    s = castCard(s, 'shrink', spiritRef(golem));
    expect(defIds(s.players.player.hand)).toEqual(['ever_golem']);
  });

  it("a perennial blocker returns before the attacker's strike ability: the defender's batch unfurls first (R-G6)", () => {
    let s = setup({ player: { spirits: ['raid_fox', 'big_oak'] }, enemy: { spirits: ['seed_moth'] } });
    s = combat(s, [sp(s, 'player', 'raid_fox'), sp(s, 'player', 'big_oak')], [[sp(s, 'enemy', 'seed_moth'), sp(s, 'player', 'big_oak')]]);
    const types = s.events.map((e) => e.type);
    // AP's strike drain buds first, the enemy's Perennial and fall draw on top (APNAP), Perennial first (R-G7).
    expect(types.indexOf('recall')).toBeLessThan(types.indexOf('draw'));
    expect(types.indexOf('draw')).toBeLessThan(types.indexOf('lifeLoss'));
    expect(defIds(s.players.enemy.hand)).toEqual(['seed_moth', 'pebble']);
    expect(s.phase).toBe('main2');
  });
});
