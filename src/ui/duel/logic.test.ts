import { beforeAll, describe, expect, it } from 'vitest';
import { applyAction, assumedAnswer, getCardDef as getDef, getCastableCards as engineCastable, getPlayableShrines as engineShrines, validateAction, whoMustAct } from '../../engine';
import type { Action, BudItem, DuelState, GameEvent } from '../../engine';
import { build, uidIn, useTestDb } from '../../engine/testkit';
import type { BuildSpec } from '../../engine/testkit';
import {
  EMPTY_BLOCK_PLAN,
  attackBlockedReason,
  checkPlay,
  decideDrop,
  dragTargets,
  energyShortfall,
  enemyNameRowCrowded,
  enemyStatsCrowded,
  getCastableCards,
  getPlayableShrines,
  groupShrines,
  incomingDamage,
  mulliganDrawCount,
  possibleBlockers,
  readyAttackers,
  sanitizeBlocks,
  shortfallText,
  tapForBlock,
  targetPolarity,
} from './logic';
import { buildFx } from './fx';
import type { FxBatch } from './fx';
import { driverTiming, enemyMoment, isDecisionPoint, recordSays, stepPauseMs } from './pacing';
import type { Beat, SayMark } from './pacing';

beforeAll(useTestDb);

const deck = ['pebble', 'pebble', 'pebble'];

function setup(spec: BuildSpec): DuelState {
  return build({ ...spec, player: { deck, ...spec.player }, enemy: { deck, ...spec.enemy } });
}

/** Enemy attacks with the given spirits (by defId) from its main phase. */
function enemyAttacks(spec: BuildSpec, attackers: string[]): DuelState {
  let s = setup({ ...spec, active: 'enemy' });
  s = applyAction(s, { type: 'goToCombat', player: 'enemy' });
  const uids = attackers.map((id, i) => uidIn(s, 'enemy', 'spirits', id, attackers.slice(0, i).filter((x) => x === id).length));
  return applyAction(s, { type: 'declareAttackers', player: 'enemy', attackers: uids });
}

describe('groupShrines', () => {
  it('groups by element: basics in wheel order, duals last, ready/total counted', () => {
    const s = setup({
      player: {
        shrines: [
          'dual_bloom_tide',
          'shrine_ember',
          { defId: 'shrine_bloom', exhausted: true },
          'shrine_bloom',
          { defId: 'shrine_ember', exhausted: true },
        ],
      },
    });
    const groups = groupShrines(s.players.player.shrines);
    expect(groups.map((g) => [g.key, g.ready, g.total])).toEqual([
      ['bloom', 1, 2],
      ['ember', 1, 2],
      ['bloom+tide', 1, 1],
    ]);
  });
});

describe('mulliganDrawCount', () => {
  it('redraws 7 while free mulligans last, then one fewer each time', () => {
    const s = setup({ phase: 'mulligan' });
    expect(s.players.player.freeMulligans).toBe(1);
    expect(mulliganDrawCount(s)).toBe(7);
    s.players.player.mulligans = 1;
    expect(mulliganDrawCount(s)).toBe(6);
    s.players.player.mulligans = 2;
    expect(mulliganDrawCount(s)).toBe(5);
  });
});

describe('castable queries (PF-01)', () => {
  it('match the engine and are worked out once per duel state', () => {
    const s = setup({ player: { hand: ['ember_imp', 'moss_bear', 'shrine_bloom'], shrines: ['shrine_ember', 'shrine_ember'] } });
    expect([...getCastableCards(s, 'player')]).toEqual(engineCastable(s, 'player'));
    expect([...getPlayableShrines(s, 'player')]).toEqual(engineShrines(s, 'player'));
    expect(getCastableCards(s, 'player')).toBe(getCastableCards(s, 'player'));
    expect(getPlayableShrines(s, 'player')).toBe(getPlayableShrines(s, 'player'));
    expect(getCastableCards(s, 'enemy')).not.toBe(getCastableCards(s, 'player'));
    // A new state (after any action) asks the engine again.
    const bloom = uidIn(s, 'player', 'hand', 'shrine_bloom');
    const next = applyAction(s, { type: 'playShrine', player: 'player', uid: bloom });
    expect(getPlayableShrines(next, 'player')).toEqual([]);
    expect(getCastableCards(next, 'player')).not.toBe(getCastableCards(s, 'player'));
    expect([...getCastableCards(next, 'player')]).toEqual(engineCastable(next, 'player'));
  });
});

describe('checkPlay', () => {
  it('explains why a card cannot be played', () => {
    const s = setup({ player: { hand: ['moss_bear', 'shrine_bloom'], shrines: ['shrine_bloom'], shrinePlayedThisTurn: true } });
    const bear = uidIn(s, 'player', 'hand', 'moss_bear');
    const shrine = uidIn(s, 'player', 'hand', 'shrine_bloom');
    expect(checkPlay(s, bear)).toMatchObject({ ok: false, reason: 'Needs 3 energy, you have 1 ready.' });
    expect(checkPlay(s, shrine)).toMatchObject({ kind: 'shrine', ok: false, reason: 'You already played a shrine this turn.' });
  });

  it('names the missing element when the total is enough', () => {
    const s = setup({ player: { hand: ['moss_bear'], shrines: ['shrine_ember', 'shrine_ember', 'shrine_ember'] } });
    const r = checkPlay(s, uidIn(s, 'player', 'hand', 'moss_bear'));
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/^Needs more \w+ energy\.$/);
  });

  it('blocks play outside the main phase and on the enemy turn', () => {
    const mull = setup({ phase: 'mulligan', player: { hand: ['shrine_bloom'] } });
    expect(checkPlay(mull, uidIn(mull, 'player', 'hand', 'shrine_bloom')).reason).toBe('Keep your hand first.');
    const theirs = setup({ active: 'enemy', player: { hand: ['shrine_bloom'] } });
    // 5.9: a shrine waits for your own main phase.
    expect(checkPlay(theirs, uidIn(theirs, 'player', 'hand', 'shrine_bloom')).reason).toBe('This waits for your main phase, with nothing budding.');
  });

  it('lists targets for targeted cards', () => {
    const s = setup({
      player: { hand: ['ember_imp'], shrines: ['shrine_ember', 'shrine_ember'] },
      enemy: { spirits: ['moss_bear'] },
    });
    const r = checkPlay(s, uidIn(s, 'player', 'hand', 'ember_imp'));
    expect(r.ok).toBe(true);
    expect(r.needsChoice).toBe(true);
    expect(r.targets).toHaveLength(2); // the enemy and its spirit
    expect(r.autoTarget).toBeUndefined();
  });

  it("never auto-targets a card that can hit the player's own side", () => {
    // Ebb (bounce, any spirit) with only the player's own spirit in play: the player must choose.
    const s = setup({ player: { hand: ['ebb', 'surge', 'peck'], spirits: ['cinder_pup'], shrines: ['shrine_tide', 'shrine_bloom', 'shrine_ember'] } });
    const ebb = checkPlay(s, uidIn(s, 'player', 'hand', 'ebb'));
    expect(ebb.targets).toHaveLength(1);
    expect(ebb.needsChoice).toBe(true);
    expect(ebb.autoTarget).toBeUndefined();
    // A friendly-only buff with one target is picked automatically.
    const surge = checkPlay(s, uidIn(s, 'player', 'hand', 'surge'));
    expect(surge.autoTarget).toEqual({ kind: 'spirit', uid: uidIn(s, 'player', 'spirits', 'cinder_pup') });
    // An enemy-only rite with one target too.
    const t = setup({ player: { hand: ['peck'], shrines: ['shrine_ember'] }, enemy: { spirits: ['cinder_pup'] } });
    expect(checkPlay(t, uidIn(t, 'player', 'hand', 'peck')).autoTarget).toEqual({ kind: 'spirit', uid: uidIn(t, 'enemy', 'spirits', 'cinder_pup') });
  });
});

describe('attacking helpers', () => {
  it('lists ready attackers and explains the rest', () => {
    const s = setup({
      player: {
        spirits: ['moss_bear', { defId: 'cinder_pup', arrivedThisTurn: true }, { defId: 'big_oak', exhausted: true }, 'stone_wall'],
      },
    });
    const bear = uidIn(s, 'player', 'spirits', 'moss_bear');
    expect(readyAttackers(s)).toEqual([bear]);
    expect(attackBlockedReason(s, uidIn(s, 'player', 'spirits', 'cinder_pup'))).toMatch(/just arrived/);
    expect(attackBlockedReason(s, uidIn(s, 'player', 'spirits', 'big_oak'))).toMatch(/exhausted/);
    expect(attackBlockedReason(s, uidIn(s, 'player', 'spirits', 'stone_wall'))).toMatch(/Rooted/);
  });
});

describe('blocking helpers', () => {
  const spec: BuildSpec = {
    player: { spirits: ['moss_bear', 'tall_willow', { defId: 'cinder_pup', exhausted: true }] },
    enemy: { spirits: ['big_oak', 'mist_heron', 'thorn_boar'] },
  };

  it('pairs in either tap order, joins Thickets, unassigns on re-tap, and respects canBlock', () => {
    const s = enemyAttacks(spec, ['big_oak', 'mist_heron', 'thorn_boar']);
    expect(s.phase).toBe('declareBlockers');
    expect(whoMustAct(s)).toBe('player');
    const bear = uidIn(s, 'player', 'spirits', 'moss_bear');
    const willow = uidIn(s, 'player', 'spirits', 'tall_willow');
    const pup = uidIn(s, 'player', 'spirits', 'cinder_pup');
    const oak = uidIn(s, 'enemy', 'spirits', 'big_oak');
    const heron = uidIn(s, 'enemy', 'spirits', 'mist_heron');
    expect(possibleBlockers(s).sort()).toEqual([bear, willow].sort());

    // blocker first
    let r = tapForBlock(s, EMPTY_BLOCK_PLAN, bear, true);
    expect(r.plan.pendingBlocker).toBe(bear);
    r = tapForBlock(s, r.plan, oak, false);
    expect(r.plan.blocks).toEqual({ [bear]: oak });

    // attacker first; Drift can only be blocked by Canopy/Drift
    let p = tapForBlock(s, r.plan, heron, false).plan;
    expect(p.pendingAttacker).toBe(heron);
    const fail = tapForBlock(s, p, bear, true);
    expect(fail.error).toMatch(/Drift/);
    expect(fail.plan.blocks).toEqual({ [bear]: oak });
    p = tapForBlock(s, p, willow, true).plan;
    expect(p.blocks).toEqual({ [bear]: oak, [willow]: heron });

    // attacker then an already-assigned blocker moves that blocker; it joins the bear in a
    // Thicket on the oak (two blockers, one attacker)
    const moved = tapForBlock(s, tapForBlock(s, p, oak, false).plan, willow, true);
    expect(moved.error).toBeUndefined();
    expect(moved.plan.blocks).toEqual({ [bear]: oak, [willow]: oak });

    // exhausted spirits can't block
    expect(tapForBlock(s, p, pup, true).error).toMatch(/exhausted/);

    // re-tapping an assigned blocker unassigns it
    p = tapForBlock(s, p, bear, true).plan;
    expect(p.blocks).toEqual({ [willow]: heron });
    expect(sanitizeBlocks(s, { ...p.blocks, [pup]: oak })).toEqual({ [willow]: heron });
  });

  it('auto-pairs when there is a single attacker', () => {
    const s = enemyAttacks(spec, ['big_oak']);
    const bear = uidIn(s, 'player', 'spirits', 'moss_bear');
    const oak = uidIn(s, 'enemy', 'spirits', 'big_oak');
    expect(tapForBlock(s, EMPTY_BLOCK_PLAN, bear, true).plan.blocks).toEqual({ [bear]: oak });
  });

  it('previews the damage the engine actually deals (Overgrow included)', () => {
    const s = enemyAttacks(spec, ['big_oak', 'mist_heron', 'thorn_boar']);
    const bear = uidIn(s, 'player', 'spirits', 'moss_bear');
    const willow = uidIn(s, 'player', 'spirits', 'tall_willow');
    const oak = uidIn(s, 'enemy', 'spirits', 'big_oak');
    const boar = uidIn(s, 'enemy', 'spirits', 'thorn_boar');
    const cases: Record<string, string>[] = [{}, { [bear]: oak }, { [bear]: boar, [willow]: oak }];
    for (const blocks of cases) {
      const preview = incomingDamage(s, blocks);
      const after = applyAction(s, { type: 'declareBlockers', player: 'player', blocks });
      expect(s.players.player.life - after.players.player.life).toBe(preview.total);
    }
    // 5 (oak) + 2 (heron) + 5 (boar) unblocked; boar blocked by the 3/3 bear tramples 2 over.
    expect(incomingDamage(s, {}).total).toBe(12);
    expect(incomingDamage(s, { [bear]: boar }).byAttacker[boar]).toBe(2);
  });
});

describe('energy shortfall (drag snap-back reasons)', () => {
  it('says how much energy is missing in total', () => {
    const s = setup({ player: { hand: ['big_oak'], shrines: ['shrine_bloom', 'shrine_bloom'] } });
    const oak = uidIn(s, 'player', 'hand', 'big_oak');
    expect(energyShortfall(s, 'player', { generic: 3, pips: ['bloom', 'bloom'] })).toEqual({ total: 3, pips: {} });
    expect(checkPlay(s, oak).short).toBe('Need 3 more energy');
  });

  it('names the missing elements when the total is enough', () => {
    const s = setup({ player: { hand: ['moss_bear', 'three_pips'], shrines: ['shrine_ember', 'shrine_ember', 'shrine_ember', 'shrine_ember'] } });
    expect(checkPlay(s, uidIn(s, 'player', 'hand', 'moss_bear')).short).toBe('Need 1 more Bloom');
    // Ember is covered; Tide and Stone are not.
    expect(checkPlay(s, uidIn(s, 'player', 'hand', 'three_pips')).short).toBe('Need 1 more Tide and 1 more Stone');
  });

  it('counts talismans and the energy pool as sources', () => {
    const s = setup({ player: { hand: ['moss_bear'], shrines: ['shrine_ember'], talismans: ['ember_charm'], pool: ['bloom'] } });
    expect(energyShortfall(s, 'player', { generic: 2, pips: ['bloom'] })).toBeNull();
    expect(checkPlay(s, uidIn(s, 'player', 'hand', 'moss_bear')).ok).toBe(true);
    const any = setup({ player: { hand: ['three_pips'], shrines: ['shrine_ember'], pool: ['any', 'any', 'tide'] } });
    expect(checkPlay(any, uidIn(any, 'player', 'hand', 'three_pips')).ok).toBe(true);
  });

  it('ignores exhausted sources', () => {
    const s = setup({ player: { hand: ['moss_bear'], shrines: ['shrine_bloom', { defId: 'shrine_bloom', exhausted: true }, 'shrine_ember'] } });
    expect(checkPlay(s, uidIn(s, 'player', 'hand', 'moss_bear')).short).toBe('Need 1 more energy');
  });

  it('formats lists and handles null', () => {
    expect(shortfallText(null)).toBeNull();
    expect(shortfallText({ total: 2, pips: {} })).toBe('Need 2 more energy');
    expect(shortfallText({ total: 0, pips: { ember: 1 } })).toBe('Need 1 more Ember');
    expect(shortfallText({ total: 0, pips: { bloom: 1, tide: 2, stone: 1 } })).toBe('Need 1 more Bloom, 2 more Tide and 1 more Stone');
  });

  it('has short reasons for the other refusals', () => {
    const s = setup({ player: { hand: ['shrine_bloom'], shrinePlayedThisTurn: true } });
    expect(checkPlay(s, uidIn(s, 'player', 'hand', 'shrine_bloom')).short).toBe('One shrine per turn');
    expect(checkPlay(s, 'nope').short).toBe('Not in your hand');
    const theirs = setup({ active: 'enemy', player: { hand: ['shrine_bloom'] } });
    expect(checkPlay(theirs, uidIn(theirs, 'player', 'hand', 'shrine_bloom')).short).toBe('Only in your main phase');
  });
});

describe('decideDrop', () => {
  const spec: BuildSpec = {
    player: {
      hand: ['cinder_pup', 'shrine_ember', 'insight', 'flare', 'peck', 'big_oak', 'ember_charm'],
      shrines: ['shrine_ember', 'shrine_ember', 'shrine_tide'],
    },
    enemy: { spirits: ['moss_bear', 'spark_hare'] },
  };

  it('cancels over the hand, even for unplayable cards', () => {
    const s = setup(spec);
    expect(decideDrop(s, uidIn(s, 'player', 'hand', 'big_oak'), { kind: 'hand' })).toEqual({ kind: 'cancel' });
  });

  it('plays spirits, talismans, shrines and untargeted rites anywhere above the hand', () => {
    const s = setup(spec);
    for (const id of ['cinder_pup', 'ember_charm', 'insight']) {
      const uid = uidIn(s, 'player', 'hand', id);
      expect(decideDrop(s, uid, { kind: 'board' })).toEqual({ kind: 'play', action: { type: 'cast', player: 'player', uid } });
    }
    const shrine = uidIn(s, 'player', 'hand', 'shrine_ember');
    expect(decideDrop(s, shrine, { kind: 'board' })).toEqual({ kind: 'play', action: { type: 'playShrine', player: 'player', uid: shrine } });
    // Dropping a spirit on an enemy spirit still just plays it.
    const pup = uidIn(s, 'player', 'hand', 'cinder_pup');
    const bear = uidIn(s, 'enemy', 'spirits', 'moss_bear');
    expect(decideDrop(s, pup, { kind: 'target', ref: { kind: 'spirit', uid: bear } })).toMatchObject({ kind: 'play', action: { type: 'cast', uid: pup } });
  });

  it('casts a targeted rite at the target it is dropped on', () => {
    const s = setup(spec);
    const flare = uidIn(s, 'player', 'hand', 'flare');
    const bear = { kind: 'spirit' as const, uid: uidIn(s, 'enemy', 'spirits', 'moss_bear') };
    const d = decideDrop(s, flare, { kind: 'target', ref: bear });
    expect(d).toEqual({ kind: 'play', action: { type: 'cast', player: 'player', uid: flare, target: bear }, target: bear });
    const face = { kind: 'player' as const, player: 'enemy' as const };
    expect(decideDrop(s, flare, { kind: 'target', ref: face })).toMatchObject({ kind: 'play', target: face });
  });

  it('asks for a target when dropped away from one (or on an invalid one)', () => {
    const s = setup(spec);
    const flare = uidIn(s, 'player', 'hand', 'flare');
    expect(decideDrop(s, flare, { kind: 'board' })).toEqual({ kind: 'choose' });
    // Peck only hits spirits with power 2 or less: the 3/3 bear is not a valid target.
    const peck = uidIn(s, 'player', 'hand', 'peck');
    const bear = { kind: 'spirit' as const, uid: uidIn(s, 'enemy', 'spirits', 'moss_bear') };
    const hare = { kind: 'spirit' as const, uid: uidIn(s, 'enemy', 'spirits', 'spark_hare') };
    // ...and the hare is its only legal target, so a stray drop uses it (as the Play button would).
    expect(decideDrop(s, peck, { kind: 'target', ref: bear })).toMatchObject({ kind: 'play', target: hare });
    expect(decideDrop(s, peck, { kind: 'board' })).toMatchObject({ kind: 'play', target: hare });
  });

  it('never casts a harmful any-side card at your own portrait or spirits on a drop (asks instead)', () => {
    const s = setup({ ...spec, player: { ...spec.player!, spirits: ['cinder_pup'] } });
    const flare = uidIn(s, 'player', 'hand', 'flare');
    const me = { kind: 'player' as const, player: 'player' as const };
    const mine = { kind: 'spirit' as const, uid: uidIn(s, 'player', 'spirits', 'cinder_pup') };
    // Still legal targets (tap targeting can pick them on purpose)...
    expect(checkPlay(s, flare).targets).toContainEqual(me);
    expect(checkPlay(s, flare).targets).toContainEqual(mine);
    // ...but not drag targets: dropped there, the player is asked to tap a target.
    const keys = dragTargets(s, flare).map((t) => (t.kind === 'player' ? `p:${t.player}` : t.kind === 'spirit' ? t.uid : t.id));
    expect(keys).not.toContain('p:player');
    expect(keys).not.toContain(mine.uid);
    expect(keys).toContain('p:enemy');
    expect(decideDrop(s, flare, { kind: 'target', ref: me })).toEqual({ kind: 'choose' });
    expect(decideDrop(s, flare, { kind: 'target', ref: mine })).toEqual({ kind: 'choose' });
    expect(targetPolarity(getDef('flare'))).toBe('harmful');
    expect(targetPolarity(getDef('mend'))).toBe('helpful');
  });

  it('rejects unplayable cards with a short reason', () => {
    const s = setup(spec);
    expect(decideDrop(s, uidIn(s, 'player', 'hand', 'big_oak'), { kind: 'board' })).toEqual({ kind: 'reject', reason: 'Need 2 more energy' });
    const noTarget = setup({ player: { hand: ['peck'], shrines: ['shrine_ember'] } });
    expect(decideDrop(noTarget, uidIn(noTarget, 'player', 'hand', 'peck'), { kind: 'board' })).toEqual({ kind: 'reject', reason: 'No valid target' });
  });
});

describe('duel fx for the new mechanics', () => {
  const fx = (prev: DuelState, next: DuelState): FxBatch => {
    let id = 0;
    return buildFx(prev, next, { speed: 1, enemyName: 'Mossback', nextId: () => ++id });
  };
  const notices = (b: FxBatch) => b.entries.filter((e) => e.kind === 'notices').map((e) => (e.item as { text: string }).text);

  it("hides the card the enemy searched for, but names the player's", () => {
    const s = setup({ active: 'enemy', enemy: { hand: ['seek_talisman'], shrines: ['shrine_stone'], deck: ['pebble', 'ember_charm', 'pebble'] } });
    const next = applyAction(s, { type: 'cast', player: 'enemy', uid: uidIn(s, 'enemy', 'hand', 'seek_talisman') });
    const text = notices(fx(s, next)).join(' | ');
    expect(text).toContain('Mossback searches its deck for a talisman');
    expect(text).not.toContain('Ember Charm');

    const p = setup({ player: { hand: ['seek_talisman'], shrines: ['shrine_stone'], deck: ['pebble', 'ember_charm', 'pebble'] } });
    const pn = applyAction(p, { type: 'cast', player: 'player', uid: uidIn(p, 'player', 'hand', 'seek_talisman') });
    expect(notices(fx(p, pn)).join(' | ')).toContain('Ember Charm');
  });

  it('shows Nettle pricks on the attacker and a Nettle notice', () => {
    const s = enemyAttacks({ player: { spirits: ['thorn_hedge'] }, enemy: { spirits: ['cinder_pup'] } }, ['cinder_pup']);
    const hedge = uidIn(s, 'player', 'spirits', 'thorn_hedge');
    const pup = uidIn(s, 'enemy', 'spirits', 'cinder_pup');
    const next = applyAction(s, { type: 'declareBlockers', player: 'player', blocks: { [hedge]: pup } });
    const b = fx(s, next);
    const floats = b.entries.filter((e) => e.kind === 'floats').map((e) => e.item as { at: string; text: string });
    expect(floats).toContainEqual(expect.objectContaining({ at: `s:${pup}`, text: '-1 🌵' }));
    const marks = b.entries.filter((e) => e.kind === 'marks').map((e) => e.item as { uid: string; cls: string });
    expect(marks).toContainEqual(expect.objectContaining({ uid: hedge, cls: 'thorns' }));
    expect(notices(b).some((t) => t.includes('Nettle'))).toBe(true);
  });

  it('shows a Perennial spirit falling and returning to the hand', () => {
    const s = setup({ player: { hand: ['doom'], shrines: ['shrine_shade'], spirits: ['seed_bulb'] } });
    const bulb = uidIn(s, 'player', 'spirits', 'seed_bulb');
    const next = applyAction(s, { type: 'cast', player: 'player', uid: uidIn(s, 'player', 'hand', 'doom'), target: { kind: 'spirit', uid: bulb } });
    expect(next.players.player.hand.some((c) => c.defId === 'seed_bulb')).toBe(true);
    const b = fx(s, next);
    const ghosts = b.entries.filter((e) => e.kind === 'ghosts').map((e) => e.item as { kind: string; view: { uid: string } });
    expect(ghosts).toContainEqual(expect.objectContaining({ kind: 'perennial', view: expect.objectContaining({ uid: bulb }) }));
    expect(notices(b).some((t) => t.includes('returns to your hand (Perennial)'))).toBe(true);
  });

  it('announces extra turns and the wheel', () => {
    const s = setup({ player: { hand: ['whirl', 'pebble'], shrines: ['shrine_tide', 'shrine_tide'], deck: ['pebble', 'pebble', 'pebble', 'pebble'] } });
    const next = applyAction(s, { type: 'cast', player: 'player', uid: uidIn(s, 'player', 'hand', 'whirl') });
    const b = fx(s, next);
    expect(b.entries.some((e) => e.kind === 'vortex')).toBe(true);

    const t = setup({ player: { hand: ['time_skip'], shrines: ['shrine_tide', 'shrine_tide'] } });
    let after = applyAction(t, { type: 'cast', player: 'player', uid: uidIn(t, 'player', 'hand', 'time_skip') });
    expect(notices(fx(t, after)).some((n) => /extra turn/i.test(n))).toBe(true);
    // Ending the turn starts the extra one: an "Extra turn!" banner.
    const before = after;
    after = applyAction(after, { type: 'endTurn', player: 'player' });
    expect(after.active).toBe('player');
    const banners = fx(before, after).entries.filter((e) => e.kind === 'banners').map((e) => e.item as { text: string; extra?: boolean });
    expect(banners.some((x) => x.extra)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Uniform pacing (plan 5.3, K4): the schedule never tells whether the AI held an option
// ---------------------------------------------------------------------------

describe('uniform pacing (5.3): identical schedules with and without AI options', () => {
  const STOPS = { wake: 'light', slipIn: false, tillDawn: false } as const;
  const lots = ['shrine_ember', 'shrine_ember', 'shrine_bloom', 'shrine_tide', 'shrine_stone', 'shrine_shade'];
  const longDeck = Array.from({ length: 12 }, () => 'pebble');

  type Step = (s: DuelState) => Action;
  /** A recorded beat; `hosts` counts the enemy decisions it hosted (5.3: held to 300 ms). */
  type RunBeat = Beat;
  interface Run {
    /** UI-facing events, concatenated over every action. */
    events: GameEvent[];
    /** `type@ms` for every event, plus each beat as `beat@start-end` (a considers beat and the driver's decision beat look the same). */
    schedule: string[];
    beats: RunBeat[];
  }

  /**
   * Plays the human's `script` (each step applied as soon as the human may act and the board
   * is idle) against an AI stub: it passes at every say (or plays the next of `answers` there
   * when legal), answers its choices with `choose` (the assumed answer by default) and declares
   * no blocks, and plays `enemySteps` in its own free steps. At the human's says it plays the
   * next of `humanAnswers` when legal, else lets it be; the human's own choices take the
   * pre-filled answer. `computeMs` is how long the stub "thinks". The enemy driver's timing
   * (`driverTiming`, with the bud or Stake beat that hosts a decision), the store's say marks
   * (`recordSays`) and the effects timeline (`buildFx`) are the screen's own.
   */
  function simulate(
    start: DuelState,
    script: Step[],
    enemySteps: Step[],
    opts: { computeMs: number; fast?: boolean; speed?: number; answers?: Step[]; humanAnswers?: Step[]; choose?: Step; wide?: boolean },
  ): Run {
    let s = start;
    let t = 0;
    let busyEnd = 0;
    let id = 1;
    const human = script.slice();
    const enemy = enemySteps.slice();
    const answers = (opts.answers ?? []).slice();
    const humanAnswers = (opts.humanAnswers ?? []).slice();
    const out: Run = { events: [], schedule: [], beats: [] };
    // The bud or Stake beat the last action's effects ended with (absolute times).
    let host = null as RunBeat | null;
    // As store.duelAction does: the enemy's says inside each action, judged at each say.
    const apply = (prev: DuelState, action: Action): { next: DuelState; says: SayMark[] } => {
      const rec = recordSays();
      return { next: applyAction(prev, action, { stops: opts.wide ? { ...STOPS, wake: 'wide' } : STOPS, onSay: rec.onSay }), says: rec.marks };
    };
    const record = (prev: DuelState, next: DuelState, at: number, driverBeat: boolean, says: SayMark[]) => {
      const batch = buildFx(prev, next, { speed: opts.speed ?? 1, enemyName: 'Old Ruo', nextId: () => id++, driverBeat, says });
      next.events.forEach((e, i) => {
        out.events.push(e);
        out.schedule.push(`${e.type}@${at + batch.times[i]}`);
      });
      for (const b of batch.beats) out.beats.push({ ...b, start: at + b.start, end: at + b.end });
      host = batch.host ? out.beats[out.beats.length - 1] : null;
      busyEnd = Math.max(busyEnd, at + batch.total);
    };
    /** The legal head of `queue` at this state, taken off it; else null. */
    const take = (queue: Step[], st: DuelState): Action | null => {
      const a = queue.length > 0 ? queue[0](st) : null;
      if (!a || validateAction(st, a)) return null;
      queue.shift();
      return a;
    };
    for (let guard = 0; guard < 120; guard++) {
      if (s.winner) break;
      const moment = enemyMoment(s);
      if (moment) {
        const action: Action =
          moment === 'choice'
            ? (opts.choose ?? ((st: DuelState) => assumedAnswer(st, st.choices[0])))(s)
            : moment === 'say'
              ? take(answers, s) ?? { type: 'pass', player: 'enemy' }
              : moment === 'blocks'
                ? { type: 'declareBlockers', player: 'enemy', blocks: {} }
                : enemy.shift()!(s);
        // The stub "thinks" `computeMs` per decision (a say, a choice, its blocks); its own
        // free steps fit inside their step pause, as the AI's budgets keep them (4.2, FC-04).
        const computeMs = moment === 'step' ? 0 : opts.computeMs;
        const hosted: RunBeat | null = moment === 'say' || moment === 'choice' ? host : null;
        const timing = driverTiming(moment, action, {
          busyMs: busyEnd - t,
          computeMs,
          fast: !!opts.fast,
          host: hosted ? { start: hosted.start - t, end: hosted.end - t } : null,
        });
        if (hosted) {
          // The bud or Stake beat hosts the decision: held to at least the decision beat.
          hosted.end = Math.max(hosted.end, hosted.start + 300);
          hosted.hosts = (hosted.hosts ?? 0) + 1;
        } else if (moment !== 'step') {
          // The driver's beat: the same "Old Ruo considers…" moment the timeline plays in case A.
          const start = t + timing.computeAt;
          const len = moment === 'blocks' ? 450 : 300;
          out.beats.push({ kind: moment === 'blocks' ? 'blocks' : 'decision', start, end: start + len, before: -1 });
        }
        t += timing.applyAt;
        const { next, says } = apply(s, action);
        record(s, next, t, moment === 'say' || moment === 'choice', says);
        s = next;
        continue;
      }
      if (whoMustAct(s) !== 'player') break;
      // A choice of the human: the pre-filled answer. Woken with the say: the next scripted
      // answer, else the human lets it be (Unfurl / To arms / To blows / To dawn).
      let action: Action | null = null;
      if (s.choices[0]?.player === 'player') action = assumedAnswer(s, s.choices[0]);
      else if (s.priority === 'player') action = take(humanAnswers, s) ?? { type: 'pass', player: 'player' };
      else {
        const step = human.shift();
        if (!step) break;
        action = step(s);
      }
      t = Math.max(t, busyEnd);
      const { next, says } = apply(s, action);
      record(s, next, t, false, says);
      s = next;
    }
    for (const b of out.beats) out.schedule.push(`beat@${b.start}-${b.end}`);
    // One timeline, in time order (beats and events interleaved).
    const at = (x: string) => Number(x.split('@')[1].split('-')[0]);
    out.schedule = out.schedule.map((x, i) => ({ x, i })).sort((a, b) => at(a.x) - at(b.x) || a.i - b.i).map((e) => e.x);
    return out;
  }

  /** The human's turn with the enemy holding (`holds`) or not holding a castable Windsown Zap. */
  const fixture = (holds: boolean, extra: BuildSpec = {}): DuelState =>
    build({
      ...extra,
      player: { hand: ['zap'], shrines: lots, deck: longDeck, ...extra.player },
      enemy: { hand: [holds ? 'zap' : 'pebble'], shrines: lots, deck: longDeck, ...extra.enemy },
    });
  const castZap: Step = (s) => ({ type: 'cast', player: 'player', uid: uidIn(s, 'player', 'hand', 'zap'), target: { kind: 'player', player: 'enemy' } });
  const endTurn = (p: 'player' | 'enemy'): Step => () => ({ type: 'endTurn', player: p });
  const goToCombat = (p: 'player' | 'enemy'): Step => () => ({ type: 'goToCombat', player: p });
  const attackAll = (p: 'player' | 'enemy'): Step => (s) => ({ type: 'declareAttackers', player: p, attackers: s.players[p].spirits.map((x) => x.uid) });

  const scenarios: Array<{ name: string; extra?: BuildSpec; human: Step[]; enemy: Step[] }> = [
    // A human cast (the considers beat), then Dusk on your turn and on theirs.
    { name: 'a cast, then Dusk on both turns', human: [castZap, endTurn('player')], enemy: [endTurn('enemy')] },
    // Rustle and Brink on your turn (you attack: the 450 ms block beat), then the enemy attacks:
    // Rustle and Brink on its turn.
    {
      name: 'Rustle and Brink on both turns',
      extra: { player: { spirits: ['moss_bear'] }, enemy: { spirits: ['moss_bear'] } },
      // (Your bear attacked, so it is still exhausted on their turn: no block, the step is skipped.)
      human: [goToCombat('player'), attackAll('player'), endTurn('player')],
      enemy: [goToCombat('enemy'), attackAll('enemy'), endTurn('enemy')],
    },
    // Your attack where the enemy has no legal block: its block step happens only if it
    // holds an option (R-T5), and "considers blocks…" plays 450 ms either way.
    {
      name: 'your attack, the enemy block step skipped or not',
      extra: { player: { spirits: ['moss_bear'] } },
      human: [goToCombat('player'), attackAll('player'), endTurn('player')],
      enemy: [endTurn('enemy')],
    },
    // A Spur with a target (the considers beat after a Spur).
    {
      name: 'a Spur with a target',
      extra: { player: { spirits: ['pinger'] }, enemy: { spirits: ['moss_bear'] } },
      human: [(s) => ({ type: 'spur', player: 'player', uid: uidIn(s, 'player', 'spirits', 'pinger'), index: 0, target: { kind: 'spirit', uid: uidIn(s, 'enemy', 'spirits', 'moss_bear') } }), endTurn('player')],
      enemy: [endTurn('enemy')],
    },
  ];

  for (const sc of scenarios) {
    it(`${sc.name}: same events, same schedule, slow and fast AI`, () => {
      const runs = [true, false].flatMap((holds) =>
        [250, 0].map((computeMs) => ({ holds, computeMs, run: simulate(fixture(holds, sc.extra), sc.human, sc.enemy, { computeMs }) })),
      );
      // The engine really did stop for the AI when it held the Zap (case B), and never otherwise.
      const base = runs.find((r) => !r.holds)!.run;
      for (const r of runs) {
        expect(JSON.stringify(r.run.events), `events (holds ${r.holds}, ${r.computeMs} ms)`).toBe(JSON.stringify(base.events));
        expect(r.run.schedule, `schedule (holds ${r.holds}, ${r.computeMs} ms)`).toEqual(base.schedule);
      }
      // Decision beats played (and they are 300 ms; the block beat 450).
      expect(base.beats.length).toBeGreaterThan(0);
      if (sc.name.startsWith('your attack')) expect(base.beats.some((b) => b.kind === 'blocks')).toBe(true);
      if (sc.name.startsWith('Rustle')) {
        const opened = base.events.filter((e) => e.type === 'windowOpened').map((e) => (e.type === 'windowOpened' ? `${e.phase}` : ''));
        expect(opened.filter((p) => p === 'rustle').length).toBe(2);
        expect(opened.filter((p) => p === 'brink').length).toBe(2);
      }
      for (const b of base.beats) expect(b.end - b.start).toBe(b.kind === 'blocks' ? 450 : 300);
    });
  }

  it('the AI held options: the engine stopped for it at its says (the case the beat hides)', () => {
    const holds = applyAction(fixture(true), castZap(fixture(true)), { stops: STOPS });
    expect(enemyMoment(holds)).toBe('say');
    const not = applyAction(fixture(false), castZap(fixture(false)), { stops: STOPS });
    expect(enemyMoment(not)).toBeNull();
    expect(not.events.some((e) => e.type === 'passed' && e.player === 'enemy')).toBe(true);
  });

  it('decision beats stay 300 ms with Fast animations and under fast-forward; steps speed up', () => {
    const pass: Action = { type: 'pass', player: 'enemy' };
    for (const fast of [false, true])
      for (const fastForward of [false, true]) {
        expect(driverTiming('say', pass, { busyMs: 0, computeMs: 0, fast, fastForward }).applyAt).toBe(300);
        expect(driverTiming('choice', pass, { busyMs: 0, computeMs: 120, fast, fastForward }).applyAt).toBe(300);
        expect(driverTiming('blocks', { type: 'declareBlockers', player: 'enemy', blocks: {} }, { busyMs: 0, computeMs: 0, fast, fastForward }).applyAt).toBe(450);
      }
    const cast: Action = { type: 'cast', player: 'enemy', uid: 'x' };
    expect(stepPauseMs(cast, { fast: false })).toBe(700);
    expect(stepPauseMs(cast, { fast: true })).toBe(350);
    expect(stepPauseMs(cast, { fast: false, fastForward: true })).toBe(233);
    expect(stepPauseMs({ type: 'goToCombat', player: 'enemy' }, { fast: false })).toBe(150);
    expect(stepPauseMs(pass, { fast: false })).toBe(0);
    // Inside the effects timeline too: Fast animations (speed 0.5) shorten effects, never beats.
    const run = simulate(fixture(false), [castZap, endTurn('player')], [endTurn('enemy')], { computeMs: 0, fast: true, speed: 0.5 });
    expect(run.beats.length).toBeGreaterThan(0);
    for (const b of run.beats) expect(b.end - b.start).toBe(300);
    // An overrunning decision extends the beat (a perf bug that is counted), never shortens it.
    expect(driverTiming('say', pass, { busyMs: 100, computeMs: 400, fast: false })).toEqual({ computeAt: 100, applyAt: 500, overrun: true });
  });

  it('a decision point is public: no beat when the enemy cannot act or passes an own ability at once', () => {
    const broke = build({ player: { hand: ['zap'], shrines: lots, deck: longDeck }, enemy: { hand: ['zap'], deck: longDeck } });
    expect(isDecisionPoint(broke)).toBe(false);
    expect(isDecisionPoint(fixture(false))).toBe(true);
    // Ending the turn with an enemy that can't act: no decision beat at its Dusk say.
    const next = applyAction(broke, { type: 'endTurn', player: 'player' }, { stops: STOPS });
    const batch = buildFx(broke, next, { speed: 1, enemyName: 'Old Ruo', nextId: (() => { let i = 1; return () => i++; })() });
    expect(batch.beats.filter((b) => b.kind === 'decision')).toEqual([]);
    // ...but a human cast always gets the considers beat, even then.
    const cast = applyAction(broke, castZap(broke), { stops: STOPS });
    const b2 = buildFx(broke, cast, { speed: 1, enemyName: 'Old Ruo', nextId: (() => { let i = 1; return () => i++; })() });
    expect(b2.beats.map((b) => b.kind)).toEqual(['considers']);
  });

  it('no decision point on an ability the engine passes at once (aiPassesAtOnce, R-A1): harmless human ones too', () => {
    // P3 gate: pacing used a stand-in that treated every human ability as a decision point.
    const s = fixture(false, { player: { spirits: ['pond_sage', 'fall_burner'] }, enemy: { spirits: ['moss_bear', 'fall_burner'] } });
    const ability = (defId: string, controller: 'player' | 'enemy'): BudItem => ({
      id: 'b900',
      batch: 'b900',
      controller,
      source: { kind: 'trigger', on: defId === 'pond_sage' ? 'arrive' : 'fall', uid: uidIn(s, controller, 'spirits', defId), defId },
    });
    const at = (top: BudItem): DuelState => ({ ...s, bud: [top], priority: 'enemy' });
    expect(isDecisionPoint(at(ability('pond_sage', 'player')))).toBe(false); // harmless: draw
    expect(isDecisionPoint(at(ability('fall_burner', 'player')))).toBe(true); // damages the enemy
    expect(isDecisionPoint(at(ability('fall_burner', 'enemy')))).toBe(false); // its own, though it harms you
    // A plain card on top stays a decision point while the enemy can act.
    expect(isDecisionPoint(s, { id: 'b901', batch: 'b901', controller: 'player', source: { kind: 'card', card: s.players.player.hand[0] } })).toBe(true);
  });

  it('stages the budding moment while the considers beat plays (the board the AI-stop case shows)', () => {
    const s0 = fixture(false);
    const next = applyAction(s0, castZap(s0), { stops: STOPS });
    const batch = buildFx(s0, next, { speed: 1, enemyName: 'Old Ruo', nextId: (() => { let i = 1; return () => i++; })() });
    expect(batch.stage).not.toBeNull();
    const staged = batch.stage!.state;
    // Exactly what the engine shows when it stops for an AI that holds an option.
    const stopped = applyAction(fixture(true), castZap(fixture(true)), { stops: STOPS });
    expect(staged.bud.map((b) => b.source.kind)).toEqual(['card']);
    expect([staged.priority, staged.phase, whoMustAct(staged)]).toEqual([stopped.priority, stopped.phase, 'enemy']);
    expect(staged.players.player.hand.length).toBe(stopped.players.player.hand.length);
    expect(staged.players.player.shrines.map((x) => x.exhausted)).toEqual(stopped.players.player.shrines.map((x) => x.exhausted));
    expect(staged.players.enemy.life).toBe(20);
    expect(batch.stage!.until).toBe(batch.beats[0].end);
  });

  // P3 review (P3-RULES-01): a say is judged on the board at the say, not before or after the
  // action. Here the board changes inside one action, so the two disagree.
  describe('a board that changes inside the action (P3-RULES-01)', () => {
    // Decision beats, and decisions hosted by a bud or Stake beat (held to 300 ms, 5.3).
    const decisionBeats = (r: Run) => r.beats.reduce((n, b) => n + (b.kind === 'decision' ? 1 : 0) + (b.hosts ?? 0), 0);
    const runBoth = (start: (holds: boolean) => DuelState, human: Step[], enemy: Step[]) =>
      [true, false].flatMap((holds) => [250, 0].map((computeMs) => ({ holds, computeMs, run: simulate(start(holds), human, enemy, { computeMs }) })));
    const expectUniform = (runs: ReturnType<typeof runBoth>) => {
      const base = runs.find((r) => !r.holds)!.run;
      for (const r of runs) {
        expect(JSON.stringify(r.run.events), `events (holds ${r.holds}, ${r.computeMs} ms)`).toBe(JSON.stringify(base.events));
        expect(r.run.schedule, `schedule (holds ${r.holds}, ${r.computeMs} ms)`).toEqual(base.schedule);
      }
      return base;
    };

    it("the enemy's spirit arrives, then your fall ability buds: one beat with or without the AI's option", () => {
      // The enemy's turn; it has no spirit yet. It casts Crown Reaper, whose arrival destroys your
      // Dusk Rat; the Rat's fall ability (1 damage to every spirit) then buds while the Reaper
      // stands. Before the action the enemy had no spirit to harm, so judging the say on that
      // board played no beat when the engine passed for an AI without options (a Pebble in hand),
      // while the engine stopped for an AI holding the Windsown Zap (the driver's beat).
      const start = (holds: boolean) =>
        build({
          active: 'enemy',
          player: { spirits: ['dusk_rat'], deck: longDeck },
          enemy: { hand: ['crown_reaper', holds ? 'zap' : 'pebble'], shrines: lots, deck: longDeck },
        });
      const castReaper: Step = (s) => ({
        type: 'cast',
        player: 'enemy',
        uid: uidIn(s, 'enemy', 'hand', 'crown_reaper'),
        target: { kind: 'spirit', uid: uidIn(s, 'player', 'spirits', 'dusk_rat') },
      });
      // The engine really stops for the AI at the Rat's ability only when it holds the Zap.
      const held = applyAction(start(true), castReaper(start(true)), { stops: STOPS });
      expect([enemyMoment(held), held.bud.at(-1)?.source.kind, held.bud.at(-1)?.controller]).toEqual(['say', 'trigger', 'player']);
      expect(enemyMoment(applyAction(start(false), castReaper(start(false)), { stops: STOPS }))).toBe('step');
      const base = expectUniform(runBoth(start, [], [castReaper, endTurn('enemy')]));
      expect(base.events.some((e) => e.type === 'spiritFell')).toBe(true);
      expect(decisionBeats(base)).toBeGreaterThan(0);
    });

    it('your harmful ability hits a spirit the enemy cast in answer: the same beats either way', () => {
      // Your Dusk Rat falls to your own Flare while the enemy's Windsown Ambusher, cast in answer,
      // is budding below it: the Rat's fall ability then harms the Ambusher once it stands.
      const start = (holds: boolean) =>
        build({
          player: { hand: ['flare', 'flare'], spirits: ['dusk_rat'], shrines: lots, deck: longDeck },
          enemy: { hand: ['ambusher', holds ? 'zap' : 'pebble'], shrines: lots, deck: longDeck },
        });
      const flareRat: Step = (s) => ({ type: 'cast', player: 'player', uid: uidIn(s, 'player', 'hand', 'flare'), target: { kind: 'spirit', uid: uidIn(s, 'player', 'spirits', 'dusk_rat') } });
      const ambush: Step = (s) => ({ type: 'cast', player: 'enemy', uid: uidIn(s, 'enemy', 'hand', 'ambusher') });
      // The AI answers your Flare with the Ambusher (scripted through the driver), then passes.
      const runs = [true, false].flatMap((holds) =>
        [250, 0].map((computeMs) => ({
          holds,
          computeMs,
          run: simulate(start(holds), [flareRat, endTurn('player')], [endTurn('enemy')], { computeMs, answers: [ambush] }),
        })),
      );
      const base = expectUniform(runs);
      expect(base.events.some((e) => e.type === 'spiritArrived' && e.player === 'enemy')).toBe(true);
      expect(decisionBeats(base)).toBeGreaterThan(0);
    });

    it('the store notes each enemy say through the engine hook, judged on the board there', () => {
      const s0 = build({
        active: 'enemy',
        player: { spirits: ['dusk_rat'], deck: longDeck },
        enemy: { hand: ['crown_reaper', 'pebble'], shrines: lots, deck: longDeck },
      });
      const says = recordSays();
      const action: Action = { type: 'cast', player: 'enemy', uid: uidIn(s0, 'enemy', 'hand', 'crown_reaper'), target: { kind: 'spirit', uid: uidIn(s0, 'player', 'spirits', 'dusk_rat') } };
      const next = applyAction(s0, action, { stops: STOPS, onSay: says.onSay });
      // Same outcome with or without the hook (2.3).
      expect(JSON.stringify(next)).toBe(JSON.stringify(applyAction(s0, action, { stops: STOPS })));
      // Every enemy `passed` the engine made has its mark, at its own index.
      const passes = next.events.flatMap((e, i) => (e.type === 'passed' && e.player === 'enemy' ? [i] : []));
      expect(says.marks.map((m) => m.at)).toEqual(passes);
      // The say on the Rat's ability is a decision point on the board there (the Reaper stands),
      // though not on the board before the action.
      const onRat = says.marks.find((m) => m.state.bud.at(-1)?.source.kind === 'trigger' && m.state.bud.at(-1)?.controller === 'player')!;
      expect(onRat.decision).toBe(true);
      expect(isDecisionPoint(s0, onRat.state.bud.at(-1))).toBe(false);
      // buildFx plays its beat and stages the board of that say.
      const batch = buildFx(s0, next, { speed: 1, enemyName: 'Old Ruo', nextId: (() => { let i = 1; return () => i++; })(), says: says.marks });
      // The Rat's ability is yours: its bud beat (a 250 ms dock) hosts the decision, held to 300.
      const hosting = batch.beats.find((b) => b.kind === 'bud' && b.hosts === 1);
      expect(hosting && hosting.end - hosting.start).toBe(300);
      expect(batch.beats.filter((b) => b.kind === 'decision')).toEqual([]);
      expect(batch.stage?.state.players.enemy.spirits.map((x) => x.defId)).toEqual(['crown_reaper']);
    });
  });

  // Round 2 (5.3): every ability item plays a fixed bud beat, and a decision at that moment
  // (an answer, an `order` or `aim` choice) runs inside it; a Stake Nip against an enemy item
  // plays the fixed Stake beat after its peel, whether the AI pays, declines or can't pay.
  describe('round 2: ability moments, the AI\'s choices and the Stake (5.3)', () => {
    type Opts = Omit<Parameters<typeof simulate>[3], 'computeMs'>;
    const runAll = (start: (holds: boolean) => DuelState, human: Step[], enemy: Step[], opts: Opts = {}) =>
      [true, false].flatMap((holds) => [250, 0].map((computeMs) => ({ holds, computeMs, run: simulate(start(holds), human, enemy, { ...opts, computeMs }) })));
    const uniform = (runs: ReturnType<typeof runAll>) => {
      const base = runs.find((r) => !r.holds && r.computeMs === 0)!.run;
      for (const r of runs) {
        expect(JSON.stringify(r.run.events), `events (holds ${r.holds}, ${r.computeMs} ms)`).toBe(JSON.stringify(base.events));
        expect(r.run.schedule, `schedule (holds ${r.holds}, ${r.computeMs} ms)`).toEqual(base.schedule);
      }
      return base;
    };
    const budBeats = (r: Run) => r.beats.filter((b) => b.kind === 'bud');
    const timeOf = (r: Run, pred: (e: GameEvent) => boolean): number => {
      const i = r.events.findIndex(pred);
      expect(i, 'event found').toBeGreaterThanOrEqual(0);
      // The schedule holds the events in order; the i-th event's entry is its i-th non-beat line.
      return Number(r.schedule.filter((x) => !x.startsWith('beat@'))[i].split('@')[1]);
    };
    const isTrigger = (e: GameEvent) => e.type === 'budAdded' && e.item.source.kind === 'trigger';

    it('an enemy ability moment: one enemy bud beat (rise, hold, dock), the same with or without the AI\'s option', () => {
      // The enemy's turn: its Ripple Imp arrives and the arrival ability (1 damage to every
      // spirit) buds. The engine passes for the AI on its own ability (aiPassesAtOnce).
      const start = (holds: boolean) =>
        build({
          active: 'enemy',
          player: { spirits: ['moss_bear'], deck: longDeck },
          enemy: { hand: ['ripple_imp', holds ? 'zap' : 'pebble'], shrines: lots, deck: longDeck },
        });
      const castImp: Step = (s) => ({ type: 'cast', player: 'enemy', uid: uidIn(s, 'enemy', 'hand', 'ripple_imp') });
      const base = uniform(runAll(start, [], [castImp, endTurn('enemy')]));
      expect(base.events.filter(isTrigger).map((e) => (e.type === 'budAdded' ? e.item.controller : ''))).toEqual(['enemy']);
      const beat = budBeats(base);
      expect(beat.map((b) => b.end - b.start)).toEqual([1000]);
      // The beat is the ability's own moment: no decision is hosted on the AI's own ability.
      expect(beat[0].hosts ?? 0).toBe(0);
    });

    it('a 3-item batch of your abilities that harm the AI: one ×3 bud beat, no sheet, the same schedule', () => {
      // Your Ripple fells your three Dusk Rats; their fall abilities (1 damage to every spirit,
      // the enemy's Big Oak included) bud as identical copies: order-free, so no sheet (R-G8).
      const start = (holds: boolean) =>
        build({
          player: { hand: ['ripple'], spirits: ['dusk_rat', 'dusk_rat', 'dusk_rat'], shrines: lots, deck: longDeck },
          enemy: { hand: [holds ? 'zap' : 'pebble'], spirits: ['big_oak'], shrines: lots, deck: longDeck },
        });
      const ripple: Step = (s) => ({ type: 'cast', player: 'player', uid: uidIn(s, 'player', 'hand', 'ripple') });
      const base = uniform(runAll(start, [ripple, endTurn('player')], [endTurn('enemy')]));
      expect(base.events.filter(isTrigger)).toHaveLength(3);
      expect(base.events.some((e) => e.type === 'choice')).toBe(false);
      // One bud beat for the three copies (your own: the 250 ms dock), held to 300 ms since the
      // enemy then holds the say on a harmful ability while it can act (a decision point).
      const beat = budBeats(base);
      expect(beat).toHaveLength(1);
      expect([beat[0].end - beat[0].start, beat[0].hosts]).toEqual([300, 1]);
      // Inside the effects timeline: one ability bud, "×3".
      const s0 = start(false);
      const next = applyAction(s0, ripple(s0), { stops: STOPS });
      const rec = recordSays();
      applyAction(s0, ripple(s0), { stops: STOPS, onSay: rec.onSay });
      let fxId = 1;
      // (The first batch is the cast; the abilities bud when the Ripple unfurls, after the enemy's say.)
      const afterPass = whoMustAct(next) === 'enemy' ? applyAction(next, { type: 'pass', player: 'enemy' }, { stops: STOPS }) : next;
      const batch = buildFx(next === afterPass ? s0 : next, afterPass, { speed: 1, enemyName: 'Old Ruo', nextId: () => fxId++ });
      const ability = batch.entries.filter((x) => x.kind === 'buds' && (x.item as { kind: string }).kind === 'ability');
      expect(ability.map((x) => (x.item as { copies?: number }).copies)).toEqual([3]);
    });

    it('an AI `order` choice: the enemy bud beat hosts it (the engine always stops for a choice)', () => {
      // Your Ripple fells the enemy's Dusk Rat and Fall Burner: two different fall abilities
      // bud together, not order-free, so the AI orders them.
      const start = (holds: boolean) =>
        build({
          player: { hand: ['ripple'], spirits: ['big_oak'], shrines: lots, deck: longDeck },
          enemy: { hand: [holds ? 'zap' : 'pebble'], spirits: ['dusk_rat', 'fall_burner'], shrines: lots, deck: longDeck },
        });
      const ripple: Step = (s) => ({ type: 'cast', player: 'player', uid: uidIn(s, 'player', 'hand', 'ripple') });
      // The stub orders them against the pre-filled order: the answer never shows in the timing.
      const reverse: Step = (s) => {
        const c = s.choices[0];
        return c.kind === 'order' ? { type: 'orderTriggers', player: 'enemy', ids: c.ids.slice().reverse() } : assumedAnswer(s, c);
      };
      for (const choose of [undefined, reverse]) {
        const base = uniform(runAll(start, [ripple, endTurn('player')], [endTurn('enemy')], { choose }));
        const choices = base.events.flatMap((e) => (e.type === 'choice' ? [e.choice] : []));
        expect(choices.map((c) => [c.kind, c.player])).toEqual([['order', 'enemy']]);
        expect(base.events.some((e) => e.type === 'reordered')).toBe(true);
        const beat = budBeats(base);
        expect(beat).toHaveLength(1);
        // An enemy batch of two rows: 250 + 500 + 250 + 150, and the choice ran inside it.
        expect([beat[0].end - beat[0].start, beat[0].hosts]).toEqual([1150, 1]);
        // Nothing else waited on the AI: no driver beat followed the choice.
        const choiceAt = timeOf(base, (e) => e.type === 'choice');
        const answeredAt = timeOf(base, (e) => e.type === 'reordered');
        expect(answeredAt).toBe(beat[0].end);
        expect(base.beats.filter((b) => b.start >= choiceAt && b.start < answeredAt)).toEqual([]);
      }
    });

    it('an AI `aim` choice: its Ambush Imp\'s target fell, and the bud beat hosts the re-aim', () => {
      // The enemy casts its Ambush Imp at your Mist Heron; you answer with Zap on the Heron. The
      // Imp arrives, its ability buds unaimed and the AI picks between your Oak and Willow.
      const start = (holds: boolean) =>
        build({
          active: 'enemy',
          player: { hand: ['zap'], spirits: ['mist_heron', 'big_oak', 'tall_willow'], shrines: lots, deck: longDeck },
          enemy: { hand: ['ambush_imp', holds ? 'zap' : 'pebble'], shrines: lots, deck: longDeck },
        });
      const castImp: Step = (s) => ({
        type: 'cast',
        player: 'enemy',
        uid: uidIn(s, 'enemy', 'hand', 'ambush_imp'),
        target: { kind: 'spirit', uid: uidIn(s, 'player', 'spirits', 'mist_heron') },
      });
      const zapHeron: Step = (s) => ({ type: 'cast', player: 'player', uid: uidIn(s, 'player', 'hand', 'zap'), target: { kind: 'spirit', uid: uidIn(s, 'player', 'spirits', 'mist_heron') } });
      // Wide awake: the human is woken at the Imp's cast and answers with Zap.
      const base = uniform(runAll(start, [], [castImp, endTurn('enemy')], { humanAnswers: [zapHeron], wide: true }));
      const choices = base.events.flatMap((e) => (e.type === 'choice' ? [e.choice] : []));
      expect(choices.map((c) => [c.kind, c.player, c.kind === 'aim' ? c.targets.length : 0])).toEqual([['aim', 'enemy', 2]]);
      const beat = budBeats(base);
      expect(beat).toHaveLength(1);
      expect([beat[0].end - beat[0].start, beat[0].hosts]).toEqual([1000, 1]);
      expect(timeOf(base, (e) => e.type === 'aimed')).toBe(beat[0].end);
    });

    describe('the three Stake cases (R-N3): the AI pays, declines, or can\'t pay', () => {
      // The enemy's turn: it Zaps you; you answer with Heron Asks (Stake 2) on its Zap.
      const start = (cantPay: boolean) => (holds: boolean) =>
        build({
          active: 'enemy',
          player: { hand: ['heron'], shrines: lots, deck: longDeck },
          enemy: { hand: ['zap', holds ? 'zap' : 'pebble'], shrines: cantPay ? ['shrine_ember'] : lots, deck: longDeck },
        });
      const zapYou: Step = (s) => ({ type: 'cast', player: 'enemy', uid: uidIn(s, 'enemy', 'hand', 'zap'), target: { kind: 'player', player: 'player' } });
      const heron: Step = (s) => ({ type: 'cast', player: 'player', uid: uidIn(s, 'player', 'hand', 'heron'), target: { kind: 'bud', id: s.bud[s.bud.length - 1]?.id ?? '' } });
      const stake = (pay: boolean): Step => () => ({ type: 'stake', player: 'enemy', pay });
      const cases = [
        { name: 'pays', cantPay: false, choose: stake(true), result: 'staked' },
        { name: 'declines', cantPay: false, choose: stake(false), result: 'stakeDeclined' },
        { name: "can't pay", cantPay: true, choose: undefined, result: 'stakeDeclined' },
      ] as const;
      const runCase = (c: (typeof cases)[number]) => uniform(runAll(start(c.cantPay), [], [zapYou, endTurn('enemy')], { humanAnswers: [heron], choose: c.choose }));
      /** From the Heron's peel to the Stake's result: relative times of events and beats. */
      const stakeWindow = (r: Run): string[] => {
        const u = timeOf(r, (e) => e.type === 'unfurled' && e.defId === 'heron');
        const end = timeOf(r, (e) => e.type === 'staked' || e.type === 'stakeDeclined');
        return r.schedule
          .filter((x) => !x.startsWith('choice@'))
          .map((x) => {
            const [k, at] = x.split('@');
            const [a, b] = at.split('-').map(Number);
            return { k, a, b };
          })
          .filter((x) => x.a >= u && x.a <= end)
          .map((x) => `${x.k}@${x.a - u}${Number.isNaN(x.b) ? '' : `-${x.b - u}`}`);
      };

      for (const c of cases) {
        it(`${c.name}: the Stake beat plays 300 ms after the Nip's peel, the same with a slow or fast AI`, () => {
          const base = runCase(c);
          expect(base.events.some((e) => e.type === c.result && e.player === 'enemy')).toBe(true);
          expect(base.events.some((e) => e.type === 'choice')).toBe(!c.cantPay);
          const u = timeOf(base, (e) => e.type === 'unfurled' && e.defId === 'heron');
          const stakeBeat = base.beats.filter((b) => b.kind === 'stake');
          expect(stakeBeat.map((b) => [b.start - u, b.end - u])).toEqual([[250, 550]]);
          expect(timeOf(base, (e) => e.type === c.result)).toBe(u + 550);
          // The AI's answer ran inside the Stake beat: no second beat for its decision.
          expect(stakeBeat[0].hosts ?? 0).toBe(c.cantPay ? 0 : 1);
        });
      }

      it('declining and not being able to pay look the same from the peel to the nip', () => {
        const declined = runCase(cases[1]);
        const cant = runCase(cases[2]);
        expect(stakeWindow(declined)).toEqual(stakeWindow(cant));
        for (const r of [declined, cant]) expect(r.events.some((e) => e.type === 'nipped')).toBe(true);
      });
    });
  });
});

describe('enemyStatsCrowded (WP-21: the Till dawn pill drops its label beside a wide opponent chip)', () => {
  const side = (hand: number, deck: number, fallen: number, extra: Partial<{ pool: Array<'bloom' | 'any'>; extraTurns: number }> = {}) => {
    const cards = (n: number) => Array.from({ length: n }, (_, i) => ({ uid: `c${i}`, defId: 'shrine_tide', owner: 'enemy' as const }));
    return { hand: cards(hand), deck: cards(deck), graveyard: cards(fallen), pool: extra.pool ?? [], extraTurns: extra.extraTurns ?? 0 };
  };

  it('four digits or fewer keep the label (the 24-card decks before WP-21 rarely went past it)', () => {
    expect(enemyStatsCrowded(side(7, 17, 0))).toBe(false);
    expect(enemyStatsCrowded(side(5, 9, 9))).toBe(false);
    expect(enemyStatsCrowded(side(3, 12, 8))).toBe(false);
  });

  it('five or six digits (a 40-card deck mid-duel) drop it', () => {
    expect(enemyStatsCrowded(side(7, 18, 10))).toBe(true);
    expect(enemyStatsCrowded(side(10, 33, 25))).toBe(true);
    expect(enemyStatsCrowded(side(0, 18, 10))).toBe(true);
  });

  it('floating energy or an extra turn (one more chip on the row) drop it too', () => {
    expect(enemyStatsCrowded(side(2, 9, 1, { pool: ['bloom'] }))).toBe(true);
    expect(enemyStatsCrowded(side(2, 9, 1, { extraTurns: 1 }))).toBe(true);
  });
});

describe('enemyNameRowCrowded (WP14-PHONE-06: an elite or boss name row with a relic)', () => {
  it('an elite or a boss with a relic drops the Till dawn label', () => {
    expect(enemyNameRowCrowded('elite', ['orchard_blessing'])).toBe(true);
    expect(enemyNameRowCrowded('boss', ['deepwater_mirror'])).toBe(true);
  });

  it('a normal opponent, or one without relics, keeps it', () => {
    expect(enemyNameRowCrowded('normal', ['orchard_blessing'])).toBe(false);
    expect(enemyNameRowCrowded('elite', [])).toBe(false);
  });
});
