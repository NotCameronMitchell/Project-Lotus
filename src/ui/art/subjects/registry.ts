/**
 * The subject registry (plan 7.2): which cards have a drawn subject, and the lazy
 * `art-subjects` chunk that holds the drawings and the rite motifs.
 *
 * The main chunk only knows the ids and their versions (SUBJECT_VERSIONS, a few
 * hundred bytes) and MOTIF_VERSION. Until the chunk arrives, those cards (and every
 * rite) render with the integration pass emoji, so there is never blank art; once it
 * loads, every listener re-renders (CardArt does). The service worker precaches the
 * chunk from the build manifest (it is a dynamic import), so it also loads offline.
 *
 * Adding a subject (WP-13): add its file under drawn/ (art-subjects.ts collects
 * every file there), and add its id here with version 1. Bump the version whenever the drawing
 * changes; it is part of the raster cache key. subjects.test.ts checks that this
 * list and the chunk agree.
 */
import { tryGetCardDef } from '../../../engine/db';
import type { SubjectChunk, SubjectDef } from './types';

/** Card id → drawing version, for every card with a drawn subject. */
export const SUBJECT_VERSIONS: Readonly<Record<string, number>> = {
  // the six subjects of the art spike (7.1), ported in WP-11
  sh_hushwing_owl: 2, // WP-20: lighter values and a back rim on its night scene
  templeback_elephant: 1,
  kilnborn_shaman: 1,
  blossom_matriarch: 1,
  tidecrown_serpent: 1,
  ta_patient_water_clock: 1,
  // WP-13: the mythics (7.2-3)
  pr_gardenmother_peacock: 1,
  pr_moonsinger_of_the_deep: 2, // P9-ART-02: placed clear of the cost pips
  pr_lamp_bound_bargainer: 3, // P9-ART-02: placed clear of the cost pips; Close 2 CONTENT-06: redrawn (hood, celadon lamp-censer)
  ec_bl_grandmother_neverfell: 2, // P9-ART-02: placed clear of the cost pips
  ec_sh_umbravore_the_lantern_eater: 3, // P9-ART-02: clear of the cost pips; WP-20: lighter values, back rim
  ec_em_bonfire_hearted_oni: 2, // P9-ART-02: placed clear of the cost pips
  ec_st_thousand_year_crane: 2, // P9-ART-02: placed clear of the cost pips
  ec_mu_lacquered_nesting_guardian: 1,
  pr_everspring_peach: 1,
  pr_tear_of_the_still_sea: 1,
  pr_midnight_inkstone: 1,
  pr_shard_of_the_noon_sun: 1,
  pr_first_coin_of_the_mountain: 1,
  pr_starpetal_offering: 1,
  pr_moonwell_revelation: 1,
  pr_second_moonrise: 1,
  pr_the_great_returning: 1,
  pr_starfall_inferno: 1,
  pr_silence_of_the_summit: 1,
  ec_ti_the_ebb_before_the_flood: 1,
  // WP-13: the Spur cards (10 new, 5 retrofits)
  bd_she_knows_the_ford: 1,
  bd_the_bell_that_says_wait: 1,
  bd_the_gourd_half_full: 1,
  bd_the_wick_trimmer: 2, // WP-20: lighter values and a back rim on its night scene
  bd_where_the_bees_winter: 1,
  bd_bone_wind_chime: 1,
  bd_okuma_sells_fireworks: 2, // WP-20: lighter values and a back rim on its night scene
  bd_the_brazier_keeps_faith: 1,
  bd_the_bridge_sitter: 1,
  bd_the_gong_that_holds: 1,
  ec_em_lanternfair_juggler: 1,
  everbud_sapling: 1,
  sh_mournscarab: 2, // WP-20: lighter values and a back rim on its night scene
  shrinegate_golem: 1,
  ti_coralward_crab: 1,
  // WP-13: modern objects and persons (7.2-3)
  ec_mu_the_hungering_standard: 1,
  ec_mu_wind_step_sandals: 1,
  em_dawnflare_horn: 1,
  st_helm_of_the_first_defender: 1,
  ta_doorstone_of_welcome: 1,
  ta_mourners_ledger: 1,
  ta_wanderers_satchel: 1,
  ta_warbanner_of_the_pyre: 1,
  token_pebble: 1,
  ec_sh_barrowlight_necromancer: 2, // WP-20: lighter values and a back rim on its night scene
  ec_st_ten_thousand_year_tortoise: 1,
  ec_ti_sandghost_crab: 1,
  ec_ti_veilfin_minnow: 1,
  riverborn_trickster: 1,
  shrine_gardener: 1,
  terrace_mason: 1,
  ti_pearlseeker_diver: 1,
  ec_em_coalknuckle_brawler: 1,
  ec_sh_dusk_debt_collector: 2, // WP-20: lighter values and a back rim on its night scene
  ec_st_beadcounting_novice: 1,
  ec_ti_foamborn_pilgrim: 1,
  em_flameblade_duelist: 2, // WP-20: lighter values and a back rim on its night scene
  em_pyre_dancer: 1,
  pactbound_shadow: 2, // WP-20: a halo behind the shadow and a back rim
  st_gatehouse_spearman: 1,
  bl_sapwell_dryad: 1,
  hollow_reaper: 2, // WP-20: a halo behind its dark cloak and a back rim
  lanternbearer_ghost: 1,
  lilypad_sage: 1,
  pillar_sage: 1,
  pyre_wraith: 1,
  sh_restless_revenant: 2, // WP-20: lighter armour, a halo behind the dark cape, a back rim
  sparkcaller_imp: 1,
  ti_foamcaller_mystic: 1,
  whirlpool_adept: 1,
  ec_em_cinderstep_adept: 1,
  ec_em_twinlance_outrider: 1,
  ec_sh_countess_of_the_unlit_hall: 1,
  ec_sh_gravemoor_troll: 1,
  ec_ti_rainchant_disciple: 1,
  em_ashcloak_zealot: 1,
  mu_gourdflame_specter: 2, // WP-20: lighter values and a back rim on its night scene
  sh_masquer_of_stolen_dreams: 2, // WP-20: lighter values and a back rim on its night scene
  sh_pale_lantern_drinker: 2, // WP-20: lighter values and a back rim on its night scene
  st_pebblefist_initiate: 2,
  // the rites that showed a person, a hand or a modern object (the P9 stop list and three
  // more; carry, main session after P9, item 5): drawn so no Apple emoji looks out of place
  ti_riding_the_swell: 2,
  st_call_of_the_mountain_path: 2,
  bd_mouth_of_the_koi: 2,
  ec_sh_blackpetal_kiss: 2,
  st_oath_of_ten_thousand_stones: 2,
  ec_sh_wake_for_the_unburied: 2,
  st_vow_of_shared_breath: 2,
  ec_em_afterimage_of_flame: 2,
  ec_mu_march_of_the_hollow_pilgrims: 2,
  ec_sh_gnawed_memory: 2,
  bl_mantle_of_moss: 2,
  ec_bl_trailfinders_call: 2,
  ec_bl_hornblast_of_the_wild: 2,
  ec_em_festival_dart: 2,
  sh_nightshade_anointing: 2,
  midnight_tithe: 2,
  mu_sparkseed_festival: 2,
  em_cinderstorm_revel: 2,
  seal_of_stillness: 2,
  mu_seal_the_barrow: 2,
  ec_sh_moonless_errand: 2,
  veil_of_river_mist: 2,
  ti_deepwell_insight: 2,
  oath_of_the_terraces: 2,
};

/**
 * The rite motifs' version (motifs/motifs.ts): bump it whenever a motif's drawing
 * changes. Every rite's raster key carries it, so players see the new motif at once.
 */
export const MOTIF_VERSION = 1;

/** Whether the card has a drawn subject (loaded or not). */
export function hasDrawnSubject(id: string): boolean {
  return Object.prototype.hasOwnProperty.call(SUBJECT_VERSIONS, id);
}

const riteIds = new Map<string, boolean>();

/** Whether the id is a rite of the registered game database (rites draw a motif from the chunk). */
export function isRiteId(id: string): boolean {
  let rite = riteIds.get(id);
  if (rite === undefined) {
    let def;
    try {
      def = tryGetCardDef(id);
    } catch {
      return false; // no database yet: ask again later
    }
    rite = def?.type === 'rite';
    riteIds.set(id, rite);
  }
  return rite;
}

/**
 * What the lazy chunk adds to the card's art, as a version tag: `s2` for a drawn
 * subject at version 2, `m1` for a rite motif, both for a drawn rite, '' for nothing.
 * The raster cache key carries it (raster.ts).
 */
export function chunkTag(id: string): string {
  const s = hasDrawnSubject(id) ? `s${SUBJECT_VERSIONS[id]}` : '';
  return isRiteId(id) ? `${s}m${MOTIF_VERSION}` : s;
}

/** Whether the card's art changes once the chunk arrives (a drawn subject or a rite motif). */
export function needsChunk(id: string): boolean {
  return hasDrawnSubject(id) || isRiteId(id);
}

let chunk: SubjectChunk | null = null;
let loading: Promise<SubjectChunk | null> | null = null;
const listeners = new Set<() => void>();

/** The loaded chunk, or null while it has not arrived. */
export function subjectChunk(): SubjectChunk | null {
  return chunk;
}

/** The card's drawn subject, if the chunk is loaded and the card has one. */
export function loadedSubject(id: string): SubjectDef | undefined {
  return chunk?.SUBJECTS[id];
}

/** Whether the chunk has arrived. */
export function subjectsLoaded(): boolean {
  return chunk !== null;
}

/** Calls `cb` once the chunk has loaded (right away if it already has). Returns an unsubscribe. */
export function onSubjectsLoaded(cb: () => void): () => void {
  if (chunk) {
    cb();
    return () => {};
  }
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** Use an already imported chunk (tests, the bench). */
export function setSubjectChunk(mod: SubjectChunk | null): void {
  chunk = mod;
  if (!mod) {
    loading = null;
    return;
  }
  const list = [...listeners];
  listeners.clear();
  for (const cb of list) cb();
}

/**
 * Load the `art-subjects` chunk once. Resolves to the chunk, or null if it failed
 * (offline without a precache); a later call tries again.
 */
export function loadSubjects(): Promise<SubjectChunk | null> {
  if (chunk) return Promise.resolve(chunk);
  if (!loading) {
    loading = import('./art-subjects')
      .then((mod) => {
        setSubjectChunk({ SUBJECTS: mod.SUBJECTS, MOTIFS: mod.MOTIFS, makeKit: mod.makeKit });
        return chunk;
      })
      .catch(() => {
        loading = null;
        return null;
      });
  }
  return loading;
}
