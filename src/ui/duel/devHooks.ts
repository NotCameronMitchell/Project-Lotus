/**
 * Dev-only hooks for the smoke scenes (plan 5.12): `window.__lotusDev`.
 *
 * Loaded only by smoke builds (`vite build --mode smoke`, see `src/main.tsx`): production
 * builds never import this module, so the bundle holds no `__lotusDev`. Scenes start from
 * hand-built duel fixtures and script the enemy through the real driver
 * (`driverScript`), so its decisions keep their beats and the bar, the Bud and the stops
 * behave exactly as in play.
 */
import { hasSay } from '../../engine';
import type { DuelState } from '../../engine';
import { build } from '../../engine/testkit';
import type { BuildSpec } from '../../engine/testkit';
import { actions, devLoadDuel, getState, subscribe } from '../store';
import { driverScript, pacingStats, wakeStats } from './hooks';
import type { ScriptedEnemyAction } from './hooks';

const shrines = (id: string, n: number, exhausted = false) => Array.from({ length: n }, () => ({ defId: id, exhausted }));
const deckOf = (id: string, n = 12) => Array.from({ length: n }, () => id);

/**
 * The scene fixtures (plan 5.12). Each is a duel against Old Ruo at a quiet moment; the
 * comments say what the scene does from there.
 */
const FIXTURES: Record<string, () => BuildSpec> = {
  /**
   * Bud scene: you cast Cinder Arrow at Old Ruo; he nips it (enemyAction); you still hold an
   * answer (Tea-Leaf Augury), so you get the say: "Old Ruo slips in!"; you tap Unfurl.
   */
  bud: () => ({
    player: {
      hand: ['cinder_arrow', 'ec_ti_tea_leaf_augury'],
      shrines: [...shrines('shrine_ember', 2), ...shrines('shrine_tide', 1)],
      deck: deckOf('shrine_ember'),
    },
    enemy: { hand: ['bd_lost_among_the_reeds'], shrines: shrines('shrine_tide', 2), deck: deckOf('shrine_tide') },
  }),
  /** Slip in: their main phase; you hold Ember Flick and tap Slip in; you are woken at Rustle. */
  slipIn: () => ({
    active: 'enemy',
    player: { hand: ['ember_flick'], shrines: shrines('shrine_ember', 2), deck: deckOf('shrine_ember') },
    enemy: { hand: [], shrines: shrines('shrine_tide', 3), deck: deckOf('shrine_tide'), spirits: ['mistveil_swan', 'ripple_mote'] },
  }),
  /** Till dawn: their main phase; they cast Cinder Arrow at your Swan (enemyAction); you are never woken. */
  tillDawn: () => ({
    active: 'enemy',
    player: { hand: ['ember_flick'], shrines: shrines('shrine_ember', 2), deck: deckOf('shrine_ember'), spirits: ['mistveil_swan'] },
    enemy: { hand: ['cinder_arrow'], shrines: [...shrines('shrine_ember', 2), ...shrines('shrine_tide', 1)], deck: deckOf('shrine_tide') },
  }),
  /** Light sleep: their turn, you hold no Windsown card: no stop at Rustle, Brink or Dusk. */
  lightSleep: () => ({
    active: 'enemy',
    player: { hand: ['mistveil_swan'], shrines: shrines('shrine_tide', 2), deck: deckOf('shrine_tide') },
    enemy: { hand: [], shrines: shrines('shrine_tide', 3), deck: deckOf('shrine_tide'), spirits: ['mistveil_swan'] },
  }),
  /** Spur scene: your main phase; Where the Bees Winter spurs +1/+1 onto your Mistveil Swan. */
  spur: () => ({
    player: { hand: [], shrines: shrines('shrine_bloom', 1), deck: deckOf('shrine_bloom'), spirits: ['bd_where_the_bees_winter', 'mistveil_swan'] },
    enemy: { hand: [], shrines: shrines('shrine_tide', 2), deck: deckOf('shrine_tide') },
  }),
  /** Decision beat, run 1: you end your turn; Old Ruo holds a Windsown trick it passes on. */
  beatWindsown: () => beatSpec(['ti_riding_the_swell']),
  /** Decision beat, run 2: the same, holding only a Handsown card (the same hand size). */
  beatNone: () => beatSpec(['mistveil_swan']),
  /**
   * Talisman Spur gems (P3-PROD-09): three talismans with Spurs (compact chips), so each chip
   * keeps a 44 px tap area beside its 44 px gem.
   */
  talismanGems: () => ({
    player: {
      hand: [],
      talismans: ['bd_bone_wind_chime', 'ta_patient_water_clock', 'ta_patient_water_clock'],
      shrines: [...shrines('shrine_shade', 3), ...shrines('shrine_bloom', 2)],
      deck: deckOf('shrine_shade'),
      spirits: ['mistveil_swan'],
    },
    enemy: { hand: [], shrines: shrines('shrine_tide', 2), deck: deckOf('shrine_tide') },
  }),
  /** End turn arming (FC-09): your main phase with a castable Handsown Mistveil Swan. */
  endTurnArm: () => ({
    player: { hand: ['mistveil_swan'], shrines: shrines('shrine_tide', 3), deck: deckOf('shrine_tide') },
    enemy: { hand: [], shrines: shrines('shrine_tide', 2), deck: deckOf('shrine_tide') },
  }),
  /**
   * Block bar (P3-PROD-02): his turn; two Mistveil Swans a side; he attacks with both (the
   * scene scripts it), so you block with "No blocks" and "Confirm blocks" in the bar.
   */
  block: () => ({
    active: 'enemy',
    player: { hand: [], shrines: shrines('shrine_tide', 2), deck: deckOf('shrine_tide'), spirits: ['mistveil_swan', 'mistveil_swan'] },
    enemy: { hand: [], shrines: shrines('shrine_tide', 2), deck: deckOf('shrine_tide'), spirits: ['mistveil_swan', 'mistveil_swan'] },
  }),
};

function beatSpec(enemyHand: string[]): BuildSpec {
  return {
    phase: 'main2',
    player: { hand: [], shrines: shrines('shrine_ember', 1, true), deck: deckOf('shrine_ember'), spirits: ['mistveil_swan'] },
    enemy: { hand: enemyHand, shrines: shrines('shrine_tide', 3), deck: deckOf('shrine_tide'), spirits: ['mistveil_swan'] },
  };
}

/** Bring the run to a duel stage through the store (a new run, first picks, the first duel). */
function ensureDuelStage(): void {
  if (!getState().run) actions.newRun();
  for (let i = 0; i < 200; i++) {
    const run = getState().run;
    if (!run) throw new Error('no run');
    if (run.stage === 'duel') return;
    if (run.stage === 'draft' && run.draft) actions.draftPick(run.draft.offer[0]);
    else if (run.stage === 'ladder') actions.startDuel();
    else throw new Error(`cannot reach a duel from the ${run.stage} stage`);
  }
  throw new Error('no duel after 200 steps');
}

/** The human's says on the enemy's turn since the last fixture (how often they were woken). */
const says = { onTheirTurn: 0, last: false };

function watchSays(): void {
  subscribe(() => {
    const d = getState().run?.duel;
    const now = !!d && d.active === 'enemy' && !d.winner && d.priority === 'player' && hasSay(d, 'player');
    if (now && !says.last) says.onTheirTurn++;
    says.last = now;
  });
}

export interface LoadOptions {
  /** The opponent (default Old Ruo). */
  opponentId?: string;
  /** Hold the enemy driver until `holdEnemy(false)`. */
  hold?: boolean;
}

const dev = {
  fixtures: Object.keys(FIXTURES),
  /** Load a fixture by name (or a whole DuelState) into a duel against Old Ruo. */
  loadFixture(fixture: string | DuelState, opts: LoadOptions = {}): DuelState {
    const duel = typeof fixture === 'string' ? build({ seed: 7, ...FIXTURES[fixture]?.() }) : fixture;
    if (typeof fixture === 'string' && !FIXTURES[fixture]) throw new Error(`unknown fixture "${fixture}"`);
    driverScript.script.length = 0;
    driverScript.hold = !!opts.hold;
    ensureDuelStage();
    devLoadDuel(duel, opts.opponentId ?? 'old_ruo');
    says.onTheirTurn = 0;
    says.last = false;
    wakeStats.alerts = 0;
    wakeStats.buzzes = 0;
    return duel;
  },
  /** Script the enemy's next decision (an action, or a function of the state at the decision). */
  enemyAction(action: ScriptedEnemyAction): number {
    driverScript.script.push(action);
    return driverScript.script.length;
  },
  /** Hold (or release) the enemy driver before its next decision. */
  holdEnemy(on: boolean): void {
    driverScript.hold = on;
  },
  /** Scripted decisions not yet taken. */
  pending: (): number => driverScript.script.length,
  getDuel: (): DuelState | null => getState().run?.duel ?? null,
  pacing: pacingStats,
  wakes: (): { saysOnTheirTurn: number; alerts: number; buzzes: number } => ({
    saysOnTheirTurn: says.onTheirTurn,
    alerts: wakeStats.alerts,
    buzzes: wakeStats.buzzes,
  }),
};

declare global {
  interface Window {
    __lotusDev?: typeof dev;
  }
}

export function installDevHooks(): void {
  watchSays();
  window.__lotusDev = dev;
}
