# Project Lotus — Game Design Document

> A mystic-garden roguelite card duel game for phones. You draft a deck of
> spirits and rites, then fight through a gauntlet of duels where creatures
> attack and block. Lose too often and the run ends; what you earn carries
> into the next run.

Status: **v0.1 design — first playable**. Everything here is original: element
names, keywords, card names and rules terms are our own. The game belongs to the
"duel card game" genre (resources, creatures that attack and block, one-shot
spells) but does not reuse any existing game's cards, terms, art or symbols.

---

## 1. Pillars

1. **Duels that feel like a real card game.** Summon spirits, attack, block,
   trade, race. Both sides play by the same rules; the AI plays real decks.
2. **Every run is a new deck.** You start with nothing but shrines and draft
   everything else. Five elements, many viable pairs.
3. **Built for a phone.** Portrait, one thumb, tap-to-select (no precision
   drags), runs of 15–25 minutes that save after every action and resume
   instantly.
4. **Always something to come back for.** Petals buy permanent upgrades; milestones
   unlock new cards, relics and harder difficulty levels.

## 2. Platform & tech

| Topic | Decision |
|---|---|
| Delivery | Installable web app (PWA): plays in the phone browser, "Add to Home Screen", works offline via a service worker |
| Stack | TypeScript + Preact + Vite. No game engine. CSS for visuals and animation |
| Art | Drawn in code: element gradients, emoji/SVG glyphs, no image assets |
| Save | `localStorage` (meta progress + the in-progress run, saved after every action) |
| Hosting | Static files, built with `base: './'` so any static host (e.g. GitHub Pages) works |
| Tests | Vitest unit tests (engine, AI, run logic) + AI-vs-AI simulation (`npm run sim`) + a Playwright mobile smoke test |

Target devices: phones 360–430 px wide in portrait. Must also be usable on a
desktop browser (centered column, max width ~480 px).

## 3. The world: five elements

The Lotus Garden is a spirit realm where five elemental currents meet. Each
card belongs to one or two elements.

| Element | Glyph | Palette | Identity | Mechanical strengths |
|---|---|---|---|---|
| **Bloom** | 🌸 | pink → green | growth, renewal | big spirits for cost, permanent buffs, healing, shrine ramp, Canopy |
| **Tide** | 🌊 | teal → blue | flow, trickery | card draw, returning spirits to hand (bounce), exhausting, Drift |
| **Shade** | 🌑 | violet → black | decay, bargains | destroy effects, drain, Venom, fall triggers, paying life for power |
| **Ember** | 🔥 | orange → red | passion, speed | direct damage, Swift, cheap aggressive spirits, Overgrow |
| **Stone** | 🪨 | sand → slate | endurance, order | high toughness, Rooted walls, Vigil, tokens, team buffs, Lifebond |

**The wheel** (neighbors are *allied*, used for dual shrines and AI themes):
Bloom → Tide → Shade → Ember → Stone → Bloom.

## 4. Card types

| Type | What it is |
|---|---|
| **Shrine** | Resource card. Play at most one per turn. Exhaust it to produce 1 energy of its element. Dual shrines produce either of two elements (they enter exhausted). |
| **Spirit** | A creature with **power / toughness**, keywords and triggered/static abilities. Stays on the battlefield until destroyed or returned. |
| **Rite** | A one-shot effect, then goes to the Fallen pile (graveyard). Cast only during your own main phase. |
| **Token** | A spirit created by an effect. Not a real card: it never goes to hand, deck or graveyard (it simply vanishes). |

Rarities: **common**, **uncommon**, **rare**. Rarity affects draft frequency,
not power ceilings so much as complexity.

### Costs
A cost is `generic` energy (any element) plus a list of element **pips**.
E.g. `2🔥🔥` = 2 generic + 2 Ember = 4 total. Paying a cost exhausts that many
shrines; the game **auto-pays** with the best combination (it keeps flexible
shrines untapped when possible), so the player never selects shrines by hand.

## 5. Duel rules

### 5.1 Setup
- Each side has a deck (list of card ids), shuffled with a seeded RNG.
- Life: player 20 (+ upgrades/relics); enemy life is set by the opponent.
- The duel config says who goes first (the player, except some bosses).
- Each side draws **7**. **Hand smoothing:** an opening hand is redrawn (up to
  3 times, silently) until it holds between 2 and 5 shrines, when the deck makes
  that possible. Applies to both sides.
- **Mulligan** (player only, before the first turn): shuffle the hand back and
  draw again. The first `freeMulligans` (base 1) redraw 7; each further
  mulligan draws one fewer card. Max 3 mulligans. The enemy never mulligans.

### 5.2 Turn structure
1. **Dawn** — the active player refreshes (un-exhausts) their shrines and
   spirits, clears "arrived this turn", resets their shrine drop, then
   resolves *At Dawn* abilities and relic dawn effects, then **draws 1 card**
   (the player who goes first skips the draw on turn 1).
2. **Main 1** — play up to **one shrine** per turn; cast any number of spirits
   and rites you can pay for.
3. **Combat** (optional) —
   1. *Declare attackers*: the active player chooses any of their spirits that
      are **ready** (not exhausted, not Rooted, and not arrived this turn unless
      Swift). Attacking exhausts a spirit (unless Vigil). *When attacking*
      abilities trigger.
   2. *Declare blockers*: the defending player assigns each of their
      non-exhausted spirits to block **at most one** attacker; each attacker can
      be blocked by **at most one** spirit. A spirit with **Drift** can only be
      blocked by spirits with Drift or Canopy.
   3. *Damage* (simultaneous): a blocked attacker and its blocker deal damage
      equal to their power to each other. An unblocked attacker deals its power
      to the defending player. **Overgrow**: an attacker deals damage beyond what
      is lethal to its blocker to the defending player. **Venom**: any damage it
      deals to a spirit is lethal. **Lifebond**: its controller gains life equal
      to the damage it deals. *On Strike* triggers when a spirit deals combat
      damage to a player.
   4. Spirits with damage ≥ toughness (or venom-damaged) fall. **The game-over
      check happens here**, right after the simultaneous damage and Lifebond and
      before any *On Strike* / *On Fall* trigger resolves; then strike triggers
      resolve, then fall triggers (with the normal check after each effect).
4. **Main 2** — play cards again (shrine only if not yet played this turn).
5. **End** — damage on all spirits is removed, "this turn" buffs expire, the
   turn passes. No hand-size limit.

Power can't go below 0 for damage purposes. A spirit with toughness ≤ 0 falls.

### 5.3 Winning, drawing from an empty deck
- A player at **0 or less life loses**. If both hit 0 at the same moment, the
  player (human) loses.
- **Wilting:** drawing from an empty deck deals 1 damage, then 2, then 3… to
  that player (per player counter). This ends stalled duels.
- Safety valve: if turn 80 is reached the duel ends as a player loss.

### 5.4 Keywords (original)

| Keyword | Glyph | Rule |
|---|---|---|
| **Swift** | ⚡ | Can attack the turn it arrives. |
| **Drift** | 🪶 | Can only be blocked by spirits with Drift or Canopy. |
| **Canopy** | 🌳 | Can block spirits with Drift. |
| **Rooted** | ⚓ | Can't attack. |
| **Overgrow** | 🌿 | Excess combat damage to its blocker hits the defending player. |
| **Venom** | ☠️ | Any damage it deals to a spirit destroys that spirit. |
| **Lifebond** | 💗 | Damage it deals also heals its controller by that much. |
| **Vigil** | 👁️ | Attacking doesn't exhaust it. |

### 5.5 Abilities & effects
Spirit **triggers**: *On Arrival*, *On Fall*, *On Strike*, *On Attack*,
*At Dawn* (start of its controller's turn).
Spirit **statics**: *Anthem* — "Other [element] spirits you control get +X/+Y".

**Effects** (used by rites, triggers and relics) — data-driven so that the
engine, the AI and the auto-generated rules text all read the same data:
damage, heal, draw, discard (opponent, random), buff (+X/+Y this turn or
permanently), grant keyword, destroy, bounce (return to owner's hand),
exhaust, summon tokens, drain (opponent loses, you gain), lose life, ramp a
shrine from the deck into play, recall (return a spirit from your Fallen pile
to hand).

Each card has **at most one chosen target**, picked when it is cast (rites and
*On Arrival* spirits). A target spec says which side (enemy / friendly / any),
which kinds (spirit / player) and optional limits (max power, exhausted only).
A rite with no legal target can't be cast; a spirit with no legal target can
still be cast and its whole arrival ability does nothing (every effect in it,
including untargeted ones such as "You lose 3 life" or "Draw 2 cards").

### 5.6 Relics
Run-level passive powers held by the player (and used as boss passives).
Examples: +3 starting life; start each duel with an extra shrine in play;
your Ember spirits get +1/+0; heal 1 at each dawn; your first spirit each duel
gets a permanent +1/+1; your damage rites deal +1; start each duel with a
Sprout token; the enemy starts each duel with 3 less life.

## 6. The run: a gauntlet of duels

```
New run ─▶ Opening draft (14 picks) ─▶ Duel 1 ─▶ Reward ─▶ Duel 2 ─▶ … ─▶ Duel 8 (boss) ─▶ Victory
                                         │ loss
                                         ▼
                           spend a Rebirth and retry, or the run ends
```

### 6.1 Opening draft
- You start with **only shrines** — the shrine base is attuned automatically
  (see 6.4) — and draft everything else.
- **14 picks** (the spell count of the hand-built opponent decks), each
  "choose 1 of 3" (4 with an upgrade). Rerolls of an offer
  come from upgrades.
- **Draft guidance:** picks 1–2 are random across all elements. After that,
  offers are weighted toward your top two elements (≈ 70%), with at least one
  card from one of them in every offer, and the rest open (so pivots stay
  possible). Dual shrines for your elements appear as picks too.
- Rarity weights: common 65%, uncommon 28%, rare 7% (rares more likely in elite
  and boss rewards).

### 6.2 The gauntlet
8 duels: `normal, normal, normal, ELITE, normal, normal, ELITE, BOSS`.
Opponents are drawn from pools per tier with themed, hand-built decks; later
slots use stronger opponents. The first duel (slot 0) only draws the gentlest
decks, since it is a new player's first fight. The gauntlet ladder is shown at all times, with
the next opponent's name, elements and passive visible before you fight.

### 6.3 Rewards between duels
- After every win: **pick 1 of 3 cards** (or skip for +5 petals).
- After an elite: also **pick 1 of 3 relics**. Each slot picks a rarity first
  (common 60 / uncommon 30 / rare 10; 45 / 35 / 20 at the second elite), then
  an unowned relic of that rarity.
- After duels 2, 4 and 6: you may **prune** (remove) one card from your deck.
- Petals: +10 per normal win, +20 per elite, +40 for the boss, multiplied by
  the difficulty bonus. Petals earned are kept even if the run is lost.

### 6.4 Shrine attunement
- Basic shrines are not drafted; the deck's **shrine count** tracks your deck
  size: `shrines = max(10, round(spells × 0.75))` (dual shrines you drafted
  count toward it).
- **Auto-attune** splits basic shrines across your elements in proportion to
  the pips in your deck (every element with a pip gets at least 1). You can
  switch to manual and adjust counts with +/- in the deck screen at any time
  between duels.

### 6.5 Losing
- Losing a duel costs a **Rebirth** (base 1) and you retry the same opponent
  with a fresh shuffle. With no Rebirths left, the run ends.
- Ending a run (win or lose) banks the petals earned.

## 7. Between runs (meta progression)

**Petals** 🪷 are the persistent currency. They buy upgrades in the
**Lotus Tree**:

| Upgrade | Levels | Effect |
|---|---|---|
| Deep Roots | 3 | +2 starting life per level |
| Second Bloom | 2 | +1 Rebirth per level |
| Clear Water | 1 | +1 free mulligan |
| Wandering Eye | 3 | +1 draft reroll per level (usable on any card offer) |
| Wider Petals | 1 | card offers show 4 choices instead of 3 |
| Keepsake | 1 | when the opening draft ends, gain a random common relic that suits the deck (element-free or of its two main elements) |

**Unlocks** are earned by milestones (win your first duel, beat an elite, beat
the boss, win a run with each element, …). They add cards to the draft pool
(per-element "seed packs" of extra cards), new relics, and **Thorn** difficulty
levels; each level adds +20% petals and stacks:

| Thorn | Adds |
|---|---|
| 1 | enemies +2 life per Thorn level |
| 2 | elites and the boss get +5 more life |
| 3 | one fewer Rebirth (min 0) |
| 4 | enemy spirits get +1/+0 |
| 5 | elites and the boss start each duel with an extra shrine in play |

(An extra ready shrine is a full turn of tempo from turn 1: in AI-vs-AI run
simulations it alone cut the run win rate several-fold, so it is the last step
and only applies to elites and the boss.)

Starting pool: the base set of each element is unlocked from the start, so the
first run is already fully playable with all five elements.

## 8. AI opponents
- Heuristic, rules-complete AI that uses the same engine API as the player.
- **Main phase:** play the best shrine (the element its hand needs most), then
  repeatedly cast the card with the highest evaluated value it can afford,
  picking targets by simulating the result and scoring the board.
- **Attacks:** attack with spirits that can't be blocked badly, all-in when the
  damage is lethal through any possible blocks, hold back defenders when behind.
- **Blocks:** block when the blocker survives or trades up; chump-block only to
  prevent lethal damage.
- Opponent definitions pick an AI style (aggro / midrange / control) which tunes
  the scoring weights.

## 9. Mobile UX
- **Portrait layout**, top to bottom: enemy bar (portrait, life, hand, deck,
  shrines) → enemy battlefield → phase bar with the main action button →
  your battlefield → your shrines → your bar (life, deck, fallen) → hand.
- **Tap to select, tap to act.** Tap a hand card to lift it and show its full
  text with a *Play* button; if it needs a target, valid targets glow and you
  tap one. Tap your spirits to toggle attackers; tap one of yours then an
  attacker to assign a block. One big contextual button: *Attack* / *Confirm
  attack* / *Confirm blocks* / *End turn*.
- **Press-and-hold** (or the ⓘ button) on any card shows full details and
  keyword explanations.
- Enemy turns play out with short animated steps (cast card zooms to center,
  attacks pulse, damage numbers float); a speed setting can halve delays.
- Touch targets ≥ 44 px; text ≥ 12 px; safe-area insets respected; no hover-only
  UI; works offline.

## 10. Content for the first playable (v0.1)
- 5 elements × ~12 cards (spirits + rites) in the base set, plus ~3 unlockable
  cards per element, 5 basic shrines, 5 dual shrines, a handful of tokens.
- ~16 relics.
- Opponent pools: ≥ 6 normal, ≥ 3 elite, ≥ 2 bosses, each with a hand-built
  themed deck (~24 cards incl. shrines).
- All 6 upgrades, ≥ 8 unlock milestones, Thorn 1–5.

## 11. Code architecture

```
src/
  engine/   rules engine — pure TypeScript, no DOM. types.ts is the shared contract
  data/     card, token, relic and opponent definitions + rules-text generator
  ai/       opponent AI (uses only the engine API)
  run/      run state machine (draft, gauntlet, rewards, attunement) + meta progression & saves
  ui/       Preact components and screens, CSS
  main.tsx  entry: registers the game database, mounts the app, registers the service worker
public/     manifest, service worker, icons
docs/       this document
```

Key principles:
- The engine is **deterministic** given a seed: `applyAction(state, action)`
  returns a new state, never mutates its input. That makes saves, AI
  look-ahead and tests simple.
- Card behaviour is **data**, not code, so one definition drives the engine,
  the AI's evaluation and the rules text shown on the card.
- The UI never changes game state directly; it dispatches engine actions or
  calls run/meta functions.
