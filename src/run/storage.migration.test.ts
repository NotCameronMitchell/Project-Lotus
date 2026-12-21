import { readFileSync } from 'node:fs';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { chooseAiAction } from '../ai';
import { initGameDb } from '../data';
import { applyAction, MAX_BUD, MAX_TRIGGERS_PER_TURN, RESUME_PHASE, whoMustAct } from '../engine';
import type { BudItem, Choice, DuelState, Phase, PlayerId, ResumeStep, RunState } from '../engine';
import { draftPick, loadRun, newMeta, saveRun, startDuel, startRun } from './index';
import { normalizeMeta } from './meta';
import { migrateDuel, normalizeRun, validDuel } from './storage';

beforeAll(initGameDb);

/** A run saved mid-duel (current format). */
function duelRun(seed = 99): RunState {
  const meta = newMeta();
  let run = startRun(meta, seed, 0).run;
  while (run.stage === 'draft') run = draftPick(run, meta, run.draft!.offer[0]);
  run = startDuel(run, meta);
  expect(run.stage).toBe('duel');
  return run;
}

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const opp = (p: PlayerId): PlayerId => (p === 'player' ? 'enemy' : 'player');

/** One AI move for whoever must act (both seats midrange), or null once the duel is over. */
function step(s: DuelState): DuelState | null {
  const who = whoMustAct(s);
  if (!who || s.winner !== null) return null;
  return applyAction(s, chooseAiAction(s, who, 'midrange'));
}

/** Plays the duel out with the AI on both seats. */
function playOut(duel: DuelState): DuelState {
  let s = duel;
  for (let i = 0; i < 20000; i++) {
    const next = step(s);
    if (!next) return s;
    s = next;
  }
  throw new Error('duel did not end');
}

/** The first state seen in each phase while the AI plays the duel out. */
function statesByPhase(duel: DuelState): Map<Phase, DuelState> {
  const seen = new Map<Phase, DuelState>();
  let s: DuelState | null = duel;
  for (let i = 0; s && i < 20000; i++) {
    if (!seen.has(s.phase)) seen.set(s.phase, s);
    s = step(s);
  }
  return seen;
}

/**
 * The same (quiet) duel as v0.2 wrote it: version 1, no Bud, say, choice,
 * resume or per-turn fields, and combat with only attackers and blocks.
 */
function asV1(duel: DuelState): Record<string, unknown> {
  expect(duel.bud).toEqual([]);
  expect(duel.priority).toBeNull();
  expect(duel.choices).toEqual([]);
  const {
    bud: _b, priority: _p, passedBy: _pb, lastAdd: _la, freshEnemyBud: _f, lastUnfurled: _lu,
    choices: _c, resume: _r, turnTriggers: _t, ...rest
  } = duel;
  const combat = duel.combat && { attackers: duel.combat.attackers, blocks: duel.combat.blocks };
  return clone({ ...rest, version: 1, combat });
}

/**
 * The live duel as a v1 save loads: v1 had no per-turn ability count and no Wide-awake copy key,
 * so they load as 0 and null (round 2, WP-05). Neither changes an outcome: the valve is never
 * reached with real cards, and the copy key only moves where the human's stops fall.
 */
const asLoaded = (duel: DuelState): DuelState => ({ ...duel, turnTriggers: 0, lastUnfurled: null });

/**
 * A seed whose first block step has no talisman on either side (a v0.1 duel had
 * none). WP-21's 23-seed Sowing changed the drafted decks, so 4242 no longer fits.
 */
const V01_COMBAT_SEED = 4243;

/** The same duel as v0.1 wrote it: version 1, and players without talismans, pool and extraTurns. */
function asV01(duel: DuelState): Record<string, unknown> {
  const strip = (p: DuelState['players']['player']) => {
    const { talismans: _t, pool: _p, extraTurns: _e, ...rest } = p;
    return rest;
  };
  return { ...asV1(duel), players: { player: strip(duel.players.player), enemy: strip(duel.players.enemy) } };
}

describe('save migration (v0.1 duels)', () => {
  afterEach(() => saveRun(null));

  it('a v0.1 duel (no talismans / pool / extraTurns) is migrated with defaults and resumes', () => {
    const run = duelRun();
    const old = clone({ ...run, duel: asV01(run.duel!) }) as unknown;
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
    expect(migrateDuel(run.duel)).toBe(run.duel); // a version 2 duel: nothing to do, same object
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
      clone({ ...run, duel: { ...duel, players: { ...duel.players, player: { ...duel.players.player, ...patch } } } }) as unknown;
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

describe('save migration (v0.2 duels, version 1 -> 2)', () => {
  afterEach(() => saveRun(null));

  it('a v1 duel saved in each phase loads as v2, losslessly, and plays on to the same end', () => {
    const run = duelRun(4242);
    const phases = statesByPhase(run.duel!);
    // v0.2 had exactly these phases; the AI duel visits every one of them (and, with
    // Windsown cards or Spurs in hand, the v0.3 windows too, which v1 never saved).
    const v1Phases: Phase[] = ['mulligan', 'main1', 'declareAttackers', 'declareBlockers', 'main2', 'ended'];
    for (const p of v1Phases) expect(phases.has(p), p).toBe(true);
    for (const phase of v1Phases) {
      const duel = phases.get(phase)!;
      const v1 = asV1(duel);
      expect(validDuel(v1), phase).toBe(false); // strict without migration
      const loaded = normalizeRun(clone({ ...run, duel: v1 }))!;
      expect(loaded.stage, phase).toBe('duel');
      expect(loaded.duel!.version).toBe(2);
      expect(loaded.duel, phase).toEqual(asLoaded(duel));
      // And it continues: the loaded duel plays on exactly like the unsaved one.
      expect(asLoaded(playOut(loaded.duel!)), phase).toEqual(asLoaded(playOut(duel)));
    }
  });

  it('a v0.1 duel saved mid-combat takes both migrations', () => {
    // A v0.1 duel had no talismans, so the board must hold none (premise).
    const duel = statesByPhase(duelRun(V01_COMBAT_SEED).duel!).get('declareBlockers')!;
    expect(duel.players.player.talismans).toEqual([]);
    expect(duel.players.enemy.talismans).toEqual([]);
    const m = migrateDuel(asV01(duel));
    expect(validDuel(m)).toBe(true);
    expect(m).toEqual(asLoaded(duel));
  });

  it('fills the v2 fields and derives combat.blocked from the blocks', () => {
    const duel = statesByPhase(duelRun(4242).duel!).get('declareBlockers')!;
    const v1 = { ...asV1(duel), combat: { attackers: ['a1', 'a2'], blocks: { x: 'a2', y: 'a2' } } };
    const m = migrateDuel(v1) as DuelState;
    expect(m.version).toBe(2);
    expect(m.combat).toEqual({ attackers: ['a1', 'a2'], blocks: { x: 'a2', y: 'a2' }, blocked: ['a2'], rake: {}, second: null });
    expect(m.bud).toEqual([]);
    expect(m.priority).toBeNull();
    expect(m.passedBy).toBeNull();
    expect(m.lastAdd).toBeNull();
    expect(m.freshEnemyBud).toBe(false);
    expect(m.lastUnfurled).toBeNull();
    expect(m.choices).toEqual([]);
    expect(m.resume).toBeNull();
    expect(m.turnTriggers).toBe(0);
    // Other versions are not migrated (and fail validation).
    const v3 = { ...asV1(duel), version: 3 };
    expect(migrateDuel(v3)).toBe(v3);
    expect(validDuel(v3)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Frozen v0.2 saves (plan 2.4; R1 step 9 "the v1 fixtures load")
// ---------------------------------------------------------------------------

interface V1Fixture {
  phase: Phase;
  from: string;
  run: Record<string, unknown> & { duel: Record<string, unknown> & { log: Array<{ turn: number; text: string }> } };
}

/**
 * Run saves written by the v0.2 release itself, one per v0.2 phase. Unlike
 * `asV1` above, which rebuilds a v1 duel from whatever the current engine
 * plays, these never change with the engine, so a change that breaks real
 * v0.2 saves fails here.
 */
const V1_FIXTURES = (
  JSON.parse(readFileSync(new URL('./fixtures/v1-duels.json', import.meta.url), 'utf8')) as { saves: V1Fixture[] }
).saves;

/** v0.2's names of the six renamed keywords (plan 0b), retired from player-facing text. */
const RETIRED_KEYWORDS = /\b(Twofold|Daunting|Quickstrike|Vigil|Lifebond|Thorns)\b/;

describe('save migration (frozen v0.2 saves)', () => {
  afterEach(() => saveRun(null));

  it('a v0.2 save from each phase loads as v2, losslessly, re-saves, and plays on to the end', () => {
    const v1Phases: Phase[] = ['mulligan', 'main1', 'declareAttackers', 'declareBlockers', 'main2', 'ended'];
    expect(V1_FIXTURES.map((f) => f.phase).sort()).toEqual([...v1Phases].sort());
    for (const { phase, run } of V1_FIXTURES) {
      const v1 = run.duel;
      expect(v1.version, phase).toBe(1);
      expect(v1.phase, phase).toBe(phase);
      expect(validDuel(clone(v1)), phase).toBe(false); // strict without migration

      const loaded = normalizeRun(clone(run))!;
      expect(loaded.stage, phase).toBe('duel');
      // The rest of the run is untouched.
      expect({ ...loaded, duel: null }, phase).toEqual({ ...run, duel: null });
      const duel = loaded.duel!;
      expect(duel.version, phase).toBe(2);
      expect(validDuel(clone(duel)), phase).toBe(true);
      // Lossless: every v1 field keeps its value; the log keeps its lines and turns.
      const fields = duel as unknown as Record<string, unknown>;
      for (const [k, v] of Object.entries(v1)) {
        if (k !== 'version' && k !== 'combat' && k !== 'log') expect(fields[k], `${phase} ${k}`).toEqual(v);
      }
      expect(duel.combat && { attackers: duel.combat.attackers, blocks: duel.combat.blocks }, phase).toEqual(v1.combat);
      expect(duel.log.map((l) => l.turn), phase).toEqual(v1.log.map((l) => l.turn));

      // Saved again in the v2 format, it loads unchanged.
      saveRun(loaded);
      expect(loadRun(), phase).toEqual(loaded);

      // And it plays on to an ended duel with no engine error.
      const end = playOut(duel);
      expect(end.phase, phase).toBe('ended');
      expect(end.winner, phase).not.toBeNull();
    }
  });

  it('a migrated v0.2 log shows the renamed keywords and Replant, never the retired names', () => {
    let retired = 0;
    for (const { phase, run } of V1_FIXTURES) {
      const before = run.duel.log.map((l) => l.text);
      const after = normalizeRun(clone(run))!.duel!.log.map((l) => l.text);
      expect(after.filter((t) => RETIRED_KEYWORDS.test(t)), phase).toEqual([]);
      for (const [i, t] of before.entries()) {
        if (!RETIRED_KEYWORDS.test(t)) expect(after[i], phase).toBe(t);
        else retired++;
        // A Nettle prick keeps the tag the log sheet's icon looks for.
        if (t.endsWith('(Thorns).')) expect(after[i], phase).toBe(t.replace(/\(Thorns\)\.$/, '(Nettle).'));
      }
    }
    expect(retired).toBeGreaterThan(0); // the fixtures hold real retired-name lines

    // Every renamed keyword, whole words only, in a hand-made v1 log.
    const duel = statesByPhase(duelRun(4242).duel!).get('main1')!;
    const lines = [
      'Your Pebble gains Twofold.',
      "Enemy's Gloomhound gains Daunting this turn.",
      'Your Elk gains Quickstrike and Vigil this turn.',
      'Your Vigilant Owl gains Lifebond.',
      "Your Needlecrown Saguaro pricks Enemy's Sprout for 1 damage (Thorns).",
      'Your Elk attacks.',
      'You take a mulligan and draw 6 cards.',
    ];
    const v1 = { ...asV1(duel), log: lines.map((text) => ({ turn: 3, text })) };
    const m = migrateDuel(v1) as DuelState;
    expect(m.log).toEqual(
      [
        'Your Pebble gains Shears.',
        "Enemy's Gloomhound gains Looming this turn.",
        'Your Elk gains Whipcrack and Unbowed this turn.',
        'Your Vigilant Owl gains Heartsap.',
        "Your Needlecrown Saguaro pricks Enemy's Sprout for 1 damage (Nettle).",
        'Your Elk attacks.',
        'You replant and draw 6 cards.',
      ].map((text) => ({ turn: 3, text })),
    );
    expect(validDuel(m)).toBe(true);
    // v2 duels keep their log as it is.
    const v2 = { ...duel, log: [{ turn: 3, text: 'Your Pebble gains Twofold.' }] };
    expect(migrateDuel(v2)).toBe(v2);
  });
});

// ---------------------------------------------------------------------------
// Hand-built v2 states (plan 2.4)
// ---------------------------------------------------------------------------

let baseState: DuelState | null = null;

/** A quiet main1 state of a real duel, the base for the hand-built v2 states below. */
function base(): DuelState {
  baseState ??= statesByPhase(duelRun(4242).duel!).get('main1')!;
  expect(baseState.bud).toEqual([]);
  return clone(baseState);
}

let nextId = 900;
const freshId = () => `b${nextId++}`;

function cardItem(controller: PlayerId, defId: string, extra: Partial<BudItem> = {}): BudItem {
  const id = freshId();
  return { id, batch: id, controller, source: { kind: 'card', card: { uid: `c${id}`, defId, owner: controller } }, ...extra };
}

function ability(
  controller: PlayerId,
  defId: string,
  on: 'arrive' | 'fall' | 'attack' | 'dawn',
  batch: string,
  extra: Partial<BudItem> = {},
): BudItem {
  return { id: freshId(), batch, controller, source: { kind: 'trigger', on, uid: `u-${defId}`, defId }, ...extra };
}

/** `s` with something budding: the given Bud, `priority` holding the say (the other player passed or added last). */
function budding(s: DuelState, bud: BudItem[], priority: PlayerId = s.active, extra: Partial<DuelState> = {}): DuelState {
  return { ...clone(s), bud, priority, passedBy: opp(priority), lastAdd: null, ...extra };
}

/** Stake prompt: the player's Cinder Arrow faces the enemy's Nip, already in the enemy's Fallen pile (R-N3). */
function staking(s: DuelState, patch: Partial<Extract<Choice, { kind: 'stake' }>> = {}): DuelState {
  const target = cardItem('player', 'cinder_arrow', { target: { kind: 'player', player: 'enemy' } });
  const d = budding(s, [target], 'player');
  d.players.enemy.graveyard.push({ uid: 'nip-card', defId: 'ember_flick', owner: 'enemy' });
  d.choices = [
    { kind: 'stake', player: 'player', id: target.id, amount: 2, by: 'enemy', nipUid: 'nip-card', nipDefId: 'ember_flick', ...patch },
  ];
  return d;
}

/** A window: rustle, NAP first (plan 1.2), with combat open. */
function rustle(s: DuelState): DuelState {
  return {
    ...clone(s),
    phase: 'rustle',
    combat: { attackers: [], blocks: {}, blocked: [], rake: {}, second: null },
    priority: opp(s.active),
    passedBy: s.active,
  };
}

/** A trigger-only say for `resume` (R-P11): its phase, combat in a combat phase, AP first. */
function resuming(s: DuelState, resume: ResumeStep): DuelState {
  const phase = RESUME_PHASE[resume];
  const combat =
    phase === 'declareAttackers' || phase === 'brink'
      ? { attackers: [], blocks: {}, blocked: [], rake: {}, second: resume === 'damage2' ? [] : null }
      : null;
  const item = ability(s.active, 'duskwing_bat', 'fall', '');
  item.batch = item.id;
  return budding(s, [item], s.active, { phase, combat, resume, passedBy: null });
}

/** Two of the player's abilities from one flush, and their order choice (R-G8). */
function ordering(s: DuelState): { d: DuelState; ids: string[] } {
  const a = ability('player', 'tidecrown_serpent', 'arrive', '');
  a.batch = a.id;
  const b = ability('player', 'duskwing_bat', 'fall', a.id);
  const d = budding(s, [a, b], s.active);
  const ids = [b.id, a.id];
  d.choices = [{ kind: 'order', player: 'player', ids }];
  return { d, ids };
}

/** An unaimed Hollow Reaper ability with its aim choice open (R-G9). */
function aiming(s: DuelState): DuelState {
  const it = ability('player', 'hollow_reaper', 'arrive', '');
  it.batch = it.id;
  const d = budding(s, [it], s.active);
  d.choices = [{ kind: 'aim', player: 'player', id: it.id, targets: [{ kind: 'spirit', uid: 'e1' }, { kind: 'spirit', uid: 'e2' }] }];
  return d;
}

/** A v0.3.0 save made mid-duel while the player has an open choice (R2, plan 8.1 step 9). */
interface V030Fixture {
  kind: Choice['kind'];
  from: string;
  meta: unknown;
  run: RunState;
  end: {
    winner: PlayerId | null;
    turn: number;
    actions: number;
    life: Record<PlayerId, number>;
    logLines: number;
    lastLog: string[];
  };
}

/** Made by v0.3.0 itself (commit 626d97f), with how v0.3.0 played each duel on. Frozen. */
const V030_FIXTURES = (
  JSON.parse(readFileSync(new URL('./fixtures/v030-open-choices.json', import.meta.url), 'utf8')) as { saves: V030Fixture[] }
).saves;

describe('save migration (frozen v0.3.0 saves with an open choice)', () => {
  afterEach(() => saveRun(null));

  it('loads unchanged, keeps the choice open, and plays on to the end v0.3.0 reached', () => {
    expect(V030_FIXTURES.map((f) => f.kind).sort()).toEqual(['order', 'stake']);
    for (const f of V030_FIXTURES) {
      const raw = f.run;
      expect(raw.duel!.version, f.kind).toBe(2);
      expect(validDuel(clone(raw.duel)), f.kind).toBe(true);
      const loaded = normalizeRun(clone(raw))!;
      expect(loaded, f.kind).toEqual(raw);
      const duel = loaded.duel!;
      expect(duel.choices[0], f.kind).toMatchObject({ kind: f.kind, player: 'player' });
      expect(whoMustAct(duel), f.kind).toBe('player');
      // The meta loads as it was saved (seen notes empty, so What's new shows once).
      expect(normalizeMeta(clone(f.meta)), f.kind).toEqual(f.meta);
      // Saved again by v0.3.1, it loads unchanged.
      saveRun(loaded);
      expect(loadRun(), f.kind).toEqual(loaded);
      // And the AI plays it on to exactly the end v0.3.0 reached: same rules, same choices.
      let s = duel;
      let actions = 0;
      for (let next = step(s); next; next = step(s)) {
        s = next;
        actions += 1;
      }
      expect(
        {
          winner: s.winner,
          turn: s.turn,
          actions,
          life: { player: s.players.player.life, enemy: s.players.enemy.life },
          logLines: s.log.length,
          lastLog: s.log.slice(-3).map((l) => l.text),
        },
        f.kind,
      ).toEqual(f.end);
    }
  });
});

describe('validDuel (v2 states with the Bud, says and choices)', () => {
  afterEach(() => saveRun(null));

  function roundTrips(duel: DuelState, label: string): void {
    expect(validDuel(clone(duel)), label).toBe(true);
    const run = { ...duelRun(4242), duel };
    saveRun(run);
    const loaded = loadRun()!;
    expect(loaded.stage, label).toBe('duel');
    expect(loaded.duel, label).toEqual(duel);
  }

  it('accepts and round-trips well-formed v2 states', () => {
    const s = base();
    roundTrips(s, 'quiet main1');
    roundTrips(rustle(s), 'empty window');
    const arrow = cardItem(s.active, 'cinder_arrow', { target: { kind: 'player', player: opp(s.active) } });
    roundTrips(budding(s, [arrow], opp(s.active), { lastAdd: s.active }), 'a cast budding');
    roundTrips(ordering(s).d, 'order choice');
    roundTrips(aiming(s), 'aim choice');
    roundTrips(staking(s), 'stake choice');
    for (const r of Object.keys(RESUME_PHASE) as ResumeStep[]) roundTrips(resuming(s, r), `resume ${r}`);
    // Keyword abilities: Nettle's prick with its record, Perennial, Riteflare.
    const prick: BudItem = {
      id: 'b820',
      batch: 'b820',
      controller: 'player',
      source: {
        kind: 'trigger', on: 'prick', uid: 'u-sag', defId: 'ec_bl_needlecrown_saguaro', builtin: 'thorns',
        prick: { hit: 'x', venom: false, heartsap: true },
      },
    };
    const perennial: BudItem = {
      id: 'b821',
      batch: 'b821',
      controller: 'player',
      source: { kind: 'trigger', on: 'fall', uid: 'u-rose', defId: 'ec_bl_hedgerow_rose', builtin: 'perennial' },
    };
    const kindle: BudItem = {
      id: 'b822',
      batch: 'b822',
      controller: 'enemy',
      source: { kind: 'trigger', on: 'riteCast', uid: 'u-brawler', defId: 'ec_em_coalknuckle_brawler', builtin: 'kindle' },
    };
    roundTrips(budding(s, [prick, perennial, kindle]), 'keyword abilities');
    // A batch whose first item already unfurled, holding an ability aimed at cast time.
    const aimed = ability('enemy', 'hollow_reaper', 'arrive', 'b700', { target: { kind: 'spirit', uid: 'p1' } });
    roundTrips(budding(s, [aimed, ability('enemy', 'duskwing_bat', 'fall', 'b700')]), 'batch in progress');
    // Brink with a two-step damage list, a Rake split and the blocked list.
    const brink: DuelState = {
      ...clone(s),
      phase: 'brink',
      priority: s.active,
      passedBy: null,
      combat: {
        attackers: ['a'],
        blocks: { b: 'a', c: 'a' },
        blocked: ['a'],
        rake: { a: { blockers: { b: 2, c: 1 }, toPlayer: 0 } },
        second: ['a'],
      },
    };
    roundTrips(brink, 'brink');
    // At the caps: twelve cards plus an ability, and the per-turn ability count at its limit.
    const many = Array.from({ length: MAX_BUD }, () => cardItem('player', 'ember_flick'));
    const extra = ability('enemy', 'duskwing_bat', 'fall', 'b999');
    roundTrips(budding(s, [...many, extra], 'player', { turnTriggers: MAX_TRIGGERS_PER_TURN }), 'caps');
  });

  it('rejects malformed v2 states', () => {
    const s = base();
    const cases: Array<[string, unknown]> = [];
    const bad = (label: string, d: unknown) => cases.push([label, d]);
    const flick = () => cardItem('player', 'ember_flick');
    const bat = (batch: string) => ability('player', 'duskwing_bat', 'fall', batch);

    // Version and fields.
    bad('version 1', { ...s, version: 1 });
    bad('unknown phase', { ...s, phase: 'upkeep' });
    bad('bud not a list', { ...s, bud: 'x' });
    bad('choices missing', { ...s, choices: undefined });
    bad('turnTriggers above the cap', { ...s, turnTriggers: MAX_TRIGGERS_PER_TURN + 1 });
    bad('turnTriggers negative', { ...s, turnTriggers: -1 });
    bad('turnTriggers fractional', { ...s, turnTriggers: 1.5 });
    bad('freshEnemyBud not a boolean', { ...s, freshEnemyBud: 'no' });
    bad('lastUnfurled not a string', { ...s, lastUnfurled: 3 });
    bad('lastAdd not a player', { ...s, lastAdd: 'both' });

    // Bud items.
    bad('unknown card on the Bud', budding(s, [cardItem('player', 'removed_card')]));
    bad('a shrine on the Bud', budding(s, [cardItem('player', 'shrine_bloom')]));
    bad('item without batch', budding(s, [{ ...flick(), batch: undefined as unknown as string }]));
    bad('duplicate item ids', budding(s, [{ ...flick(), id: 'dup' }, { ...flick(), id: 'dup' }]));
    bad('unknown trigger kind', budding(s, [{ ...bat('b1'), source: { kind: 'trigger', on: 'upkeep' as 'fall', uid: 'u', defId: 'duskwing_bat' } }]));
    bad('an ability its card lacks', budding(s, [ability('player', 'duskwing_bat', 'arrive', 'b1')]));
    const keywordItem = (source: BudItem['source']): BudItem => ({ id: 'p', batch: 'p', controller: 'player', source });
    bad('prick without its record', budding(s, [keywordItem({ kind: 'trigger', on: 'prick', uid: 'u', defId: 'ec_bl_needlecrown_saguaro', builtin: 'thorns' })]));
    bad(
      'prick from a card without Nettle',
      budding(s, [keywordItem({ kind: 'trigger', on: 'prick', uid: 'u', defId: 'duskwing_bat', builtin: 'thorns', prick: { hit: 'x', venom: false, heartsap: false } })]),
    );
    bad('prick record on another ability', budding(s, [{ ...bat('b1'), source: { kind: 'trigger', on: 'fall', uid: 'u', defId: 'duskwing_bat', prick: { hit: 'x', venom: false, heartsap: false } } }]));
    bad('builtin on the wrong trigger', budding(s, [keywordItem({ kind: 'trigger', on: 'fall', uid: 'u', defId: 'ec_em_coalknuckle_brawler', builtin: 'kindle' })]));
    bad('a Spur its card does not print', budding(s, [keywordItem({ kind: 'spur', uid: 'u', defId: 'duskwing_bat', index: 0 })]));
    bad('bad target ref', budding(s, [cardItem('player', 'cinder_arrow', { target: { kind: 'shrine', uid: 'x' } as never })]));
    bad('batch split in two', budding(s, [bat('bA'), bat('bB'), bat('bA')]));
    bad('more cards than the Bud holds', budding(s, Array.from({ length: MAX_BUD + 1 }, flick)));
    bad('unaimed ability without its aim choice', budding(s, [ability('player', 'hollow_reaper', 'arrive', 'b1')]));

    // Who holds the say.
    bad('say held in a quiet free step', { ...s, priority: s.active });
    bad('window without a say', { ...rustle(s), priority: null, passedBy: null });
    bad('Bud without a say', { ...budding(s, [flick()]), priority: null, passedBy: null });
    bad('passedBy is the player holding the say', { ...rustle(s), passedBy: opp(s.active) });
    bad('passedBy without a say', { ...s, passedBy: 'player' });
    bad('budding in the mulligan', { ...budding(s, [flick()]), phase: 'mulligan' });
    bad('budding after the end', { ...budding(s, [flick()]), phase: 'ended', winner: 'player' });

    // Choices.
    const { d: ord, ids } = ordering(s);
    bad('order ids not on the Bud', { ...ord, choices: [{ kind: 'order', player: 'player', ids: [ids[0], 'b-gone'] }] });
    bad('order of the other player', { ...ord, choices: [{ kind: 'order', player: 'enemy', ids }] });
    bad('order with a repeated id', { ...ord, choices: [{ kind: 'order', player: 'player', ids: [ids[0], ids[0]] }] });
    bad('empty order', { ...ord, choices: [{ kind: 'order', player: 'player', ids: [] }] });
    const three = budding(s, [bat('bR'), bat('bR'), bat('bR')]);
    bad('order run not contiguous', { ...three, choices: [{ kind: 'order', player: 'player', ids: [three.bud[0].id, three.bud[2].id] }] });
    const mixed = budding(s, [bat('bX'), bat('bY')]);
    bad('order across batches', { ...mixed, choices: [{ kind: 'order', player: 'player', ids: mixed.bud.map((b) => b.id) }] });
    const withCard = budding(s, [{ ...flick(), batch: 'bZ' }, bat('bZ')]);
    bad('order including a card', { ...withCard, choices: [{ kind: 'order', player: 'player', ids: withCard.bud.map((b) => b.id) }] });
    const aim = aiming(s);
    const aimChoice = aim.choices[0] as Extract<Choice, { kind: 'aim' }>;
    bad('aim item already aimed', { ...aim, bud: [{ ...aim.bud[0], target: { kind: 'spirit', uid: 'e1' } }] });
    bad('aim of the other player', { ...aim, choices: [{ ...aimChoice, player: 'enemy' }] });
    bad('aim id not on the Bud', { ...aim, choices: [{ ...aimChoice, id: 'b-gone' }] });
    bad('aim without targets', { ...aim, choices: [{ ...aimChoice, targets: [] }] });
    const cardAim = budding(s, [flick()]);
    bad('aim at a card item', { ...cardAim, choices: [{ kind: 'aim', player: 'player', id: cardAim.bud[0].id, targets: aimChoice.targets }] });
    bad('stake item of the other player', staking(s, { player: 'enemy' }));
    bad('stake of nothing', staking(s, { amount: 0 }));
    bad('stake id not on the Bud', staking(s, { id: 'b-gone' }));
    bad('stake Nip not in the Fallen pile', staking(s, { nipUid: 'elsewhere' }));
    bad("stake Nip in the wrong player's Fallen pile", staking(s, { by: 'player' }));
    bad('stake Nip of another card', staking(s, { nipDefId: 'cinder_arrow' }));
    bad('unknown choice kind', { ...ord, choices: [{ kind: 'guess', player: 'player', ids }] });

    // Trigger-only says.
    bad('resume with an empty Bud', { ...resuming(s, 'draw'), bud: [], priority: null, passedBy: null });
    bad('resume in the wrong phase', { ...resuming(s, 'cleanup'), phase: 'main2' });
    bad('resume draw in brink', { ...resuming(s, 'damage2'), resume: 'draw' });
    bad('unknown resume', { ...resuming(s, 'draw'), resume: 'upkeep' });

    // Combat.
    bad('window without combat', { ...rustle(s), combat: null });
    bad('combat outside the combat phases', { ...s, combat: { attackers: [], blocks: {}, blocked: [], rake: {}, second: null } });
    bad('combat without blocked', { ...rustle(s), combat: { attackers: [], blocks: {}, rake: {}, second: null } });
    bad('combat.second not a list', { ...rustle(s), combat: { attackers: [], blocks: {}, blocked: [], rake: {}, second: 'a' } });
    bad('malformed Rake split', {
      ...rustle(s),
      combat: { attackers: ['a'], blocks: {}, blocked: [], rake: { a: { blockers: { b: -1 }, toPlayer: 0 } }, second: null },
    });

    for (const [label, d] of cases) expect(validDuel(clone(d)), label).toBe(false);
  });

  it('a save with a corrupted Bud or choice restarts the duel from the ladder', () => {
    const s = base();
    const { d: ord } = ordering(s);
    const broken: Array<[string, unknown]> = [
      ['garbage item', { ...s, bud: [{ nonsense: true }], priority: s.active }],
      ['bud not a list', { ...s, bud: {} }],
      ['choice ids off the Bud', { ...ord, choices: [{ kind: 'order', player: 'player', ids: ['b-gone'] }] }],
    ];
    for (const [label, duel] of broken) {
      const loaded = normalizeRun(clone({ ...duelRun(4242), duel }))!;
      expect(loaded.stage, label).toBe('ladder');
      expect(loaded.duel, label).toBeNull();
    }
    // Control: the intact state resumes.
    expect(normalizeRun(clone({ ...duelRun(4242), duel: ord }))!.stage).toBe('duel');
  });

  it('a v2 duel saved in a window round-trips and plays on to the same end', () => {
    const w = rustle(base());
    const run = { ...duelRun(4242), duel: w };
    saveRun(run);
    const loaded = loadRun()!;
    expect(loaded).toEqual(run);
    // Both players pass (two passes close an empty window) and the duel goes on.
    const after = playOut(loaded.duel!);
    expect(after.winner).not.toBeNull();
    expect(after).toEqual(playOut(w));
  });
});
