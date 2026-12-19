/**
 * The cards that get a drawn subject in Drop 2 (plan 7.2 step 3, WP-13), by the
 * reason they were picked. Tests and the gallery read it; the game does not (the
 * registry's SUBJECT_VERSIONS is what renders).
 *
 * - the 20 mythics (no mythic may show an emoji subject);
 * - the cards whose emoji is a face or a person (the emoji differs most between
 *   vendors there, and often does not match the card);
 * - modern objects that do not fit the world (a curling stone for a pebble, a
 *   school backpack, a top hat);
 * - the 10 new Spur cards and the 6 Spur retrofits;
 * - the rites whose emoji is a person, a hand or a modern object (lips, a surfer, a
 *   padlock, a map, a test tube), which look out of place on Apple emoji (7.4). They
 *   are the 21 of the Drop 2 stop list (carry notes, P9-ART-04), Veil of River Mist
 *   (a city's fog bridge), Deepwell Insight (a plastic bucket) and Oath of the
 *   Terraces (two national flags). The other rites keep their emoji over the drawn
 *   motif. R2's census (R2-ART-03) found ten more cards on an emoji that is a face, a
 *   UI symbol or a modern object; they are on V03X_STOP_LIST, for v0.3.x.
 *
 * A card in a list without a drawing yet is one the time-box (K12) moved to v0.3.x
 * with 7.2 step 7; subjects.test.ts names them, so the list stays honest.
 */
export const SUBJECT_TARGETS = {
  mythic: [
    'pr_gardenmother_peacock',
    'pr_moonsinger_of_the_deep',
    'pr_lamp_bound_bargainer',
    'ec_bl_grandmother_neverfell',
    'ec_sh_umbravore_the_lantern_eater',
    'ec_em_bonfire_hearted_oni',
    'ec_st_thousand_year_crane',
    'ec_mu_lacquered_nesting_guardian',
    'pr_everspring_peach',
    'pr_tear_of_the_still_sea',
    'pr_midnight_inkstone',
    'pr_shard_of_the_noon_sun',
    'pr_first_coin_of_the_mountain',
    'pr_starpetal_offering',
    'pr_moonwell_revelation',
    'pr_second_moonrise',
    'pr_the_great_returning',
    'pr_starfall_inferno',
    'pr_silence_of_the_summit',
    'ec_ti_the_ebb_before_the_flood',
  ],
  spur: [
    // the 10 new Spur cards (plan 3.2)
    'bd_where_the_bees_winter',
    'bd_the_gourd_half_full',
    'bd_she_knows_the_ford',
    'bd_the_bell_that_says_wait',
    'bd_the_wick_trimmer',
    'bd_bone_wind_chime',
    'bd_okuma_sells_fireworks',
    'bd_the_brazier_keeps_faith',
    'bd_the_bridge_sitter',
    'bd_the_gong_that_holds',
    // the 6 retrofits (plan 3.3)
    'everbud_sapling',
    'shrinegate_golem',
    'ti_coralward_crab',
    'sh_mournscarab',
    'ta_patient_water_clock',
    'ec_em_lanternfair_juggler',
  ],
  person: [
    'kilnborn_shaman',
    'whirlpool_adept',
    'pactbound_shadow',
    'lanternbearer_ghost',
    'hollow_reaper',
    'sparkcaller_imp',
    'pillar_sage',
    'lilypad_sage',
    'pyre_wraith',
    'bl_sapwell_dryad',
    'ti_foamcaller_mystic',
    'sh_restless_revenant',
    'sh_pale_lantern_drinker',
    'sh_masquer_of_stolen_dreams',
    'em_pyre_dancer',
    'em_ashcloak_zealot',
    'em_flameblade_duelist',
    'st_pebblefist_initiate',
    'st_gatehouse_spearman',
    'ec_ti_rainchant_disciple',
    'ec_ti_foamborn_pilgrim',
    'ec_sh_dusk_debt_collector',
    'ec_sh_gravemoor_troll',
    'ec_sh_countess_of_the_unlit_hall',
    'ec_em_coalknuckle_brawler',
    'ec_em_cinderstep_adept',
    'ec_em_twinlance_outrider',
    'ec_st_beadcounting_novice',
    'mu_gourdflame_specter',
  ],
  modern: [
    'token_pebble',
    'riverborn_trickster',
    'shrine_gardener',
    'terrace_mason',
    'ti_pearlseeker_diver',
    'ec_ti_veilfin_minnow',
    'ec_ti_sandghost_crab',
    'ec_sh_barrowlight_necromancer',
    'ec_st_ten_thousand_year_tortoise',
    'ta_wanderers_satchel',
    'ta_mourners_ledger',
    'ta_warbanner_of_the_pyre',
    'ta_doorstone_of_welcome',
    'st_helm_of_the_first_defender',
    'ec_mu_the_hungering_standard',
    'ec_mu_wind_step_sandals',
    'em_dawnflare_horn',
  ],
  /** rites whose emoji looks out of place on an iPhone (see above); each is drawn, over its motif */
  rite: [
    'ti_riding_the_swell',
    'st_call_of_the_mountain_path',
    'bd_mouth_of_the_koi',
    'ec_sh_blackpetal_kiss',
    'st_oath_of_ten_thousand_stones',
    'ec_sh_wake_for_the_unburied',
    'st_vow_of_shared_breath',
    'ec_em_afterimage_of_flame',
    'ec_mu_march_of_the_hollow_pilgrims',
    'ec_sh_gnawed_memory',
    'bl_mantle_of_moss',
    'ec_bl_trailfinders_call',
    'ec_bl_hornblast_of_the_wild',
    'ec_em_festival_dart',
    'sh_nightshade_anointing',
    'midnight_tithe',
    'mu_sparkseed_festival',
    'em_cinderstorm_revel',
    'seal_of_stillness',
    'mu_seal_the_barrow',
    'ec_sh_moonless_errand',
    'veil_of_river_mist',
    'ti_deepwell_insight',
    'oath_of_the_terraces',
  ],
  /** the art spike's six (7.1), ported by WP-11; two are also in the lists above */
  spike: ['sh_hushwing_owl', 'templeback_elephant', 'kilnborn_shaman', 'blossom_matriarch', 'tidecrown_serpent', 'ta_patient_water_clock'],
} as const satisfies Record<string, readonly string[]>;

/** Every target id, once. */
export const ALL_TARGETS: readonly string[] = [...new Set(Object.values(SUBJECT_TARGETS).flat())];

/**
 * Targets still on the integration-pass emoji: the K12 time-box moved them to
 * v0.3.x with 7.2 step 7. subjects.test.ts checks this list is exactly the targets
 * without a drawing, so it shrinks as subjects land.
 */
export const DEFERRED: readonly string[] = [];

/**
 * The v0.3.x stop list (R2-ART-03): cards that are not Drop 2 targets but still show an
 * emoji that is a face, a UI symbol or a modern object, found by R2's census after the rite
 * pass. v0.3.x draws them with 7.2 step 7, the faces and UI symbols first. subjects.test.ts
 * keeps the list honest: each card here is undrawn, and no other undrawn card shows one of
 * these emoji. Close 2 (CONTENT-01) adds the square picture tiles (a framed scene inside the
 * card's scene) and comic symbols, and a deny-list: an undrawn card whose art shows one of
 * those code points must be here. Their glyphs are card data, frozen for Drop 2, and an
 * art-side swap would re-rasterize every card (ART_VERSION), so v0.3.x draws them or swaps
 * the glyph. Take a card off when it is drawn.
 */
export const V03X_STOP_LIST: Readonly<Record<string, string>> = {
  // a face or a UI symbol: first
  bd_the_bell_left_unrung: 'a bell crossed out (a mute icon)',
  ec_ti_deepwater_lullaby: 'the comic sleep symbol',
  elder_solcinder: 'a sun with a face (a rare spirit)',
  ta_drowsing_moon_charm: 'a moon with a face',
  sh_moonless_banquet: 'a modern place setting',
  // modern objects
  bd_under_the_eaves: 'a modern house',
  mu_hedge_and_cairn: 'a modern house with a garden',
  // borderline
  sip_of_dusk: 'a wine glass',
  ec_sh_fen_fever: 'a microbe',
  drums_of_the_pyre: 'a modern drum',
  // a square picture tile: a whole scene in a framed square, floating in the card's own scene (CONTENT-01)
  ec_em_sunrise_charge: 'a sunrise tile',
  scatter_the_cairns: 'a sunrise-over-mountains tile',
  night_of_fallen_petals: 'a night-sky tile',
  scorchpetal_squall: 'a fireworks tile',
  token_cinder: 'a sparkler tile',
  sh_moonlit_procession: 'a moon-viewing tile',
  em_sparkfall_drizzle: 'a shooting-star tile',
  // a comic or UI symbol (CONTENT-01)
  mire_of_forgetting: 'a thought bubble',
  ec_mu_seafire_pearl: 'a diamond-with-a-dot symbol',
  receding_wave: 'comic sweat drops',
  molten_verdict: 'a comic crash burst',
  em_bellows_breath: 'a comic dash puff',
};
