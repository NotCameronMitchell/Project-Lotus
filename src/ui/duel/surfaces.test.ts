/**
 * The duel surfaces of WP-06 (plan 5.2, 5.4, 5.5, 5.7, 5.8; FC-06, FC-09, FC-11, FC-13,
 * FC-18): the hand glow and Spur gems follow `hasSay`, the stop controls, the phase bar,
 * End turn arming, auto-end, the step key and the "While you slept" recap.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { applyAction, hasSay, whoMustAct } from '../../engine';
import type { DuelState, StopPolicy } from '../../engine';
import { build, uidIn, useTestDb } from '../../engine/testkit';
import { NO_STOPS, stopPolicy, stopsAfter } from '../store';
import { whileYouSlept } from './copy';
import {
  EMPTY_SLEPT,
  addToSlept,
  autoEndOffered,
  barModel,
  dayDot,
  endTurnNeedsArming,
  handLook,
  isWake,
  passLabel,
  recapStep,
  RECAP_MS,
  spurGems,
  stepCancelsDrag,
  stepKey,
} from './logic';

beforeAll(useTestDb);

const lots = ['shrine_ember', 'shrine_ember', 'shrine_bloom', 'shrine_tide', 'shrine_stone', 'shrine_shade'];
const deck = Array.from({ length: 10 }, () => 'pebble');
const LIGHT: StopPolicy = { wake: 'light', slipIn: false, tillDawn: false };

/** The enemy's main phase with a castable Zap; the human holds a Zap and a Pinger on the board. */
function enemyTurn(): DuelState {
  return build({
    active: 'enemy',
    player: { hand: ['zap', 'moss_bear'], shrines: lots, deck, spirits: ['pinger'] },
    enemy: { hand: ['zap'], shrines: lots, deck, spirits: ['moss_bear'] },
  });
}

/** With an open choice of the human's (priority keeps its value, R-P10). */
function withChoice(s: DuelState): DuelState {
  return { ...s, priority: 'player', choices: [{ kind: 'order', player: 'player', ids: ['b1', 'b2'] }] };
}

describe('the hand glow and the Spur gems follow hasSay (5.5, 5.7)', () => {
  it('in your quiet main phase castable cards glow and ready Spurs show their gem', () => {
    const s = build({ player: { hand: ['zap', 'moss_bear', 'pebble'], shrines: lots, deck, spirits: ['pinger'] }, enemy: { spirits: ['moss_bear'], deck } });
    for (const id of ['zap', 'moss_bear', 'pebble']) expect(handLook(s, uidIn(s, 'player', 'hand', id)).glow, id).toBe(true);
    expect(handLook(s, uidIn(s, 'player', 'hand', 'zap')).windsown).toBe(true);
    expect(handLook(s, uidIn(s, 'player', 'hand', 'moss_bear')).windsown).toBe(false);
    expect(spurGems(s).get(uidIn(s, 'player', 'spirits', 'pinger'))?.state).toBe('ready');
  });

  it('nothing lights while a choice is open, even with priority still yours', () => {
    const s = withChoice(build({ player: { hand: ['zap', 'moss_bear'], shrines: lots, deck, spirits: ['pinger'] }, enemy: { spirits: ['moss_bear'], deck } }));
    expect(hasSay(s, 'player')).toBe(false);
    for (const c of s.players.player.hand) expect(handLook(s, c.uid).glow).toBe(false);
    expect([...spurGems(s).values()].filter((g) => g.state === 'ready')).toEqual([]);
  });

  it("on the enemy's turn, asleep: no glow; Windsown cards say ✋ (not your say), the rest ☀", () => {
    const s = enemyTurn();
    expect(whoMustAct(s)).toBe('enemy');
    expect(handLook(s, uidIn(s, 'player', 'hand', 'zap'))).toEqual({ windsown: true, glow: false, reason: 'say' });
    expect(handLook(s, uidIn(s, 'player', 'hand', 'moss_bear'))).toEqual({ windsown: false, glow: false, reason: 'main' });
    expect(spurGems(s).size).toBe(0);
  });

  it('woken with the say on their turn: Windsown cards and Spurs light, Handsown ones dim with ☀', () => {
    const s0 = enemyTurn();
    const cast = applyAction(s0, { type: 'cast', player: 'enemy', uid: uidIn(s0, 'enemy', 'hand', 'zap'), target: { kind: 'player', player: 'player' } }, { stops: LIGHT });
    expect(hasSay(cast, 'player')).toBe(true);
    expect(handLook(cast, uidIn(cast, 'player', 'hand', 'zap')).glow).toBe(true);
    expect(handLook(cast, uidIn(cast, 'player', 'hand', 'moss_bear')).reason).toBe('main');
    expect(spurGems(cast).get(uidIn(cast, 'player', 'spirits', 'pinger'))?.state).toBe('ready');
    // The same moment with a choice open: nothing lights.
    const open = withChoice(cast);
    expect(handLook(open, uidIn(open, 'player', 'hand', 'zap')).glow).toBe(false);
    expect([...spurGems(open).values()].some((g) => g.state === 'ready')).toBe(false);
  });

  it('reason glyphs: 💧 for energy, 🎯 for no target; a sick Spur shows a grey gem, an exhausted one none', () => {
    const broke = build({ player: { hand: ['zap'], deck }, enemy: { deck } });
    expect(handLook(broke, uidIn(broke, 'player', 'hand', 'zap')).reason).toBe('energy');
    const noTarget = build({ player: { hand: ['snip'], shrines: lots, deck }, enemy: { deck } });
    expect(handLook(noTarget, uidIn(noTarget, 'player', 'hand', 'snip')).reason).toBe('target');
    const sick = build({ player: { shrines: lots, deck, spirits: [{ defId: 'pinger', arrivedThisTurn: true }] }, enemy: { spirits: ['moss_bear'], deck } });
    expect(spurGems(sick).get(uidIn(sick, 'player', 'spirits', 'pinger'))?.state).toBe('sick');
    const tired = build({ player: { shrines: lots, deck, spirits: [{ defId: 'pinger', exhausted: true }] }, enemy: { spirits: ['moss_bear'], deck } });
    expect(spurGems(tired).size).toBe(0);
  });
});

describe('stop controls (5.8)', () => {
  it('the stops passed with every action come from the wake setting plus Slip in and Till dawn', () => {
    const settings = { wake: 'wide' };
    expect(stopPolicy({ meta: { settings } as never, stops: { slipIn: true, tillDawn: false } } as never)).toEqual({ wake: 'wide', slipIn: true, tillDawn: false });
  });

  it('Till dawn: the enemy cast that would wake you passes you by, with no wake (so no sound, haptic or banner)', () => {
    const s0 = enemyTurn();
    const action = { type: 'cast', player: 'enemy', uid: uidIn(s0, 'enemy', 'hand', 'zap'), target: { kind: 'player', player: 'player' } } as const;
    const awake = applyAction(s0, action, { stops: LIGHT });
    expect(isWake(s0, awake)).toBe(true);
    const asleep = applyAction(s0, action, { stops: { ...LIGHT, tillDawn: true } });
    expect(isWake(s0, asleep)).toBe(false);
    expect(asleep.bud.length).toBe(0);
    // Till dawn lasts until your turn begins; Slip in until you are woken.
    expect(stopsAfter({ slipIn: false, tillDawn: true }, s0, asleep)).toEqual({ slipIn: false, tillDawn: true });
    expect(stopsAfter({ slipIn: true, tillDawn: false }, s0, awake)).toEqual(NO_STOPS);
    const endTurn = applyAction(asleep, { type: 'endTurn', player: 'enemy' }, { stops: { ...LIGHT, tillDawn: true } });
    expect(endTurn.active).toBe('player');
    expect(stopsAfter({ slipIn: true, tillDawn: true }, asleep, endTurn)).toEqual(NO_STOPS);
  });

  it('Slip in stops you at the next say where you hold an option', () => {
    // No enemy spirit for your Zap to hit: Light sleep sleeps through their Rustle.
    const s0 = build({ active: 'enemy', player: { hand: ['zap'], shrines: lots, deck }, enemy: { hand: ['pebble'], shrines: lots, deck } });
    // The enemy goes to combat: Rustle opens. Asleep (Light sleep, no enemy spirit to hit) you pass it by…
    const asleep = applyAction(s0, { type: 'goToCombat', player: 'enemy' }, { stops: LIGHT });
    expect(hasSay(asleep, 'player')).toBe(false);
    // …with Slip in you get the say there.
    const slipped = applyAction(s0, { type: 'goToCombat', player: 'enemy' }, { stops: { ...LIGHT, slipIn: true } });
    expect(hasSay(slipped, 'player') && slipped.priority === 'player').toBe(true);
    expect(isWake(s0, slipped)).toBe(true);
  });
});

describe('the phase bar (5.2) and the day track (FC-13)', () => {
  it('your main with attackers: Attack and End turn; the day track lights main', () => {
    const s = build({ player: { hand: ['moss_bear'], shrines: lots, deck, spirits: ['moss_bear'] }, enemy: { deck } });
    const m = barModel({ state: s, enemyName: 'Old Ruo', slipIn: false });
    expect([m.title, m.primary.label, m.secondary?.label, m.dayDot]).toEqual(['Your turn', 'Attack', 'End turn', 1]);
    expect(m.hint).toBe('1 card playable');
  });

  it('woken on their turn by a cast: the budding title and Unfurl', () => {
    const s0 = enemyTurn();
    const cast = applyAction(s0, { type: 'cast', player: 'enemy', uid: uidIn(s0, 'enemy', 'hand', 'zap'), target: { kind: 'player', player: 'player' } }, { stops: LIGHT });
    const m = barModel({ state: cast, enemyName: 'Old Ruo', slipIn: false });
    expect([m.title, m.hint, m.primary.label]).toEqual(['Budding · Zap → you', 'Slip in, or Unfurl to let it happen', 'Unfurl']);
  });

  it('the enemy slips in on top of your item: "Old Ruo slips in!" and its aim line', () => {
    const s0 = build({ player: { hand: ['zap', 'zap'], shrines: lots, deck }, enemy: { hand: ['snip'], shrines: lots, deck } });
    const cast = applyAction(s0, { type: 'cast', player: 'player', uid: uidIn(s0, 'player', 'hand', 'zap'), target: { kind: 'player', player: 'enemy' } }, { stops: LIGHT });
    const nip = applyAction(cast, { type: 'cast', player: 'enemy', uid: uidIn(cast, 'enemy', 'hand', 'snip'), target: { kind: 'bud', id: cast.bud[0].id } }, { stops: LIGHT });
    const m = barModel({ state: nip, enemyName: 'Old Ruo', slipIn: false });
    expect([m.title, m.hint, m.primary.label]).toEqual(['Old Ruo slips in!', 'Snip → your Zap', 'Unfurl']);
  });

  it('pass labels name what happens next: To arms, To blows, To dawn, Unfurl', () => {
    const s = build({ player: { deck }, enemy: { deck } });
    expect(passLabel({ ...s, phase: 'rustle' })).toBe('To arms');
    expect(passLabel({ ...s, phase: 'brink' })).toBe('To blows');
    expect(passLabel({ ...s, phase: 'dusk' })).toBe('To dawn');
    expect(dayDot({ ...s, phase: 'dusk' })).toBe(5);
    expect(dayDot({ ...s, phase: 'brink' })).toBe(3);
  });

  it('their turn: Slip in when you hold an option, pressed once set; else a disabled Enemy turn… with fast-forward', () => {
    const s = enemyTurn();
    expect(barModel({ state: s, enemyName: 'Old Ruo', slipIn: false }).primary).toMatchObject({ action: 'slipIn', label: 'Slip in' });
    const set = barModel({ state: s, enemyName: 'Old Ruo', slipIn: true });
    expect(set.primary).toMatchObject({ action: 'slipIn', pressed: true });
    expect(set.hint).toBe("You'll get the next chance to act.");
    const empty: DuelState = { ...s, players: { ...s.players, player: { ...s.players.player, hand: [], spirits: [] } } };
    expect(barModel({ state: empty, enemyName: 'Old Ruo', slipIn: false }).primary).toMatchObject({ label: 'Enemy turn…', disabled: true, fastForward: true });
  });

  it('their turn, Slip in offered: the hint is the Slip in reminder (K25, WP14-PHONE-02)', () => {
    const s = enemyTurn();
    expect(barModel({ state: s, enemyName: 'Old Ruo', slipIn: false }).hint).toBe('Tap Slip in to pause at your next chance');
    const empty: DuelState = { ...s, players: { ...s.players, player: { ...s.players.player, hand: [], spirits: [] } } };
    expect(barModel({ state: empty, enemyName: 'Old Ruo', slipIn: false }).hint).toBe('Casting…');
  });

  it('under Till dawn Slip in is not offered, since the engine never wakes you (WP14-PHONE-01)', () => {
    const s0 = enemyTurn();
    // The engine: Slip in alone wakes you at their Rustle; with Till dawn on it does not (R-P8).
    const slipOnly = applyAction(s0, { type: 'goToCombat', player: 'enemy' }, { stops: { ...LIGHT, slipIn: true } });
    expect(hasSay(slipOnly, 'player') && slipOnly.priority === 'player').toBe(true);
    const both = applyAction(s0, { type: 'goToCombat', player: 'enemy' }, { stops: { ...LIGHT, slipIn: true, tillDawn: true } });
    expect(both.priority === 'player').toBe(false);
    // So the bar under Till dawn: a disabled Enemy turn… with fast-forward and the Till dawn hint,
    // whether or not you hold an option and even if Slip in was pressed before.
    for (const slipIn of [false, true]) {
      const m = barModel({ state: s0, enemyName: 'Old Ruo', slipIn, tillDawn: true });
      expect(m.primary).toMatchObject({ action: 'wait', label: 'Enemy turn…', disabled: true, fastForward: true });
      expect(m.primary.pressed).toBeFalsy();
      expect(m.hint).toBe('Till dawn: no pauses until your Dawn');
    }
  });
});

describe('End turn (FC-09), auto-end (FC-11) and the step key (5.5)', () => {
  it('End turn arms first while cards are castable or the shrine drop is unused', () => {
    const plays = build({ player: { hand: ['moss_bear'], shrines: lots, deck }, enemy: { deck } });
    expect(endTurnNeedsArming(plays)).toBe(true);
    const shrine = build({ player: { hand: ['shrine_bloom'], deck }, enemy: { deck } });
    expect(endTurnNeedsArming(shrine)).toBe(true);
    const done = build({ player: { hand: ['moss_bear'], deck }, enemy: { deck } });
    expect(endTurnNeedsArming(done)).toBe(false);
  });

  it('Windsown cards neither arm End turn nor hold back the auto-end ring (P3-PROD-03)', () => {
    // Only a Windsown Zap castable: the ring is offered, and one tap on End turn ends the turn.
    const windsown = build({ player: { hand: ['zap'], shrines: lots, deck }, enemy: { deck } });
    expect([autoEndOffered(windsown), endTurnNeedsArming(windsown)]).toEqual([true, false]);
    // A Handsown card beside it still arms End turn (and holds back the ring).
    const both = build({ player: { hand: ['zap', 'moss_bear'], shrines: lots, deck }, enemy: { deck } });
    expect([autoEndOffered(both), endTurnNeedsArming(both)]).toEqual([false, true]);
    // The two rules never disagree: whenever the ring is offered, End turn doesn't arm.
    const states = [
      windsown,
      both,
      build({ player: { hand: ['moss_bear'], deck }, enemy: { deck } }),
      build({ player: { hand: ['shrine_bloom', 'zap'], shrines: lots, deck }, enemy: { deck } }),
      build({ phase: 'main2', player: { hand: ['zap', 'ambusher'], shrines: lots, deck, spirits: ['moss_bear'] }, enemy: { deck } }),
    ];
    for (const st of states) if (autoEndOffered(st)) expect(endTurnNeedsArming(st)).toBe(false);
  });

  it('auto-end is offered with nothing to do, not while you hold an affordable Handsown play; Windsown cards may wait', () => {
    expect(autoEndOffered(build({ player: { hand: ['moss_bear'], deck }, enemy: { deck } }))).toBe(true);
    expect(autoEndOffered(build({ player: { hand: ['moss_bear'], shrines: lots, deck }, enemy: { deck } }))).toBe(false);
    expect(autoEndOffered(build({ player: { hand: ['zap'], shrines: lots, deck }, enemy: { deck } }))).toBe(true);
    expect(autoEndOffered(build({ player: { deck, spirits: ['moss_bear'] }, enemy: { deck } }))).toBe(false);
    expect(autoEndOffered(enemyTurn())).toBe(false);
  });

  it("a step change cancels a drag only when the player isn't acting, or a choice of theirs opens", () => {
    const s = build({ player: { hand: ['zap'], shrines: lots, deck }, enemy: { deck } });
    expect(stepKey(s)).toMatch(/^\d+:player:main1:0:null::$/);
    expect(stepCancelsDrag(s)).toBe(false);
    expect(stepCancelsDrag(enemyTurn())).toBe(true);
    expect(stepCancelsDrag(withChoice(s))).toBe(true);
  });
});

describe('While you slept (FC-18)', () => {
  it('collects the enemy turn you slept through; nothing once you were woken', () => {
    const s0 = enemyTurn();
    const s1 = applyAction(s0, { type: 'cast', player: 'enemy', uid: uidIn(s0, 'enemy', 'hand', 'zap'), target: { kind: 'player', player: 'player' } }, { stops: { ...LIGHT, tillDawn: true } });
    const log = addToSlept(EMPTY_SLEPT, s0, s1);
    expect(log).toMatchObject({ casts: ['Zap'], woken: false, lifeLost: 2 });
    expect(whileYouSlept('Old Ruo', log)).toBe('While you slept: Old Ruo cast Zap, you lost 2.');
    const woke = applyAction(s0, { type: 'cast', player: 'enemy', uid: uidIn(s0, 'enemy', 'hand', 'zap'), target: { kind: 'player', player: 'player' } }, { stops: LIGHT });
    expect(addToSlept(EMPTY_SLEPT, s0, woke).woken).toBe(true);
  });

  it('the recap shows at your Dawn, stays through your actions, and goes when his turn begins or the duel ends (P3-PROD-01)', () => {
    const s0 = enemyTurn();
    const s1 = applyAction(s0, { type: 'cast', player: 'enemy', uid: uidIn(s0, 'enemy', 'hand', 'zap'), target: { kind: 'player', player: 'player' } }, { stops: { ...LIGHT, tillDawn: true } });
    expect(recapStep(s1)).toBe('keep');
    const dawn = applyAction(s1, { type: 'endTurn', player: 'enemy' }, { stops: { ...LIGHT, tillDawn: true } });
    expect([dawn.active, recapStep(dawn)]).toEqual(['player', 'show']);
    // Your own actions keep it (it hides on its own timer, RECAP_MS).
    const act = applyAction(dawn, { type: 'goToCombat', player: 'player' }, { stops: LIGHT });
    expect(recapStep(act)).toBe('keep');
    expect(RECAP_MS).toBe(5000);
    // His turn begins: it goes.
    const theirs = applyAction(dawn, { type: 'endTurn', player: 'player' }, { stops: LIGHT });
    expect([theirs.active, recapStep(theirs)]).toEqual(['enemy', 'hide']);
    expect(recapStep({ ...dawn, winner: 'enemy' })).toBe('hide');
  });
});
