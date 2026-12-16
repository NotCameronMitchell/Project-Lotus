# Project Lotus balance notes

This file has two parts:
- **v0.3 (Drop 1)**: the WP-09 balance pass on the round-2 rules and 40-card decks, with R1's release check (the final full sim and the back-to-back wall-time measure). Final for v0.3.0.
- **v0.2 balance notes (history)**: the v0.2 pass, kept as written.

# v0.3 (Drop 1): the WP-09 balance pass

## Summary

- **Starting point.** The pass started from the P7 branch with WP-14's engine and AI fixes merged (commit `0863bb7`). That content had the 40-card decks of WP-21: a 23-pick Sowing plus 17 attuned shrines, and opponent decks of 38–42 cards. Deck size and Sowing length are fixed (user decision H) and were not used as levers.
- **What the baseline missed.** The full sim (48 seeds, all unlocks) missed four 8.4 rows:
  - the pair-average run win was **20.6%** (target 30–45%);
  - the worst pair (shade+ember) was **6.3%**, below half the mean;
  - duels averaged **24.74 turns**, with 0.7% ending at the turn cap;
  - the sim took **1.82×** v0.2's wall time per duel-turn.
- **After the pass, every 8.4 row holds** in the full sim:
  - pair-average run win **34.6%**;
  - every element within **5.0 pp** of the mean;
  - worst pair **25.0%**, against half the mean, 17.3%;
  - first elite **61.6%**;
  - max cast lift **+16.2**;
  - **22.72 turns** per duel, with **0.28%** turn-cap endings;
  - **92.5 actions** and **2.34 ms** per decision;
  - **1.42×** v0.2's wall time per duel-turn, measured back to back with v0.2 at the release check (R1, RR-01; raw 1.71×). WP-09's own figure against an older v0.2 timing was 1.41×.
- **The release check (R1)** reran the full sim on the release content: every balance figure was the same as WP-09's "After" column, so no re-tune pass was needed (see [The release check](#the-release-check-r1)).
- The run sim now fails on any 8.4 miss again (see [Strict checks](#strict-checks)).
- **The main dial was opponent life**, as in v0.2. With 40-card decks the bosses and two elites (Ozul, and Grandmother Hollyhock's stall deck) were far too strong, and the wall decks dragged duels out:
  - Sprig, Brother Cairn, Warden Thistle, Grandmother Hollyhock and the Stone Abbot traded walls and heals for attackers (K2);
  - the bosses lost 3 to 9 life.
- **Card changes:** 14 stat or cost changes, listed under [Card changes](#card-changes):
  - five of Tide's strongest cards were nerfed (K15);
  - Shade and Ember got small buffs;
  - Crimson Offering costs 1 less (K10).
- **AI changes:**
  - The attack decision reuses the plan from the main phase's combat check (a pure memo). Attack decisions in the round-robin dropped from 6.31 to 0.11 ms on average.
  - The AI's search budgets shrink on boards of more than 48 spirits. This keeps the Node fuzz under the 250 ms bound (K21).
- **One measure needs an engine change.** Over every run duel, the player seat gets **0.38** order sheets per duel. That count is reported, not judged: 8.4's row is the AI-proxy count, which is **0.19**. Lowering the all-duel count needs R-G8 (b) widened (K20). That is an engine change; it was handed to WP-14 and then left for Drop 2 (see [Hand-offs](#hand-offs)).

## 8.4 targets: before → after

"Before" is the full sim at `0863bb7`. "After" is the full sim of the final content (`npm run sim`: 48 seeds × 15 plans, all unlocks, a midrange AI in the player seat). R1's release run of the same content printed every balance figure unchanged; its timing rows are in the last column's notes and in [The release check](#the-release-check-r1).

The run sim plays 720 runs. The round-robin plays 960 duels. Unless a row says otherwise, numbers are the run sim's.

| Metric | Target | Before | After | Met |
|---|---|---|---|---|
| Pair-average run win | 30–45% | 20.6% | **34.6%** (all 15 plans: 36.9%) | yes |
| Element spread (pair average vs mean) | within ±6 pp | bloom +0.7, tide **+5.4**, shade −2.4, ember **−4.5**, stone +0.7 | bloom +3.4, tide **+5.0**, shade −3.9, ember −3.3, stone −1.3 | yes |
| Worst pair | ≥ half the mean | shade+ember **6.3%** (half the mean: 10.3%) | shade+ember **25.0%** (half the mean: 17.3%) | yes |
| First elite win | ≥ 45% | 51.6% | **61.6%** | yes |
| Max single-card lift (cast, n ≥ 60) | ≤ +20 pp | +17.3 Moonwake Tidemother | **+16.2** Lamp-Bound Bargainer (n = 69) | yes |
| Capped duels | ≤ 0.5% | action cap 0; turn-cap endings 33 of 4640 (**0.7%**) | action cap 0; turn-cap endings **14 of 4950 (0.28%)** | yes |
| Average turns per duel | ≤ 24 | **24.74** (p90 48, 9.5% of 50+ turns) | **22.72** (p90 42, 7.1% of 50+ turns); round-robin 23.31 → 20.96 | yes |
| AI-proxy wakes under Light sleep | ≤ 1.0 per round | 0.286 | **0.265** | yes |
| …of which enemy-ability wakes | ≤ 0.15 per round | 0.005 | **0.007** | yes |
| Order sheets per duel, human seat (AI-proxy) | ≤ 0.3, p90 ≤ 1 | 0.17, p90 0 | **0.19, p90 1** | yes |
| Stake prompts per duel against Old Ruo (AI-proxy) | ≤ 0.5 | 0.00 (37 duels) | **0.00** (32 duels); AI Stake pay rate 100% (1 asked) | yes |
| Self-play actions per duel | ≤ 130 | 102.7 (round-robin 93.3) | **92.5** (round-robin 81.6) | yes |
| Self-play ms per decision | ≤ 4 | 3.13 (round-robin 3.22) | **2.34** (round-robin 2.55); R1's release run 2.56 (round-robin 2.72) | yes |
| AI decision time, Node, 7v7 (`ai.test.ts`) | p95 ≤ 100 ms, any ≤ 250 ms | p95 30–52 ms, max 44–94 ms over 3 runs | **p95 43–46 ms, max 82–87 ms** over 4 runs; seeded fuzz max 174 ms | yes |
| The 200-per-turn valve | never reached | 0 (most in one turn: 46) | **0** (most in one turn: 26) | yes |
| Sim wall time, judged per duel-turn | ≤ 1.5× v0.2 | 1.82× (raw 2.26×) | **1.41×** (raw 1.70×); R1 back to back with v0.2 (RR-01): **1.42×** (raw 1.71×) | yes |

## Measurement notes

### Wall time is judged per duel-turn

The user ruled that 8.4's wall-time row is judged per duel-turn. The 40-card decks (decision H) make duels longer, so the raw time partly measures deck size, not cost. The measure is the wall time of `npm run sim` divided by every duel turn it plays, against v0.2's same ratio. The raw ratio is reported beside it. Every other 8.4 row is judged as written.

- **v0.2**, measured on this machine at the v0.2 commit:
  - wall time 187.8 s;
  - 116,173 duel turns (run sim 98,605 + round-robin 17,568);
  - **1.617 ms per duel-turn**.
- **Before** (`0863bb7`):
  - wall time 424.7 s;
  - 144,100 turns (run 114,794 + AI-proxy replays 6,928 + round-robin 22,378);
  - **2.947 ms**, which is **1.82×** v0.2. Without the proxy replays it is 3.096 ms, 1.91×.
  - Raw ratio 2.26×.
- **After**:
  - wall time 319.1 s;
  - 139,565 turns (run 112,449 + AI-proxy replays 6,994 + round-robin 20,122);
  - **2.286 ms**, which is **1.41×** v0.2. Without the proxy replays it is 2.407 ms, 1.49×.
  - Raw ratio 1.70×.
- **Sources of the figures:**
  - The run sim prints its duel turns and its own ms per duel-turn on the line `duel turns played`.
  - Round-robin turns are its 960 duels times its average turns.
- **R1, back to back (RR-01).** At the release check v0.2 and v0.3 ran one after the other on one machine: v0.2 1.749 ms per duel-turn, v0.3 2.483 ms, **1.42×** (raw 1.71×). That is the release figure; see [The release check](#the-release-check-r1).
- **Noise.** Wall time moves with machine load. A rerun of the final content, which gave identical balance numbers, took 312.0 s: 1.38× per duel-turn, raw 1.66×. A full sim of near-identical content took 299.5 s: 1.35×. Read the figure to about ±0.1×.

### Order sheets: the AI-proxy count and the all-duel count

8.4's row is the AI-proxy measure: the `order` choices the player seat gets after R-G8's skip, in the AI-proxy pass. That pass samples seeds 0–2 of every plan, 309 duels. It is hard-checked at ≤ 0.3 per duel with p90 ≤ 1. The result is 0.19, p90 1.

WP-21 also added an all-duel figure: the player seat's order sheets over every run duel. That figure is 0.44 → **0.38** per duel, above 0.3.

- **The gap comes from the sample, not the stops.** The same 309 duels, played by the run without stops, also give 0.19 per duel (the report's line "the same N duels as the run played them").
- **The sheets come from R-G8 (b).** Its `independentFree` test does not treat an arrival as order-free when allyArrive watchers or group grants are present, or when the batch's energy elements differ.
- **The top sources** (1,900 sheets in 4,950 duels):
  - Pillar Sage's Dawn heal with Watchtower Golem's Dawn summon: 196;
  - Dewtrail Snail with another arrival watcher: 127 in five of the top eight pairs;
  - Bellringer Sparrow with Terrace Mason: 35.
- **No WP-09 lever brings the all-duel count under 0.3.** Content-only levers would mean cutting draftable cards, and the order threshold only affects the AI's own seat.
- **The plan's lever is K20:** widen R-G8 (b), each new effect proven order-free by the oracle test. That is an engine change, handed to WP-14. The sim prints the all-duel count as a reported line and never fails on it.

### Sample size

48 seeds give about ±5.9 pp of noise per plan and ±2.9 per element (one standard error). Two examples:
- **shade+ember** was 25.0% here. At 96 seeds, an earlier content state with the same Shade and Ember cards gave 25.0% for shade+ember, 24.0% for shade+stone and 32.3% for ember+stone. The 48-seed worst pair is noise-low, not a real gap.
- **Tide** at +5.0 pp is inside the band. Its noise is about half the remaining margin.

## The levers

### Opponents (life and decks)

Opponent life is the main difficulty dial. The test ranges in `data.test.ts` are now:
- normal 8–18;
- elite 9–21;
- boss 14–30.

The decks keep their sizes (38–42) and shrine counts. Every pre-WP-21 card count still holds, and the 3.4 swaps are in place.

| Opponent | Tier | Life | Opponent win rate | Average turns | Duels of 50+ turns | Turn-cap endings |
|---|---|---|---|---|---|---|
| Sprig | normal | 13 → 13 | 14.7% → 15.6% | 28.9 → 27.2 | 15.2% → 11.2% | 0 → 0 |
| Old Ruo | normal | 12 → 11 | 16.5% → 10.4% | 18.9 → 18.0 | 0.2% → 0.0% | 0 → 0 |
| Ashlet | normal | 10 → 8 | 30.0% → 22.8% | 16.2 → 15.9 | 0.3% → 0.3% | 0 → 0 |
| Gloam | normal | 12 → 12 | 16.0% → 15.9% | 22.5 → 22.0 | 5.9% → 5.2% | 0 → 0 |
| Brother Cairn | normal | 14 → 8 | 21.5% → 17.2% | 37.1 → 30.8 | 27.3% → 19.3% | 17 → 3 |
| Lady Nenuphar | normal | 13 → 13 | 14.4% → 15.2% | 17.3 → 17.0 | 0.8% → 0.7% | 0 → 0 |
| Murkwhisper | normal | 15 → 13 | 27.4% → 18.7% | 21.9 → 19.2 | 3.0% → 2.5% | 0 → 0 |
| Cindergrave | normal | 14 → 13 | 20.2% → 18.1% | 16.9 → 17.3 | 0.4% → 0.8% | 0 → 0 |
| Warden Thistle | normal | 16 → 14 | 15.4% → 12.0% | 28.8 → 27.8 | 16.8% → 15.6% | 0 → 0 |
| Ozul | elite | 13 → 9 | 44.0% → 35.0% | 18.5 → 17.8 | 4.1% → 3.3% | 0 → 0 |
| The Pale Ferryman | elite | 17 → 16 | 29.4% → 23.8% | 26.9 → 25.3 | 0.5% → 0.0% | 0 → 0 |
| Grandmother Hollyhock | elite | 14 → 9 | 50.5% → 38.1% | 34.5 → 29.5 | 23.8% → 17.8% | 6 → 1 |
| Lady Sootveil | elite | 16 → 15 | 25.7% → 27.5% | 18.6 → 17.9 | 2.1% → 1.1% | 0 → 0 |
| Vesperine | boss | 18 → 15 | 42.3% → 31.8% | 17.1 → 16.6 | 0.0% → 0.0% | 0 → 0 |
| The Sunken Sovereign | boss | 23 → 14 | 65.3% → 33.6% | 20.1 → 18.9 | 0.0% → 0.0% | 0 → 0 |
| The Stone Abbot | boss | 24 → 15 | 51.4% → 29.3% | 38.0 → 31.8 | 25.7% → 21.1% | 10 → 10 |

Deck changes. Each is one-for-one, with sizes and shrines unchanged, and each carries a `WP-09` comment in `src/data/opponents.ts`.

- **Sprig:**
  - Knotwood ×2 and Pathfinder Hedgehog in place of a Barkclad Ox, a Sap Surge and the Dewtrail Snail (duel length).
  - Life stays 13. At 12 the UI test of the worker hand-off gets too short a duel (see [Hand-offs](#hand-offs)).
- **Ashlet:** a third Kindle Newt in place of a second Cinder Arrow, for the early-slot player win rate.
- **Brother Cairn** (the worst stall in the baseline: 27% of its duels ran 50+ turns, with 17 turn-cap endings):
  - one fewer Shrinegate Golem, Stonehide Buffalo, Granite Tortoise, Lantern Monk, Bellringer Sparrow and Bedrock Ward;
  - Hillshrine Bear out;
  - in: a third Ledgehorn Goat, Twin-Palm Hare, Twice-Raised Lantern ×2 and Pebblefist Initiate ×3;
  - life 14 → 8.
- **Murkwhisper:** the second Silt Settles Over It, in place of WP-21's Inkshroud Squid. This is the hand-off's optional second Silt. The Squid was the top opponent card in the baseline (+13.0 when cast).
- **Warden Thistle:** Ledgehorn Goat and Knotwood in place of a Granite Tortoise and a Barkclad Ox.
- **Grandmother Hollyhock:**
  - one fewer Dewtrail Snail and Barkclad Ox;
  - in: Where the Bees Winter (the 3.4 Spur pick) and Knotwood.
- **Lady Sootveil:** The Wick-Trimmer (the 3.4 Spur pick) in place of a third Sparkcaller Imp.
- **The Sunken Sovereign:**
  - one Mirrorlake Sovereign and one Ancient Lilyback out. Stone and Shade lost most of their duels to this boss: before the change it won 65% of all its duels.
  - in: Fogfeather Dove and Dewmoss Sprite.
- **The Stone Abbot:**
  - one fewer Stonehide Buffalo, Granite Tortoise and Peakwarden Colossus;
  - in: The Bridge-Sitter (the 3.4 Spur pick), Scorchhorn Bison and Cinderpelt Leopard.
- **Not used:**
  - A second What the Heron Asks for Old Ruo: the card is cast in 1.7% of its deck's duels, so a second copy would change little.
  - The Bell Left Unrung in a Shade deck: abilities did not prove too strong (enemy-ability wakes 0.007 per round, Nips on abilities 21 in all 4,950 duels).

### Card changes

Each change carries a `// WP-09: was …` comment in its set file. No names or rules text changed.

The table gives cast lift (n) / seen lift, as percentage points of player duel win rate over the plan × slot expectation.

| Card | Change | Why | Before | After |
|---|---|---|---|---|
| Tidecrown Serpent | power 5 → 4 | Tide spread (K15) | +6.0 (71) / +10.6 | +10.8 (60) / +12.7 |
| Moonpool Reverie | cost +1 (1 generic and a Tide pip → 2 generic and a Tide pip) | Tide spread (K15) | +0.7 (91) / +2.4 | +8.1 (47) / +7.5 |
| Leaps-the-Falls (`skyfin_koi`) | toughness 3 → 2 | Tide spread (K15) | +1.5 (163) / +2.0 | +1.2 (105) / −0.0 |
| Foamborn Pilgrim | power 2 → 1 | Tide spread (K15) | +9.7 (86) / +8.8 | +7.4 (39) / +7.5 |
| The Fish That Got Away (`ti_hazefin_shark`) | toughness 4 → 3 | Tide spread (K15) | +10.5 (192) / +6.7 | +5.5 (138) / +1.7 |
| One Bite, No Hurry (`ec_sh_hollowtongue_adder`) | toughness 3 → 4 | Shade spread | +6.6 (221) / +6.0 | +5.3 (288) / +4.2 |
| Gloamfen Leech | power 2 → 3 | Shade spread | +4.0 (299) / +2.8 | +5.0 (352) / +4.6 |
| Hushed Pilferer | toughness 1 → 2 | Shade spread | −11.5 (70) / −11.5 | +2.7 (109) / +3.0 |
| Hushwing Owl | toughness 2 → 3 | Shade spread | +4.1 (68) / +0.3 | +9.4 (115) / +6.7 |
| Dusk Debt-Collector | toughness 2 → 3 | Shade spread | +3.5 (240) / +2.4 | +2.2 (294) / +1.3 |
| Crimson Offering | cost −1 (1 generic and a Shade pip → a Shade pip alone) | K10: its seen lift fell more than 8 pp | +10.9 (63) / +0.3 | +4.7 (113) / −4.5 |
| Forked Flare | cost −1 (2 generic and an Ember pip → 1 generic and an Ember pip) | Ember spread | −5.2 (166) / −4.3 | +5.2 (304) / +3.1 |
| Hearthbrood Salamander | power 2 → 3 | Ember spread | −2.5 (128) / −3.9 | −0.1 (175) / −1.3 |
| Ashcloak Zealot | power 1 → 2 | Ember spread | −2.4 (132) / −1.9 | −1.6 (152) / −1.0 |

Notes on the table:
- Tide's after-lifts stay positive because a weaker Tide card still sits in Tide's strongest decks. What moved is Tide's share of wins: +5.4 → +5.0 against a mean that rose 14 points.
- Two other candidates were rejected because tests pin them:
  - Duskwing Bat's toughness: a run storage test relies on its 1 toughness.
  - A 2/2 Salamander: it would have been strictly worse than Sparkink Octopus. The Salamander is a 3/1 instead.

### AI changes (`src/ai/**`, K21)

- **Attack-plan memo** (`combat.ts`, `index.ts`, with tests in `memo.test.ts`):
  - The main phase's combat check plans the attack to decide whether to hold back. The attack decision then reuses that plan when the state, seat, style, known hand and parameters are unchanged.
  - The memo is pure: same inputs, same plan. `memo.test.ts` checks that duels play out the same with the memo cleared before every decision.
  - Attack decisions fell from 6.31 to 0.11 ms on average in the round-robin.
- **Crowded-board floors** (`limits.ts`):
  - Past 48 spirits on the board (token floods in long stalls), the search budgets' minimums shrink in proportion.
  - After the deck changes, one decision in `ai.test.ts`'s seeded fuzz took 254 ms on a token-flooded board, against its 250 ms bound. With the floors the fuzz peaks at about 174 ms (178 ms at the baseline).
  - Boards of up to 48 spirits keep their budgets.
- **Not changed:** margins, Stake margins and the order threshold.
  - The AI pays its Stake in the one case it is asked (100%).
  - Stake prompts against Old Ruo are 0.00.
  - The enemy seat's order sheets fell 0.28 → 0.08 per duel with the deck changes alone.

### Sim report additions (`src/run/balance.sim.ts`)

- The player seat's order sheets by source cards (K20).
- The AI-proxy's sampled duels as the run played them, for the two order-sheet measures.
- Normal opponents by element, next to the existing elite and boss tables.
- The worst pair's player win rate by opponent.
- Duel turns played and ms per duel-turn (the wall-time row).
- The strict 8.4 checks.

### Strict checks

8.4 is judged on the full sim with its default options (48 seeds, every plan, all unlocks, a midrange player seat). There, any 8.4 miss fails the run sim. `BAL_STRICT=0` prints the misses without failing, for exploratory full runs. The rows:

- average turns ≤ 24;
- turn-cap endings ≤ 0.5%;
- action-capped duels ≤ 0.5%;
- actions per duel ≤ 130;
- ms per decision ≤ 4;
- AI-proxy order sheets p90 ≤ 1;
- Stake prompts against Old Ruo ≤ 0.5;
- pair average 30–45%;
- each element within ±6 pp;
- worst pair ≥ half the mean;
- first elite ≥ 45%;
- max cast lift ≤ +20 pp at n ≥ 60.

Other checks:

- **Every mode, as before WP-09:**
  - no AI faults;
  - the valve never reached;
  - capped duels and turn-cap endings ≤ 1%;
  - AI-proxy wakes ≤ 1.0 and enemy-ability wakes ≤ 0.15 per round;
  - AI-proxy order sheets ≤ 0.3 per duel.
- **Other runs** (the quick sim, `BAL_SEEDS`, `BAL_PLANS`, `BAL_UNLOCKS=none`, another `BAL_STYLE`): 8.4 misses are printed, not failed. Smaller samples and other player styles are not what 8.4 measures. The default quick sim still fails outside WP-07's 22–50% pair band. At the final content it passes, with turn-cap endings at 0.4% and a pair average of 35.8%.
- **Reported, never failed:** the all-duel order-sheet count (K20).

## Plan risks: the levers used

| Risk | Measured | Lever used |
|---|---|---|
| **K2** duel length | 24.74 → 22.72 turns per duel; turn-cap endings 0.7% → 0.28%; 50+ turn duels 9.5% → 7.1% | **Opponent life lowered** for 13 of the 16 opponents, by 1 to 9. The biggest cuts went to the bosses and the stall decks. Walls and heals were swapped for attackers in four decks (Cairn, Thistle, Hollyhock, the Abbot) and in Sprig. Windsown spirit costs and the Overgrow cards' rarity were **not** needed. |
| **K10** offerings at cast | Feed the Bonfire seen −3.6 → −5.5 (cast +4.0 → +3.2); Moongate Bargain seen +3.5 → −0.5. Neither fell more than 8 pp. Crimson Offering, the same kind of offering, fell from +0.3 to −14.0 seen at one point in the pass. | **Crimson Offering cost −1** (its generic part 1 → 0). After: seen −4.5, cast +4.7. No change to Feed the Bonfire or Moongate Bargain. |
| **K14** Riteflare surges | Riteflare spirits, cast lift after: Skyscorch Dragon +7.7 (was +12.2), Cinderstep Adept +8.3, the other five −1.9 to +1.0 | **None needed.** No Riteflare spirit is near +20. |
| **K15** Tide's 7 new cards | Tide +5.4 → +5.0 pp against the mean. Tide's new Nips are below zero (What the Heron Asks −10.2 seen, Lost Among the Reeds −13.2, Before It Opens −15.5), so they are not what carries Tide. | **Stat nerfs** on Tide's five strongest older cards (see the card table), not the Nips' draft weight: lowering the weight of below-zero cards would make Tide stronger, not weaker. |
| **K16** free Spurs | Seen lift after: Where the Bees Winter −0.2 (70 casts), She Knows the Ford −4.0, The Bridge-Sitter −1.5. The Wick-Trimmer −0.7. Spurs per duel 0.96 → 0.78. | **None needed.** The "Spur 1:" lever changes rules text, which WP-09 doesn't own. It was not needed. |
| **K19** more pauses | AI-proxy wakes 0.286 → 0.265 per round, enemy-ability wakes 0.005 → 0.007 | **None needed.** The harm row stays as it is. |
| **K20** order sheets | AI-proxy 0.17 → 0.19 (p90 1), the 8.4 row. All-duel 0.44 → 0.38. | **Engine hand-off:** widen R-G8 (b) (WP-14, with the order oracle). See [Order sheets](#order-sheets-the-ai-proxy-count-and-the-all-duel-count). |
| **K21** AI cost | ms per decision 3.13 → 2.34; actions 102.7 → 92.5; round-robin attack decisions 6.31 → 0.11 ms; seeded fuzz max 178 ms (baseline), 254 ms (mid-pass) → 174 ms | **The attack-plan memo and the crowded-board floors.** Margins and budgets for normal boards are unchanged. |

**K1-01** (Spurs used too often): Spurs per duel were 1.17 before WP-14's fix, 0.96 at the WP-09 baseline and **0.78** after this pass. By element: bloom 0.11, colorless 0.12, ember 0.14, shade 0.14, stone 0.19, tide 0.07.

## Round-2 report fields: before → after (run sim)

| Field | Before | After |
|---|---|---|
| Ability items per duel | 14.39 | 11.79 |
| Ability moments per duel | 14.32 | 11.73 |
| Trigger-only says per duel: Dawn draw / blocks / between blows / main 2 / cleanup | 2.15 / 0.29 / 0.12 / 1.12 / 0.00 | 1.74 / 0.24 / 0.13 / 1.14 / 0.00 |
| Largest batch; most abilities in one turn | 36; 46 | 23; 26 |
| Choices per duel, player seat: order / aim / stake | 0.44 / 0.00 / 0.00 (sheets p90 1, max 28) | 0.38 / 0.00 / 0.00 (sheets p90 1, max 31) |
| Choices per duel, enemy seat: order / aim / stake | 0.28 / 0.00 / 0.00 | 0.08 / 0.00 / 0.00 |
| The AI's Stake pay rate | 100% (1 asked) | 100% (1 asked) |
| Nips per duel; Nips that hit an ability | 0.07; 21 in all | 0.07; 21 in all |
| Casts per duel: Windsown / Handsown | 5.84 / 16.77 | 5.30 / 15.92 |
| Passes and choice answers per duel | 13.01 and 0.72 | 9.92 and 0.47 |
| Thicket rate (blocked attackers) | 10.8% | 11.0% |

The round-robin: ability items 10.15 → 7.52 per duel, Nips 0.12 → 0.14, player-seat order sheets 0.17 → 0.05, actions 93.3 → 81.6, and no Stakes asked of the AI.

## Run tables: before → after

### By element

| Element | Pair run win | vs the mean | Mono run win | First elite (pairs) | Boss (pairs) |
|---|---|---|---|---|---|
| Bloom | 21.4% → 38.0% | +0.7 → +3.4 | 33.3% → 62.5% | 51.0% → 60.2% | 42.7% → 63.5% |
| Tide | 26.0% → 39.6% | +5.4 → +5.0 | 16.7% → 31.3% | 45.2% → 61.8% | 63.3% → 73.1% |
| Shade | 18.2% → 30.7% | −2.4 → −3.9 | 18.8% → 29.2% | 51.6% → 58.2% | 47.9% → 66.3% |
| Ember | 16.1% → 31.3% | −4.5 → −3.3 | 16.7% → 37.5% | 48.8% → 56.6% | 41.9% → 70.6% |
| Stone | 21.4% → 33.3% | +0.7 → −1.3 | 25.0% → 47.9% | 56.4% → 63.2% | 42.7% → 57.7% |
| Mean | 20.6% → 34.6% | | | | |

Mono-bloom at 62.5% is high. Mono plans are reported, not targeted (8.4 judges pairs). At 48 seeds a mono plan's noise is about ±7 pp. The mean seen lift of Bloom's mono-element cards is +1.8, against a range of +1.0 to +2.4 for the other elements, so no single Bloom card stands out.

### By plan

| Plan | Run win | Duels won (of 8) |
|---|---|---|
| bloom+tide | 20.8% → 47.9% | 4.69 → 6.00 |
| bloom+shade | 25.0% → 37.5% | 4.50 → 5.58 |
| bloom+ember | 18.8% → 33.3% | 4.73 → 5.35 |
| bloom+stone | 20.8% → 33.3% | 5.04 → 6.00 |
| tide+shade | 22.9% → 33.3% | 4.50 → 4.81 |
| tide+ember | 27.1% → 35.4% | 4.63 → 4.85 |
| tide+stone | 33.3% → 41.7% | 5.00 → 5.65 |
| shade+ember | 6.3% → 25.0% | 4.13 → 4.75 |
| shade+stone | 18.8% → 27.1% | 4.94 → 5.19 |
| ember+stone | 12.5% → 31.3% | 4.50 → 5.15 |
| mono-bloom | 33.3% → 62.5% | 5.27 → 6.52 |
| mono-tide | 16.7% → 31.3% | 4.71 → 5.40 |
| mono-shade | 18.8% → 29.2% | 4.52 → 4.75 |
| mono-ember | 16.7% → 37.5% | 4.46 → 5.19 |
| mono-stone | 25.0% → 47.9% | 5.15 → 5.81 |
| ALL | 21.1% → 36.9% | 4.72 → 5.40 |

### By gauntlet slot (all plans, all attempts)

| | d1 | d2 | d3 | First elite | d5 | d6 | Second elite | Boss |
|---|---|---|---|---|---|---|---|---|
| Player duel win | 85.0% → 87.1% | 79.5% → 82.2% | 78.0% → 81.4% | 51.6% → 61.6% | 82.8% → 84.6% | 79.1% → 83.8% | 74.4% → 77.3% | 46.5% → 68.4% |

The first duel's player win rate is 87.1%. WP-21's hand-off asked for at least 80% at depth 1.

### Card lift after

- Top cast lifts (n ≥ 60):
  - Lamp-Bound Bargainer +16.2 (69);
  - Withering Matron +15.5;
  - Barrowcat Sentinel +15.4;
  - Elder Solcinder +14.7;
  - Kilnstrike Blessing +14.2.
- Moonwake Tidemother, the baseline's top card, fell from +17.3 to +12.9.
- Cast lift favours expensive cards: a long-enough duel to cast them was already going well. Seen lift is the less biased measure, and no card's seen lift is above +12.7 (Tidecrown Serpent).

## Hand-offs

1. **K20, R-G8 (b) widening (WP-14, engine).**
   - The all-duel order-sheet count is 0.38 per duel. The top source is Pillar Sage's Dawn heal with Watchtower Golem's Dawn summon (196 of 1,900 sheets). The rest are mostly arrival watchers (Dewtrail Snail, Bellringer Sparrow with Terrace Mason).
   - Widening `independentFree` for (a) a heal or a draw next to a summon with no allyArrive watcher whose effect reads life or hand, and (b) arrivals whose watchers' effects are independent would cut most of them. Each change needs the order oracle's proof.
   - 8.4's AI-proxy row (0.19) holds without it.
2. **Engine cost (WP-14).**
   - `computeStats` is O(n²) in `runStateChecks`; `getCardDef` is about 15% of self time in self-play profiles.
   - Not needed for 8.4 (1.42× per duel-turn back to back at R1). It is the largest remaining cost.
3. **A fragile UI test (WP-14, `src/ui`).**
   - `aiClient.test.ts` ("worker, in-thread, and a worker that fails halfway play the same duel") plays Sprig against Ashlet at seed 4244 and needs a duel of more than 40 actions.
   - Changing Sprig's life to 12, or Ashlet's deck, made that duel 32–38 actions long and failed the test. Sprig's life (13) and Ashlet's deck order are held where the test passes.
   - The test should pick its seed (or its decks) for duel length itself, so balance changes can't break it.
   - **Closed (R1 rulings).** The test now takes the first seed from 4242 whose duel, played in-thread, runs past 40 decisions (4242 itself: 58 decisions after K1-03). Sprig's life and Ashlet's deck are no longer held for it.
4. **K1-03** (the Everlasting Rake exploit). **Closed (R1 rulings, `81f2230`):** the main session chose option A, so the default Rake never counts a blocker with Everlasting as killable (R-K6, R-K7). RR-01 and RR-03 are ruled too (plan 2.5, 8.4 and 9.2).
   - Neither sim moved. After the change, `BAL_QUICK=1 npm run sim` printed the same numbers as at the P7 gate, line for line apart from timings, and the full sim (`npm run sim`, strict) printed every "After" figure above unchanged: 34.6% pair average, 25.0% worst pair, 61.6% first elite, +16.2 max cast lift, 22.72 turns, 14 turn-cap endings (0.28%), 92.5 actions, AI-proxy 0.265 wakes and 0.19 order sheets. So the case K1-03 fixes (a Thicket where the old cost rule chose an Everlasting blocker over one that could fall) changed no sim duel, as WP-14 found in its 104-duel run. No re-tune was needed.
   - That full sim's wall time was 324.8 s for 139,565 duel turns (run 112,449 + AI-proxy replays 6,994 + round-robin 20,122): 2.327 ms per duel-turn, **1.44×** v0.2's 1.617 ms, raw 1.73×. It was not run back to back with v0.2; that measure is R1's (RR-01).
5. **K20 and the `computeStats` cost (items 1 and 2)** are left for Drop 2 by the main session's ruling, unless R1's back-to-back wall-time measure fails. Then the `computeStats` cost is the first lever (behaviour unchanged, every test and the fuzz green). **R1: the measure passed (1.42×), so both go to Drop 2.**

## The release check (R1)

R1 reran the full sim on the release content (commit `30f7730` plus the release's doc edits, before the version bump; the bump changes no behaviour) and measured the wall time back to back with v0.2, as ruling RR-01 asks.

- **Balance: no change.** `npm run sim` (strict) passed and printed every balance figure of the "After" column: 34.6% pair average (all 15 plans 36.9%), the element spread bloom +3.4, tide +5.0, shade −3.9, ember −3.3, stone −1.3, worst pair shade+ember 25.0% (half the mean 17.3%), first elite 61.6%, max cast lift +16.2 (Lamp-Bound Bargainer, n = 69), 22.72 turns (p90 42), 14 turn-cap endings of 4,950 (0.28%), 92.5 actions, AI-proxy 0.265 wakes per round (0.007 enemy-ability), 0.19 order sheets (p90 1), 0.00 Stake prompts against Old Ruo (32 duels), valve 0 (most in one turn 26), 0 AI faults. The round-robin: 960 duels, 20.96 turns, 81.6 actions, 0 capped. No re-tune pass was needed.
- **Timing.** Self-play ms per decision: 2.56 in the run sim (p99 40.2) and 2.72 in the round-robin, both under 4. Timings move with machine load; the balance figures do not.

**Wall time, back to back (RR-01).** One machine (4 cores), each sim alone, v0.2 first, then v0.3 straight after:

| | Commit | Wall time (`npm run sim`) | Duel turns played | ms per duel-turn |
|---|---|---|---|---|
| v0.2 | `b79775a` (a scratch copy, `node_modules` linked) | 203.2 s | 116,173 (run 98,605 + round-robin 17,568) | **1.749** |
| v0.3 | release content | 346.5 s | 139,565 (run 112,449 + AI-proxy replays 6,994 + round-robin 20,122) | **2.483** |
| Ratio | | raw **1.71×** | | **1.42×** (target ≤ 1.5×) |

Without the AI-proxy replays (which v0.2 does not have), v0.3 is 2.614 ms per duel-turn, 1.49×. Against WP-09's older v0.2 timing (1.617 ms, not back to back) it would be 1.54×; RR-01 judges the back-to-back pair, which is what this row records. The `computeStats` lever was not needed.

## How to rerun (v0.3)

```sh
npm run sim                                  # both sims, 48 seeds: about 5–6 min on 4 cores
BAL_STRICT=0 npm run sim                     # print 8.4 misses without failing the full sim
BAL_QUICK=1 npm run sim                      # quick mode (12 seeds), WP-07's 22–50% pair band
BAL_JSON=/path/after.json npm run sim        # also write the aggregated numbers as JSON
```

The other `BAL_*` options are as in the v0.2 table below. With `BAL_QUICK`, `BAL_SEEDS`, `BAL_PLANS`, `BAL_UNLOCKS` or `BAL_STYLE` set, 8.4's rows are printed but not judged (see [Strict checks](#strict-checks)).

# v0.2 balance notes (history)

This document covers the balance pass after the Echoes expansion landed. The starting complaint was that Bloom (green) was "disgustingly overpowered". The pass measures the whole game with a run-level simulation. It then tunes cards and opponents against explicit targets and records what changed and why.

A review of v0.2 then found rules and content problems (see [Review follow-up](#review-follow-up)). Their fixes moved balance-relevant numbers, so the 192-seed run was repeated. The summary and the targets table show the current numbers. The "Before → after" sections further down are the record of the balance pass itself, measured before the review fixes.

## Summary

- Before this pass, the run-level sim showed a game that was mostly unwinnable for the AI proxy: **5.1%** run win rate. The first elite was a wall (**27.9%** duel win rate).
- Bloom was the strongest element in run win rate, mean duels won and first-elite win rate. Its cards were not the only outliers, though. Stone's lifebond and vigil walls (Elder Monolith, Peakwarden Colossus, Thousand-Year Crane) had the highest card lifts in the game.
- After the pass and the review fixes (current content, 192 seeds):
  - Run win rate is **33.1%** over all 15 plans and **32.3%** over the 10 pair plans (right after the pass, before the review fixes: 33.8% and 31.9%).
  - The first elite is won **54.8%** of the time (58.6% after the pass).
  - Every element is within **2.3** points of the element mean (1.2 after the pass).
  - No card's lift is above +20 (max cast lift +15.1, Gardenmother Peacock).
- Most of the difficulty problem was in the opponents, not the cards:
  - Opponent life was the main dial. Opponents now have 10 to 16 life (normals), 13 to 16 (elites) and 18 to 24 (bosses).
  - A few opponent "bomb" cards were removed from their decks.
- Card changes:
  - 15 Bloom cards and 2 Bloom multi-element cards were nerfed;
  - 13 other overperformers were nerfed (Stone, Shade, Tide, Ember/Stone);
  - 24 weak cards got small buffs, mostly Ember and Stone commons.

## Targets and where they ended

All numbers come from the AI playing the player seat as a proxy for a human: Thorn 0, no card upgrades, rerolls off, all non-Thorn unlocks owned. "After the pass" is the 192-seed run described below; "now" is the 192-seed run of the current content, after the review fixes.

| target | before | after the pass | now | met? |
|---|---|---|---|---|
| average run win rate across pairs in 30-45% | 4.7% (all 15 plans: 5.1%) | 31.9% (all 15 plans: 33.8%) | 32.3% (all 15 plans: 33.1%) | yes |
| every element's average run win rate within ±6 points of the element mean | bloom +1.7, tide -0.1, shade +0.7, ember -1.8, stone -0.4 | bloom +1.2, tide -0.4, shade +0.9, ember -1.1, stone -0.6 | bloom -0.6, tide +0.2, shade +1.8, ember -2.3, stone +0.9 | yes |
| no pair below half of the mean | lowest shade+ember 1.6% | lowest ember+stone 27.1% (half of mean = 15.9%) | lowest bloom+ember 28.6% (half of mean = 16.2%) | yes |
| Bloom no longer the top element by a clear margin | Bloom top: +1.0 points over shade (36% above the element mean in relative terms), and the most duels won | Bloom 33.1%, only 0.3 points over shade (within noise) | Bloom 31.8%, below the mean; shade is top at +1.8 (within noise) | yes |
| no single card with lift above +20 (cast lift, n ≥ 60) | max +26.0 (elder_monolith) | max +14.4 (elder_pearlmaw) | max +15.1 (pr_gardenmother_peacock) | yes |
| first-elite duel win rate ≥ 45% | 27.9% | 58.6% | 54.8% | yes |
| difficulty curve: duel 1 easy, first elite challenging, boss hard | see slot table | see slot table | see the review follow-up | yes |

## Review follow-up

A review of v0.2 found rules bugs and content problems. This section lists the fixes that touch balance and the numbers of the current content (192 seeds per plan, 2880 runs, the same sim and drafter as the pass). The "after the pass" numbers are those of the sections below.

### Rules and offer changes

- **Offering up is a real cost.** A rite that offers up N of your spirits (Moongate Bargain, Feed the Bonfire, Crimson Offering and so on) can't be cast with fewer than N spirits, and a spirit's or talisman's ability that can't offer up does nothing more (Pale Lantern-Drinker draws nothing on an empty board). Before, Moongate Bargain was a 3-energy unconditional kill on an empty board.
- **Auto-pay keeps floating energy for the hand.** The payment planner now plans the floating pool and the shrines together: it keeps a pool entry (or an "any" energy) when that keeps another hand card castable this turn, and otherwise still spends the pool first.
- **Energy talismans are extra sources.** Auto-attune no longer swaps a basic shrine for each energy talisman, so a talisman adds a source instead of replacing one (DESIGN 6.4).
- **Colorless cards in draft and reward offers.** They were only drawn in off-element slots, so the two colorless mythics were offered in about 0.5% of runs and never measured (n = 0 in the pass's runs: Starpetal Offering and Lacquered Nesting Guardian). A top-element slot can now draw a colorless card at the colorless share of the pool, and the colorless mythics join the top elements' mythics. Every mythic is now offered in 4-12% of runs (`run.test.ts` checks at least 3%).
  - A first version put all colorless cards in the top-element pool. Colorless talismans (Wanderer's Satchel and others) then crowded the offers, and the run win rate fell to 28.9% (pairs 27.8%, below target). The share rule above replaced it.
- **AI:** a talisman that offers up a spirit at every dawn (The Hungering Standard) is now valued as a recurring cost, so the AI no longer casts it into its own small board.
- **Names only** (ids unchanged, so saves and sims are unaffected): the keywords Ward, Twinstrike, Kindle, Venom and Dread are now Veiled, Twofold, Riteflare, Blightsting and Daunting; Kindle Newt is Ashfoot Newt, Bedrock Ward is Bedrock Brace, and The Great Returning (`pr_the_great_returning`) is The Forgetting Sea.

### Card changes in the review

These fix exact copies, strictly worse cards and element-identity drift. New data tests now fail on any of them: no two draftable cards are exact copies, no card is strictly worse than another non-mythic card with the same rules text, and no two cards of the same element share a glyph (14 glyphs changed, art only).

| card | old | new | why | seen lift after the pass → now (n) |
|---|---|---|---|---|
| ti_fogfeather_dove | 2/1 Drift, cost 2 | 1/3 Drift | exact copy of Mistveil Swan | +1.4 (890) → +1.5 (988) |
| st_ledgehorn_goat | 2/4 Vigil, cost 3 | 3/3 Vigil | exact copy of Stonehide Buffalo | +2.3 (1381) → +1.7 (1341) |
| em_dawnflare_horn | "each spirit you control gains Swift this turn" | "... gets +1/+0 and gains Swift this turn" | strictly worse than the colorless Wind-Step Sandals (cost 2) | +0.6 (50) → -5.3 (49) |
| sh_hollow_reliquary | allyFall: draw a card, lose 1 life | allyFall: draw a card | strictly worse than the colorless Bone Abacus (cost 3) | -9.1 (30) → +4.8 (30) |
| riverborn_trickster | cost 4 (2🌊🌊) 3/2 | cost 3 (1🌊🌊) 2/2 | strictly worse than Wavecrest Seal (cost 4, 3/3) | +3.0 (576) → +3.0 (728) |
| ec_ti_petal_card_reading | draw two (cost 3) | draw two, exhaust a random enemy spirit | Moonpool Reverie draws two for 2 | +1.2 (274) → -2.9 (408) |
| molten_verdict | cost 4 (2🔥🔥) | cost 3 (1🔥🔥) | Skyfire Comet (cost 4) did more | -0.6 (514) → +3.1 (828) |
| taproot_call | shrine enters exhausted | shrine enters ready | strictly worse than Shrine Gardener | -0.4 (297) → -6.3 (286) |
| ec_bl_mossback_silverback | Daunting | Thorns | Daunting is evasion, which Bloom never gets | +0.1 (751) → -1.0 (438) |
| ec_em_wildfire_season | cost 3 (1🔥🔥), 3 damage to each spirit | cost 5 (3🔥🔥), 3 damage to each enemy spirit | it burned Ember's own small spirits: -11.1 seen, -18.2 cast | -11.1 (91) → +6.2 (258) |
| bl_grovewarden_badger | cost 3 | cost 2 | Bloom's ally-arrive payoff was far worse than Stone's Gatehouse Kitten | -1.8 (543) → +4.0 (880) |

Small samples (Dawnflare Horn, Hollow Reliquary: n < 60) are noise. Taproot Call and Petal-Card Reading only got better, yet their seen lift dropped by 4-7 points; at n ≈ 300-400 (about ±3 points per standard error) that is noise plus drafting selection, so they were left as they are.

### Opponent changes in the review

The review found that no opponent used a v0.2 mechanic (talismans, mythics, extra turns, offering up, Twofold, Thorns, Perennial and so on), so the AI paths for them only ran in sims. Each elite and boss now has a few, at the same deck size:

| opponent | tier | deck changes (− removed, + added) | life |
|---|---|---|---|
| ozul | elite | −1 shrine_ember, −1 stonehide_buffalo, +1 em_cinderstar_charm, +1 ec_st_twin_palm_hare | 13 |
| pale_ferryman | elite | −1 shrine_tide, −1 gloomcap_mite, +1 ti_pearl_compass, +1 sh_pale_lantern_drinker | 16 → 17 |
| grandmother_hollyhock | elite | −1 sap_surge, −1 dewmoss_sprite, +1 ec_bl_bramblecoat_sloth, +1 ec_bl_hedgerow_rose | 14 |
| lady_sootveil | elite | −1 shrine_shade, −1 ember_flick, −1 gloomcap_mite, +1 sh_obsidian_hourglass, +1 ec_em_ashglare_tigress, +1 ec_sh_ninelife_gravecat | 16 |
| vesperine | boss | −1 shrine_shade, +1 pr_midnight_inkstone | 18 |
| sunken_sovereign | boss | −1 receding_wave, +1 pr_second_moonrise | 24 → 23 |
| stone_abbot | boss | −1 shrine_stone, −1 lantern_monk, +1 st_key_to_the_hermitage, +1 ec_st_ironquill_hedgehog | 23 → 24 |

The life changes even out the bosses and elites after the new cards. In the first run with the new decks, the Sunken Sovereign (Second Moonrise) and Vesperine got about 8 points harder, while the Abbot got 8 points and the Ferryman 5 points easier. Vesperine also had a Hollowhorn Stalker at first; it was taken out again.

### Numbers now

| | run win | duels won (of 8) | d1 | d2 | d3 | Elite 1 | d5 | d6 | Elite 2 | Boss |
|---|---|---|---|---|---|---|---|---|---|---|
| after the pass | 33.8% | 5.59 | 89.8% | 86.8% | 86.5% | 58.6% | 88.8% | 87.6% | 73.8% | 53.6% |
| now | 33.1% | 5.45 | 86.8% | 86.5% | 87.1% | 54.8% | 89.0% | 89.4% | 75.4% | 55.3% |

| element | pair plans run win (after the pass → now) | spread now | mono plan run win (after the pass → now) | Elite 1 now | Boss now |
|---|---|---|---|---|---|
| bloom | 33.1% → **31.8%** | -0.6 | 38.5% → 31.3% | 56.5% | 52.5% |
| tide | 31.5% → **32.6%** | +0.2 | 35.9% → 37.5% | 53.1% | 59.0% |
| shade | 32.8% → **34.1%** | +1.8 | 40.1% → 40.6% | 54.2% | 59.8% |
| ember | 30.7% → **30.1%** | -2.3 | 38.5% → 30.2% | 50.0% | 55.0% |
| stone | 31.3% → **33.2%** | +0.9 | 34.4% → 33.3% | 58.4% | 48.4% |
| mean | 31.9% → **32.3%** | | 37.5% → 34.6% | | |

Pairs now: bloom+tide 32.8%, bloom+shade 35.9%, bloom+ember 28.6%, bloom+stone 29.7%, tide+shade 30.7%, tide+ember 33.3%, tide+stone 33.3%, shade+ember 29.2%, shade+stone 40.6%, ember+stone 29.2%.

| opponent | tier | life now | opponent win rate after the pass → now |
|---|---|---|---|
| ozul | elite | 13 | 40.1% → 44.1% |
| pale_ferryman | elite | 17 | 28.2% → 24.4% |
| grandmother_hollyhock | elite | 14 | 41.0% → 47.0% |
| lady_sootveil | elite | 16 | 27.8% → 26.2% |
| vesperine | boss | 18 | 45.8% → 46.4% |
| sunken_sovereign | boss | 23 | 43.6% → 45.8% |
| stone_abbot | boss | 24 | 49.0% → 42.4% |

Normal opponents are within about 3 points of their numbers after the pass.

**Mythics, including the two that were never measured.** Seen lift now (n): Gardenmother Peacock +11.8 (533), The Ebb Before the Flood +11.5 (75), Moonwell Revelation +8.1 (267), Bonfire-Hearted Oni +7.9 (516), Thousand-Year Crane +7.0 (459), **Lacquered Nesting Guardian +6.9 (1131)**, Lamp-Bound Bargainer +6.4 (619), Moonsinger of the Deep +4.9 (368), Starfall Inferno +3.1 (381), Midnight Inkstone +3.0 (316), Everspring Peach +2.3 (324), Grandmother Neverfell +2.1 (742), Umbravore +1.6 (729), Silence of the Summit +0.8 (61), **Starpetal Offering +0.7 (900)**, Second Moonrise +0.3 (227), First Coin of the Mountain -0.6 (412), Shard of the Noon Sun -0.9 (363), Tear of the Still Sea -3.1 (301), The Forgetting Sea -17.1 (49). The cast-lift maximum among mythics is the Peacock's +15.1. None needs a change; the Peacock is the first to watch.

**Energy talismans after the additive fix.** For the AI player they read about the same as before: Key to the Hermitage -8.1 → -0.3 seen, Pearl Compass -13.8 → -11.3, Obsidian Hourglass -11.8 → -6.8, Cinderstar Charm -1.7 → -5.1, Fivefold Prism -0.9 → -5.2; the 0-cost primals are at -3 to +3. Samples are small (100-400 duels, about ±5 points) and the AI still does not plan a bigger turn around extra energy (concern 2). For a human the fix is structural: a drafted talisman is now one more source.

## Methodology

### The run-level simulation (`src/run/balance.sim.ts`)

**Plans.** There are 15 plans:
- one per element pair (10 plans, e.g. `bloom+tide`);
- one mono-leaning plan per element (`mono-bloom` and so on).

A mono plan drafts its main element and picks a splash once it holds two or more off-element pips.

**Drafting through the real run API.**
- `startRun(meta, seed, 0)` creates a run at Thorn 0.
- `draftPick` is called for all 14 picks, using the offers that `offers.ts` really generates: element bias, rarity and mythic weights, and the mythic copy limit. Rerolls are not used.
- The bot scores each offered card with a static rating, then adds plan fit:
  - off-plan cards are refused;
  - there is a curve penalty for a fourth or later 5+ cost card;
  - there is a small push toward about 60-75% spirits;
  - energy talismans are rated as energy, not as spells.

**The static rating.** `cardRating()` is exported from the sim file. For spirits it uses the duel AI's own `spiritValue` for the body. It then adds rough values for abilities, rite effects and talismans, minus an energy-cost curve.

The rating was tuned against the sim's own lift data so that the bot drafts roughly the cards that win. The correlation between a card's rating and its measured lift rose from 0.31 to 0.49. Without this, the bot under-drafted lifebond and sturdy bodies and over-drafted cheap tricks.

**Playing the gauntlet.**
- Each duel is played with `chooseAiAction` on both seats, through `startDuel` / `updateDuel` / `resolveDuel`. The player uses the `midrange` style; opponents use their own style.
- Rewards go through `pickRewardCard` (or skip, if nothing fits the plan), `pickRelic` and `pruneCard` (the worst-rated card, if it is bad enough), then `leaveReward`.
- The single Rebirth is used automatically, because the run API retries the same opponent.
- A duel that exceeds 3,000 actions counts as a loss. None did in the final runs.

**Seeds.** Every plan plays the same seed list, so every plan faces the same gauntlets and offers. Runs are split across 4 child processes, and the parent aggregates them.

### What the report contains

- **Per plan and per element:**
  - run win rate;
  - mean duels won (out of 8);
  - duel win rate at each gauntlet slot: d1 d2 d3 ELITE1 d5 d6 ELITE2 BOSS, counting all attempts including Rebirth retries.
- **Element numbers.** An element's run win rate is the mean of its four pair plans. Mono plans are reported separately.
- **Card lift.** This is the player's duel win rate in duels with the card, minus the expected rate for that plan at that slot. It is measured three ways:
  - **cast:** the card was cast this duel. This is biased upward for expensive cards, because games that last long enough to cast them were already going well.
  - **seen:** the card was drawn this duel. This is the least biased measure and the main one used here.
  - **deck:** the card was in the deck. This is diluted but fully unbiased.

  The report shows the top and bottom cards, every mythic at any sample size, and the mean seen lift of each element's mono-element cards.
- **Opponents:**
  - their win rate per gauntlet slot;
  - each element's win rate against each elite and boss;
  - opponent-card lift (the opponent's win rate when it cast a card, against its own slot average).
- **Final deck shape:** size, spirits and rites, mythics, and how on-plan the deck is.

### Sample sizes and noise

At 192 seeds a plan has 192 runs, so a 33% run win rate has a standard error of about 3.4 points per plan. An element averages four plans, about 1.7 points. Differences of 2 to 3 points between elements are therefore within noise.

The default `npm run sim` uses 48 seeds and is noisier still: about ±7 points per plan and ±3 per element. For example, one default run after the pass showed Bloom +4.9 and Ember −4.5, where the 192-seed run shows +1.2 and −1.1. Use the default run for a quick check and a 96 to 192 seed run for decisions. The run report now prints this noise under the plan table (one standard error per plan and per element), with a reminder below 192 seeds.

### The opponent round-robin (`src/ai/balance.sim.ts`)

This sim was already there and was kept as is. It plays every opponent deck against every other. It is useful for relative opponent strength, but it does not reflect what a drafted player deck meets.

## How to rerun

```sh
npm run sim                      # both sims, run sim at 48 seeds: about 3.2 min on 4 cores
BAL_QUICK=1 npm run sim          # quick mode, 12 seeds per plan: about 1.6 min in all (run sim alone: about 40 s)

# The run sim alone, with options:
npx vitest run --config vitest.sim.config.ts src/run/balance.sim.ts
BAL_SEEDS=192 BAL_JSON=screenshots/after.json npx vitest run --config vitest.sim.config.ts src/run/balance.sim.ts
```

| env | meaning |
|---|---|
| `BAL_QUICK=1` | 12 seeds per plan |
| `BAL_SEEDS=n` | seeds per plan (default 48) |
| `BAL_WORKERS=n` | child processes (default min(4, CPUs); 1 = in-process) |
| `BAL_UNLOCKS=none` | fresh meta: base pool only, no unlocks |
| `BAL_STYLE=aggro\|midrange\|control` | AI style on the player seat (default midrange) |
| `BAL_PLANS=bloom+tide,mono-ember` | only these plans |
| `BAL_JSON=path` | also write the aggregated numbers as JSON, for before/after diffs |
| `BAL_DEBUG=n` | print the first n runs: duel results and final deck with ratings |

The test timeout scales with the number of runs. Each run takes about 0.9 s of one core: a 192-seed run takes about 11 minutes on 4 cores.

## Before → after

These sections are the record of the balance pass itself. They were measured before the review fixes; for the current numbers see [Numbers now](#numbers-now).

**Before** is the content as it was at the start of this pass: base cards as committed, the Echoes and expansion sets as other agents delivered them, and the committed opponents. **After** is the current content.

Both were measured with the final sim and drafter, at 192 seeds per plan (2880 runs each). The before content was rebuilt in a scratch copy of the tree by reverting every change listed below.

### Gauntlet slots (all plans)

| | run win | duels won (of 8) | d1 | d2 | d3 | Elite 1 | d5 | d6 | Elite 2 | Boss |
|---|---|---|---|---|---|---|---|---|---|---|
| before | 5.1% | 3.09 | 73.8% | 65.7% | 68.8% | 27.9% | 78.2% | 78.0% | 53.9% | 36.9% |
| after | 33.8% | 5.59 | 89.8% | 86.8% | 86.5% | 58.6% | 88.8% | 87.6% | 73.8% | 53.6% |

The curve:
- The first three normal duels are easy (about 86-90%).
- The first elite is the first real check (about 58.6%).
- The late normals are easy again.
- The second elite is a moderate check (73.8%). By then the deck has grown and has usually picked up relics.
- The boss is the hardest duel of the run (53.6% player win rate), but it is beatable.

### Per element

| element | pair plans run win (before → after) | spread vs element mean | mono plan run win | duels won (pairs) | Elite 1 | Boss |
|---|---|---|---|---|---|---|
| bloom | 6.4% → **33.1%** | +1.7 → +1.2 | 7.3% → 38.5% | 3.28 → 5.47 | 29.3% → 57.9% | 35.0% → 53.2% |
| tide | 4.6% → **31.5%** | -0.1 → -0.4 | 6.8% → 35.9% | 2.84 → 5.37 | 28.5% → 54.5% | 39.8% → 58.6% |
| shade | 5.3% → **32.8%** | +0.7 → +0.9 | 6.2% → 40.1% | 3.06 → 5.56 | 26.8% → 60.8% | 40.6% → 53.1% |
| ember | 2.9% → **30.7%** | -1.8 → -1.1 | 5.7% → 38.5% | 2.78 → 5.37 | 24.7% → 53.7% | 30.6% → 51.1% |
| stone | 4.3% → **31.2%** | -0.4 → -0.6 | 3.1% → 34.4% | 3.11 → 5.73 | 27.4% → 64.0% | 31.4% → 43.9% |
| mean | 4.7% → **31.9%** | | | | | |

### Per pair and mono plan

| plan | run win before | run win after | duels won before → after | Elite 1 before → after | Boss before → after |
|---|---|---|---|---|---|
| bloom+tide | 5.2% | **33.9%** | 2.99 → 5.24 | 29.9% → 50.0% | 34.5% → 67.7% |
| bloom+shade | 9.4% | **33.9%** | 3.57 → 5.51 | 30.2% → 61.0% | 45.0% → 54.6% |
| bloom+ember | 5.7% | **33.3%** | 3.08 → 5.34 | 30.1% → 52.3% | 35.5% → 52.9% |
| bloom+stone | 5.2% | **31.2%** | 3.48 → 5.79 | 27.5% → 69.8% | 25.0% → 42.6% |
| tide+shade | 5.2% | **30.2%** | 2.80 → 5.30 | 29.1% → 58.3% | 43.5% → 61.1% |
| tide+ember | 2.6% | **28.1%** | 2.55 → 5.19 | 23.3% → 48.1% | 50.0% → 59.3% |
| tide+stone | 5.2% | **33.9%** | 3.01 → 5.74 | 31.4% → 62.1% | 38.5% → 49.6% |
| shade+ember | 1.6% | **34.4%** | 2.72 → 5.49 | 21.3% → 56.9% | 20.0% → 55.9% |
| shade+stone | 5.2% | **32.8%** | 3.17 → 5.93 | 26.5% → 66.8% | 43.5% → 44.1% |
| ember+stone | 1.6% | **27.1%** | 2.77 → 5.44 | 24.2% → 58.0% | 18.8% → 39.4% |
| mono-bloom | 7.3% | **38.5%** | 3.43 → 5.74 | 27.4% → 58.7% | 36.8% → 57.8% |
| mono-tide | 6.8% | **35.9%** | 3.09 → 5.52 | 30.5% → 53.1% | 48.1% → 65.1% |
| mono-shade | 6.2% | **40.1%** | 3.35 → 5.88 | 29.5% → 61.7% | 36.4% → 60.6% |
| mono-ember | 5.7% | **38.5%** | 3.12 → 5.87 | 30.5% → 58.1% | 42.3% → 56.9% |
| mono-stone | 3.1% | **34.4%** | 3.17 → 5.86 | 27.3% → 66.0% | 31.6% → 48.2% |

### Opponents

| opponent | tier | life before → after | opponent win rate before | after, by slot | after, all |
|---|---|---|---|---|---|
| sprig | normal | 15 → 13 | s0 29%, s1 22%, s2 21% | s0 11%, s1 10% | 10.3% |
| old_ruo | normal | 16 → 12 | s0 24%, s1 27%, s2 21% | s0 10%, s1 10% | 9.9% |
| ashlet | normal | 16 → 10 | s1 37%, s2 33% | s1 15%, s2 13% | 14.0% |
| gloam | normal | 17 → 12 | s1 30%, s2 27% | s1 14%, s2 12% | 13.4% |
| brother_cairn | normal | 18 → 14 | s1 48%, s2 41%, s4 13% | s1 14%, s2 15%, s4 4% | 13.2% |
| lady_nenuphar | normal | 19 → 13 | s4 35%, s5 27% | s4 16%, s5 17% | 16.6% |
| murkwhisper | normal | 19 → 15 | s4 11%, s5 23% | s4 8%, s5 12% | 10.1% |
| cindergrave | normal | 19 → 14 | s4 19%, s5 19% | s4 15%, s5 12% | 13.5% |
| warden_thistle | normal | 20 → 16 | s4 22%, s5 17% | s4 9%, s5 5% | 7.0% |
| ozul | elite | 20 → 13 | s3 67%, s6 45% | s3 44%, s6 28% | 40.1% |
| pale_ferryman | elite | 21 → 16 | s3 71%, s6 56% | s3 33%, s6 20% | 28.2% |
| grandmother_hollyhock | elite | 22 → 14 | s3 77%, s6 61% | s3 44%, s6 28% | 41.0% |
| lady_sootveil | elite | 22 → 16 | s6 36% | s6 28% | 27.8% |
| vesperine | boss | 26 → 18 | s7 55% | s7 46% | 45.8% |
| sunken_sovereign | boss | 28 → 24 | s7 56% | s7 44% | 43.6% |
| stone_abbot | boss | 30 → 23 | s7 75% | s7 49% | 49.0% |

Player win rate against each elite and boss, pair plans by element (after):

| element | ozul | pale_ferryman | grandmother_hollyhock | lady_sootveil | vesperine | sunken_sovereign | stone_abbot |
|---|---|---|---|---|---|---|---|
| bloom | 59.5% (440) | 70.2% (326) | 60.7% (417) | 71.9% (199) | 60.4% (149) | 55.5% (128) | 46.5% (200) |
| tide | 55.0% (447) | 74.9% (303) | 51.0% (439) | 67.6% (207) | 50.0% (136) | 66.4% (116) | 60.2% (161) |
| shade | 62.2% (431) | 68.0% (344) | 66.6% (401) | 68.5% (213) | 54.7% (148) | 46.5% (142) | 56.8% (185) |
| ember | 58.3% (432) | 67.2% (323) | 52.1% (436) | 77.3% (194) | 58.3% (144) | 64.4% (118) | 38.0% (200) |
| stone | 65.0% (452) | 76.1% (322) | 66.1% (419) | 71.3% (223) | 42.7% (171) | 51.3% (156) | 39.5% (220) |

### Notable card lifts after (seen lift, n = duels where it was drawn)

Top 10 and bottom 8 by seen lift (n ≥ 100):

| card | type, cost | seen lift after (n) | seen lift before (n) | cast lift after (n) |
|---|---|---|---|---|
| ec_st_thousand_year_crane | spirit 5(3🪨🪨) 2/4 | +10.6 (458) | +16.1 (391) | +12.2 (418) |
| sh_widowmother_of_the_hollow | spirit 5(3🌑🌑) 3/3 | +8.8 (422) | +14.4 (377) | +12.1 (380) |
| elder_pearlmaw | spirit 6(4🌊🌊) 4/4 | +8.4 (540) | +13.2 (418) | +14.4 (426) |
| pr_second_moonrise | rite 2(1🌊) | +8.2 (258) | +8.7 (172) | +7.6 (241) |
| st_mountainback_sauropod | spirit 6(4🪨🪨) 5/6 | +8.1 (492) | +7.5 (283) | +13.0 (421) |
| st_hillshrine_bear | spirit 4(3🪨) 3/4 | +7.7 (2019) | +9.9 (1419) | +9.2 (1884) |
| granite_tortoise | spirit 4(3🪨) 2/5 | +7.5 (861) | +12.1 (572) | +9.1 (789) |
| hollow_reaper | spirit 4(2🌑🌑) 3/3 | +6.9 (817) | +6.0 (583) | +9.4 (740) |
| ec_ti_the_ebb_before_the_flood | rite 6(4🌊🌊) | +6.8 (100) | +20.7 (66) | +5.9 (75) |
| elder_lotusheart | spirit 6(4🌸🌸) 5/5 | +6.5 (730) | +11.3 (556) | +12.5 (602) |
| … | | | | |
| em_stoke_the_coals | rite 1(🔥) | -6.1 (219) | -4.6 (147) | -2.5 (152) |
| ec_mu_wind_step_sandals | talisman 2(2) | -6.3 (238) | -6.3 (199) | -7.2 (220) |
| ec_bl_seedhoard_dormouse | spirit 2(1🌸) 1/1 | -6.8 (475) | -0.0 (410) | -5.8 (455) |
| drums_of_the_pyre | rite 2(1🔥) | -6.9 (186) | -12.5 (116) | -2.6 (152) |
| ec_mu_lilycoil_water_snake | spirit 2(🌸🌊) 1/1 | -7.5 (159) | -1.5 (135) | -7.6 (146) |
| st_key_to_the_hermitage | talisman 2(1🪨) | -8.1 (135) | -4.2 (110) | -1.6 (108) |
| ec_em_sunrise_charge | rite 2(1🔥) | -9.1 (246) | -1.3 (231) | -1.1 (204) |
| ti_pearl_compass | talisman 2(1🌊) | -13.8 (117) | -2.6 (106) | -1.0 (92) |

Mythics (after). Starpetal Offering and Lacquered Nesting Guardian are missing because they were never offered in these runs (n = 0, see the review follow-up); both are measured in [Numbers now](#numbers-now).

| mythic | type, cost | seen lift after (n) | seen lift before (n) | cast lift after (n) |
|---|---|---|---|---|
| ec_st_thousand_year_crane | spirit 5(3🪨🪨) 2/4 | +10.6 (458) | +16.1 (391) | +12.2 (418) |
| pr_second_moonrise | rite 2(1🌊) | +8.2 (258) | +8.7 (172) | +7.6 (241) |
| ec_ti_the_ebb_before_the_flood | rite 6(4🌊🌊) | +6.8 (100) | +20.7 (66) | +5.9 (75) |
| pr_gardenmother_peacock | spirit 5(3🌸🌸) 3/4 | +6.3 (647) | +12.8 (524) | +8.6 (576) |
| pr_starfall_inferno | rite 6(4🔥🔥) | +4.8 (394) | +9.7 (326) | +10.3 (287) |
| pr_midnight_inkstone | talisman 0(0) | +4.1 (299) | +5.7 (201) | +5.9 (259) |
| ec_em_bonfire_hearted_oni | spirit 5(3🔥🔥) 3/3 | +3.9 (294) | +6.4 (207) | +6.6 (254) |
| pr_lamp_bound_bargainer | spirit 4(2🌑🌑) 3/4 | +3.8 (474) | +5.6 (383) | +6.8 (399) |
| pr_tear_of_the_still_sea | talisman 0(0) | +3.8 (328) | +4.6 (237) | +5.5 (280) |
| pr_moonwell_revelation | rite 1(🌊) | +3.6 (348) | +0.5 (189) | +7.1 (330) |
| ec_bl_grandmother_neverfell | spirit 6(4🌸🌸) 5/5 | +3.2 (598) | +7.2 (503) | +7.5 (489) |
| pr_first_coin_of_the_mountain | talisman 0(0) | +0.6 (376) | +1.0 (224) | +4.1 (287) |
| pr_shard_of_the_noon_sun | talisman 0(0) | +0.0 (345) | +1.2 (253) | +2.1 (304) |
| pr_moonsinger_of_the_deep | spirit 4(2🌊🌊) 3/4 | -0.1 (290) | +9.6 (233) | +2.4 (248) |
| ec_sh_umbravore_the_lantern_eater | spirit 6(4🌑🌑) 5/5 | -0.2 (469) | +1.4 (319) | +6.3 (367) |
| pr_silence_of_the_summit | rite 5(3🪨🪨) | -2.4 (39) | +8.8 (32) | -4.5 (17) |
| pr_everspring_peach | talisman 0(0) | -3.3 (490) | +3.8 (369) | +0.9 (396) |
| pr_the_great_returning | rite 3(2🌊) | -12.0 (31) | +0.3 (36) | -8.5 (22) |

## Card changes (old → new)

Stats are power/toughness. Costs are total energy. The rules text is generated by `describeCard`, so it follows the data automatically. Seen lift is before → after, from the two runs above.

### Bloom: the requested nerfs, checked against data

| card | change | seen lift before → after | why |
|---|---|---|---|
| fernback_elk | 3/4 → 2/4 | +4.1 (1464) → +0.5 (1470) | One of the most-drafted Bloom commons. A 3-power, 4-toughness 3-drop with Canopy out-traded most early ground bodies. It is still a good blocker. |
| barkclad_ox | 4/5 → 3/5 | +4.5 (1321) → +1.7 (1190) | A vanilla 4-drop above the stat curve. It is also in several opponent decks. |
| old_grove_graft | cost 2 → 3 | +5.7 (263) → +3.6 (117) | Permanent +2/+2 for 2 energy was a very strong rate. It was also a top opponent card for Hollyhock and Nenuphar. |
| sap_surge | unchanged | +0.3 (718) → -1.9 (856) | Data showed no outlier. It is a this-turn trick, and the AI under-uses those (see concerns). |
| taproot_call | loses "Gain 2 life" | -0.5 (372) → -0.4 (297) | No outlier at the start. After the other Bloom trims it drifted to about +4 seen. The extra life was the requested target, so it is now a pure ramp rite. |
| hundredfold_bloom | cost 5 → 6; the buff now resolves before the summon | +7.8 (159) → +5.9 (53) | The two new Greenlings also got the permanent +1/+1, so it was a wide anthem plus two 2/2s for 5. Now it makes two 1/1s and costs 6. |
| ancient_lilyback | 6/6 → 5/5 | +8.3 (747) → +1.8 (719) | A 6/6 Canopy plus 3 life for 6 was far above the stat curve. |
| blossom_matriarch | 3/3 → 2/3 | +9.8 (596) → +3.0 (604) | An anthem on a 3-power body in a token-heavy element. It had one of the highest seen lifts among Bloom rares. |
| everbud_sapling | 1/2 → 1/1 | +2.7 (682) → +1.1 (586) | It grows every dawn. It was only a mild outlier, but Bloom's lead was spread over many cards, so it took a small trim. |
| orchard_warden | 3/4 → 2/3 | +7.6 (186) → +3.1 (238) | A Greenling every dawn on a sturdy body. Its lift was high at the start and still high after the first pass. |

### All card changes

| card | element | rarity | old | new | seen lift before → after |
|---|---|---|---|---|---|
| ancient_lilyback | Bloom | uncommon | 6/6 | 5/5 | +8.3 (747) → +1.8 (719) |
| barkclad_ox | Bloom | common | 4/5 | 3/5 | +4.5 (1321) → +1.7 (1190) |
| bl_grovewarden_badger | Bloom | uncommon | 2/2 | 1/2 | +6.5 (597) → -1.8 (543) |
| blossom_matriarch | Bloom | rare | 3/3 | 2/3 | +9.8 (596) → +3.0 (604) |
| ec_bl_grovestride_palmwalker | Bloom | common | 5/5 | 4/5 | +6.4 (1116) → +0.1 (755) |
| ec_bl_mossback_silverback | Bloom | common | 4/3 | 3/3 | +2.7 (1117) → +0.1 (751) |
| ec_bl_mossmother_bison | Bloom | rare | 4/4; "On arrival: Gain 4 life. · On fall: Summon two 1/1 Bloom Greenling tokens." | 3/4; "On arrival: Gain 2 life. · On fall: Summon two 1/1 Bloom Greenling tokens." | +4.7 (508) → +0.8 (494) |
| ec_bl_prismplume_parrot | Bloom | uncommon | cost 1 | cost 2 | +4.3 (306) → +0.1 (116) |
| elder_lotusheart | Bloom | rare | 6/6 | 5/5 | +11.3 (556) → +6.5 (730) |
| everbud_sapling | Bloom | uncommon | 1/2 | 1/1 | +2.7 (682) → +1.1 (586) |
| fernback_elk | Bloom | common | 3/4 | 2/4 | +4.1 (1464) → +0.5 (1470) |
| gardenheart_vessel | Bloom | rare | 4/4 | 3/4 | +4.8 (366) → +1.6 (458) |
| hundredfold_bloom | Bloom | rare | cost 5; "Summon two 1/1 Bloom Greenling tokens. Each spirit you control gets +1/+1 permanently." | cost 6; "Each spirit you control gets +1/+1 permanently. Summon two 1/1 Bloom Greenling tokens." | +7.8 (159) → +5.9 (53) |
| old_grove_graft | Bloom | uncommon | cost 2 | cost 3 | +5.7 (263) → +3.6 (117) |
| taproot_call | Bloom | common | "Put a shrine from your deck into play exhausted. Gain 2 life." | "Put a shrine from your deck into play exhausted." | -0.5 (372) → -0.4 (297) |
| mu_gravegarden_hare | Bloom/Shade | rare | 2/3 | 2/2 | +0.3 (233) → +2.9 (194) |
| orchard_warden | Bloom/Stone | rare | 3/4 | 2/3 | +7.6 (186) → +3.1 (238) |
| mu_duckweed_drifter | Bloom/Tide | uncommon | 2/3 | 3/3 | -2.2 (238) → -2.7 (370) |
| ec_em_coalknuckle_brawler | Ember | common | 2/1 | 2/2 | -5.3 (258) → -2.4 (596) |
| ec_em_lanternfair_juggler | Ember | common | 2/2 | 2/3 | -5.2 (509) → -2.0 (951) |
| ec_em_twinpincer_lobster | Ember | common | 1/2 | 1/3 | -6.6 (412) → -1.2 (891) |
| em_cinderspot_beetle | Ember | common | 2/1 | 2/2 | -2.7 (677) → -0.6 (1234) |
| em_firecracker_macaque | Ember | uncommon | 2/1 | 2/2 | -4.0 (234) → -1.9 (568) |
| em_flameblade_duelist | Ember | uncommon | 3/2 | 3/3 | -0.4 (325) → -3.0 (527) |
| em_pyre_dancer | Ember | common | 1/1 | 1/2 | -2.2 (536) → -2.2 (972) |
| em_sparkfall_drizzle | Ember | common | cost 2 | cost 1 | -2.4 (330) → -1.5 (964) |
| fuseling | Ember | common | 1/1 | 2/1 | -2.3 (476) → +0.8 (1062) |
| hearthfire_keeper | Ember | uncommon | 2/2 | 3/2 | -2.9 (366) → -0.1 (731) |
| kindle_newt | Ember | common | 2/1 | 2/2 | -6.0 (530) → -3.8 (1149) |
| skyfire_comet | Ember | rare | cost 5 | cost 4 | +1.6 (193) → -1.3 (383) |
| kilnforged_sentinel | Ember/Stone | rare | 4/5 | 4/4 | +8.6 (149) → +1.6 (107) |
| ec_sh_barrowlight_necromancer | Shade | rare | 3/3 | 2/3 | +11.2 (324) → +2.4 (302) |
| eclipse_wraith | Shade | rare | 3/3 | 3/2 | +5.0 (257) → +1.3 (252) |
| elder_mourncrown | Shade | rare | 5/5 | 4/5 | +5.5 (456) → +1.5 (594) |
| sh_widowmother_of_the_hollow | Shade | rare | 3/4 | 3/3 | +14.4 (377) → +8.8 (422) |
| ec_st_fleecewarm_ewe | Stone | common | 1/2 | 1/3 | +0.3 (766) → +1.3 (1494) |
| ec_st_thousand_year_crane | Stone | mythic | 3/4 | 2/4 | +16.1 (391) → +10.6 (458) |
| ec_st_twice_raised_lantern | Stone | common | 2/3 | 3/3 | +0.9 (816) → +2.4 (1675) |
| ec_st_twin_palm_hare | Stone | common | 1/2 | 2/2 | +1.5 (428) → +3.7 (1654) |
| elder_monolith | Stone | rare | "Vigil, Lifebond · Other spirits you control get +1/+1." | "Vigil · Other spirits you control get +1/+1." | +18.2 (243) → +4.9 (308) |
| granite_tortoise | Stone | uncommon | 3/5 | 2/5 | +12.1 (572) → +7.5 (861) |
| peakwarden_colossus | Stone | rare | 5/7 | 5/6 | +14.1 (564) → +4.4 (696) |
| shrine_bellkeeper | Stone | uncommon | 2/4 | 2/3 | +8.5 (639) → +6.1 (639) |
| st_gatelion_guardian | Stone | common | 2/2 | 2/3 | -4.0 (683) → +1.6 (1407) |
| st_peakwatch_eagle | Stone | uncommon | 2/3 | 3/3 | -1.7 (387) → +3.1 (839) |
| st_pebblefist_initiate | Stone | common | 1/1 | 1/2 | -2.1 (563) → +0.7 (1164) |
| st_vow_of_shared_breath | Stone | common | "Target friendly spirit gets +2/+2 and gains Lifebond this turn." | "Target friendly spirit gets +3/+3 and gains Lifebond this turn." | +3.3 (187) → -1.9 (309) |
| templeback_elephant | Stone | rare | 2/4 | 2/3 | +4.8 (415) → +5.4 (587) |
| ec_ti_pearlpocket_otter | Tide | uncommon | 1/1 | 2/1 | -15.2 (88) → +2.9 (497) |
| elder_pearlmaw | Tide | rare | 4/5; "Drift · On arrival: Return target enemy spirit to its owner's hand. Draw two cards." | 4/4; "Drift · On arrival: Return target enemy spirit to its owner's hand. Draw a card." | +13.2 (418) → +8.4 (540) |
| moonpool_reverie | Tide | uncommon | cost 3 | cost 2 | +6.4 (101) → +2.3 (337) |
| pr_moonsinger_of_the_deep | Tide | mythic | 3/3 | 3/4 | +9.6 (233) → -0.1 (290) |
| ti_moonwade_flamingo | Tide | uncommon | 2/3 | 3/3 | -9.1 (285) → +2.6 (654) |
| ti_moonwake_tidemother | Tide | rare | 4/5 | 4/4 | +6.0 (549) → +3.8 (708) |

**Reasons, in short:**
- **Nerfs** target two things:
  - the highest-lift cards of each element: Stone's lifebond and vigil walls (Monolith, Colossus, Tortoise, Crane, Bellkeeper, Elephant), Shade's rare removal bodies, and Tide's elders (Pearlmaw, Tidemother);
  - Bloom's broad lead. Bloom had no single runaway card, but it had many efficient bodies and anthems that were each a few points too good. Bloom therefore took many small trims instead of a few big ones.
- **Buffs** went to commons and uncommons with a clearly negative lift:
  - mostly Ember's fragile one- and two-drops, which died to every blocker;
  - Stone commons that were pure filler;
  - Tide's Pearlpocket Otter and Moonwade Flamingo.
- **Hindsight.** Decisions were made step by step, on 48-96 seed runs with the drafter as it was at the time. The before/after columns above come from the final 192-seed runs with the final drafter, so a few early calls look less clear-cut now:
  - Moonpool Reverie measured +6.4 before its cost cut;
  - Templeback Elephant measured +4.8 before its nerf;
  - Moonsinger of the Deep measured +9.6 before its buff.

  None of these cards is an outlier after the pass.
- **Data tests constrain buffs:**
  - the stat budget for spirits;
  - Tide's "small bodies" identity rule;
  - Ember's rite value cap;
  - the Echoes multi-set budget.

  Where a buff broke one of these, it was reverted rather than loosening the test: Glimmerfin Acolyte, Stoke the Coals, Coralward Crab power, Smoulderbark Pine.

## Opponent changes

This is the balance pass. The review then gave every elite and boss a few v0.2 cards and moved three lives by one point (Pale Ferryman 17, Sunken Sovereign 23, Stone Abbot 24): see [Opponent changes in the review](#opponent-changes-in-the-review).

| opponent | tier | slots | life old → new | deck changes (− removed, + added) | relics |
|---|---|---|---|---|---|
| sprig | normal | 0, 1, 2 → 0, 1 | 15 → 13 | +1 bl_acornkeeper_squirrel, −1 bramble_snare | — |
| old_ruo | normal | 0, 1, 2 → 0, 1 | 16 → 12 | +1 receding_wave, +1 ripple_mote, −1 riverborn_trickster, +2 ti_coralward_crab, −1 tidepool_oracle, −2 undertow_eel | — |
| ashlet | normal | 1, 2 | 16 → 10 | −1 cinder_arrow, −1 cinderpelt_leopard, −1 drums_of_the_pyre, +1 ec_em_coalknuckle_brawler, +1 em_cinderspot_beetle, +1 em_flarecrest_rooster, +2 em_pyre_dancer, −1 ember_flick, −1 emberhorn_ram, −1 kindle_newt, +1 shrine_ember, −1 sparkcaller_imp | — |
| gloam | normal | 1, 2 | 17 → 12 | +1 ec_sh_gnawed_memory, −1 hollow_reaper, −1 pactbound_shadow, −1 petal_rot, +1 sh_barrowden_rat, +1 sh_duskstinger_scorpion | — |
| brother_cairn | normal | 1, 2, 4 | 18 → 14 | +1 ec_st_bellringer_sparrow, −1 granite_tortoise, −1 shrine_bellkeeper, −1 shrinegate_golem, +1 st_gatelion_guardian, +1 st_ledgehorn_goat | — |
| lady_nenuphar | normal | 4, 5 | 19 → 13 | +1 slack_tide, −1 veil_of_river_mist | — |
| murkwhisper | normal | 4, 5 | 19 → 15 | −1 hollow_reaper, −1 mire_of_forgetting, +1 ripple_mote | — |
| cindergrave | normal | 4, 5 | 19 → 14 | — | — |
| warden_thistle | normal | 4, 5 | 20 → 16 | −1 oath_of_the_terraces, +1 taproot_call | — |
| ozul | elite | 3, 6 | 20 → 13 | −1 cinder_arrow, −1 cinderpelt_leopard, +1 ec_em_festival_dart, +1 em_blazemane_stallion, −1 kilnborn_shaman, −1 kilnforged_sentinel, +1 st_gatehouse_spearman, +1 st_ledgehorn_goat | kiln_brand |
| pale_ferryman | elite | 3, 6 | 21 → 16 | −1 eclipse_wraith, +1 gloomcap_mite, −2 hollow_reaper, +1 nightshade_stalker, +1 sh_duskstinger_scorpion, +1 sh_mournscarab, −2 shroud_of_ending, +1 ti_coralward_crab, +1 ti_wavecrest_seal, −1 tidecrown_serpent | ferrymans_lantern |
| grandmother_hollyhock | elite | 3, 6 | 22 → 14 | −1 ancient_lilyback, +1 bl_dewtrail_snail, +1 bl_lichenback_boar, +1 bl_mantle_of_moss, −1 oath_of_the_terraces, −1 old_grove_graft, −1 orchard_warden, +1 sap_surge | orchard_blessing |
| lady_sootveil | elite | 6 | 22 → 16 | — | — |
| vesperine | boss | 7 | 26 → 18 | +1 nightshade_stalker, −1 withering_matron | crown_of_blight |
| sunken_sovereign | boss | 7 | 28 → 24 | −1 moonpull_ebb, +1 receding_wave | deepwater_mirror |
| stone_abbot | boss | 7 | 30 → 23 | +1 bedrock_ward, −1 elder_monolith, −1 hundred_step_vow, +1 st_ninthgate_bladewarden | abbots_great_bell, granite_aegis → abbots_great_bell |

**Why mostly life:**
- Opponents use the same duel AI as the player seat and draw from constructed decks. Before this pass they also had 15-30 life against the player's 20.
- In AI-vs-AI play, life is the smoothest dial. Each point of opponent life is worth roughly 1-3 points of player duel win rate at that slot.
- The few opponent cards that swung games by far more than their slot average were removed (opponent-card lift up to +50):
  - Moonpull Ebb (Sunken Sovereign);
  - Elder Monolith and Hundred-Step Vow (Stone Abbot). Peakwarden Colossus was also taken out, then put back, because the Abbot became the easiest boss without it;
  - Withering Matron (Vesperine);
  - Veil of River Mist (Nenuphar);
  - Oath of the Terraces (Warden Thistle, Hollyhock).
- Expansion and Echoes commons now fill out the early normals, so the first duels already show the new cards.

**Thorn levels add difficulty back on top:**
- Thorn 1 gives every enemy +2 life per level.
- Thorn 2 gives elites and the boss +5 more life.

So the lower base life leaves room for the difficulty ladder. Elites now have about the same life as late normals. What makes them elite is their focused two-element decks and, for three of the four, a relic. At slot 3 they win 33-44% of duels, against 12-15% for the normals at slot 2.

`src/data/data.test.ts` now checks these life ranges:
- normal 10-18, elite 13-21, boss 18-30;
- the average life per tier rises from normal to elite to boss;
- late normals average more life than slot-0 normals.

## Remaining concerns

1. **The AI is a proxy for a human player.** Every target here is measured with the duel AI on both seats and a static-rating drafter.
   - A human who drafts for synergy (Greenlings with anthems, rite payoffs) and does combat math will win more often. The base game may feel easy to experienced players.
   - Thorn levels are the intended answer: +2 enemy life per level, then +5 for elites and the boss, one fewer Rebirth, and so on.
   - The next check is a human playtest at Thorn 0.
   - Bloom has the most synergy in the pool. If humans find it strong again, look first at Blossom Matriarch, Gardenheart Vessel and the Greenling makers.

2. **AI weaknesses (reported only; AI code was out of scope for this pass).**
   - **This-turn pump rites play badly.** These are Sap Surge, Overnight Bamboo, Firepepper Tonic, Afterimage of Flame, Nightshade Anointing, Sunrise Charge and Bedrock Brace (formerly Bedrock Ward). Their seen lift is flat to negative (about −2 to −9).
     - Rites are main-phase only, so these can only help the caster's own attack.
     - The AI often casts them when no lethal attack or winning trade depends on them.
     - Suggested AI change: cast a this-turn buff only when it changes the combat outcome (lethal, or a trade that is won instead of lost). Otherwise hold it.
     - If the AI cannot be improved, these rites need a design rethink: make the buffs permanent, or make them cheaper.
   - **Extra energy goes unused.** Several energy cards show negative lift:
     - Stoke the Coals (+2 Ember energy this turn): −6 seen;
     - Rootswell Season (two shrines): −12 seen;
     - energy talismans: Key to the Hermitage −8 and Pearl Compass −14 seen.

     The AI does not plan a bigger follow-up around the extra energy. Part of the effect is selection bias: the drafter takes these cards late, into weaker decks.

     The review found a structural cause too: auto-attune used to remove a basic shrine for each energy talisman, so a talisman only replaced a source. That is fixed (talismans are now extra sources), but the AI numbers barely moved (Pearl Compass −11 seen, the 0-cost primals −3 to +3), so the AI part of this concern remains.
   - **Mass exhaust is not played around.** The control AI used Moonpull Ebb (exhaust every enemy spirit, draw 2) as a finisher, with an opponent-card lift of about +50. The player AI does not play around mass exhaust. The card was removed from the Sunken Sovereign's deck. As a player card it is not an outlier (+3 seen, small sample).
   - **Cast lift over-rates expensive cards.** Elders read about +9 to +14 cast, against +4 to +8 seen, because games that last until 6 energy were already going well. Use seen lift to judge expensive cards.

3. **Matchup texture.**
   - The Stone Abbot is the hardest boss for Stone and Ember decks (about 38-40% player wins, against 47-60% for the other elements). It is an Ember/Stone deck with the biggest Stone bodies.
   - Stone is also weak against Vesperine (about 43%). Lifebond and vigil walls have little reach against her removal and burn.
   - Stone makes up for this against the elites: it has the best first-elite win rate of any element (64.0%).
   - Tide and Ember are weakest against Grandmother Hollyhock (about 51-52%), whose big Canopy bodies wall ground attackers.

   None of this is out of line in the run totals (ember+stone, the weakest pair, is still 27.1%), but it is the first place to look if a pair falls behind.

4. **Mono-leaning decks are a little stronger than two-element decks.** Consistent energy is worth a lot. Mono plans average 37.5%, against 31.9% for pair plans. That is acceptable, since mono decks give up the pair cards, but keep an eye on it.

5. **The strongest cards after the pass:**
   - Thousand-Year Crane (mythic): +10.6 seen;
   - Widowmother of the Hollow: +8.8 seen;
   - Elder Pearlmaw: +8.4 seen, and the top cast lift at +14.4.

   All are under the +20 ceiling. If they feel oppressive in human play, the next steps are Pearlmaw's card draw and the Crane's Lifebond.

   On the opponent side, Peakwarden Colossus is still the Abbot's best card (+19 opponent-card lift). It was kept deliberately so that the boss stays hard.

6. **Not every primal mythic reads as strong.** (Numbers in this item are from the pass; see [Numbers now](#numbers-now) for the current ones, including the two colorless mythics that were never measured in the pass.)
   - Most primal mythics are clearly positive, from +4 to +8 seen: Second Moonrise, Gardenmother Peacock, Starfall Inferno, Midnight Inkstone, Lamp-Bound Bargainer, Tear of the Still Sea and Moonwell Revelation.
   - The 0-cost energy talismans (Everspring Peach, Shard of the Noon Sun, First Coin of the Mountain) sit at about −3 to +1. They suffer from the same unused-energy AI weakness as other energy cards.
   - The Forgetting Sea (−12, n = 31) and Silence of the Summit (−2, n = 39) are situational. They are worth casting when behind on board or out of cards, and neither the AI nor the drafter's static rating models that, so they are rarely drafted and rarely well-timed.

   They were left unchanged: buffing them would mostly reward the AI's timing, not a human's. Judge them in human playtests.

7. **Opponent life is now low in absolute terms.** Normals have 10-16 life, compared with 15-20 before. This is what the data asks for, given AI-vs-AI play and the player's 20 life, but duels are shorter.
   - If shorter duels feel too abrupt, the alternative is to restore 2-3 life everywhere and weaken the opponent decks further, using fewer premium cards and more commons.
   - Opponent decks now also use Echoes and expansion commons.

8. **A fresh profile has no unlocks** (`BAL_UNLOCKS=none`, 96 seeds, base pool only). It measured 27.2% run wins and 53.8% at the first elite. Element spread: bloom -1.6, tide +2.3, shade -2.9, ember +0.3, stone +1.8. A first-time player therefore has a somewhat harder time than a player who owns everything (33.8%). Unlocks add a few points of run win rate, which is a fair reward for progression. All elements stay within ±3 points even without unlocks.

9. **Noise.** The default `npm run sim` uses 48 seeds per plan, enough to catch big regressions only. Decide on 96-192 seeds and compare JSON files (`BAL_JSON`). The report prints the standard error under the plan table as a reminder.

10. **Data tests constrain some buffs.** Several buffs were reverted because a test failed:
   - the spirit stat budget;
   - Tide's "small bodies" identity rule;
   - Ember's rite value cap;
   - the Echoes multi-set budget.

   These tests encode design identity. If designers want stronger versions of Glimmerfin Acolyte, Stoke the Coals, Coralward Crab or Smoulderbark Pine, update the tests deliberately.

11. **Weak talismans and tricks after the review** (current run, seen lift): The Hungering Standard −23 (n = 50), Mourner's Ledger −20 (81), Warbanner of the Pyre −14 (77), Sunrise Charge −16 (226), Banners on the Ridge −12 (73), Pearl Compass −11 (107). The talismans are mostly an AI-timing problem (they cost a turn's energy for no board), and the drafter's static rating still takes them now and then. They are the first candidates for a design pass or a lower drafter rating. Wildfire Season, now a one-sided 5-energy sweeper, went from the worst card in the game to +6 seen; watch it if it climbs.
