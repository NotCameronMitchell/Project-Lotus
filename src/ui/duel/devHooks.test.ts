/**
 * The smoke scenes' fixtures (devHooks.ts) assume what the real AI does at their key moment.
 * These tests pin those premises, so an AI change that breaks a scene fails here, with a clear
 * reason, before smoke reports a misleading pacing failure.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { chooseAiActionTraced } from '../../ai';
import { applyAction, blockReason, getOpponentDef, validateAction, whoMustAct } from '../../engine';
import type { DuelState } from '../../engine';
import { build } from '../../engine/testkit';
import { initGameDb } from '../../data';
import { fixtureSpec } from './devHooks';
import { isDecisionPoint } from './pacing';
import { autoDeclare, nextRustleBudded, plannedAttackers } from './thicket';
import { enemyStatsCrowded, spurGems } from './logic';

beforeAll(() => initGameDb());

/** The fixture as the scene loads it, after you tap End turn in your main 2. */
function endTurnIn(name: string): DuelState {
  const spec = fixtureSpec(name);
  if (!spec) throw new Error(`no fixture ${name}`);
  return applyAction(build({ seed: 7, ...spec }), { type: 'endTurn', player: 'player' });
}

describe('decision beat scene fixtures (smoke decisionBeatScene, 5.3)', () => {
  // P4 gate: WP-07's AI casts a drawing trick (Riding the Swell) at your Dusk, so the scene's
  // "holds a Windsown trick he passes on" premise broke and smoke read the different outcome
  // as a timing leak. Its trick now neither draws nor harms, which 4.2's enemy-Dusk row
  // never casts, whatever WP-09 tunes.
  it('beatWindsown: he holds the say at your Dusk (a decision point) and Old Ruo passes', () => {
    const s = endTurnIn('beatWindsown');
    expect(s.phase).toBe('dusk');
    expect(s.active).toBe('player');
    expect(whoMustAct(s)).toBe('enemy');
    expect(isDecisionPoint(s)).toBe(true);
    const style = getOpponentDef('old_ruo').aiStyle;
    const t = chooseAiActionTraced(s, 'enemy', style);
    expect(t.action).toEqual({ type: 'pass', player: 'enemy' });
    expect(t.row).toBe('enemy-dusk');
    expect(t.fault).toBe(false);
    // And it reaches his Dawn with the trick still in hand.
    const next = applyAction(s, t.action);
    expect(next.active).toBe('enemy');
    expect(next.players.enemy.hand.some((c) => c.defId === 'ec_ti_seamist_shawl')).toBe(true);
  });

  it('beatNone: the engine passes for him inside your action (no say to answer)', () => {
    const s = endTurnIn('beatNone');
    expect(s.active).toBe('enemy');
  });
});

describe('P4 fix scene fixtures', () => {
  const LIGHT = { stops: { wake: 'light', slipIn: false, tillDawn: false } } as const;

  it('rustleConfirm: his Arrow at your Rustle buds and unfurls inside his one action; the Sage waits for a re-confirm', () => {
    const s0 = build({ seed: 7, ...fixtureSpec('rustleConfirm')! });
    const planned = s0.players.player.spirits.map((x) => x.uid);
    const swan = s0.players.player.spirits.find((x) => x.defId === 'mistveil_swan')!.uid;
    const s1 = applyAction(s0, { type: 'goToCombat', player: 'player' }, LIGHT);
    // He holds the Arrow: the engine stops for him at your Rustle (the scene scripts his cast).
    expect(s1.phase).toBe('rustle');
    expect(whoMustAct(s1)).toBe('enemy');
    const arrow = s1.players.enemy.hand.find((c) => c.defId === 'cinder_arrow')!.uid;
    const s2 = applyAction(s1, { type: 'cast', player: 'enemy', uid: arrow, target: { kind: 'spirit', uid: swan } }, LIGHT);
    expect(s2.phase).toBe('declareAttackers');
    expect(s2.bud).toEqual([]);
    expect(s2.players.player.spirits.some((x) => x.uid === swan)).toBe(false);
    let flag = nextRustleBudded(false, s0, s1);
    flag = nextRustleBudded(flag, s1, s2);
    expect(flag).toBe(true);
    expect(autoDeclare(s2, planned, flag)).toBeNull();
    expect(plannedAttackers(s2, planned)).toHaveLength(1);
  });

  it('thicketEdge: three of your spirits can join on each of his Bisons', () => {
    const s = build({ seed: 7, ...fixtureSpec('thicketEdge')! });
    const bisons = s.players.enemy.spirits.filter((x) => x.defId === 'em_scorchhorn_bison');
    expect(bisons).toHaveLength(2);
    expect(s.players.enemy.spirits[0].uid).toBe(bisons[0].uid);
    expect(s.players.enemy.spirits[4].uid).toBe(bisons[1].uid);
    for (const b of s.players.player.spirits) for (const a of bisons) expect(blockReason(s, b.uid, a.uid)).toBeNull();
  });
});

describe('WP-10 scene fixtures (the cue tour and combat motion)', () => {
  const LIGHT = { stops: { wake: 'light', slipIn: false, tillDawn: false } } as const;
  const load = (name: string) => build({ seed: 7, ...fixtureSpec(name)! });
  const hand = (s: DuelState, defId: string) => s.players.player.hand.find((c) => c.defId === defId)!.uid;
  const passAll = (s: DuelState) => {
    for (let i = 0; i < 12 && (s.bud.length > 0 || s.priority) && !s.winner && whoMustAct(s) && !s.choices.length; i++) {
      if (s.bud.length === 0 && i > 0) break;
      s = applyAction(s, { type: 'pass', player: whoMustAct(s)! }, LIGHT);
    }
    return s;
  };
  const allEvents: string[] = [];
  const play = (s: DuelState, a: Parameters<typeof applyAction>[1]) => {
    let n = applyAction(s, a, LIGHT);
    allEvents.push(...n.events.map((e) => e.type));
    if (n.bud.length > 0 && !n.winner) {
      const before = n;
      n = passAll(n);
      if (n !== before) allEvents.push(...n.events.map((e) => e.type));
    }
    return n;
  };

  it('tourCast: a shrine, then energy, a debuff on his Sage, and a heal after the Blessing\'s damage', () => {
    allEvents.length = 0;
    let s = load('tourCast');
    s = play(s, { type: 'playShrine', player: 'player', uid: hand(s, 'shrine_bloom') });
    s = play(s, { type: 'cast', player: 'player', uid: hand(s, 'bl_morning_nectar') });
    const sage = s.players.enemy.spirits[0].uid;
    s = play(s, { type: 'cast', player: 'player', uid: hand(s, 'ec_sh_blackpetal_kiss'), target: { kind: 'spirit', uid: sage } });
    s = play(s, { type: 'cast', player: 'player', uid: hand(s, 'ec_mu_kilnstrike_blessing'), target: { kind: 'player', player: 'enemy' } });
    for (const t of ['shrinePlayed', 'energyAdded', 'buff', 'damage', 'heal']) expect(allEvents, t).toContain(t);
    expect(s.players.player.life).toBe(17);
    expect(s.players.player.hand).toEqual([]);
  });

  it('tourDrop: his Receding Wave takes the Kiss\'s only target and the Kiss drops', () => {
    allEvents.length = 0;
    let s = load('tourDrop');
    const swan = s.players.enemy.spirits[0].uid;
    s = applyAction(s, { type: 'cast', player: 'player', uid: hand(s, 'ec_sh_blackpetal_kiss'), target: { kind: 'spirit', uid: swan } }, LIGHT);
    expect(whoMustAct(s)).toBe('enemy');
    const wave = s.players.enemy.hand.find((c) => c.defId === 'receding_wave')!.uid;
    s = play(s, { type: 'cast', player: 'enemy', uid: wave, target: { kind: 'spirit', uid: swan } });
    s = passAll(s);
    allEvents.push(...s.events.map((e) => e.type));
    expect(allEvents).toContain('dropped');
  });

  it('tourTurns: Second Moonrise gives an extra turn and The Great Returning wheels', () => {
    allEvents.length = 0;
    let s = load('tourTurns');
    s = play(s, { type: 'cast', player: 'player', uid: hand(s, 'pr_second_moonrise') });
    s = play(s, { type: 'cast', player: 'player', uid: hand(s, 'pr_the_great_returning') });
    expect(allEvents).toContain('extraTurn');
    expect(allEvents).toContain('wheel');
  });

  it('tourWilt: his turn ends with nothing to do, and your Dawn draw from an empty deck wilts you', () => {
    let s = load('tourWilt');
    expect(s.players.player.deck).toEqual([]);
    s = applyAction(s, { type: 'endTurn', player: 'enemy' }, LIGHT);
    for (let i = 0; i < 6 && s.active === 'enemy'; i++) s = applyAction(s, { type: 'pass', player: whoMustAct(s)! }, LIGHT);
    expect(s.events.some((e) => e.type === 'wilt' && e.player === 'player')).toBe(true);
  });

  it('tourWin and tourLose: one Cinder Arrow ends the duel', () => {
    let w = load('tourWin');
    w = play(w, { type: 'cast', player: 'player', uid: hand(w, 'cinder_arrow'), target: { kind: 'player', player: 'enemy' } });
    expect(w.winner).toBe('player');
    expect(w.players.enemy.life).toBeLessThan(0);
    let l = load('tourLose');
    const arrow = l.players.enemy.hand.find((c) => c.defId === 'cinder_arrow')!.uid;
    l = play(l, { type: 'cast', player: 'enemy', uid: arrow, target: { kind: 'player', player: 'player' } });
    expect(l.winner).toBe('enemy');
  });

  it('combatMotion: both attack an empty board for 11 in one step', () => {
    let s = load('combatMotion');
    s = applyAction(s, { type: 'goToCombat', player: 'player' }, LIGHT);
    for (let i = 0; i < 4 && s.phase !== 'declareAttackers'; i++) s = applyAction(s, { type: 'pass', player: whoMustAct(s)! }, LIGHT);
    s = applyAction(s, { type: 'declareAttackers', player: 'player', attackers: s.players.player.spirits.map((x) => x.uid) }, LIGHT);
    for (let i = 0; i < 6 && s.phase !== 'main2'; i++) s = applyAction(s, { type: 'pass', player: whoMustAct(s)! }, LIGHT);
    expect(s.players.enemy.life).toBe(9);
  });
});

describe('P6 gate scene fixtures', () => {
  const LIGHT = { stops: { wake: 'light', slipIn: false, tillDawn: false } } as const;

  // The P6 gate: DuelBoard hid every Spur gem while you chose attackers or blocks, though R-P2
  // lets you Spur there and 5.7 shows a gem whenever its Spur is usable now. The AI-guided smoke
  // bot then picked a Spur in a block step and found no gem. The smoke scene `blockSpur` taps it.
  it('blockSpur: in your block step the Bees can Spur your Swan, and the block step comes back', () => {
    let s = build({ seed: 7, ...fixtureSpec('blockSpur')! });
    expect(s.active).toBe('enemy');
    s = applyAction(s, { type: 'goToCombat', player: 'enemy' }, LIGHT);
    for (let i = 0; i < 4 && s.phase !== 'declareAttackers'; i++) s = applyAction(s, { type: 'pass', player: whoMustAct(s)! }, LIGHT);
    s = applyAction(s, { type: 'declareAttackers', player: 'enemy', attackers: s.players.enemy.spirits.map((x) => x.uid) }, LIGHT);
    expect(s.phase).toBe('declareBlockers');
    expect(whoMustAct(s)).toBe('player');
    expect(s.priority).toBeNull();
    const bees = s.players.player.spirits.find((x) => x.defId === 'bd_where_the_bees_winter')!.uid;
    const swan = s.players.player.spirits.find((x) => x.defId === 'mistveil_swan')!.uid;
    const gem = spurGems(s).get(bees);
    expect(gem?.state).toBe('ready');
    const option = gem!.options[0];
    expect(option.targets).toContainEqual({ kind: 'spirit', uid: swan });
    s = applyAction(s, { type: 'spur', player: 'player', uid: bees, index: option.index, target: { kind: 'spirit', uid: swan } }, LIGHT);
    for (let i = 0; i < 6 && s.bud.length > 0; i++) s = applyAction(s, { type: 'pass', player: whoMustAct(s)! }, LIGHT);
    expect(s.phase).toBe('declareBlockers');
    expect(whoMustAct(s)).toBe('player');
    const buffed = s.players.player.spirits.find((x) => x.uid === swan)!;
    expect([buffed.tempPower, buffed.tempToughness]).toEqual([1, 1]);
    expect(blockReason(s, swan, s.combat!.attackers[0])).toBeNull();
  });

  // fix-p6: on a compact tile a tap on its middle went to its Spur gem (the 360 smoke's tap-bot
  // chose 0 of 5 attackers). The smoke scene `compactGems` taps every tile in the declaration.
  it('compactGems: after Rustle you declare, all ten can attack and every Bees shows a ready gem', () => {
    let s = build({ seed: 7, ...fixtureSpec('compactGems')! });
    expect(s.active).toBe('player');
    expect(s.players.player.spirits).toHaveLength(10);
    const bees = s.players.player.spirits.filter((x) => x.defId === 'bd_where_the_bees_winter').map((x) => x.uid);
    expect(bees).toHaveLength(5);
    s = applyAction(s, { type: 'goToCombat', player: 'player' }, LIGHT);
    for (let i = 0; i < 4 && s.phase !== 'declareAttackers'; i++) s = applyAction(s, { type: 'pass', player: whoMustAct(s)! }, LIGHT);
    expect(s.phase).toBe('declareAttackers');
    expect(whoMustAct(s)).toBe('player');
    const all = s.players.player.spirits.map((x) => x.uid);
    expect(plannedAttackers(s, all)).toEqual(all);
    const gems = spurGems(s);
    for (const uid of bees) expect(gems.get(uid)?.state).toBe('ready');
  });
});

describe('big decks scene fixture (smoke bigDecksScene, WP-21)', () => {
  /** His scripted Cinder Arrow at your Swan, as the Till dawn and big decks scenes cast it. */
  const afterArrow = (name: string): DuelState => {
    const s = build({ seed: 7, ...fixtureSpec(name)! });
    const arrow = s.players.enemy.hand.find((c) => c.defId === 'cinder_arrow')!;
    const swan = s.players.player.spirits[0]!;
    const action = { type: 'cast', player: 'enemy', uid: arrow.uid, target: { kind: 'spirit', uid: swan.uid } } as const;
    expect(validateAction(s, action)).toBeNull();
    return applyAction(s, action);
  };

  it('after his arrow the opponent chip needs six digits (10 / 33 / 25) and the pill goes compact', () => {
    const s = afterArrow('bigDecks');
    const e = s.players.enemy;
    expect(s.active).toBe('enemy');
    expect([e.hand.length, e.deck.length, e.graveyard.length]).toEqual([10, 33, 25]);
    expect(e.pool).toEqual([]);
    expect(enemyStatsCrowded(e)).toBe(true);
  });

  it('the Till dawn scene keeps the labelled pill (four digits), so smoke sees both looks', () => {
    const e = afterArrow('tillDawn').players.enemy;
    expect(e.hand.length + e.deck.length + e.graveyard.length).toBeLessThan(40);
    expect(enemyStatsCrowded(e)).toBe(false);
  });
});
