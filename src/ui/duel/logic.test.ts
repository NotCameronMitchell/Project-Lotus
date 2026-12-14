import { beforeAll, describe, expect, it } from 'vitest';
import { applyAction, getCardDef as getDef, whoMustAct } from '../../engine';
import type { DuelState } from '../../engine';
import { build, uidIn, useTestDb } from '../../engine/testkit';
import type { BuildSpec } from '../../engine/testkit';
import {
  EMPTY_BLOCK_PLAN,
  attackBlockedReason,
  checkPlay,
  decideDrop,
  dragTargets,
  energyShortfall,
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

  it('pairs in either tap order, unassigns on re-tap, and respects canBlock', () => {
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

    // attacker then an already-assigned blocker moves that blocker
    const moved = tapForBlock(s, tapForBlock(s, p, oak, false).plan, willow, true);
    expect(moved.error).toBeUndefined();
    expect(moved.plan.blocks).toEqual({ [willow]: oak });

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
