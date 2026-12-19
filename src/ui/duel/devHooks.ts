/**
 * Dev-only hooks for the smoke scenes (plan 5.12): `window.__lotusDev`.
 *
 * Loaded only by smoke builds (`vite build --mode smoke`, see `src/main.tsx`): production
 * builds never import this module, so the bundle holds no `__lotusDev`. Scenes start from
 * hand-built duel fixtures and script the enemy through the real driver
 * (`driverScript`), so its decisions keep their beats and the bar, the Bud and the stops
 * behave exactly as in play.
 */
import { applyAction, createDuel, getCardDef, getOpponentDef, hasSay, whoMustAct } from '../../engine';
import type { AiStyle, DuelState, PlayerId } from '../../engine';
import { build } from '../../engine/testkit';
import type { BuildSpec } from '../../engine/testkit';
import { actions, devLoadDuel, getState, subscribe } from '../store';
import { cueStats, DUEL_CUES, resetCueStats } from './cues';
import { driverScript, pacingStats, wakeStats } from './hooks';
import { aiClient } from './aiClient';
import type { AiClient } from './aiClient';
import { resetPacingStats } from './driver';
import type { ScriptedEnemyAction } from './hooks';
import { buildScene } from '../art/scene';
import { loadSubjects } from '../art/subjects/registry';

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
  /**
   * Big decks (WP-21): the Till dawn fixture with 40-card-deck counts: after his scripted Cinder
   * Arrow he holds 10, his deck 33 and his Fallen pile 25 (six digits in the opponent chip), so
   * the stats row carries the widest chip, his recent plays and the Till dawn pill at once.
   */
  bigDecks: () => ({
    active: 'enemy',
    player: { hand: ['ember_flick'], shrines: shrines('shrine_ember', 2), deck: deckOf('shrine_ember'), spirits: ['mistveil_swan'] },
    enemy: {
      hand: ['cinder_arrow', ...deckOf('shrine_tide', 10)],
      shrines: [...shrines('shrine_ember', 2), ...shrines('shrine_tide', 1)],
      deck: deckOf('shrine_tide', 33),
      graveyard: deckOf('mistveil_swan', 25),
    },
  }),
  /**
   * Elite and boss bars (WP14-PHONE-06): his turn against an elite or a boss (the scene loads
   * it as Grandmother Hollyhock, then The Sunken Sovereign): the tier tag, his relic chip and
   * his ready energy pips share the name row, the Till dawn pill sits beside it. The relic keeps
   * its 28 px chip and 44 px pad; the name ellipsizes first.
   */
  eliteBar: () => eliteBarSpec('orchard_blessing'),
  bossBar: () => eliteBarSpec('deepwater_mirror'),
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
  /**
   * Decision beat, run 1: you end your turn; Old Ruo holds a Windsown trick it passes on.
   * Seamist Shawl neither draws nor harms, so his AI never casts it at your Dusk (4.2's row
   * allows Spurs, spirits, draw and removal there); Riding the Swell draws, and he casts it.
   */
  beatWindsown: () => beatSpec(['ec_ti_seamist_shawl']),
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
  /**
   * Spur gems on compact tiles (fix-p6): your main phase with ten spirits, every other one Where
   * the Bees Winter (a Spur), so at 360 the field goes compact and each gem's 44 px pad sits a
   * few px below its tile's middle. A tap on a tile's middle chooses it as an attacker; a tap
   * on the gem opens its Spur.
   */
  compactGems: () => ({
    player: {
      hand: [],
      shrines: shrines('shrine_bloom', 1),
      deck: deckOf('shrine_bloom'),
      spirits: Array.from({ length: 10 }, (_, i) => (i % 2 ? 'mistveil_swan' : 'bd_where_the_bees_winter')),
    },
    enemy: { hand: [], shrines: shrines('shrine_tide', 2), deck: deckOf('shrine_tide') },
  }),
  /**
   * Readability (WP-15): your main phase with an 11-card hand (LR-02: the fan compresses into
   * strips with 14 px pips and 12 px name tabs; the thumb-peek), an exhausted spirit that bows
   * (LR-04), one that just arrived (FC-20), two of a kind (LR-06's index dot), long names on the
   * tiles (LR-06), talismans (LR-08) and energy of three elements (LR-09).
   */
  readability: () => ({
    player: {
      hand: [
        'sparkcaller_imp',
        'mirrorlake_sovereign',
        'duskwing_bat',
        'night_of_fallen_petals',
        'sh_masquer_of_stolen_dreams',
        'cinder_arrow',
        'ember_flick',
        'sh_widowmother_of_the_hollow',
        'ti_hazefin_shark',
        'bd_lost_among_the_reeds',
        'ancient_lilyback',
      ],
      shrines: [...shrines('shrine_ember', 2), ...shrines('shrine_shade', 2), ...shrines('shrine_tide', 1, true)],
      talismans: ['bd_bone_wind_chime', 'ta_patient_water_clock'],
      deck: deckOf('shrine_ember'),
      spirits: [{ defId: 'mistveil_swan', exhausted: true }, { defId: 'sh_pale_lantern_drinker', arrivedThisTurn: true }, 'pillar_sage', 'pillar_sage', 'sh_widowmother_of_the_hollow'],
    },
    enemy: {
      // His turn (the scene scripts it): the Tide Shrine's line on the ticker (LR-07), a Swan
      // in his recent plays (FC-10), the turn banners in the phase bar (AF-10).
      hand: ['mistveil_swan', 'mistveil_swan', 'mistveil_swan', 'shrine_tide'],
      shrines: shrines('shrine_tide', 3),
      deck: deckOf('shrine_tide'),
      spirits: [{ defId: 'ti_hazefin_shark', exhausted: true }, 'mirrorlake_sovereign'],
    },
  }),
  /** End turn arming (FC-09): your main phase with a castable Handsown Mistveil Swan. */
  /**
   * Long names on whole hand cards (P10-ART-02): four rites, talismans and a spirit whose names
   * take three plaque lines on a narrow card. The name lines never meet the corner disc or the
   * P/T, and each sits on the face's own plaque.
   */
  longNames: () => ({
    player: {
      hand: ['ec_mu_march_of_the_hollow_pilgrims', 'st_oath_of_ten_thousand_stones', 'ec_sh_umbravore_the_lantern_eater', 'ta_teapot_of_second_steeping'],
      shrines: shrines('shrine_stone', 2),
      deck: deckOf('shrine_stone'),
    },
    enemy: { hand: [], shrines: shrines('shrine_tide', 2), deck: deckOf('shrine_tide') },
  }),
  longNames2: () => ({
    player: {
      hand: ['pr_the_great_returning', 'ec_ti_the_ebb_before_the_flood', 'st_helm_of_the_first_defender', 'ec_st_chant_of_unbroken_stone'],
      shrines: shrines('shrine_stone', 2),
      deck: deckOf('shrine_stone'),
    },
    enemy: { hand: [], shrines: shrines('shrine_tide', 2), deck: deckOf('shrine_tide') },
  }),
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

  /**
   * A Spur in your block step (5.7, R-P2; the P6 gate): his turn; he attacks with his Swan (the
   * scene scripts it). While you choose blocks, Where the Bees Winter's gem shows; its Spur gives
   * your Swan +1/+1, and back in the block step your Swan blocks his.
   */
  blockSpur: () => ({
    active: 'enemy',
    player: { hand: [], shrines: shrines('shrine_bloom', 1), deck: deckOf('shrine_bloom'), spirits: ['bd_where_the_bees_winter', 'mistveil_swan'] },
    enemy: { hand: [], shrines: shrines('shrine_tide', 2), deck: deckOf('shrine_tide'), spirits: ['mistveil_swan'] },
  }),

  // ---- WP-08 (5.6 combat, 5.12 round 2) ------------------------------------------------

  /**
   * Thicket block (5.6): his turn; he attacks with Scorchhorn Bison (5/3, Overgrow) and Mistveil
   * Swan (2/1, Drift). You join Needlecrown Saguaro (1/3, Nettle) and Too Tall to Argue With
   * (3/3) in a Thicket on the Bison ("Thicket ×2 · 5 vs 6"); Pillar Sage can't block the Swan
   * ("Needs Drift or Canopy to block it."). The Glimpse marks the outcome as you plan.
   */
  thicket: () => ({
    active: 'enemy',
    player: {
      hand: [],
      shrines: shrines('shrine_bloom', 2),
      deck: deckOf('shrine_bloom'),
      spirits: ['ec_bl_needlecrown_saguaro', 'ec_sh_hollowhorn_stalker', 'pillar_sage'],
    },
    enemy: { hand: [], shrines: shrines('shrine_ember', 2), deck: deckOf('shrine_ember'), spirits: ['em_scorchhorn_bison', 'mistveil_swan'] },
  }),
  /**
   * Rake (5.6, FC-05): your main phase. You plan Wildfire Wyrm (6/5, Overgrow) as an attacker,
   * tap `Attack ×1`; he blocks it with five spirits (two with Nettle). At your Brink the `Rake`
   * chip shows (6 < their lethal total), and the sheet scrolls inside at 360×640.
   */
  rake: () => ({
    player: { hand: [], shrines: shrines('shrine_ember', 2), deck: deckOf('shrine_ember'), spirits: ['wildfire_wyrm'] },
    enemy: {
      hand: [],
      shrines: shrines('shrine_bloom', 2),
      deck: deckOf('shrine_bloom'),
      spirits: ['ec_bl_needlecrown_saguaro', 'ec_bl_mossback_silverback', 'ec_sh_hollowhorn_stalker', 'pillar_sage', 'mistveil_swan'],
    },
  }),
  /** LR-03: an 8v8 board; he attacks with all eight and every attacker shows while you block. */
  eightByEight: () => ({
    active: 'enemy',
    player: {
      life: 40,
      hand: [],
      shrines: shrines('shrine_bloom', 2),
      deck: deckOf('shrine_bloom'),
      spirits: ['pillar_sage', 'ec_sh_hollowhorn_stalker', 'ec_bl_needlecrown_saguaro', 'mistveil_swan', 'pillar_sage', 'ec_sh_hollowhorn_stalker', 'ec_bl_needlecrown_saguaro', 'mistveil_swan'],
    },
    enemy: {
      hand: [],
      shrines: shrines('shrine_ember', 2),
      deck: deckOf('shrine_ember'),
      spirits: ['em_scorchhorn_bison', 'mistveil_swan', 'ec_sh_hollowhorn_stalker', 'pillar_sage', 'em_scorchhorn_bison', 'mistveil_swan', 'ec_sh_hollowhorn_stalker', 'pillar_sage'],
    },
  }),
  /**
   * Order sheet (5.4b, 5.12): his turn; he casts Cinder Arrow at your Ninelife Gravecat
   * (Perennial) beside Barrowlight Necromancer (a spirit falls: recall). Perennial and the recall
   * bud together and need an order: "Which unfurls first?", pre-filled Perennial first.
   */
  order: () => ({
    active: 'enemy',
    player: { hand: [], shrines: shrines('shrine_shade', 2), deck: deckOf('shrine_shade'), spirits: ['ec_sh_ninelife_gravecat', 'ec_sh_barrowlight_necromancer'] },
    enemy: { hand: ['cinder_arrow'], shrines: shrines('shrine_ember', 2), deck: deckOf('shrine_ember') },
  }),
  /**
   * Stake prompt (5.4d, 5.12): your main phase; you cast Cinder Arrow at Old Ruo (the card
   * anchors above the phase bar), or at his Pillar Sage (it moves off the target); he answers
   * with What the Heron Asks (Stake 2) through enemyAction; you tap Unfurl and the prompt asks.
   */
  stake: () => ({
    player: {
      hand: ['cinder_arrow', 'sap_surge'],
      shrines: [...shrines('shrine_ember', 2), ...shrines('shrine_bloom', 1), ...shrines('shrine_tide', 2)],
      deck: deckOf('shrine_ember'),
      spirits: ['pillar_sage'],
    },
    enemy: {
      hand: ['bd_what_the_heron_asks', 'bd_what_the_heron_asks'],
      shrines: shrines('shrine_tide', 4),
      deck: deckOf('shrine_tide'),
      spirits: ['pillar_sage'],
    },
  }),
  /**
   * Re-aim (5.4c, 5.12): your main phase; you cast The Gleaner (on arrival: destroy target
   * enemy spirit, power 2 or less) at his Mistveil Swan; he returns the Swan to his hand with
   * Receding Wave (enemyAction). Two targets are left: "Its target is gone: choose another".
   */
  reaim: () => ({
    player: { hand: ['hollow_reaper'], shrines: shrines('shrine_shade', 4), deck: deckOf('shrine_shade') },
    enemy: { hand: ['receding_wave'], shrines: shrines('shrine_tide', 3), deck: deckOf('shrine_tide'), spirits: ['mistveil_swan', 'pillar_sage', 'ec_bl_needlecrown_saguaro'] },
  }),
  /**
   * Trigger-only say (R-P11, 5.12): his turn ends; at your Dawn Pillar Sage's ability buds before
   * the draw, and you hold Sap Surge under Wide awake: "Dawn · before the draw", `Unfurl`.
   */
  dawnSay: () => ({
    active: 'enemy',
    phase: 'main2',
    player: { hand: ['sap_surge'], shrines: shrines('shrine_bloom', 2), deck: deckOf('shrine_bloom'), spirits: ['pillar_sage'] },
    enemy: { hand: [], shrines: shrines('shrine_ember', 2), deck: deckOf('shrine_ember') },
  }),
  /**
   * Ability rows (5.4a, 5.12): his turn. He casts Someone Brought Matches at you (its row wraps to
   * two lines at 360×640), then Elder Solcinder, whose arrival fells your three Greenlings: Barrowlight
   * Necromancer's three recalls bud as one "×3" row, with no order sheet. You hold Sap Surge under
   * Wide awake, so you see each moment.
   */
  abilityRows: () => ({
    active: 'enemy',
    player: {
      hand: ['sap_surge'],
      shrines: shrines('shrine_bloom', 2),
      deck: deckOf('shrine_bloom'),
      spirits: ['ec_sh_barrowlight_necromancer', 'token_sprout', 'token_sprout', 'token_sprout'],
    },
    enemy: { hand: ['sparkcaller_imp', 'elder_solcinder'], shrines: shrines('shrine_ember', 8), deck: deckOf('shrine_ember') },
  }),

  // ---- P4 fixes ------------------------------------------------------------------------

  /**
   * Rustle re-confirm (5.6, P4-RULES-01): your main phase; you plan Mistveil Swan and Pillar Sage
   * and tap `Attack ×2` holding nothing; at your Rustle he Cinder Arrows the Swan (enemyAction).
   * The Arrow buds, unfurls and Rustle closes inside his one action, yet the Sage stays planned
   * and waits for your confirm.
   */
  rustleConfirm: () => ({
    player: { hand: [], shrines: shrines('shrine_tide', 2), deck: deckOf('shrine_tide'), spirits: ['mistveil_swan', 'pillar_sage'] },
    enemy: { hand: ['cinder_arrow'], shrines: shrines('shrine_ember', 2), deck: deckOf('shrine_ember') },
  }),
  /**
   * Thickets at a row's ends (LR-03, P4-PROD-03): his turn; his five spirits fill one row edge to
   * edge at 390×844 and 360×640. He attacks with the Bisons at both ends; you put three blockers
   * on each, and neither "Thicket ×3" chip may run past the screen.
   */
  thicketEdge: () => ({
    active: 'enemy',
    player: {
      life: 40,
      hand: [],
      shrines: shrines('shrine_bloom', 2),
      deck: deckOf('shrine_bloom'),
      spirits: ['pillar_sage', 'pillar_sage', 'pillar_sage', 'ec_bl_needlecrown_saguaro', 'ec_bl_needlecrown_saguaro', 'ec_bl_needlecrown_saguaro'],
    },
    enemy: {
      hand: [],
      shrines: shrines('shrine_ember', 2),
      deck: deckOf('shrine_ember'),
      spirits: ['em_scorchhorn_bison', 'pillar_sage', 'pillar_sage', 'pillar_sage', 'em_scorchhorn_bison'],
    },
  }),

  // ---- WP-10 (SH-02's cue tour, AF-01/AF-02/AF-09 motion) ---------------------------------

  /**
   * Cue tour, casts: your main phase. You drag a Bloom shrine out (card.lift, shrine.play), then
   * cast Morning Nectar (energy.gain), Blackpetal Kiss at his Pillar Sage (debuff) and Kilnstrike
   * Blessing at Old Ruo (its 3 damage, then heal: you are at 14).
   */
  tourCast: () => ({
    player: {
      life: 14,
      hand: ['shrine_bloom', 'bl_morning_nectar', 'ec_sh_blackpetal_kiss', 'ec_mu_kilnstrike_blessing'],
      shrines: ['shrine_bloom', 'shrine_shade', 'shrine_ember', 'shrine_stone', 'shrine_tide'].map((id) => ({ defId: id, exhausted: false })),
      deck: deckOf('shrine_bloom'),
    },
    enemy: { hand: [], shrines: shrines('shrine_tide', 2), deck: deckOf('shrine_tide'), spirits: ['pillar_sage'] },
  }),
  /** Cue tour, a drop: you cast Blackpetal Kiss at his only spirit; he returns it with Receding Wave (enemyAction); the Kiss drops. */
  tourDrop: () => ({
    player: { hand: ['ec_sh_blackpetal_kiss'], shrines: shrines('shrine_shade', 2), deck: deckOf('shrine_shade') },
    enemy: { hand: ['receding_wave'], shrines: shrines('shrine_tide', 3), deck: deckOf('shrine_tide'), spirits: ['mistveil_swan'] },
  }),
  /** Cue tour, big moments: Second Moonrise (extraTurn), then The Great Returning (wheel). */
  tourTurns: () => ({
    player: { hand: ['pr_second_moonrise', 'pr_the_great_returning'], shrines: shrines('shrine_tide', 5), deck: deckOf('shrine_tide') },
    enemy: { hand: [], shrines: shrines('shrine_ember', 2), deck: deckOf('shrine_ember') },
  }),
  /** Cue tour, wilt: his main 2 with nothing to do; your deck is empty, so your Dawn draw wilts you. */
  tourWilt: () => ({
    active: 'enemy',
    phase: 'main2',
    player: { hand: [], shrines: shrines('shrine_tide', 2), deck: [] },
    enemy: { hand: [], shrines: shrines('shrine_ember', 2), deck: deckOf('shrine_ember') },
  }),
  /** Cue tour, a win: Old Ruo is at 2; your Cinder Arrow (3) wins (his life shows 0, AF-08) and the result card shows (AF-09). */
  tourWin: () => ({
    player: { hand: ['cinder_arrow'], shrines: [...shrines('shrine_ember', 2), ...shrines('shrine_tide', 1)], deck: deckOf('shrine_ember') },
    enemy: { life: 2, hand: [], shrines: shrines('shrine_tide', 2), deck: deckOf('shrine_tide') },
  }),
  /** Cue tour, a loss: his turn; you are at 2 and he casts Cinder Arrow at you (enemyAction). */
  tourLose: () => ({
    active: 'enemy',
    player: { life: 2, hand: [], shrines: shrines('shrine_tide', 2), deck: deckOf('shrine_tide') },
    enemy: { hand: ['cinder_arrow'], shrines: [...shrines('shrine_ember', 2), ...shrines('shrine_tide', 1)], deck: deckOf('shrine_ember') },
  }),
  /**
   * Combat motion (AF-01, AF-02, 6.8): your main phase; Scorchhorn Bison (5) and Wildfire Wyrm (6)
   * attack an empty board: two lunges at his portrait, one "-11" under it, a roll and a shake.
   */
  combatMotion: () => ({
    player: { hand: [], shrines: shrines('shrine_ember', 2), deck: deckOf('shrine_ember'), spirits: ['em_scorchhorn_bison', 'wildfire_wyrm'] },
    enemy: { hand: [], shrines: shrines('shrine_tide', 2), deck: deckOf('shrine_tide') },
  }),
  /**
   * Low life (AF-14): your main phase at 4 life. His Swan can't finish you, so the alarm is
   * low: the cracked heart, a faint vignette and the heartbeat. A shrine in your hand for the
   * FC-21 drag (the shrine row lights as its target).
   */
  lowLife: () => ({
    player: { life: 4, hand: ['shrine_ember', 'ember_flick'], shrines: shrines('shrine_ember', 2), deck: deckOf('shrine_ember') },
    enemy: { hand: [], shrines: shrines('shrine_tide', 2), deck: deckOf('shrine_tide'), spirits: ['mistveil_swan'] },
  }),
  /** Low life with lethal on the board (AF-14): his Scorchhorn Bison (5) could end the duel at 4. */
  lowLifeLethal: () => ({
    player: { life: 4, hand: ['ember_flick'], shrines: shrines('shrine_ember', 2), deck: deckOf('shrine_ember') },
    enemy: { hand: [], shrines: shrines('shrine_tide', 2), deck: deckOf('shrine_tide'), spirits: ['em_scorchhorn_bison'] },
  }),
};

/** A scene fixture's spec by name (for the unit tests that pin a scene's premise), or null. */
export function fixtureSpec(name: string): BuildSpec | null {
  return FIXTURES[name]?.() ?? null;
}

function eliteBarSpec(relic: string): BuildSpec {
  return {
    active: 'enemy',
    player: { hand: ['ember_flick'], shrines: shrines('shrine_ember', 2), deck: deckOf('shrine_ember'), spirits: ['mistveil_swan'] },
    enemy: {
      hand: ['cinder_arrow', 'cinder_arrow'],
      shrines: [...shrines('shrine_bloom', 3), ...shrines('shrine_tide', 3)],
      deck: deckOf('shrine_tide', 30),
      relics: [relic],
    },
  };
}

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

/** Ability batches seen budding since `resetCues` (each plays `bud.ability` once, 6.10). */
const abilityBatches = new Set<string>();
let batchesSeenIn: DuelState | null = null;

function watchSays(): void {
  subscribe(() => {
    const d = getState().run?.duel;
    if (d && d !== batchesSeenIn) {
      batchesSeenIn = d;
      for (const e of d.events ?? []) if (e.type === 'budAdded' && e.item.source.kind === 'trigger') abilityBatches.add(e.item.batch);
    }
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
  /** Drop the scripted decisions not yet taken (a scene's leftovers). */
  clearEnemyScript(): void {
    driverScript.script.length = 0;
  },
  /** Hold (or release) the enemy driver before its next decision. */
  holdEnemy(on: boolean): void {
    driverScript.hold = on;
  },
  /** Scripted decisions not yet taken. */
  pending: (): number => driverScript.script.length,
  getDuel: (): DuelState | null => getState().run?.duel ?? null,
  pacing: pacingStats,
  /** Zero the pacing counters (the perf trace reads only its own duel). */
  resetPacing: resetPacingStats,
  /** PF-01: where the AI's decisions ran (worker or in-thread), how many were dropped. */
  ai: (): { worker: number; thread: number; dropped: number; failures: number; usesWorker: boolean } => ({
    ...aiClient.stats,
    usesWorker: aiClient.usesWorker,
  }),
  /** PF-01: turn the AI worker off (the in-thread fallback) or back on. */
  aiWorker(on: boolean): void {
    aiClient.setWorkerEnabled(on);
  },
  /**
   * PF-01: an AI-vs-AI duel played through the duel screen's AI client, every decision in the
   * worker, then again with workers off (in-thread). Returns both action lists' fingerprints:
   * the in-thread fallback must play the same duel.
   */
  async aiSameDuel(seed: number, a = 'old_ruo', b = 'old_ruo'): Promise<{ worker: string; thread: string; actions: number; ended: boolean; viaWorker: number; viaThread: number }> {
    const before = { ...aiClient.stats };
    const play = async (client: AiClient) => {
      const p = getOpponentDef(a);
      const e = getOpponentDef(b);
      let s = createDuel({ seed, playerDeck: p.deck, enemyDeck: e.deck, playerLife: p.life, enemyLife: e.life, playerRelics: [], enemyRelics: [], first: 'enemy', freeMulligans: 1 });
      const styles: Record<PlayerId, AiStyle> = { player: p.aiStyle, enemy: e.aiStyle };
      const out: string[] = [];
      for (let i = 0; i < 3000 && s.phase !== 'ended'; i++) {
        const who = whoMustAct(s)!;
        const d = await client.decide(s, who, styles[who]);
        if (!d) throw new Error('a decision was dropped');
        out.push(JSON.stringify(d.action));
        s = applyAction(s, d.action);
      }
      return { text: out.join('\n'), n: out.length, ended: s.phase === 'ended' };
    };
    const w = await play(aiClient);
    const viaWorker = aiClient.stats.worker - before.worker;
    aiClient.setWorkerEnabled(false);
    let t: Awaited<ReturnType<typeof play>>;
    try {
      t = await play(aiClient);
    } finally {
      aiClient.setWorkerEnabled(true);
    }
    const viaThread = aiClient.stats.thread - before.thread;
    return { worker: hash(w.text), thread: hash(t.text), actions: w.n, ended: w.ended, viaWorker, viaThread };
  },
  /**
   * PF-01 / 2.5: an AI-vs-AI duel through the duel screen's AI client (the worker), timing each
   * decision from request to answer: those at decision beats (a say, a choice, the blocks) and
   * those at free steps. The perf trace runs it under the CPU throttle.
   */
  async aiTimes(seed: number, a = 'old_ruo', b = 'old_ruo'): Promise<{ beat: number[]; step: number[]; via: string[] }> {
    const p = getOpponentDef(a);
    const e = getOpponentDef(b);
    let s = createDuel({ seed, playerDeck: p.deck, enemyDeck: e.deck, playerLife: p.life, enemyLife: e.life, playerRelics: [], enemyRelics: [], first: 'player', freeMulligans: 1 });
    const styles: Record<PlayerId, AiStyle> = { player: p.aiStyle, enemy: e.aiStyle };
    const beat: number[] = [];
    const step: number[] = [];
    const via = new Set<string>();
    for (let i = 0; i < 3000 && s.phase !== 'ended'; i++) {
      const who = whoMustAct(s)!;
      const atBeat = s.choices[0]?.player === who || s.priority === who || (s.phase === 'declareBlockers' && s.active !== who);
      const d = await aiClient.decide(s, who, styles[who]);
      if (!d) throw new Error('a decision was dropped');
      via.add(d.via);
      (atBeat ? beat : step).push(Math.round(d.ms));
      s = applyAction(s, d.action);
    }
    return { beat, step, via: [...via] };
  },
  wakes: (): { saysOnTheirTurn: number; alerts: number; buzzes: number } => ({
    saysOnTheirTurn: says.onTheirTurn,
    alerts: wakeStats.alerts,
    buzzes: wakeStats.buzzes,
  }),
  /** The duel cue set of 6.10 (SH-02) the smoke's cue count checks. */
  cueIds: [...DUEL_CUES] as string[],
  /** How often each duel cue was asked for since `resetCues` (`bud.ability` once per batch). */
  cues: (): Record<string, number> => ({ ...cueStats }),
  resetCues: (): void => {
    resetCueStats();
    abilityBatches.clear();
  },
  /** Distinct ability batches that budded since `resetCues`. */
  abilityBatches: (): number => abilityBatches.size,
  /**
   * A drawn subject's marked boxes (a spirit's heads, a rite's main read) in scene units, once
   * the subject chunk is in (the reveal scenes check them against the cost pips: R2-ART-01).
   */
  artHeads: async (id: string): Promise<Array<[number, number, number, number]> | null> => {
    await loadSubjects();
    return buildScene(getCardDef(id)).subject.heads ?? null;
  },
};

/** A short fingerprint of a long text (FNV-1a). */
function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

declare global {
  interface Window {
    __lotusDev?: typeof dev;
  }
}

export function installDevHooks(): void {
  watchSays();
  window.__lotusDev = dev;
}
