import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { initGameDb } from '../data';
import type { DuelState, RunState } from '../engine';
import { draftPick, loadRun, newMeta, saveRun, startDuel, startRun } from './index';
import { migrateDuel, normalizeRun, validDuel } from './storage';

beforeAll(initGameDb);

/** A run saved mid-duel (current format). */
function duelRun(): RunState {
  const meta = newMeta();
  let run = startRun(meta, 99, 0).run;
  while (run.stage === 'draft') run = draftPick(run, meta, run.draft!.offer[0]);
  run = startDuel(run, meta);
  expect(run.stage).toBe('duel');
  return run;
}

/** The same duel as v0.1 wrote it: players without talismans, pool and extraTurns. */
function asV01(duel: DuelState): Record<string, unknown> {
  const strip = (p: DuelState['players']['player']) => {
    const { talismans: _t, pool: _p, extraTurns: _e, ...rest } = p;
    return rest;
  };
  return { ...duel, players: { player: strip(duel.players.player), enemy: strip(duel.players.enemy) } };
}

describe('save migration (v0.1 duels)', () => {
  afterEach(() => saveRun(null));

  it('a v0.1 duel (no talismans / pool / extraTurns) is migrated with defaults and resumes', () => {
    const run = duelRun();
    const old = JSON.parse(JSON.stringify({ ...run, duel: asV01(run.duel!) })) as unknown;
    expect(validDuel((old as { duel: unknown }).duel)).toBe(false); // strict without migration
    const loaded = normalizeRun(old)!;
    expect(loaded.stage).toBe('duel');
    for (const p of ['player', 'enemy'] as const) {
      expect(loaded.duel!.players[p].talismans).toEqual([]);
      expect(loaded.duel!.players[p].pool).toEqual([]);
      expect(loaded.duel!.players[p].extraTurns).toBe(0);
    }
    expect(loaded.duel).toEqual(run.duel);
  });

  it('round-trips current saves unchanged (through localStorage fallback)', () => {
    const run = duelRun();
    const duel = run.duel!;
    duel.players.player.pool = ['any', 'ember'];
    duel.players.enemy.extraTurns = 2;
    saveRun(run);
    expect(loadRun()).toEqual(run);
  });

  it('migrateDuel only fills missing fields and leaves non-duels alone', () => {
    expect(migrateDuel(null)).toBeNull();
    expect(migrateDuel({ broken: true })).toEqual({ broken: true });
    const run = duelRun();
    expect(migrateDuel(run.duel)).toBe(run.duel); // nothing to do: same object
    const v01 = asV01(run.duel!) as { players: { enemy: unknown } };
    const partial = { ...run.duel!, players: { ...run.duel!.players, enemy: v01.players.enemy } };
    const m = migrateDuel(partial) as DuelState;
    expect(m.players.enemy.talismans).toEqual([]);
    expect(m.players.player).toBe(run.duel!.players.player);
  });

  it('stays strict: present but malformed v0.2 fields are rejected (the duel restarts from the ladder)', () => {
    const run = duelRun();
    const duel = run.duel!;
    const withPlayer = (patch: Record<string, unknown>) =>
      JSON.parse(JSON.stringify({ ...run, duel: { ...duel, players: { ...duel.players, player: { ...duel.players.player, ...patch } } } })) as unknown;
    const bad: Array<Record<string, unknown>> = [
      { talismans: 'none' },
      { talismans: [{ uid: 't1', defId: 'shrine_bloom', owner: 'player', exhausted: false }] }, // not a talisman
      { talismans: [{ uid: 't1', defId: 'removed_card', owner: 'player', exhausted: false }] },
      { pool: ['mana'] },
      { pool: 'any' },
      { extraTurns: -1 },
      { extraTurns: 1.5 },
      { extraTurns: null },
    ];
    for (const patch of bad) {
      const loaded = normalizeRun(withPlayer(patch))!;
      expect(loaded.stage, JSON.stringify(patch)).toBe('ladder');
      expect(loaded.duel).toBeNull();
    }
    // Control: valid values resume.
    expect(normalizeRun(withPlayer({ pool: ['any', 'tide'], extraTurns: 1 }))!.stage).toBe('duel');
  });
});
