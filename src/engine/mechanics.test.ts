import { beforeAll, describe, expect, it } from 'vitest';
import {
  applyAction,
  createDuel,
  getCastableCards,
  getLegalActions,
  getSpiritView,
  getValidTargets,
  validateAction,
  whoMustAct,
} from './index';
import type { Action, DuelState, PlayerId } from './index';
import { build, castCard, playerRef, spiritRef, uidIn, useTestDb } from './testkit';

beforeAll(useTestDb);

const sp = (s: DuelState, p: PlayerId, defId: string, n = 0) => uidIn(s, p, 'spirits', defId, n);
const endTurn = (s: DuelState) => applyAction(s, { type: 'endTurn', player: s.active });
const deck = (n = 6) => Array.from({ length: n }, () => 'pebble');
const ALL_SHRINES = ['shrine_bloom', 'shrine_tide', 'shrine_shade', 'shrine_ember', 'shrine_stone'];
const lots = [...ALL_SHRINES, ...ALL_SHRINES, ...ALL_SHRINES];
const defIds = (list: Array<{ defId: string }>) => list.map((c) => c.defId);

// ---------------------------------------------------------------------------
// extraTurn
// ---------------------------------------------------------------------------

describe('extraTurn', () => {
  it('the same player takes another turn (turn++, dawn with refresh and draw)', () => {
    let s = build({ player: { hand: ['time_skip', 'cinder_pup'], shrines: lots, deck: deck() }, enemy: { deck: deck() } });
    s = castCard(s, 'time_skip');
    expect(s.players.player.extraTurns).toBe(1);
    expect(s.events).toContainEqual({ type: 'extraTurn', player: 'player' });
    s = castCard(s, 'cinder_pup');
    const handBefore = s.players.player.hand.length;
    s = endTurn(s);
    expect(s.active).toBe('player');
    expect(s.turn).toBe(4);
    expect(s.phase).toBe('main1');
    expect(s.players.player.extraTurns).toBe(0);
    expect(s.players.player.hand.length).toBe(handBefore + 1);
    expect(s.players.player.shrines.every((x) => !x.exhausted)).toBe(true);
    expect(s.players.player.spirits[0].arrivedThisTurn).toBe(false);
    expect(s.players.player.turnsTaken).toBe(2);
    // WP-03 pin rewrite: endTurn opens Dusk first (windowOpened, passed), so the turn start is found by type.
    expect(s.events.find((e) => e.type === 'turnStart')).toEqual({ type: 'turnStart', player: 'player', turn: 4 });
    expect(s.log.map((l) => l.text)).toContain('You take an extra turn.');
    expect(whoMustAct(s)).toBe('player');
    // After the extra turn, play passes normally.
    s = endTurn(s);
    expect(s.active).toBe('enemy');
    expect(s.turn).toBe(5);
  });

  it('extra turns stack and are taken one after another', () => {
    let s = build({ player: { hand: ['time_skip', 'time_skip'], shrines: lots, deck: deck() }, enemy: { deck: deck() } });
    s = castCard(s, 'time_skip');
    s = castCard(s, 'time_skip');
    expect(s.players.player.extraTurns).toBe(2);
    s = endTurn(s);
    expect([s.active, s.turn, s.players.player.extraTurns]).toEqual(['player', 4, 1]);
    s = endTurn(s);
    expect([s.active, s.turn, s.players.player.extraTurns]).toEqual(['player', 5, 0]);
    s = endTurn(s);
    expect([s.active, s.turn]).toEqual(['enemy', 6]);
  });

  it("the non-active player's extra turn comes after their own next turn", () => {
    // Turn Sage (enemy): "On fall: take an extra turn". The player kills it on the player's turn.
    let s = build({ player: { hand: ['flare'], shrines: lots, deck: deck() }, enemy: { spirits: ['turn_sage'], deck: deck() } });
    s = castCard(s, 'flare', spiritRef(sp(s, 'enemy', 'turn_sage')));
    expect(s.players.enemy.extraTurns).toBe(1);
    s = endTurn(s);
    expect([s.active, s.turn]).toEqual(['enemy', 4]);
    s = endTurn(s);
    expect([s.active, s.turn, s.players.enemy.extraTurns]).toEqual(['enemy', 5, 0]);
    s = endTurn(s);
    expect(s.active).toBe('player');
  });

  it('the turn cap still applies to extra turns', () => {
    let s = build({ turn: 79, player: { hand: ['time_skip', 'time_skip'], shrines: lots, deck: deck() }, enemy: { deck: deck() } });
    s = castCard(s, 'time_skip');
    s = castCard(s, 'time_skip');
    s = endTurn(s);
    expect([s.turn, s.active]).toEqual([80, 'player']);
    s = endTurn(s);
    expect(s.phase).toBe('ended');
    expect(s.winner).toBe('enemy');
  });
});

// ---------------------------------------------------------------------------
// wheel
// ---------------------------------------------------------------------------

describe('wheel', () => {
  it('each player shuffles hand + Fallen pile into the deck, then draws N', () => {
    let s = build({
      player: { hand: ['whirl', 'moss_bear', 'big_oak'], graveyard: ['flare', 'cinder_pup'], deck: ['pebble'], shrines: lots },
      enemy: { hand: ['insight'], graveyard: ['peck', 'peck', 'peck', 'peck'], deck: ['pebble', 'pebble'] },
    });
    s = castCard(s, 'whirl');
    const p = s.players.player;
    const e = s.players.enemy;
    // Player: 2 hand + 2 fallen + 1 deck = 5 cards; draws 3, 2 left. The rite itself goes to the Fallen pile after.
    expect(p.hand).toHaveLength(3);
    expect(p.deck).toHaveLength(2);
    expect(defIds(p.graveyard)).toEqual(['whirl']);
    expect(defIds([...p.hand, ...p.deck]).sort()).toEqual(['big_oak', 'cinder_pup', 'flare', 'moss_bear', 'pebble']);
    // Enemy: 1 + 4 + 2 = 7; draws 3.
    expect(e.hand).toHaveLength(3);
    expect(e.deck).toHaveLength(4);
    expect(e.graveyard).toEqual([]);
    expect(s.events).toContainEqual({ type: 'wheel', draw: 3 });
    const types = s.events.map((x) => x.type);
    expect(types.indexOf('wheel')).toBeLessThan(types.indexOf('draw'));
    expect(s.events.filter((x) => x.type === 'draw')).toEqual([
      { type: 'draw', player: 'player', count: 3 },
      { type: 'draw', player: 'enemy', count: 3 },
    ]);
  });

  it('draws from a too-small deck wilt as usual', () => {
    let s = build({
      player: { hand: ['whirl'], deck: [], shrines: lots },
      enemy: { hand: ['pebble'], deck: [], life: 2 },
    });
    s = castCard(s, 'whirl');
    // Player has 0 cards: wilts 1+2+3. Enemy has 1 card: draws it, wilts 1+2 => dies.
    expect(s.players.player.life).toBe(14);
    expect(s.players.player.wiltCount).toBe(3);
    expect(s.players.enemy.hand).toHaveLength(1);
    expect(s.players.enemy.wiltCount).toBe(2);
    expect(s.players.enemy.life).toBe(-1);
    expect(s.winner).toBe('player');
  });

  it('is deterministic for a seed', () => {
    const mk = (seed: number) =>
      castCard(
        build({ seed, player: { hand: ['whirl', 'pebble', 'insight'], graveyard: ['flare', 'peck', 'big_oak'], deck: ['moss_bear', 'cinder_pup'], shrines: lots }, enemy: { deck: deck(8) } }),
        'whirl',
      );
    expect(mk(5)).toEqual(mk(5));
    const hands = new Set<string>();
    for (let seed = 1; seed <= 10; seed++) hands.add(defIds(mk(seed).players.player.hand).join());
    expect(hands.size).toBeGreaterThan(1);
  });
});

// ---------------------------------------------------------------------------
// sacrifice
// ---------------------------------------------------------------------------

describe('sacrifice', () => {
  it('takes tokens first, then the lowest power + toughness, ties by battlefield order', () => {
    let s = build({
      player: {
        hand: ['offering', 'offering', 'offering', 'offering'],
        spirits: ['big_oak', 'cinder_pup', { defId: 'sprout', isToken: true }, 'twin_flame', 'pebble'],
        shrines: [...lots, 'shrine_shade'],
        deck: deck(10),
      },
    });
    const order: string[] = [];
    for (let i = 0; i < 4; i++) {
      const before = new Set(s.players.player.spirits.map((x) => x.defId + x.uid));
      s = castCard(s, 'offering');
      const gone = [...before].filter((k) => !s.players.player.spirits.some((x) => x.defId + x.uid === k));
      order.push(...gone.map((k) => k.replace(/c\d+$/, '')));
    }
    // sprout (token) -> pebble (1/1) -> cinder_pup (2/2, before twin_flame 2/2) -> twin_flame
    expect(order).toEqual(['sprout', 'pebble', 'cinder_pup', 'twin_flame']);
    expect(defIds(s.players.player.spirits)).toEqual(['big_oak']);
    // Tokens vanish; cards go to the Fallen pile; each offering also drew 2.
    expect(defIds(s.players.player.graveyard)).toEqual(['offering', 'pebble', 'offering', 'cinder_pup', 'offering', 'twin_flame', 'offering']);
    expect(s.log.map((l) => l.text)).toContain('You offer up Pebble.');
  });

  it('uses current stats (buffs, anthems)', () => {
    let s = build({
      player: { hand: ['offering', 'offering'], spirits: [{ defId: 'pebble', permPower: 3 }, 'cinder_pup'], shrines: lots, deck: deck(10) },
    });
    s = castCard(s, 'offering');
    expect(defIds(s.players.player.spirits)).toEqual(['pebble']);
  });

  it('is a cost: a rite that offers can only be cast with enough spirits (regression: it was free on an empty board)', () => {
    const e = build({ player: { hand: ['offering', 'double_offering'], shrines: lots, deck: deck() } });
    expect(getCastableCards(e, 'player')).toEqual([]);
    const uid = uidIn(e, 'player', 'hand', 'offering');
    expect(validateAction(e, { type: 'cast', player: 'player', uid })).toBe('You have no spirit to offer up.');
    const one = build({ player: { hand: ['offering', 'double_offering'], spirits: ['pebble'], shrines: lots, deck: deck() } });
    expect(getCastableCards(one, 'player')).toEqual([uidIn(one, 'player', 'hand', 'offering')]);
    expect(validateAction(one, { type: 'cast', player: 'player', uid: uidIn(one, 'player', 'hand', 'double_offering') })).toBe(
      'You have too few spirits to offer up.',
    );
  });

  it("never takes the spirit whose ability it is; with nothing else to offer, the rest of the ability does nothing", () => {
    // Altar Keeper: "On arrival: offer up your weakest other spirit, draw a card".
    let s = build({ player: { hand: ['altar_keeper'], shrines: lots, deck: deck() } });
    s = castCard(s, 'altar_keeper');
    expect(defIds(s.players.player.spirits)).toEqual(['altar_keeper']);
    expect(s.players.player.hand).toHaveLength(0); // no draw: nothing was offered
    expect(s.log.map((l) => l.text)).toContain('You have nothing to offer up for Altar Keeper, so it does nothing more.');
    s = build({ player: { hand: ['altar_keeper'], spirits: ['big_oak'], shrines: lots, deck: deck() } });
    s = castCard(s, 'altar_keeper');
    expect(defIds(s.players.player.spirits)).toEqual(['altar_keeper']);
    expect(s.players.player.hand).toHaveLength(1);
  });

  it('count 2 takes two at once, in battlefield order; fall and allyFall triggers fire', () => {
    let s = build({
      player: { hand: ['double_offering'], spirits: ['mourner', 'grave_moth', 'big_oak', 'pebble'], shrines: lots, deck: deck(), life: 10 },
      enemy: { life: 10 },
    });
    s = castCard(s, 'double_offering');
    // pebble (2) and grave_moth (2): Grave Moth is earlier on the battlefield.
    expect(defIds(s.players.player.spirits)).toEqual(['mourner', 'big_oak']);
    expect(s.events.filter((e) => e.type === 'spiritFell').map((e) => (e as { defId: string }).defId)).toEqual(['grave_moth', 'pebble']);
    // Mourner: drain 1 per other friendly spirit falling; Grave Moth: on fall draw a card.
    expect(s.players.enemy.life).toBe(8);
    expect(s.players.player.life).toBe(12);
    expect(s.players.player.hand).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// search
// ---------------------------------------------------------------------------

describe('search', () => {
  it('puts a random card of the type from the deck into the hand', () => {
    let s = build({ player: { hand: ['seek_spirit'], deck: ['flare', 'moss_bear', 'shrine_ember', 'insight'], shrines: lots } });
    s = castCard(s, 'seek_spirit');
    expect(defIds(s.players.player.hand)).toEqual(['moss_bear']);
    expect(defIds(s.players.player.deck)).toEqual(['flare', 'shrine_ember', 'insight']);
    expect(s.events).toContainEqual({ type: 'search', player: 'player', defId: 'moss_bear' });
    expect(s.log.map((l) => l.text)).toContain('You find Moss Bear in your deck.');
  });

  it('finds nothing when there is no card of that type; the enemy log hides the card', () => {
    let s = build({ player: { hand: ['seek_talisman'], deck: ['flare', 'moss_bear'], shrines: lots } });
    s = castCard(s, 'seek_talisman');
    expect(s.players.player.hand).toEqual([]);
    expect(s.players.player.deck).toHaveLength(2);
    expect(s.events.some((e) => e.type === 'search')).toBe(false);
    let e = build({ active: 'enemy', enemy: { hand: ['seek_talisman'], deck: ['flare', 'prism_charm'], shrines: lots } });
    e = castCard(e, 'seek_talisman');
    expect(defIds(e.players.enemy.hand)).toEqual(['prism_charm']);
    expect(e.events).toContainEqual({ type: 'search', player: 'enemy', defId: 'prism_charm' });
    const log = e.log.map((l) => l.text).join('\n');
    expect(log).toContain('Enemy finds a talisman in its deck.');
    expect(log).not.toContain('Prism');
  });

  it('picks randomly but deterministically', () => {
    const picks = new Set<string>();
    for (let seed = 1; seed <= 30; seed++) {
      const mk = () => castCard(build({ seed, player: { hand: ['seek_spirit'], deck: ['moss_bear', 'cinder_pup', 'big_oak'], shrines: lots } }), 'seek_spirit');
      const a = mk();
      expect(mk()).toEqual(a);
      picks.add(a.players.player.hand[0].defId);
    }
    expect(picks.size).toBe(3);
  });
});

// ---------------------------------------------------------------------------
// riteCast / allyArrive / allyFall
// ---------------------------------------------------------------------------

describe('riteCast', () => {
  it('triggers after the rite resolves, for each of your spirits (battlefield order) then talismans', () => {
    let s = build({
      player: { hand: ['insight'], spirits: ['rite_scribe', 'rite_fox'], talismans: ['rite_charm'], shrines: lots, deck: deck() },
      enemy: { spirits: ['rite_fox'] },
    });
    s = castCard(s, 'insight');
    // insight draws 2, then the scribe draws 1; the fox gets +1/+1; the charm deals 1.
    expect(s.players.player.hand).toHaveLength(3);
    expect(getSpiritView(s, sp(s, 'player', 'rite_fox'))).toMatchObject({ power: 2, toughness: 3 });
    expect(getSpiritView(s, sp(s, 'enemy', 'rite_fox'))).toMatchObject({ power: 1, toughness: 2 }); // not the enemy's
    expect(s.players.enemy.life).toBe(19);
    // WP-03 pin rewrite: the Bud events (budAdded, passed, unfurled) are filtered out; the effect order is unchanged.
    const types = s.events.map((e) => e.type).filter((t) => t !== 'budAdded' && t !== 'passed' && t !== 'unfurled');
    expect(types).toEqual(['cast', 'draw', 'draw', 'buff', 'damage']);
  });

  it('spirits and talismans do not trigger on spirit or talisman casts', () => {
    let s = build({ player: { hand: ['cinder_pup', 'ember_charm'], spirits: ['rite_scribe'], shrines: lots, deck: deck() } });
    s = castCard(s, 'cinder_pup');
    s = castCard(s, 'ember_charm');
    expect(s.players.player.hand).toEqual([]);
  });

  it('a spirit destroyed by the rite does not trigger; fall triggers from the rite resolve first', () => {
    let s = build({
      player: { hand: ['kill_self_spirits'], spirits: ['rite_scribe', 'grave_moth'], talismans: ['rite_charm'], shrines: lots, deck: deck() },
    });
    s = castCard(s, 'kill_self_spirits');
    expect(s.players.player.hand).toHaveLength(1); // only Grave Moth's fall draw
    expect(s.players.enemy.life).toBe(19); // the talisman still triggers
    const types = s.events.map((e) => e.type);
    expect(types.lastIndexOf('draw')).toBeLessThan(types.indexOf('damage'));
  });
});

describe('allyArrive', () => {
  it('another spirit arriving (cast) triggers your other spirits, not the enemy or itself', () => {
    let s = build({ player: { hand: ['pack_wolf', 'cinder_pup'], spirits: ['pack_wolf'], shrines: lots }, enemy: { spirits: ['pack_wolf'] } });
    s = castCard(s, 'pack_wolf');
    expect(getSpiritView(s, sp(s, 'player', 'pack_wolf', 0)).power).toBe(2);
    expect(getSpiritView(s, sp(s, 'player', 'pack_wolf', 1)).power).toBe(1);
    s = castCard(s, 'cinder_pup');
    expect(getSpiritView(s, sp(s, 'player', 'pack_wolf', 0)).power).toBe(3);
    expect(getSpiritView(s, sp(s, 'player', 'pack_wolf', 1)).power).toBe(2);
    expect(getSpiritView(s, sp(s, 'enemy', 'pack_wolf')).power).toBe(1);
  });

  it('tokens arriving trigger it; tokens arriving together trigger each other', () => {
    let s = build({ player: { hand: ['pack_call'], spirits: ['pack_wolf'], talismans: ['arrival_charm'], shrines: lots, life: 10 } });
    s = castCard(s, 'pack_call');
    const pups = s.players.player.spirits.filter((x) => x.defId === 'pack_pup');
    expect(pups).toHaveLength(2);
    expect(getSpiritView(s, sp(s, 'player', 'pack_wolf')).power).toBe(3);
    for (const p of pups) expect(getSpiritView(s, p.uid).power).toBe(2);
    expect(s.players.player.life).toBe(12);
  });

  it('a spirit whose arrival trigger summons tokens triggers allies for itself and each token', () => {
    let s = build({ player: { hand: ['sprout_caller'], spirits: ['pack_wolf'], shrines: lots } });
    s = castCard(s, 'sprout_caller');
    expect(getSpiritView(s, sp(s, 'player', 'pack_wolf')).power).toBe(4);
  });

  it('a watcher that leaves before its ability unfurls still has it unfurl (R-G10: no source needed)', () => {
    // Ripple Imp's arrival (1 damage to each spirit) kills the Arrival Scout before its allyArrive
    // unfurls; the budding ability no longer needs its source, so the Scout's draw still happens.
    let s = build({ player: { hand: ['ripple_imp'], spirits: ['arrival_scout'], shrines: lots, deck: deck() } });
    s = castCard(s, 'ripple_imp');
    expect(defIds(s.players.player.spirits)).toEqual(['ripple_imp']);
    expect(defIds(s.players.player.graveyard)).toEqual(['arrival_scout']);
    expect(s.players.player.hand).toHaveLength(1);
    // ...while a surviving one draws.
    s = build({ player: { hand: ['cinder_pup'], spirits: ['arrival_scout'], shrines: lots, deck: deck() } });
    s = castCard(s, 'cinder_pup');
    expect(s.players.player.hand).toHaveLength(1);
  });

  it('allyArrive triggers resolve after the arriving spirit\'s own arrival ability', () => {
    let s = build({ player: { hand: ['pond_sage'], spirits: ['arrival_scout'], shrines: lots, deck: ['moss_bear', 'cinder_pup'] } });
    s = castCard(s, 'pond_sage');
    expect(defIds(s.players.player.hand)).toEqual(['moss_bear', 'cinder_pup']);
  });
});

describe('allyFall', () => {
  it('another friendly spirit falling triggers it (tokens too), not its own fall or enemy spirits', () => {
    let s = build({
      player: { hand: ['flare', 'flare', 'flare'], spirits: ['mourner', 'pebble', { defId: 'sprout', isToken: true }], shrines: lots, life: 10 },
      enemy: { spirits: ['pebble'], life: 10 },
    });
    s = castCard(s, 'flare', spiritRef(sp(s, 'player', 'pebble')));
    expect([s.players.player.life, s.players.enemy.life]).toEqual([11, 9]);
    s = castCard(s, 'flare', spiritRef(sp(s, 'player', 'sprout')));
    expect([s.players.player.life, s.players.enemy.life]).toEqual([12, 8]);
    s = castCard(s, 'flare', spiritRef(sp(s, 'enemy', 'pebble')));
    expect([s.players.player.life, s.players.enemy.life]).toEqual([12, 8]);
  });

  it('spirits falling together see each other fall (a dying watcher still triggers)', () => {
    let s = build({
      player: { hand: ['kill_self_spirits'], spirits: ['mourner', 'pebble', 'mourner'], shrines: lots, life: 10 },
      enemy: { life: 20 },
    });
    s = castCard(s, 'kill_self_spirits');
    // Each Mourner sees the other two fall: 4 drains.
    expect(s.players.enemy.life).toBe(16);
    expect(s.players.player.life).toBe(14);
  });

  it('resolves with fall triggers, in falling order (fall trigger, then the allies watching it)', () => {
    let s = build({
      player: { hand: ['kill_self_spirits'], spirits: ['grave_moth', 'mourner'], talismans: ['grief_charm'], shrines: lots, deck: deck(), life: 10 },
    });
    s = castCard(s, 'kill_self_spirits');
    // grave_moth falls: its fall (buff self + draw), mourner allyFall (drain), charm allyFall (draw);
    // mourner falls: charm allyFall (draw).
    expect(s.players.player.hand).toHaveLength(3);
    expect(s.players.player.life).toBe(11);
    const types = s.events.map((e) => e.type).filter((t) => t === 'draw' || t === 'lifeLoss');
    expect(types).toEqual(['draw', 'lifeLoss', 'draw', 'draw']);
  });

  it('combat deaths trigger allyFall after strike triggers', () => {
    let s = build({
      player: { spirits: ['raid_fox', 'pebble', 'mourner'], deck: deck(), life: 10 },
      enemy: { spirits: ['big_oak'], deck: deck(), life: 10 },
    });
    s = applyAction(s, { type: 'goToCombat', player: 'player' });
    s = applyAction(s, { type: 'declareAttackers', player: 'player', attackers: [sp(s, 'player', 'raid_fox'), sp(s, 'player', 'pebble')] });
    s = applyAction(s, { type: 'declareBlockers', player: 'enemy', blocks: { [sp(s, 'enemy', 'big_oak')]: sp(s, 'player', 'pebble') } });
    // Fox strikes for 2 (8), its strike drains 1 (7); pebble dies -> Mourner drains 1 (6).
    expect(s.players.enemy.life).toBe(6);
    expect(s.players.player.life).toBe(12);
  });
});

// ---------------------------------------------------------------------------
// quickstrike
// ---------------------------------------------------------------------------

function fight(spec: Parameters<typeof build>[0], attackers: string[], blocks: Array<[blocker: string, attacker: string]>): DuelState {
  let s = build({ ...spec, player: { deck: deck(), ...spec?.player }, enemy: { deck: deck(), ...spec?.enemy } });
  s = applyAction(s, { type: 'goToCombat', player: 'player' });
  s = applyAction(s, { type: 'declareAttackers', player: 'player', attackers: attackers.map((a) => sp(s, 'player', a)) });
  if (s.phase === 'declareBlockers') {
    const b: Record<string, string> = {};
    for (const [bl, at] of blocks) b[sp(s, 'enemy', bl)] = sp(s, 'player', at);
    s = applyAction(s, { type: 'declareBlockers', player: 'enemy', blocks: b });
  }
  return s;
}

describe('quickstrike', () => {
  it('a quickstrike attacker kills its blocker before it can strike back', () => {
    const s = fight({ player: { spirits: ['quick_blade'] }, enemy: { spirits: ['cinder_pup'] } }, ['quick_blade'], [['cinder_pup', 'quick_blade']]);
    expect(s.players.player.spirits).toHaveLength(1);
    expect(s.players.player.spirits[0].damage).toBe(0);
    expect(s.players.enemy.spirits).toEqual([]);
    expect(s.phase).toBe('main2');
    expect(s.events.filter((e) => e.type === 'damage')).toHaveLength(1);
  });

  it('a quickstrike blocker kills the attacker first', () => {
    let s = build({ active: 'enemy', player: { spirits: ['quick_blade'], deck: deck() }, enemy: { spirits: ['cinder_pup'], deck: deck() } });
    s = applyAction(s, { type: 'goToCombat', player: 'enemy' });
    s = applyAction(s, { type: 'declareAttackers', player: 'enemy', attackers: [sp(s, 'enemy', 'cinder_pup')] });
    s = applyAction(s, { type: 'declareBlockers', player: 'player', blocks: { [sp(s, 'player', 'quick_blade')]: sp(s, 'enemy', 'cinder_pup') } });
    expect(s.players.enemy.spirits).toEqual([]);
    expect(defIds(s.players.player.spirits)).toEqual(['quick_blade']);
  });

  it('a surviving blocker still deals damage in the second step', () => {
    const s = fight({ player: { spirits: ['quick_blade'] }, enemy: { spirits: ['moss_bear'] } }, ['quick_blade'], [['moss_bear', 'quick_blade']]);
    expect(s.players.player.spirits).toEqual([]);
    expect(s.players.enemy.spirits[0].damage).toBe(2);
  });

  it('both sides with quickstrike deal damage simultaneously in the first step', () => {
    let s = build({ active: 'enemy', player: { spirits: ['quick_blade'], deck: deck() }, enemy: { spirits: ['quick_blade'], deck: deck() } });
    s = applyAction(s, { type: 'goToCombat', player: 'enemy' });
    s = applyAction(s, { type: 'declareAttackers', player: 'enemy', attackers: [sp(s, 'enemy', 'quick_blade')] });
    s = applyAction(s, { type: 'declareBlockers', player: 'player', blocks: { [sp(s, 'player', 'quick_blade')]: sp(s, 'enemy', 'quick_blade') } });
    expect(s.players.player.spirits).toEqual([]);
    expect(s.players.enemy.spirits).toEqual([]);
  });

  it('quickstrike + venom destroys any blocker before it strikes', () => {
    const s = fight({ player: { spirits: ['quick_asp'] }, enemy: { spirits: ['big_oak'] } }, ['quick_asp'], [['big_oak', 'quick_asp']]);
    expect(s.players.enemy.spirits).toEqual([]);
    expect(defIds(s.players.player.spirits)).toEqual(['quick_asp']);
  });

  it('quickstrike + overgrow: excess goes to the player in the first step', () => {
    const s = fight({ player: { spirits: ['quick_boar'] }, enemy: { spirits: ['cinder_pup'] } }, ['quick_boar'], [['cinder_pup', 'quick_boar']]);
    expect(s.players.enemy.life).toBe(18);
    expect(s.players.enemy.spirits).toEqual([]);
    expect(s.players.player.spirits[0].damage).toBe(0);
  });

  it('a blocked attacker whose blocker died in the first step deals no damage (unless overgrow)', () => {
    // Enemy (active) attacks with Cinder Pup and Thorn Boar (overgrow 5/5). Player blocks the Pup with a
    // Quick Blade (kills it first) and the Boar with a Quick Asp (venom kills it first). Neither deals damage.
    let s = build({
      active: 'enemy',
      player: { spirits: ['quick_blade', 'quick_asp'], deck: deck() },
      enemy: { spirits: ['cinder_pup', 'thorn_boar'], deck: deck() },
    });
    s = applyAction(s, { type: 'goToCombat', player: 'enemy' });
    s = applyAction(s, { type: 'declareAttackers', player: 'enemy', attackers: [sp(s, 'enemy', 'cinder_pup'), sp(s, 'enemy', 'thorn_boar')] });
    s = applyAction(s, {
      type: 'declareBlockers',
      player: 'player',
      blocks: { [sp(s, 'player', 'quick_blade')]: sp(s, 'enemy', 'cinder_pup'), [sp(s, 'player', 'quick_asp')]: sp(s, 'enemy', 'thorn_boar') },
    });
    expect(s.players.enemy.spirits).toEqual([]);
    expect(s.players.player.life).toBe(20);

    // The blocker is removed between the steps by a strike trigger... simplest: a blocker killed by a
    // quickstrike attacker's fall... Use the direct case: a non-quickstrike overgrow attacker whose blocker
    // died in step 1 to *another* effect: Dusk Rat (fall: 1 damage to each spirit) blocks a quick blade.
    let o = build({
      player: { spirits: ['quick_blade', 'thorn_boar'], deck: deck() },
      enemy: { spirits: ['dusk_rat', { defId: 'pebble' }], deck: deck() },
    });
    o = applyAction(o, { type: 'goToCombat', player: 'player' });
    o = applyAction(o, { type: 'declareAttackers', player: 'player', attackers: [sp(o, 'player', 'quick_blade'), sp(o, 'player', 'thorn_boar')] });
    o = applyAction(o, {
      type: 'declareBlockers',
      player: 'enemy',
      blocks: { [sp(o, 'enemy', 'dusk_rat')]: sp(o, 'player', 'quick_blade'), [sp(o, 'enemy', 'pebble')]: sp(o, 'player', 'thorn_boar') },
    });
    // Step 1: Blade kills Dusk Rat; its fall trigger deals 1 to each spirit: Pebble (1/1) dies, Blade (2/1) dies.
    // Step 2: Thorn Boar was blocked by Pebble, now gone: overgrow sends all 5 to the player.
    expect(o.players.enemy.life).toBe(15);
    expect(o.players.enemy.spirits).toEqual([]);
  });

  it('without overgrow, an attacker whose blocker left between steps deals nothing', () => {
    let o = build({
      player: { spirits: ['quick_blade', 'moss_bear'], deck: deck() },
      enemy: { spirits: ['dusk_rat', 'pebble'], deck: deck() },
    });
    o = applyAction(o, { type: 'goToCombat', player: 'player' });
    o = applyAction(o, { type: 'declareAttackers', player: 'player', attackers: [sp(o, 'player', 'quick_blade'), sp(o, 'player', 'moss_bear')] });
    o = applyAction(o, {
      type: 'declareBlockers',
      player: 'enemy',
      blocks: { [sp(o, 'enemy', 'dusk_rat')]: sp(o, 'player', 'quick_blade'), [sp(o, 'enemy', 'pebble')]: sp(o, 'player', 'moss_bear') },
    });
    expect(o.players.enemy.life).toBe(20);
    expect(o.players.player.spirits.map((x) => [x.defId, x.damage])).toEqual([['moss_bear', 1]]);
  });

  it('lifebond and strike triggers work in the first step; game over is checked before the second', () => {
    let s = fight({ player: { spirits: ['quick_leech'], deck: deck(), life: 10 }, enemy: {} }, ['quick_leech'], []);
    expect(s.players.enemy.life).toBe(18);
    expect(s.players.player.life).toBe(12);
    expect(s.players.player.hand).toHaveLength(1);
    // Lethal quickstrike damage ends the duel before regular damage: Reckless Raider (strike: 5 damage
    // to you) never deals damage, so the player survives.
    const k = fight({ player: { spirits: ['quick_blade', 'reckless_raider'], life: 3 }, enemy: { life: 2 } }, ['quick_blade', 'reckless_raider'], []);
    expect(k.phase).toBe('ended');
    expect(k.winner).toBe('player');
    expect(k.players.enemy.life).toBe(0);
    // Reckless Raider never dealt damage, so its strike trigger (5 to you) never happened.
    expect(k.players.player.life).toBe(3);
  });

  it('unblocked quickstrike and normal attackers both hit the player (two steps)', () => {
    const s = fight({ player: { spirits: ['quick_blade', 'moss_bear'] } }, ['quick_blade', 'moss_bear'], []);
    expect(s.players.enemy.life).toBe(15);
    const dmg = s.events.filter((e) => e.type === 'damage');
    expect(dmg.map((e) => (e as { amount: number }).amount)).toEqual([2, 3]);
  });

  it('without quickstrike in combat, damage is one simultaneous step (unchanged)', () => {
    const s = fight({ player: { spirits: ['cinder_pup'] }, enemy: { spirits: ['cinder_pup'] } }, ['cinder_pup'], [['cinder_pup', 'cinder_pup']]);
    expect(s.players.player.spirits).toEqual([]);
    expect(s.players.enemy.spirits).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// ward
// ---------------------------------------------------------------------------

describe('ward', () => {
  it("can't be targeted by the opponent's rites or arrival abilities", () => {
    const s = build({
      player: { hand: ['flare', 'ember_imp', 'ebb'], shrines: lots },
      enemy: { spirits: ['ward_owl', 'cinder_pup'] },
    });
    const owl = sp(s, 'enemy', 'ward_owl');
    for (const card of ['flare', 'ember_imp', 'ebb']) {
      const uid = uidIn(s, 'player', 'hand', card);
      expect(getValidTargets(s, 'player', uid).some((t) => t.kind === 'spirit' && t.uid === owl), card).toBe(false);
      expect(validateAction(s, { type: 'cast', player: 'player', uid, target: spiritRef(owl) }), card).toMatch(/target/i);
    }
    expect(getLegalActions(s, 'player').some((a) => a.type === 'cast' && a.target?.kind === 'spirit' && a.target.uid === owl)).toBe(false);
  });

  it('can be targeted by its controller', () => {
    let s = build({ player: { hand: ['surge'], spirits: ['ward_owl'], shrines: lots } });
    s = castCard(s, 'surge', spiritRef(sp(s, 'player', 'ward_owl')));
    expect(getSpiritView(s, sp(s, 'player', 'ward_owl')).power).toBe(4);
  });

  it('a rite whose only targets have ward cannot be cast; a spirit arrives with its ability fizzling', () => {
    const s = build({ player: { hand: ['peck', 'crown_reaper'], shrines: lots, deck: deck() }, enemy: { spirits: ['ward_owl'] } });
    expect(getCastableCards(s, 'player')).toEqual([uidIn(s, 'player', 'hand', 'crown_reaper')]);
    const r = castCard(s, 'crown_reaper');
    expect(r.players.enemy.spirits).toHaveLength(1);
    expect(r.players.player.life).toBe(20);
  });

  it('group and random effects still affect it', () => {
    let s = build({ player: { hand: ['purge', 'scatter'], shrines: lots }, enemy: { spirits: ['ward_owl'] } });
    const owl = sp(s, 'enemy', 'ward_owl');
    const t = castCard(s, 'scatter');
    expect(t.events).toContainEqual({ type: 'damage', target: spiritRef(owl), amount: 2, source: uidIn(s, 'player', 'hand', 'scatter') });
    expect(t.players.enemy.spirits).toEqual([]);
    s = castCard(s, 'purge');
    expect(s.players.enemy.spirits).toEqual([]);
  });

  it('granted ward (temporary) protects too', () => {
    const s = build({ player: { hand: ['flare'], shrines: lots }, enemy: { spirits: [{ defId: 'cinder_pup', tempKeywords: ['ward'] }] } });
    expect(getValidTargets(s, 'player', uidIn(s, 'player', 'hand', 'flare'))).toEqual([playerRef('enemy'), playerRef('player')]);
  });
});

// ---------------------------------------------------------------------------
// purity & determinism with the v0.2 mechanics
// ---------------------------------------------------------------------------

describe('purity & determinism (v0.2)', () => {
  it('never mutates the input state', () => {
    const s0 = build({
      player: {
        hand: ['lotus_flash', 'ember_charm', 'time_skip', 'offering', 'whirl', 'seek_spirit', 'pack_call'],
        shrines: lots,
        spirits: ['mourner', 'pack_wolf', 'quick_blade', 'rite_fox'],
        talismans: ['grief_charm'],
        deck: deck(10),
      },
      enemy: { spirits: ['moss_bear'], talismans: ['dawn_charm'], deck: deck(10), graveyard: ['flare'] },
    });
    const steps: Array<(s: DuelState) => Action> = [
      (s) => ({ type: 'cast', player: 'player', uid: uidIn(s, 'player', 'hand', 'lotus_flash') }),
      (s) => ({ type: 'cast', player: 'player', uid: uidIn(s, 'player', 'hand', 'ember_charm') }),
      (s) => ({ type: 'cast', player: 'player', uid: uidIn(s, 'player', 'hand', 'pack_call') }),
      (s) => ({ type: 'cast', player: 'player', uid: uidIn(s, 'player', 'hand', 'offering') }),
      (s) => ({ type: 'cast', player: 'player', uid: uidIn(s, 'player', 'hand', 'time_skip') }),
      (s) => ({ type: 'cast', player: 'player', uid: uidIn(s, 'player', 'hand', 'seek_spirit') }),
      () => ({ type: 'goToCombat', player: 'player' }),
      (s) => ({ type: 'declareAttackers', player: 'player', attackers: [uidIn(s, 'player', 'spirits', 'quick_blade')] }),
      (s) => ({ type: 'declareBlockers', player: 'enemy', blocks: { [uidIn(s, 'enemy', 'spirits', 'moss_bear')]: uidIn(s, 'player', 'spirits', 'quick_blade') } }),
      () => ({ type: 'endTurn', player: 'player' }),
      (s) => ({ type: 'cast', player: 'player', uid: uidIn(s, 'player', 'hand', 'whirl') }),
      () => ({ type: 'endTurn', player: 'player' }),
    ];
    let s = s0;
    for (const step of steps) {
      const before = structuredClone(s);
      const next = applyAction(s, step(s));
      expect(s).toEqual(before);
      const probe = structuredClone(next);
      for (const p of ['player', 'enemy'] as const) {
        next.players[p].talismans.forEach((x) => (x.exhausted = !x.exhausted));
        next.players[p].pool.push('any');
        next.players[p].extraTurns += 3;
        next.players[p].spirits.forEach((x) => (x.damage += 9));
      }
      expect(s).toEqual(before);
      s = probe;
    }
    expect(s.active).toBe('enemy');
  });

  it('same seed + same actions => identical states (with talismans and new effects)', () => {
    const run = (seed: number) => {
      const deckList = [
        ...Array(8).fill('shrine_tide'),
        ...Array(8).fill('shrine_shade'),
        ...Array(3).fill('prism_charm'),
        ...Array(3).fill('whirl'),
        ...Array(3).fill('seek_spirit'),
        ...Array(4).fill('mourner'),
        ...Array(3).fill('offering'),
        ...Array(3).fill('time_skip'),
        ...Array(4).fill('quick_blade'),
      ];
      let s = createDuel({ seed, playerDeck: deckList, enemyDeck: deckList, playerLife: 20, enemyLife: 20, playerRelics: [], enemyRelics: [], first: 'player', freeMulligans: 1 });
      const states = [s];
      let i = 0;
      while (s.phase !== 'ended' && i++ < 500) {
        const who = whoMustAct(s)!;
        const acts = getLegalActions(s, who);
        let a = acts.find((x) => x.type === 'playShrine') ?? acts.find((x) => x.type === 'cast') ?? acts.find((x) => x.type === 'goToCombat') ?? acts[acts.length - 1];
        if (s.phase === 'mulligan') a = { type: 'keepHand', player: 'player' };
        if (a.type === 'declareAttackers') {
          a = { ...a, attackers: s.players[who].spirits.filter((x) => !x.exhausted && !x.arrivedThisTurn).map((x) => x.uid) };
        }
        s = applyAction(s, a);
        states.push(s);
      }
      return states;
    };
    const a = run(11);
    expect(a.length).toBeGreaterThan(20);
    expect(run(11)).toEqual(a);
    expect(run(12)).not.toEqual(a);
  });
});
