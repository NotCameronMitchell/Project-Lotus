import { describe, expect, it } from 'vitest';
import {
  ELEMENTS,
  KEYWORDS,
  KEYWORD_INFO,
  type Ability,
  type CardDef,
  type Effect,
  type Element,
  type Selector,
  type TargetSpec,
  type TriggerKind,
} from '../engine/types';
import { CARDS, GAME_DB, OPPONENTS, RELICS, TOKEN_IDS, cardTypeLine, describeCard } from './index';
import { describeAbility } from './text';
import { on, fx, talisman as mkTalisman } from './builders';
import { effectsSpeed, isHarmful, isWindsownCard, riteSpeed, usesGroup } from './speed';
import { SMALL_HOURS_SET } from './sets/budding';
import { UNLOCKS, UPGRADES } from '../run/meta';
import V02_CARD_IDS from './fixtures/v02-card-ids.json';
import PRE_WP21_DECKS_JSON from './fixtures/opponent-decks-pre-wp21.json';

/** The opponent decks before WP-21 grew them to 40 cards (frozen). */
const PRE_WP21_DECKS = PRE_WP21_DECKS_JSON as { about: string; decks: Record<string, Record<string, number>> };

/*
 * The data tests of plan 3.5 (WP-04): rite speed, the Windsown keyword, the Spur
 * lints of R-S12, the Nip lints and Nip-target table of R-N1–R-N6, the ability
 * lints of round 2, originality, lengths, the 0b.6 clash test, uniqueness, text
 * pins and the opponent swaps of 3.4.
 */

const card = (id: string): CardDef => {
  const def = GAME_DB.cards[id];
  if (!def) throw new Error(`missing card ${id}`);
  return def;
};
const totalCost = (c: { generic: number; pips: readonly Element[] }): number => c.generic + c.pips.length;
const rites = CARDS.filter((c) => c.type === 'rite');
const spursOf = (c: CardDef) => (c.abilities ?? []).filter((a): a is Extract<Ability, { kind: 'spur' }> => a.kind === 'spur');
const triggersOf = (c: CardDef) =>
  (c.abilities ?? []).filter((a): a is Extract<Ability, { kind: 'trigger' }> => a.kind === 'trigger');
const selectorOf = (e: Effect): Selector | undefined => ('to' in e ? (e.to as Selector) : undefined);
/** Every effect of a card: rite effects, trigger abilities and Spurs. */
function allEffects(c: CardDef): Array<{ effect: Effect; where: TriggerKind | 'rite' | 'spur' }> {
  const out: Array<{ effect: Effect; where: TriggerKind | 'rite' | 'spur' }> = [];
  for (const e of c.effects ?? []) out.push({ effect: e, where: 'rite' });
  for (const a of triggersOf(c)) for (const e of a.effects) out.push({ effect: e, where: a.on });
  for (const a of spursOf(c)) for (const e of a.effects) out.push({ effect: e, where: 'spur' });
  return out;
}

const SMALL_HOURS_IDS = new Set(SMALL_HOURS_SET.map((c) => c.id));

/** The 51 renamed cards of plan 0b (id → new name). */
const RENAMED: Record<string, string> = {
  shrine_gardener: 'The One Who Waters',
  fernback_elk: 'Elk in the Bracken',
  ancient_lilyback: 'The Old Pond',
  everbud_sapling: 'Bigger by Tomorrow',
  bl_lichenback_boar: 'The Boar Birds Defend',
  bl_burlhide_rhino: 'Knotwood',
  bl_hillhorn_mammoth: 'The Walking Seedbed',
  ec_bl_bramblecoat_sloth: "Wasn't There Yesterday",
  bl_seedfall_shower: 'More Than Rain',
  undertow_eel: 'The Pull Below',
  skyfin_koi: 'Leaps-the-Falls',
  pondskater_scout: 'Rumor-Skimmer',
  whirlpool_adept: 'Madam Whirl',
  ti_glimmerfin_acolyte: 'Little Shimmer',
  ti_foamcaller_mystic: 'Sister Seafoam',
  ti_wavecrest_seal: 'Homeward Splash',
  ti_moonwade_flamingo: 'Breathtaker',
  ti_hazefin_shark: 'The Fish That Got Away',
  tidepool_oracle: 'The Listening Shell',
  pactbound_shadow: 'Paid in Advance',
  duskwing_bat: 'Something for the Road',
  nightshade_stalker: 'Fang-Flower',
  hollow_reaper: 'The Gleaner',
  sh_bogmaw_crocodile: 'The Expensive Mouth',
  ec_sh_hollowtongue_adder: 'One Bite, No Hurry',
  ec_sh_hollowhorn_stalker: 'Too Tall to Argue With',
  ec_sh_gloommare_courser: 'Dark Horse',
  sh_duskstinger_scorpion: 'The Thing Underfoot',
  lanternbearer_ghost: 'Roll-Caller',
  pyre_wraith: 'The Unsnuffed',
  em_bonfire_hound: 'Smoke-Pointer',
  ec_em_twinpincer_lobster: 'Two Claws, No Patience',
  ec_em_embersting_hornet: 'Sting Before the Buzz',
  ec_em_ashglare_tigress: 'Right of Way',
  sparkcaller_imp: 'Someone Brought Matches',
  stonehide_buffalo: 'Old Unbothered',
  terrace_mason: 'Mason Two-Stones',
  shrinegate_golem: 'Standing Order',
  watchtower_golem: 'A Stone Each Dawn',
  st_ledgehorn_goat: 'Keeper of One Ledge',
  st_gatehouse_spearman: 'First Greeting',
  granite_tortoise: 'Grandfather Granite',
  ec_st_highbranch_giraffe: 'A Tall Interruption',
  ec_st_ironquill_hedgehog: 'Pincushion',
  mu_forgefist_gorilla: 'Anvil-Watcher',
  mu_barrowcat_sentinel: 'Tenth Life',
  ec_mu_leering_pyre_hound: 'Business Elsewhere',
  ec_mu_kilnstrike_blessing: 'Lightning in Clay',
  riverborn_trickster: 'Gone Downstream',
  st_gatelion_guardian: 'A Snarl Carved in Rock',
  ec_mu_gloomfeather_owlet: 'One Soft Question',
};
/**
 * Renamed at the Drop 1 close (0b.7's release clearance): these v0.2 names were exact Magic card
 * names (Orchard Warden, Sprout). Ids stay, so saves load.
 */
const CLEARANCE_RENAMED: Record<string, string> = {
  orchard_warden: 'The Pear-Minder',
  token_sprout: 'Greenling',
};
/** New or renamed cards: the names 0b's rules 3–6 apply to. */
const NEW_OR_RENAMED = CARDS.filter((c) => c.id in RENAMED || c.id in CLEARANCE_RENAMED || SMALL_HOURS_IDS.has(c.id));

// ---------------------------------------------------------------------------
// Ids and names (plan 0b, 3.1)
// ---------------------------------------------------------------------------

describe('ids and renames', () => {
  it('no v0.2 card id changed: every one of the 352 still exists', () => {
    expect(V02_CARD_IDS).toHaveLength(352);
    for (const id of V02_CARD_IDS) expect(GAME_DB.cards[id], id).toBeDefined();
    expect(CARDS.filter((c) => !SMALL_HOURS_IDS.has(c.id)).map((c) => c.id).sort()).toEqual([...V02_CARD_IDS].sort());
  });

  it('applies the 51 card renames of 0b', () => {
    expect(Object.keys(RENAMED)).toHaveLength(51);
    for (const [id, name] of Object.entries(RENAMED)) expect(card(id).name, id).toBe(name);
  });

  it('the release clearance renames (0b.7): no player-visible name equals a Magic card it hit', () => {
    for (const [id, name] of Object.entries(CLEARANCE_RENAMED)) expect(card(id).name, id).toBe(name);
    expect(UPGRADES.find((u) => u.id === 'wandering_eye')?.name).toBe('Seed Swap');
    // The exact Scryfall hits of the Drop 1 clearance, and the token's old name in rules text.
    const hits = ['orchard warden', 'sprout', 'wandering eye'];
    const names = [
      ...CARDS.map((c) => c.name),
      ...RELICS.map((r) => r.name),
      ...OPPONENTS.flatMap((o) => [o.name, o.title]),
      ...UPGRADES.map((u) => u.name),
      ...UNLOCKS.map((u) => u.name),
    ];
    for (const n of names) expect(hits, n).not.toContain(n.toLowerCase());
    for (const c of CARDS) expect(describeCard(c).join(' '), c.id).not.toMatch(/\bSprout token/);
    for (const r of RELICS) expect(r.text, r.id).not.toMatch(/\bSprout token/);
  });

  it('the follow-up text edits of 0b: no "unfurl" in flavour, no sleep word on a spirit', () => {
    expect(card('fernback_elk').flavor).toBe('Its antlers open a little wider every spring.');
    for (const c of CARDS) {
      // Bud words belong to the rules; a flavour line never uses them as plain verbs.
      expect(c.flavor ?? '', c.id).not.toMatch(/\bunfurl\w*\b/i);
    }
    // 0b.1: sleep words describe the player's attention, never a spirit's state (new and renamed cards).
    for (const c of NEW_OR_RENAMED.filter((x) => x.type === 'spirit')) {
      expect(`${c.name} ${c.flavor ?? ''}`, c.id).not.toMatch(/\b(it|she|he|they) (sleeps?|slept)\b/i);
    }
  });

  it('Gathering of Wisps has its own Tide glyph (🌬️ means Windsown)', () => {
    expect(card('ti_gathering_of_wisps').glyph).not.toBe(KEYWORD_INFO.windsown.glyph);
    for (const c of CARDS) expect(c.glyph, c.id).not.toBe(KEYWORD_INFO.windsown.glyph);
  });
});

// ---------------------------------------------------------------------------
// Speed (R-S2, R-S3) and the Windsown keyword (R-W1–R-W4)
// ---------------------------------------------------------------------------

/** R-S3: the 55 Windsown rites of v0.2's data. */
const WINDSOWN_V02 =
  'bramble_snare cinder_arrow ec_em_festival_dart ec_mu_kilnstrike_blessing ec_mu_rot_to_root ec_sh_blackpetal_kiss ' +
  'ec_sh_the_sand_runs_out ec_st_sent_home_in_peace ec_ti_petal_card_reading em_feed_the_bonfire em_forked_flare ' +
  'ember_flick midnight_tithe molten_verdict mu_boiling_rain mu_seal_the_barrow petal_rot receding_wave seal_of_stillness ' +
  'sh_moongate_bargain shroud_of_ending skyfire_comet slack_tide st_the_mountain_answers st_yoke_of_the_quarry ' +
  'ti_outbound_current bedrock_ward bl_blossom_homecoming bl_mantle_of_moss ec_bl_overnight_bamboo ' +
  'ec_bl_trailfinders_call ec_bl_wildvine_garland ec_em_afterimage_of_flame ec_sh_moonless_errand ' +
  'ec_sh_wake_for_the_unburied ec_st_gold_seam_mending ec_ti_seamist_shawl ec_ti_tea_leaf_augury em_firepepper_tonic ' +
  'moonpool_reverie old_grove_graft sap_surge sh_crimson_offering sh_moonless_banquet sh_moonlit_procession ' +
  'sh_nightshade_anointing sip_of_dusk st_call_of_the_mountain_path st_pilgrims_warding_charm st_vow_of_shared_breath ' +
  'ti_deepwell_insight ti_pearl_shroud ti_riding_the_swell ti_shallows_scrying whispered_bargain';

/** R-S3: the 54 Handsown rites, by the rule that decides them. */
const HANDSOWN_V02: Record<string, string> = {
  1: 'bl_morning_nectar bl_twin_seed_planting ec_bl_rootswell_season ec_mu_heartsear_whisper ec_sh_gnawed_memory ' +
    'ec_sh_libation_of_night em_stoke_the_coals mire_of_forgetting mu_monsoon_blessing mu_sunken_well_whispers ' +
    'pr_second_moonrise pr_starpetal_offering pr_the_great_returning sh_stolen_lullaby taproot_call',
  2: 'ec_ti_the_ebb_before_the_flood pr_moonwell_revelation pr_silence_of_the_summit pr_starfall_inferno',
  3: 'ec_bl_hornblast_of_the_wild ec_em_wildfire_season ec_sh_the_lanternless_night ec_st_avalanche_vespers ' +
    'hundred_step_vow hundredfold_bloom moonpull_ebb night_of_fallen_petals st_oath_of_ten_thousand_stones ti_the_great_receding',
  4: 'ec_sh_fen_fever ec_ti_deepwater_lullaby ec_ti_threefold_current em_sparkfall_drizzle mu_tempering_of_blades scorchpetal_squall',
  6: 'bl_meadow_awakening bl_seedfall_shower ec_mu_march_of_the_hollow_pilgrims em_bellows_breath em_cinderstorm_revel ' +
    'mu_hedge_and_cairn mu_mist_and_mortar mu_seeds_from_the_fallen mu_sparkseed_festival scatter_the_cairns ' +
    'sh_unquiet_coffins ti_gathering_of_wisps',
  7: 'bl_wildbloom_stampede drums_of_the_pyre ec_em_sunrise_charge ec_st_chant_of_unbroken_stone oath_of_the_terraces ' +
    'st_banners_on_the_ridge veil_of_river_mist',
};
const ids = (s: string) => s.split(/\s+/).filter(Boolean);

/** R-W4: the 12 spirits that gain the Windsown keyword. */
const WINDSOWN_SPIRITS = [
  'tidepool_oracle', 'undertow_eel', 'riverborn_trickster', 'fernback_elk', 'ec_bl_bramblecoat_sloth', 'hollow_reaper',
  'sh_duskstinger_scorpion', 'sparkcaller_imp', 'ec_em_embersting_hornet', 'st_gatehouse_spearman',
  'st_gatelion_guardian', 'ec_mu_gloomfeather_owlet',
];

describe('rite speed (R-S2, R-S3)', () => {
  it('speed === riteSpeed(def) for every rite, with no overrides; only rites have a speed', () => {
    for (const c of CARDS) {
      if (c.type === 'rite') expect(c.speed, c.id).toBe(riteSpeed(c));
      else expect(c.speed, c.id).toBeUndefined();
    }
  });

  it("pins v0.2's 55/54 split by id list, and 62/54 with the seven Nips (plan 3.1)", () => {
    const v02 = rites.filter((c) => !SMALL_HOURS_IDS.has(c.id));
    expect(v02).toHaveLength(109);
    const windsown = v02.filter((c) => c.speed === 'windsown').map((c) => c.id).sort();
    expect(windsown).toEqual(ids(WINDSOWN_V02).sort());
    const handsown = v02.filter((c) => c.speed === 'handsown').map((c) => c.id).sort();
    expect(handsown).toEqual(Object.values(HANDSOWN_V02).flatMap(ids).sort());
    expect(rites.filter((c) => c.speed === 'windsown')).toHaveLength(62);
    expect(rites.filter((c) => c.speed === 'handsown')).toHaveLength(54);
  });

  it('each Handsown rite is decided by the rule R-S3 names', () => {
    const ruleOf = (c: CardDef): number => {
      const ef = c.effects ?? [];
      if (ef.some((e) => ['extraTurn', 'wheel', 'rampShrine', 'addEnergy', 'discard'].includes(e.kind))) return 1;
      if (c.rarity === 'mythic') return 2;
      if (totalCost(c.cost) >= 5) return 3;
      if (ef.some((e) => isHarmful(e) && usesGroup(e))) return 4;
      if (ef.some((e) => isHarmful(e) && ['target', 'randomEnemySpirit'].includes(selectorOf(e) ?? ''))) return 5;
      if (ef.some((e) => e.kind === 'summon')) return 6;
      if (ef.some((e) => (e.kind === 'buff' || e.kind === 'grantKeyword') && usesGroup(e))) return 7;
      return 8;
    };
    for (const [rule, list] of Object.entries(HANDSOWN_V02)) for (const id of ids(list)) expect(ruleOf(card(id)), id).toBe(Number(rule));
  });

  it('matches the per-group table of R-S3', () => {
    const table: Record<string, [number, number]> = {};
    for (const c of rites.filter((x) => !SMALL_HOURS_IDS.has(x.id))) {
      const group = c.elements.length > 1 ? 'multi' : (c.elements[0] ?? 'colorless');
      table[group] ??= [0, 0];
      table[group][c.speed === 'windsown' ? 0 : 1]++;
    }
    expect(table).toEqual({
      bloom: [8, 9], tide: [11, 10], shade: [14, 7], ember: [9, 9], stone: [9, 8], multi: [4, 10], colorless: [0, 1],
    });
  });

  it('every Nip is Windsown (R-S4)', () => {
    const nips = rites.filter((c) => c.effects?.some((e) => e.kind === 'nip'));
    expect(nips).toHaveLength(7);
    for (const c of nips) expect(c.speed, c.id).toBe('windsown');
  });

  it('riteSpeed follows the first matching rule', () => {
    const r = (effects: Effect[], extra: Partial<CardDef> = {}) =>
      riteSpeed({ effects, rarity: 'common', cost: { generic: 1, pips: ['ember'] }, ...extra });
    expect(r([fx.damage(2, 'target'), fx.addEnergy(1)])).toBe('handsown'); // 1 beats 5
    expect(r([fx.draw(1)], { rarity: 'mythic' })).toBe('handsown'); // 2
    expect(r([fx.damage(2, 'target')], { cost: { generic: 4, pips: ['ember'] } })).toBe('handsown'); // 3
    expect(r([fx.damage(1, 'allEnemySpirits'), fx.damage(3, 'target')])).toBe('handsown'); // 4 beats 5
    expect(r([fx.buff(-1, 0, 'allSpirits', 'turn')])).toBe('handsown'); // 4: a negative buff is harm
    expect(r([fx.destroy('target'), fx.summon('token_husk', 1)])).toBe('windsown'); // 5 beats 6
    expect(r([fx.damage(1, 'randomEnemySpirit')])).toBe('windsown'); // 5
    expect(r([fx.summon('token_husk', 1)])).toBe('handsown'); // 6
    expect(r([fx.grant('drift', 'allFriendlySpirits', 'turn')])).toBe('handsown'); // 7
    expect(r([fx.buff(2, 2, 'target', 'turn'), fx.draw(1), fx.drain(2), fx.damage(2, 'opponent')])).toBe('windsown'); // 8
    expect(r([{ kind: 'nip', to: 'target' }])).toBe('windsown'); // 8
  });
});

describe('the Windsown keyword (R-W1–R-W4)', () => {
  it('is printed on exactly the 12 spirits of R-W4, first on their keyword line', () => {
    const has = CARDS.filter((c) => c.keywords?.includes('windsown')).map((c) => c.id).sort();
    expect(has).toEqual([...WINDSOWN_SPIRITS].sort());
    for (const id of WINDSOWN_SPIRITS) {
      const c = card(id);
      expect(c.type, id).toBe('spirit');
      expect(c.keywords?.[0], id).toBe('windsown');
      expect(describeCard(c)[0], id).toMatch(/^Windsown\b/);
    }
  });

  it('appears only as a printed keyword, never in grantKeyword (R-W2)', () => {
    for (const c of CARDS) {
      for (const { effect } of allEffects(c)) {
        if (effect.kind === 'grantKeyword') expect(effect.keyword, c.id).not.toBe('windsown');
      }
    }
  });

  it('no Windsown card costs 0 in total, so couldAct is a sound public test (R-A2)', () => {
    for (const c of CARDS.filter(isWindsownCard)) expect(totalCost(c.cost), c.id).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// Spurs (R-S5, R-S12, R-S13)
// ---------------------------------------------------------------------------

/** R-S13: the six existing cards that gain a Spur, and their text. */
const SPUR_RETROFITS: Record<string, string> = {
  everbud_sapling: 'Spur 1🌸: Target friendly spirit gets +1/+1 this turn.',
  ti_coralward_crab: 'Spur 1🌊: Target friendly spirit gains Veiled this turn.',
  sh_mournscarab: 'Spur, lose 2 life: Target enemy spirit gets -1/-1 this turn.',
  ec_em_lanternfair_juggler: 'Spur 2🔥: Deal 1 damage to target enemy spirit.',
  shrinegate_golem: 'Spur: Target friendly spirit gets +0/+2 this turn.',
  ta_patient_water_clock: 'Spur 3: Draw a card. You lose 1 life.',
};

/** Harm (R-S12): damage, destroy, or negative toughness. */
const isHarmSpur = (a: Extract<Ability, { kind: 'spur' }>) =>
  a.effects.some((e) => e.kind === 'damage' || e.kind === 'destroy' || (e.kind === 'buff' && e.toughness < 0));

describe('Spurs (R-S5, R-S12, R-S13)', () => {
  const spurCards = CARDS.filter((c) => spursOf(c).length > 0);

  it('16 cards have a Spur: the 6 retrofits of R-S13 and the 10 new ones (plan 3.1)', () => {
    expect(spurCards).toHaveLength(16);
    expect(spurCards.filter((c) => !SMALL_HOURS_IDS.has(c.id)).map((c) => c.id).sort()).toEqual(Object.keys(SPUR_RETROFITS).sort());
    for (const [id, text] of Object.entries(SPUR_RETROFITS)) expect(describeCard(card(id)), id).toContain(text);
  });

  it('R-S13 retrofits are additive: the other text of each card is unchanged', () => {
    expect(describeCard(card('everbud_sapling'))[0]).toBe('At dawn: This spirit gets +1/+1 permanently.');
    expect(describeCard(card('ti_coralward_crab'))[0]).toBe('Veiled');
    expect(describeCard(card('sh_mournscarab'))[0]).toBe('Whenever another spirit you control falls: This spirit gets +1/+1 permanently.');
    expect(describeCard(card('ec_em_lanternfair_juggler'))[0]).toBe(
      'After each rite you cast unfurls: Deal 1 damage to a random enemy spirit.',
    );
    expect(describeCard(card('shrinegate_golem'))[0]).toBe('Rooted');
    expect(describeCard(card('ta_patient_water_clock'))[0]).toBe('At dawn: Gain 1 life.');
  });

  it('at most one Spur per card, only on spirits and talismans, never on tokens or with produces', () => {
    for (const c of CARDS) {
      const n = spursOf(c).length;
      expect(n, c.id).toBeLessThanOrEqual(1);
      if (!n) continue;
      expect(['spirit', 'talisman'], c.id).toContain(c.type);
      expect(c.token, c.id).toBeFalsy();
      expect(c.produces, `${c.id}: a Spur source never produces energy (R-B8)`).toBeUndefined();
    }
  });

  it('Spur effects classify as Windsown and use no group selector (no ramp, tokens, extra turns, wheels, discard)', () => {
    for (const c of spurCards) {
      for (const a of spursOf(c)) {
        expect(a.effects.length, c.id).toBeGreaterThan(0);
        expect(effectsSpeed(a.effects), c.id).toBe('windsown');
        for (const e of a.effects) {
          expect(usesGroup(e), `${c.id}: group effect`).toBe(false);
          expect(['rampShrine', 'summon', 'extraTurn', 'wheel', 'discard', 'addEnergy', 'nip'], c.id).not.toContain(e.kind);
        }
      }
    }
  });

  it("a Spur uses 'target' iff it has its own target spec, which never aims at the Bud", () => {
    for (const c of spurCards) {
      for (const a of spursOf(c)) {
        const usesTarget = a.effects.some((e) => selectorOf(e) === 'target');
        expect(Boolean(a.target), c.id).toBe(usesTarget);
        if (a.target) expect(a.target.kinds, c.id).not.toContain('bud');
        for (const e of a.effects) expect(selectorOf(e), `${c.id}: no 'self' on a Spur's effect`).not.toBe('self');
      }
    }
  });

  it('costs: a life cost is at least 1; harm Spurs cost ≥ 2 energy or ≥ 2 life, and on a spirit only if it costs ≥ 3', () => {
    for (const c of spurCards) {
      for (const a of spursOf(c)) {
        if (a.life !== undefined) expect(a.life, c.id).toBeGreaterThanOrEqual(1);
        if (isHarmSpur(a)) {
          expect(totalCost(a.cost) >= 2 || (a.life ?? 0) >= 2, `${c.id}: harm Spur cost`).toBe(true);
          if (c.type === 'spirit') expect(totalCost(c.cost), `${c.id}: harm Spur on a cheap spirit`).toBeGreaterThanOrEqual(3);
        }
      }
    }
  });

  it('exhaust and bounce Spurs cost at least 1 energy', () => {
    for (const c of spurCards) {
      for (const a of spursOf(c)) {
        if (a.effects.some((e) => e.kind === 'exhaust' || e.kind === 'bounce')) expect(totalCost(a.cost), c.id).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it('Spur text never says "Exhaust" as a cost label, nor calls a Spur an ability', () => {
    for (const c of spurCards) {
      for (const line of describeCard(c)) {
        expect(line, c.id).not.toMatch(/Exhaust\s*[:—]/);
        if (line.startsWith('Spur')) expect(line, c.id).toMatch(/^Spur( [0-9🌸🌊🌑🔥🪨]+)?(, lose \d+ life)?: [A-Z]/u);
      }
    }
  });
});

// ---------------------------------------------------------------------------
// Nips (R-N1, R-N3, R-N6) and the Nip-target table of 3.2
// ---------------------------------------------------------------------------

/** Plan 3.2's Nip-target table, pinned by id. */
const NIP_TABLE: Record<
  string,
  { budTypes: NonNullable<TargetSpec['budTypes']>; maxCost?: number; stake?: number; budAimedAtYours?: true; effects: Effect['kind'][] }
> = {
  bd_lost_among_the_reeds: { budTypes: ['rite'], maxCost: 2, effects: ['nip'] },
  bd_what_the_heron_asks: { budTypes: ['rite'], stake: 2, effects: ['nip'] },
  bd_before_it_opens: { budTypes: ['rite'], effects: ['nip'] },
  bd_mouth_of_the_koi: { budTypes: ['rite', 'spirit', 'talisman'], effects: ['nip', 'draw'] },
  bd_the_bell_left_unrung: { budTypes: ['spur', 'trigger'], effects: ['nip', 'draw'] },
  // "Its caster loses 2 life": the opponent loses it (not damage); they are always the Nip target's caster (R-N1).
  bd_silt_settles_over_it: { budTypes: ['rite', 'spirit', 'talisman'], effects: ['nip', 'loseLife'] },
  bd_under_the_eaves: { budTypes: ['rite'], budAimedAtYours: true, effects: ['nip'] },
};
const CARD_TYPES = ['rite', 'spirit', 'talisman'] as const;

describe('Nips (R-N1, R-N3, R-N6)', () => {
  const nipCards = CARDS.filter((c) => allEffects(c).some(({ effect }) => effect.kind === 'nip'));

  it('pins the Nip-target table of plan 3.2 by id', () => {
    expect(nipCards.map((c) => c.id).sort()).toEqual(Object.keys(NIP_TABLE).sort());
    for (const [id, row] of Object.entries(NIP_TABLE)) {
      const c = card(id);
      expect(c.target, id).toEqual({
        side: 'enemy',
        kinds: ['bud'],
        budTypes: row.budTypes,
        ...(row.maxCost !== undefined ? { maxCost: row.maxCost } : {}),
        ...(row.budAimedAtYours ? { budAimedAtYours: true } : {}),
      });
      expect((c.effects ?? []).map((e) => e.kind), id).toEqual(row.effects);
      const n = c.effects!.find((e) => e.kind === 'nip') as Extract<Effect, { kind: 'nip' }>;
      expect(n.stake, id).toBe(row.stake);
    }
    expect((card('bd_silt_settles_over_it').effects ?? [])[1]).toEqual({ kind: 'loseLife', amount: 2, to: 'opponent' });
  });

  it("every nip sits on a rite aimed at an enemy budding item ('bud' alone, side 'enemy'); stake ≥ 1 when present", () => {
    for (const c of nipCards) {
      expect(c.type, c.id).toBe('rite');
      expect(c.target?.kinds, c.id).toEqual(['bud']);
      expect(c.target?.side, c.id).toBe('enemy');
      for (const { effect, where } of allEffects(c)) {
        if (effect.kind !== 'nip') continue;
        expect(where, c.id).toBe('rite');
        expect(effect.to, c.id).toBe('target');
        if (effect.stake !== undefined) expect(effect.stake, c.id).toBeGreaterThanOrEqual(1);
      }
    }
    // Bud targets exist only for Nips.
    for (const c of CARDS) {
      const specs = [c.target, ...spursOf(c).map((a) => a.target)].filter(Boolean) as TargetSpec[];
      for (const spec of specs) if (spec.kinds.includes('bud')) expect(nipCards, c.id).toContain(c);
      if (c.target && !c.target.kinds.includes('bud')) {
        expect(c.target.budTypes, c.id).toBeUndefined();
        expect(c.target.maxCost, c.id).toBeUndefined();
        expect(c.target.budAimedAtYours, c.id).toBeUndefined();
      }
    }
  });

  it("'trigger' appears in budTypes only on The Bell Left Unrung", () => {
    for (const c of nipCards) {
      expect(c.target!.budTypes?.includes('trigger') ?? false, c.id).toBe(c.id === 'bd_the_bell_left_unrung');
    }
  });

  it("a stake Nip has the nip as its only effect, and its budTypes exclude 'trigger' (R-N6)", () => {
    for (const c of nipCards) {
      const stake = c.effects!.some((e) => e.kind === 'nip' && e.stake !== undefined);
      if (!stake) continue;
      expect(c.effects, c.id).toHaveLength(1);
      expect(c.target!.budTypes ?? [], c.id).not.toContain('trigger');
    }
  });

  it('maxCost appears only when every listed budType is a card type', () => {
    for (const c of nipCards) {
      if (c.target!.maxCost === undefined) continue;
      for (const t of c.target!.budTypes ?? CARD_TYPES) expect(CARD_TYPES as readonly string[], c.id).toContain(t);
    }
  });

  it('the generated text names exactly its budTypes: "ability" iff trigger, "Spur" iff spur, "card" iff all three card types', () => {
    for (const c of nipCards) {
      const text = describeCard(c).join(' ');
      const types = c.target!.budTypes ?? [...CARD_TYPES];
      expect(/\bability\b/.test(text), `${c.id}: ${text}`).toBe(types.includes('trigger'));
      expect(/\bSpur\b/.test(text), `${c.id}: ${text}`).toBe(types.includes('spur'));
      expect(/\bbudding card\b/.test(text), `${c.id}: ${text}`).toBe(CARD_TYPES.every((t) => types.includes(t)));
      expect(text, c.id).toMatch(/^Nip target budding /);
      const n = c.effects!.find((e) => e.kind === 'nip') as Extract<Effect, { kind: 'nip' }>;
      expect(text.includes(`unless its caster stakes ${n.stake}`), c.id).toBe(n.stake !== undefined);
    }
  });
});

// ---------------------------------------------------------------------------
// Abilities (round 2: termination R-C3, aiming R-G9)
// ---------------------------------------------------------------------------

describe('abilities (R-C3, R-G9)', () => {
  it('tokens have no abilities entry at all, so a token never buds anything of its own', () => {
    const tokens = CARDS.filter((c) => c.token);
    expect(tokens.map((c) => c.id).sort()).toEqual(expect.arrayContaining([...TOKEN_IDS].sort()));
    for (const t of tokens) expect('abilities' in t, t.id).toBe(false);
  });

  it('no runaway loops: allyArrive never summons or offers; allyFall never summons, offers or destroys (every set)', () => {
    for (const c of CARDS) {
      for (const a of triggersOf(c)) {
        const kinds = a.effects.map((e) => e.kind);
        if (a.on === 'allyArrive') for (const k of ['summon', 'sacrifice']) expect(kinds, `${c.id}: allyArrive ${k}`).not.toContain(k);
        if (a.on === 'allyFall')
          for (const k of ['summon', 'sacrifice', 'destroy']) expect(kinds, `${c.id}: allyFall ${k}`).not.toContain(k);
      }
    }
  });

  it("only rites and arrival abilities use the 'target' selector (R-G9), besides Spurs with their own spec", () => {
    for (const c of CARDS) {
      for (const { effect, where } of allEffects(c)) {
        if (selectorOf(effect) === 'target') expect(['rite', 'arrive', 'spur'], c.id).toContain(where);
      }
    }
  });

  it('nothing readies a permanent: no ready effect kind exists anywhere (R-C3)', () => {
    const known = new Set<Effect['kind']>([
      'damage', 'heal', 'draw', 'discard', 'buff', 'grantKeyword', 'destroy', 'bounce', 'exhaust', 'summon', 'drain',
      'loseLife', 'rampShrine', 'recall', 'addEnergy', 'extraTurn', 'wheel', 'sacrifice', 'search', 'nip',
    ]);
    for (const c of CARDS) {
      for (const { effect } of allEffects(c)) {
        expect(known.has(effect.kind), `${c.id}: ${effect.kind}`).toBe(true);
        expect(effect.kind, c.id).not.toMatch(/ready|untap|refresh/i);
      }
    }
  });
});

// ---------------------------------------------------------------------------
// Originality, lengths and uniqueness (0b.2–0b.6)
// ---------------------------------------------------------------------------

/**
 * Plan 3.5 and 0b.2: other games' terms, wrapped in \b…\b (so stems need their \w* tail).
 * Card data keeps bare "tap" banned (the copy module allows it as the touch gesture).
 */
const BANNED_PLAYER_TEXT = new RegExp(
  '\\b(' +
    [
      'instant', 'instants', 'sorcery', 'sorceries', 'flash', 'mana', 'tap', 'taps', 'tapped', 'untap\\w*', 'graveyard',
      'the stack', 'priority', 'counter', 'countered', 'counterspell', 'respond\\w*', 'response', 'in response',
      'resolve', 'resolves', 'resolved', 'trample', 'first strike', 'haste', 'vigilance', 'lifelink', 'deathtouch',
      'fizzle\\w*', 'activat\\w*', 'split second', 'channel', 'burst', 'trigger\\w*', 'triggered ability', 'turn player',
      'apnap', 'fast rite', 'slow rite', 'focus',
    ].join('|') +
    ')\\b',
  'i',
);
/** Keyword names also avoid the LoR speed words. */
const BANNED_KEYWORD_NAME = /\b(flash|burst|fast|slow|focus)\b/i;
/** 0b.3: filler words banned in new names. */
const FILLER = /(mystic|arcane|ancient|shadow|power|strike|spell|magic|dark lord|doom)/i;
/** Existing names that keep a filler word (none left after the 0b renames). */
const FILLER_GRANDFATHERED: string[] = [];

describe('originality (0b.2, 0b.3)', () => {
  it('no other game\'s term in any card name, flavour or rules text, relic, opponent or keyword', () => {
    for (const c of CARDS) {
      const text = [c.name, c.flavor ?? '', ...describeCard(c)].join(' | ');
      expect(BANNED_PLAYER_TEXT.test(text), `${c.id}: ${text}`).toBe(false);
      for (const line of describeCard(c)) expect(line, `${c.id}: "Exhaust:" label`).not.toMatch(/\bExhaust\s*[:—]/);
    }
    for (const r of RELICS) expect(BANNED_PLAYER_TEXT.test(`${r.name} ${r.text}`), r.id).toBe(false);
    for (const o of OPPONENTS) expect(BANNED_PLAYER_TEXT.test(`${o.name} ${o.title} ${o.taunt ?? ''}`), o.id).toBe(false);
    for (const k of KEYWORDS) {
      const { name, text } = KEYWORD_INFO[k];
      expect(BANNED_PLAYER_TEXT.test(`${name} ${text}`), k).toBe(false);
      expect(BANNED_KEYWORD_NAME.test(name), k).toBe(false);
    }
  });

  it('the regex catches what it must (stems need their tail; "bursts" is not "burst")', () => {
    for (const s of ['Counter target rite', 'The Candle-Counter', 'activated', 'responds', 'It resolves', 'fizzles', 'triggers', 'untaps'])
      expect(BANNED_PLAYER_TEXT.test(s), s).toBe(true);
    for (const s of ['The pod bursts open', 'encounter', 'Dawn', 'Nip target budding rite.']) expect(BANNED_PLAYER_TEXT.test(s), s).toBe(false);
  });

  it('no filler word (Mystic, Arcane, Ancient, Shadow, Power, Strike, Spell, Magic, Doom) in a card name', () => {
    for (const c of CARDS) {
      if (FILLER_GRANDFATHERED.includes(c.id)) continue;
      expect(FILLER.test(c.name), `${c.id}: ${c.name}`).toBe(false);
    }
  });
});

/** 0b.6: system terms and keyword names no new name may use. */
const RESERVED_TERMS = [
  'bud', 'spur', 'thicket', 'rake', 'rustle', 'brink', 'dusk', 'glimpse', 'tailwind', 'nip', 'stake', 'windsown',
  'handsown', 'unfurl', ...KEYWORDS.map((k) => KEYWORD_INFO[k].name.toLowerCase()),
];

describe('lengths and uniqueness (0b.5, 3.5)', () => {
  it('keyword names ≤ 12, reminder lines ≤ 120; new or renamed card names ≤ 24', () => {
    for (const k of KEYWORDS) {
      expect(KEYWORD_INFO[k].name.length, k).toBeLessThanOrEqual(12);
      expect(KEYWORD_INFO[k].text.length, k).toBeLessThanOrEqual(120);
    }
    expect(NEW_OR_RENAMED).toHaveLength(51 + 17 + 2);
    for (const c of NEW_OR_RENAMED) expect(c.name.length, c.name).toBeLessThanOrEqual(24);
  });

  it('names are unique case-insensitively; no new name equals a card, relic, opponent or term', () => {
    const lower = CARDS.map((c) => c.name.toLowerCase());
    expect(new Set(lower).size).toBe(lower.length);
    const others = new Set([
      ...RELICS.map((r) => r.name.toLowerCase()),
      ...OPPONENTS.map((o) => o.name.toLowerCase()),
      ...RESERVED_TERMS,
      'the bud', 'budding', 'ability', 'slip in', 'light sleep', 'wide awake', 'till dawn', 'while you slept', 'blown in!',
      'sowing', 'reseed', 'harvest', 'herbarium', 'almanac', 'the moonpath', 'replant', 'small hours',
    ]);
    for (const c of NEW_OR_RENAMED) expect(others.has(c.name.toLowerCase()), c.name).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Rule 0b.6 clash test (the review's clash.py, exactly)
// ---------------------------------------------------------------------------

const STOP = new Set(
  'the of that and with from into over under before after this what where among above each more once than one two who'.split(' '),
);
const ELEMENT_WORDS = new Set<string>(ELEMENTS);
/** Words of 4+ letters, lower-cased, trailing "s" stripped (Python's rstrip('s')), minus stop words and element names. */
function nameWords(name: string): Set<string> {
  const out = new Set<string>();
  for (const w of name.toLowerCase().match(/[a-z]+/g) ?? []) {
    if (w.length < 4 || STOP.has(w)) continue;
    const stem = w.replace(/s+$/, '');
    if (ELEMENT_WORDS.has(stem)) continue;
    out.add(stem);
  }
  return out;
}
/** Reviewed incidental pairs (plan 3.5), as unordered id pairs. */
const CLASH_ALLOWED: Array<[string, string, string]> = [
  ['mu_barrowcat_sentinel', 'ec_sh_ninelife_gravecat', 'Tenth Life / Ninelife Gravecat: a deliberate echo'],
  ['st_gatehouse_spearman', 'st_helm_of_the_first_defender', '"First" is generic'],
  ['st_gatehouse_spearman', 'pr_first_coin_of_the_mountain', '"First" is generic'],
  ['shrine_gardener', 'ec_mu_lilycoil_water_snake', 'generic word, different subject'],
  ['st_ledgehorn_goat', 'shrine_bellkeeper', 'substring only, different roles'],
  ['bd_the_brazier_keeps_faith', 'hearthfire_keeper', 'substring only, different roles'],
  ['bd_under_the_eaves', 'mu_dambuilder_beaver', 'substring only: no shared word'],
  ['lanternbearer_ghost', 'ec_sh_gravemoor_troll', 'substring only: no shared word'],
  ['sh_duskstinger_scorpion', 'duskwing_bat', 'substring only: no shared word'],
  ['skyfin_koi', 'shrine_stone_tide', 'against a shrine, which has no rules text'],
  ['undertow_eel', 'moonpull_ebb', 'user-approved rename; inside a compound'],
  ['ti_hazefin_shark', 'mu_scaldfin_pufferfish', 'user-approved rename; inside a compound'],
  ['ti_hazefin_shark', 'ec_ti_bristlepuff_blowfish', 'user-approved rename; inside a compound'],
  ['st_gatelion_guardian', 'bedrock_ward', 'user-approved rename; inside a compound'],
];

describe('rule 0b.6: distinct within our own content', () => {
  it('no new or renamed name shares a key word with a card of the same element (allow-list reviewed)', () => {
    const allowed = new Set(CLASH_ALLOWED.flatMap(([a, b]) => [`${a}|${b}`, `${b}|${a}`]));
    const clashes: string[] = [];
    const seen = new Set<string>();
    for (const c of NEW_OR_RENAMED) {
      const words = nameWords(c.name);
      for (const o of CARDS) {
        if (o.id === c.id || !o.elements.some((e) => c.elements.includes(e))) continue;
        const shared = [...words].filter((w) => nameWords(o.name).has(w));
        const longer = (o.name.toLowerCase().match(/[a-z]+/g) ?? []);
        const sub = [...words].filter((w) => longer.some((x) => x.length > w.length && x.includes(w)));
        if (!shared.length && !sub.length) continue;
        const key = `${c.id}|${o.id}`;
        if (allowed.has(key) || seen.has(`${o.id}|${c.id}`)) continue;
        seen.add(key);
        clashes.push(`${c.name} <-> ${o.name} (shared ${shared.join(',')}; inside ${sub.join(',')})`);
      }
    }
    expect(clashes).toEqual([]);
  });

  it('every allow-listed pair still overlaps (a stale entry is removed, not kept)', () => {
    for (const [a, b] of CLASH_ALLOWED) {
      const [ca, cb] = [card(a), card(b)];
      const words = nameWords(ca.name);
      const other = nameWords(cb.name);
      const raw = cb.name.toLowerCase().match(/[a-z]+/g) ?? [];
      const overlaps = [...words].some((w) => other.has(w) || raw.some((x) => x.length > w.length && x.includes(w)));
      expect(overlaps, `${ca.name} / ${cb.name}`).toBe(true);
    }
  });

  it('no new or renamed name contains a reserved term, a token name or "Petal"', () => {
    const tokenNames = CARDS.filter((c) => c.token).map((c) => c.name.toLowerCase());
    for (const c of NEW_OR_RENAMED) {
      const n = c.name.toLowerCase();
      // A renamed token is checked against the other token names.
      const others = tokenNames.filter((t) => t !== n);
      for (const t of [...RESERVED_TERMS, ...others, 'petal']) expect(n.includes(t), `${c.name} contains "${t}"`).toBe(false);
    }
  });

  it('"Petal" never appears in rules text (it means the meta currency)', () => {
    for (const c of CARDS) expect(describeCard(c).join(' '), c.id).not.toMatch(/petal/i);
  });
});

// ---------------------------------------------------------------------------
// Text pins (round 2)
// ---------------------------------------------------------------------------

describe('text pins (plan 3.3, 3.5)', () => {
  it('trigger labels: riteCast reads "After each rite you cast unfurls" (R-G2); the rest are v0.2’s', () => {
    const line = (kind: TriggerKind) => describeAbility(on(kind, fx.draw(1)));
    expect(line('arrive')).toBe('On arrival: Draw a card.');
    expect(line('fall')).toBe('On fall: Draw a card.');
    expect(line('strike')).toBe('On strike: Draw a card.');
    expect(line('attack')).toBe('When attacking: Draw a card.');
    expect(line('dawn')).toBe('At dawn: Draw a card.');
    expect(line('riteCast')).toBe('After each rite you cast unfurls: Draw a card.');
    expect(line('allyArrive')).toBe('Whenever another spirit arrives under your control: Draw a card.');
    expect(line('allyFall')).toBe('Whenever another spirit you control falls: Draw a card.');
    const t = mkTalisman({ id: 'x', name: 'X', cost: { generic: 1, pips: [] }, rarity: 'common', glyph: '✦', flavor: 'x' });
    expect(describeAbility(on('allyArrive', fx.draw(1)), t)).toBe('Whenever a spirit arrives under your control: Draw a card.');
    expect(describeAbility(on('allyFall', fx.draw(1)), t)).toBe('Whenever a spirit you control falls: Draw a card.');
  });

  it('an "On …" trigger and the next one with the same effect share one printed line (LR-13 fit); they stay two abilities', () => {
    const necro = GAME_DB.cards.ec_sh_barrowlight_necromancer!;
    expect(necro.abilities).toHaveLength(2);
    expect(describeCard(necro)).toEqual([
      'On arrival and whenever another spirit you control falls: Return a random spirit card from your Fallen pile to your hand.',
    ]);
    // Only an "On …" trigger and the next trigger merge, when their text is identical; at most two to a line.
    for (const c of CARDS) {
      const triggers = (c.abilities ?? []).filter((a) => a.kind === 'trigger').length;
      const merged = describeCard(c).filter((l) => / and (on|when|whenever|at|after)\b[^:]*:/.test(l.split(': ')[0] + ':')).length;
      expect(merged, c.id).toBeLessThanOrEqual(Math.floor(triggers / 2));
    }
    expect(CARDS.filter((c) => describeCard(c).some((l) => /^On arrival and /.test(l))).map((c) => c.id)).toEqual(['ec_sh_barrowlight_necromancer']);
  });

  it('keyword reminders: Riteflare, Nettle (v0.2 sentence), Veiled, Swift, Overgrow, Perennial (0b)', () => {
    expect(KEYWORD_INFO.kindle.text).toBe('After each rite you cast unfurls, this gets +1/+1 this turn.');
    expect(KEYWORD_INFO.thorns.text).toBe('Whenever a spirit deals combat damage to this, this deals 1 damage to that spirit.');
    expect(KEYWORD_INFO.ward.text).toBe("Can't be the target of your opponent's rites, Spurs or abilities.");
    expect(KEYWORD_INFO.swift.text).toBe('Can attack and Spur the turn it arrives.');
    expect(KEYWORD_INFO.overgrow.text).toBe('Excess combat damage to its blockers hits the defending player.');
    expect(KEYWORD_INFO.perennial.text).toBe("When this falls, return it to its owner's hand.");
  });

  it('energy lines read "Exhaust it for 1 … energy." (1.16 item 7)', () => {
    for (const c of CARDS.filter((x) => x.type === 'shrine' || x.produces?.length)) {
      expect(describeCard(c)[0], c.id).toMatch(/^Exhaust it for 1 (.+ )?energy( of any element)?\.$/);
    }
  });

  it('type lines name the rite speed: "Windsown rite — …" / "Handsown rite — …"', () => {
    expect(cardTypeLine(card('bd_silt_settles_over_it'))).toBe('Windsown rite — Tide · Shade');
    expect(cardTypeLine(card('ec_ti_threefold_current'))).toBe('Handsown rite — Tide');
    for (const c of rites) {
      const speed = c.speed === 'windsown' ? 'Windsown' : 'Handsown';
      expect(cardTypeLine(c), c.id).toMatch(new RegExp(`^${speed} rite — `));
    }
    for (const c of CARDS.filter((x) => x.type !== 'rite')) expect(cardTypeLine(c), c.id).not.toMatch(/sown/);
  });
});

// ---------------------------------------------------------------------------
// Opponent decks (plan 3.4)
// ---------------------------------------------------------------------------

describe('opponent decks (plan 3.4)', () => {
  const opp = (id: string) => {
    const o = OPPONENTS.find((x) => x.id === id);
    if (!o) throw new Error(id);
    return o;
  };
  const count = (deck: string[], id: string) => deck.filter((x) => x === id).length;

  it('applies the four one-for-one swaps', () => {
    expect(count(opp('old_ruo').deck, 'ripple_mote')).toBe(2);
    expect(count(opp('old_ruo').deck, 'bd_what_the_heron_asks')).toBe(1);
    expect(count(opp('murkwhisper').deck, 'ripple_mote')).toBe(0);
    // WP-09 took Murkwhisper's second Silt (P6b review's option): the swap holds, with a copy more.
    expect(count(opp('murkwhisper').deck, 'bd_silt_settles_over_it')).toBeGreaterThanOrEqual(1);
    const ferry = opp('pale_ferryman').deck;
    expect(count(ferry, 'ti_wavecrest_seal') + count(ferry, 'nightshade_stalker')).toBe(0);
    expect(count(ferry, 'bd_before_it_opens') + count(ferry, 'bd_silt_settles_over_it')).toBe(2);
    const sov = opp('sunken_sovereign').deck;
    expect(count(sov, 'ripple_mote')).toBe(0);
    expect(count(sov, 'skyfin_koi')).toBe(1);
    expect(count(sov, 'bd_before_it_opens') + count(sov, 'bd_mouth_of_the_koi')).toBe(2);
  });

  it('deck sizes and shrine counts: 40-card decks since WP-21 (v0.2 had 23-28 cards, 9-11 shrines)', () => {
    const sizes: Record<string, [number, number]> = {
      sprig: [40, 16], old_ruo: [40, 17], ashlet: [40, 16], gloam: [40, 17], brother_cairn: [40, 17],
      lady_nenuphar: [40, 17], murkwhisper: [40, 17], cindergrave: [40, 17], warden_thistle: [40, 16], ozul: [40, 16],
      pale_ferryman: [40, 17], grandmother_hollyhock: [40, 17], lady_sootveil: [40, 17], vesperine: [41, 17],
      sunken_sovereign: [41, 17], stone_abbot: [41, 17],
    };
    expect(OPPONENTS.map((o) => o.id).sort()).toEqual(Object.keys(sizes).sort());
    for (const o of OPPONENTS) {
      const shrines = o.deck.filter((id) => card(id).type === 'shrine').length;
      expect([o.deck.length, shrines], o.id).toEqual(sizes[o.id]);
    }
  });

  it('each deck keeps its identity: every pre-WP-21 card stays with at least as many copies, and each element keeps its share of the shrines', () => {
    const pre = PRE_WP21_DECKS.decks;
    expect(Object.keys(pre).sort()).toEqual(OPPONENTS.map((o) => o.id).sort());
    for (const o of OPPONENTS) {
      for (const [id, n] of Object.entries(pre[o.id])) expect(count(o.deck, id), `${o.id}: ${id}`).toBeGreaterThanOrEqual(n);
      // Two-element decks: the basic-shrine split stays within one shrine of the old proportion.
      if (o.elements.length === 2) {
        const [a, b] = o.elements.map((e) => `shrine_${e}`);
        const oldShare = pre[o.id][a] / (pre[o.id][a] + pre[o.id][b]);
        const basics = count(o.deck, a) + count(o.deck, b);
        expect(Math.abs(count(o.deck, a) - oldShare * basics), o.id).toBeLessThanOrEqual(1);
      }
      // Dual shrines scale up with the deck (never fewer, at most 3).
      const duals = o.deck.filter((id) => card(id).type === 'shrine' && !card(id).basic);
      const oldDuals = Object.entries(pre[o.id]).filter(([id]) => card(id).type === 'shrine' && !card(id).basic).reduce((s, [, n]) => s + n, 0);
      expect(duals.length, o.id).toBeGreaterThanOrEqual(oldDuals);
      expect(duals.length, o.id).toBeLessThanOrEqual(3);
    }
  });

  it('the starter decks (Sprig, Ashlet) stay Handsown-heavy: no Windsown card was added, and their Windsown share did not grow', () => {
    for (const id of ['sprig', 'ashlet']) {
      const o = opp(id);
      const pre = PRE_WP21_DECKS.decks[id];
      const ws = (ids: string[]) => ids.filter((x) => isWindsownCard(card(x)));
      const spellsOf = (ids: string[]) => ids.filter((x) => card(x).type !== 'shrine');
      const preIds = Object.entries(pre).flatMap(([x, n]) => Array.from({ length: n }, () => x));
      for (const x of new Set(ws(o.deck))) expect(pre[x], `${id}: ${x} is a new Windsown card`).toBeGreaterThan(0);
      expect(ws(o.deck).length / spellsOf(o.deck).length, id).toBeLessThanOrEqual(ws(preIds).length / spellsOf(preIds).length + 1e-9);
    }
  });

  it('every deck keeps its Small Hours cards (plan 3.4), may scale their copies up, and gained none but the 3.4 Spur picks', () => {
    // WP-21's "copies scale up" applies to them too (P6b review: at one copy in 40 the Nip
    // showcase of Old Ruo and Murkwhisper came up 40% less often); WP-09 may take a second copy.
    // The 3.4 Spur picks (WP-09): one Spur card each for Hollyhock, Sootveil and the Abbot.
    const SPUR_PICKS: Record<string, string> = {
      grandmother_hollyhock: 'bd_where_the_bees_winter',
      lady_sootveil: 'bd_the_wick_trimmer',
      stone_abbot: 'bd_the_bridge_sitter',
    };
    for (const o of OPPONENTS) {
      const pre = PRE_WP21_DECKS.decks[o.id];
      for (const [x, n] of Object.entries(pre)) if (SMALL_HOURS_IDS.has(x)) expect(count(o.deck, x), `${o.id}: ${x}`).toBeGreaterThanOrEqual(n);
      for (const x of new Set(o.deck.filter((id) => SMALL_HOURS_IDS.has(id)))) {
        if (SPUR_PICKS[o.id] === x) expect(count(o.deck, x), `${o.id}: ${x}`).toBe(1);
        else expect(pre[x] ?? 0, `${o.id}: ${x} is a new Small Hours card`).toBeGreaterThan(0);
      }
    }
    // The four 3.4 swaps are still in place.
    const has = (id: string, card: string) => expect(opp(id).deck, `${id}: ${card}`).toContain(card);
    has('old_ruo', 'bd_what_the_heron_asks');
    has('murkwhisper', 'bd_silt_settles_over_it');
    has('pale_ferryman', 'bd_before_it_opens');
    has('pale_ferryman', 'bd_silt_settles_over_it');
    has('sunken_sovereign', 'bd_before_it_opens');
    has('sunken_sovereign', 'bd_mouth_of_the_koi');
  });

  it('every elite and boss deck holds at least 2 Windsown cards (rites or keyword spirits)', () => {
    for (const o of OPPONENTS.filter((x) => x.tier !== 'normal')) {
      const windsown = o.deck.filter((id) => isWindsownCard(card(id)));
      expect(windsown.length, o.id).toBeGreaterThanOrEqual(2);
    }
  });

  it('no opponent runs The Bell Left Unrung; Small Hours Spur cards are left to WP-09 (at most one per deck)', () => {
    for (const o of OPPONENTS) {
      expect(o.deck, o.id).not.toContain('bd_the_bell_left_unrung');
      const spurCards = new Set(o.deck.filter((id) => SMALL_HOURS_IDS.has(id) && spursOf(card(id)).length));
      expect(spurCards.size, o.id).toBeLessThanOrEqual(1);
    }
  });
});
