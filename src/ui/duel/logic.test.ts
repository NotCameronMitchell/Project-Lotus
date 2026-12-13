import { beforeAll, describe, expect, it } from 'vitest';
import { applyAction, whoMustAct } from '../../engine';
import type { DuelState } from '../../engine';
import { build, uidIn, useTestDb } from '../../engine/testkit';
import type { BuildSpec } from '../../engine/testkit';
import {
  EMPTY_BLOCK_PLAN,
  attackBlockedReason,
  checkPlay,
  groupShrines,
  incomingDamage,
  mulliganDrawCount,
  possibleBlockers,
  readyAttackers,
  sanitizeBlocks,
  tapForBlock,
} from './logic';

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
    expect(checkPlay(theirs, uidIn(theirs, 'player', 'hand', 'shrine_bloom')).reason).toBe('Wait for your turn.');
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
    const s = setup({ player: { hand: ['ebb', 'surge', 'nip'], spirits: ['cinder_pup'], shrines: ['shrine_tide', 'shrine_bloom', 'shrine_ember'] } });
    const ebb = checkPlay(s, uidIn(s, 'player', 'hand', 'ebb'));
    expect(ebb.targets).toHaveLength(1);
    expect(ebb.needsChoice).toBe(true);
    expect(ebb.autoTarget).toBeUndefined();
    // A friendly-only buff with one target is picked automatically.
    const surge = checkPlay(s, uidIn(s, 'player', 'hand', 'surge'));
    expect(surge.autoTarget).toEqual({ kind: 'spirit', uid: uidIn(s, 'player', 'spirits', 'cinder_pup') });
    // An enemy-only rite with one target too.
    const t = setup({ player: { hand: ['nip'], shrines: ['shrine_ember'] }, enemy: { spirits: ['cinder_pup'] } });
    expect(checkPlay(t, uidIn(t, 'player', 'hand', 'nip')).autoTarget).toEqual({ kind: 'spirit', uid: uidIn(t, 'enemy', 'spirits', 'cinder_pup') });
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
