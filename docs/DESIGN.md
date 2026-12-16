# Project Lotus — Game Design Document

> A mystic-garden roguelite card duel game for phones. You draft a deck of
> spirits and rites, then fight through a gauntlet of duels where creatures
> attack and block. Lose too often and the run ends; what you earn carries
> into the next run.

Status: **v0.2 — the expansion release**. v0.1 was the first playable; v0.2
adds procedural card art, drag-to-play, a much larger card library (talismans,
mythic "primal" cards, the Echoes set, nine new keywords) and a rebalance
(see [BALANCE.md](BALANCE.md)). Everything here is original: element names,
keywords, card names and rules terms are our own. The game belongs to the
"duel card game" genre (resources, creatures that attack and block, one-shot
spells) but does not reuse any existing game's cards, terms, art or symbols.

---

## 1. Pillars

1. **Duels that feel like a real card game.** Summon spirits, attack, block,
   trade, race. Both sides play by the same rules; the AI plays real decks.
2. **Every run is a new deck.** You start with nothing but shrines and draft
   everything else. Five elements, many viable pairs.
3. **Built for a phone.** Portrait, one thumb. Drag a card from the hand onto
   the board to play it, or tap it and press *Play*: every action works with
   taps alone, so nothing depends on a precise drag. Runs of 15–25 minutes
   that save after every action and resume instantly.
4. **Always something to come back for.** Petals buy permanent upgrades; milestones
   unlock new cards, relics and harder difficulty levels.

## 2. Platform & tech

| Topic | Decision |
|---|---|
| Delivery | Installable web app (PWA): plays in the phone browser, "Add to Home Screen", works offline via a service worker |
| Stack | TypeScript + Preact + Vite. No game engine. CSS for visuals and animation |
| Art | Drawn in code, no image assets: every card gets a procedural SVG illustration (see 9.1) inside a CSS card frame |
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
| **Bloom** | 🌸 | pink → green | growth, renewal | sturdy spirits, permanent buffs, Sprout tokens, "another spirit arrives" payoffs, shrine ramp and extra energy, Canopy, Thorns, Perennial |
| **Tide** | 🌊 | teal → blue | flow, trickery | card draw, rite payoffs ("after each rite you cast"), searching for rites, bounce, exhausting, Drift, Phantom, Veiled |
| **Shade** | 🌑 | violet → black | decay, bargains | destroy effects, drain, Blightsting, sacrifice and "an ally falls" payoffs, recall, discard, paying life for power, Daunting |
| **Ember** | 🔥 | orange → red | passion, speed | direct damage, Swift, Quickstrike, Twofold, Riteflare, cheap aggressive spirits, Overgrow |
| **Stone** | 🪨 | sand → slate | endurance, order | high toughness, Rooted walls, Vigil, Veiled, Everlasting, Pebble tokens, team buffs, Lifebond, conditional removal |

Each element also keeps deliberate weaknesses (checked by the content tests):
Bloom has no removal, card draw or evasion; Tide has small bodies and no
destroy or burn; Shade has no healing or burn; Ember has no healing, draw or
destroy; Stone has no burn, drain, draw or evasion.

**The wheel** (neighbors are *allied*, used for dual shrines and AI themes):
Bloom → Tide → Shade → Ember → Stone → Bloom.

## 4. Card types

| Type | What it is |
|---|---|
| **Shrine** | Resource card. Play at most one per turn. Exhaust it to produce 1 energy of its element. Dual shrines produce either of two elements (they enter exhausted). There is one dual shrine for each of the ten element pairs. |
| **Spirit** | A creature with **power / toughness**, keywords and triggered/static abilities. Stays on the battlefield until destroyed or returned. |
| **Rite** | A one-shot effect, then goes to the Fallen pile (graveyard). Cast only during your own main phase. |
| **Talisman** | A permanent object (new in v0.2, see 5.7). It stays on the battlefield for the rest of the duel; it can't attack, block or be damaged. Some exhaust for energy like a shrine, others have an anthem or triggered abilities. |
| **Token** | A spirit created by an effect. Not a real card: it never goes to hand, deck or graveyard (it simply vanishes). |

Rarities: **common**, **uncommon**, **rare** and **mythic**. Rarity sets draft
frequency and, below mythic, complexity more than raw power. **Mythics** are
the game-warping top tier: about 2% of card offers, and a deck may hold at most
**one copy** of each (other cards: at most three).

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
   (the player who goes first skips the draw on turn 1). Talismans refresh
   too; dawn triggers resolve for spirits (in battlefield order), then
   talismans.
2. **Main 1** — play up to **one shrine** per turn; cast any number of spirits,
   rites and talismans you can pay for.
3. **Combat** (optional) —
   1. *Declare attackers*: the active player chooses any of their spirits that
      are **ready** (not exhausted, not Rooted, and not arrived this turn unless
      Swift). Attacking exhausts a spirit (unless Vigil). *When attacking*
      abilities trigger.
   2. *Declare blockers*: the defending player assigns each of their
      non-exhausted spirits to block **at most one** attacker; each attacker can
      be blocked by **at most one** spirit. A spirit with **Drift** can only be
      blocked by spirits with Drift or Canopy.
      **Phantom** spirits can't be blocked at all, and a **Daunting** spirit can
      only be blocked by a spirit whose current power is at least its own. If
      no legal block exists the block step is skipped.
   3. *Damage* (simultaneous): a blocked attacker and its blocker deal damage
      equal to their power to each other. An unblocked attacker deals its power
      to the defending player. **Overgrow**: an attacker deals damage beyond what
      is lethal to its blocker to the defending player. **Blightsting**: any damage it
      deals to a spirit is lethal. **Lifebond**: its controller gains life equal
      to the damage it deals. *On Strike* triggers when a spirit deals combat
      damage to a player.
      **Damage steps.** If any spirit in combat has **Quickstrike** or
      **Twofold**, damage happens in two steps: first the Quickstrike and
      Twofold spirits (attackers and blockers), then every spirit without
      Quickstrike that is still in combat (so Twofold spirits deal damage
      again). Who strikes in which step is fixed when damage begins. A blocked
      attacker whose blocker is gone before its step deals no damage, unless it
      has Overgrow (then all of it goes to the player).
      **Thorns** (in each step, after the damage): every spirit that dealt
      combat damage to a Thorns spirit takes 1 damage from it. This is not
      combat damage (no strike triggers, no Thorns in return), but the Thorns
      spirit's Blightsting and Lifebond apply.
   4. Spirits with damage ≥ toughness (or venom-damaged) fall, except
      **Everlasting** ones. **The game-over check happens here**, in each damage
      step right after the damage, Thorns and Lifebond, and before any
      *On Strike* / *On Fall* trigger resolves; then strike triggers resolve,
      then fall triggers (with the normal check after each effect).
4. **Main 2** — play cards again (shrine only if not yet played this turn).
5. **End** — damage on all spirits is removed, "this turn" buffs expire, both
   players' floating energy pools empty, and the turn passes. No hand-size
   limit. If the active player has an **extra turn** queued, they take the next
   turn instead (see 5.8).

Power can't go below 0 for damage purposes. A spirit with toughness ≤ 0 falls.

### 5.3 Winning, drawing from an empty deck
- A player at **0 or less life loses**. If both hit 0 at the same moment, the
  player (human) loses.
- **Wilting:** drawing from an empty deck deals 1 damage, then 2, then 3… to
  that player (per player counter). This ends stalled duels.
- Safety valve: if turn 80 is reached the duel ends as a player loss.

### 5.4 Keywords (original)

17 keywords. The first eight are from v0.1; Quickstrike and Veiled came with the
v0.2 expansion and the last seven with the Echoes set. Keywords appear only on
spirits (printed, or granted by an effect). Keyword names are our own: v0.2
renamed five that matched another card game's keyword or card names (Veiled,
Twofold, Riteflare, Blightsting and Daunting; the internal ids `ward`,
`twinstrike`, `kindle`, `venom` and `dread` are unchanged, so saves still load).

| Keyword | Glyph | Rule |
|---|---|---|
| **Swift** | ⚡ | Can attack the turn it arrives. |
| **Drift** | 🪶 | Can only be blocked by spirits with Drift or Canopy. |
| **Canopy** | 🌳 | Can block spirits with Drift. |
| **Rooted** | ⚓ | Can't attack. |
| **Overgrow** | 🌿 | Excess combat damage to its blocker hits the defending player. |
| **Blightsting** | ☠️ | Any damage it deals to a spirit destroys that spirit. |
| **Lifebond** | 💗 | Damage it deals also heals its controller by that much. |
| **Vigil** | 👁️ | Attacking doesn't exhaust it. |
| **Quickstrike** | 🗡️ | Deals combat damage before spirits without Quickstrike. |
| **Veiled** | 🛡️ | Can't be the target of your opponent's rites or abilities (your own may still target it). |
| **Twofold** | ⚔️ | Deals combat damage twice: first with Quickstrike spirits, then again at the normal time. |
| **Everlasting** | ♾️ | Can't be destroyed by damage, Blightsting or destroy effects. It still falls at toughness 0 or less, and can still be returned to hand or sacrificed. |
| **Phantom** | 👻 | Can't be blocked. |
| **Daunting** | 😱 | Can't be blocked by spirits with less power. |
| **Thorns** | 🌵 | Whenever a spirit deals combat damage to this, this deals 1 damage to that spirit. |
| **Riteflare** | 🕯️ | After each rite you cast resolves, this gets +1/+1 this turn (so it does not save the spirit from that rite's own effects). |
| **Perennial** | 🔁 | When this falls, return it to its owner's hand (after its fall triggers; only if it is still in the Fallen pile). Tokens just vanish. |

Content rules keep keywords readable: no duplicates on one card, no Phantom
with Drift or Daunting, no Twofold with Quickstrike, no Rooted with Phantom or
Daunting, Daunting only on spirits with power, no Perennial tokens.

### 5.5 Abilities & effects
Spirit **triggers**: *On Arrival*, *On Fall*, *On Strike*, *On Attack*,
*At Dawn* (start of its controller's turn), and three new in v0.2:
- *After each rite you cast* (`riteCast`): queued after the rite has resolved
  and gone to the Fallen pile. Your spirits go in battlefield order (each one's
  Riteflare bonus, then its own triggers), talismans last. The watcher must still
  be on the battlefield.
- *Whenever another spirit arrives under your control* (`allyArrive`, tokens
  included): queued as the spirit enters; spirits arriving together trigger
  each other. Talismans don't count as arriving spirits.
- *Whenever another spirit you control falls* (`allyFall`): watchers are
  fixed before anything leaves, so spirits falling together see each other,
  and the trigger resolves even if the watcher fell in the same batch.

Spirit **statics**: *Anthem* — "Other [element] spirits you control get +X/+Y".
Talismans can have anthems ("[Element] spirits you control get +X/+Y") and the
triggers *At Dawn*, *On Arrival*, *riteCast*, *allyArrive* and *allyFall*.

**Effects** (used by rites, triggers and relics) — data-driven so that the
engine, the AI and the auto-generated rules text all read the same data:
damage, heal, draw, discard (opponent, random), buff (+X/+Y this turn or
permanently), grant keyword, destroy, bounce (return to owner's hand),
exhaust, summon tokens, drain (opponent loses, you gain), lose life, ramp a
shrine from the deck into play, recall (return a spirit from your Fallen pile
to hand), and in v0.2:
- **add energy**: energy of one element, or of any element, into your floating
  pool until the end of the turn (5.7);
- **extra turn** (5.8);
- **wheel**: each player shuffles their hand and Fallen pile into their deck,
  then draws N (the active player shuffles first; drawing from an empty deck
  Wilts as usual);
- **sacrifice** ("offer up"): your weakest spirit(s) fall, chosen
  automatically: tokens first, then the lowest power + toughness, never the
  spirit whose ability it is. An offering is a **cost**: a rite that offers up
  N spirits can only be cast while you control at least N spirits, and an
  ability (an arrival, a talisman's dawn) that can't make its offering does
  nothing more. The rules text says "Offer up your weakest spirit (tokens
  first)";
- **search**: put a random card of a type (spirit, rite, talisman or shrine)
  from your deck into your hand. The player never sees which card the enemy
  found, only its type.

Rules text is generated from this data (`src/data/text.ts`), so the card face
always matches the engine. Repeated effects read as one sentence ("Put two
shrines from your deck into play exhausted.", "Deal 2 damage to a random enemy
spirit, twice.").

Each card has **at most one chosen target**, picked when it is cast (rites and
*On Arrival* spirits). A target spec says which side (enemy / friendly / any),
which kinds (spirit / player) and optional limits (max power, exhausted only).
A rite with no legal target can't be cast; a spirit with no legal target can
still be cast and its whole arrival ability does nothing (every effect in it,
including untargeted ones such as "You lose 3 life" or "Draw 2 cards").
Spirits with **Veiled** are never legal targets for the opponent's cards.

### 5.6 Relics
Run-level passive powers held by the player (and used as boss passives).
Examples: +3 starting life; start each duel with an extra shrine in play;
your Ember spirits get +1/+0; heal 1 at each dawn; your first spirit each duel
gets a permanent +1/+1; your damage rites deal +1; start each duel with a
Sprout token; the enemy starts each duel with 3 less life.

### 5.7 Talismans and the energy pool
- **Talismans** are cast like spirits (main phase, any number, same target
  rules) and enter ready. Casting one does not use your shrine drop and does
  not count as casting a spirit (no first-spirit relic buff, no *allyArrive*).
- A talisman with `produces` is an **energy talisman**: exhaust it for 1 energy
  of one of its elements, exactly like a shrine. It refreshes at its owner's
  dawn. "Fivefold Prism" makes energy of any element.
- Talismans are never affected by spirit effects or selectors and never leave
  play: board wipes, wheel and sacrifice don't touch them.
- The **energy pool** holds floating energy from *add energy* effects. It is
  normally spent before shrines and talismans: element energy pays matching
  pips (or generic), "any" energy pays any pip (or generic). Auto-pay plans the
  pool and the ready shrines together, so it keeps a floating energy (and
  exhausts a ready shrine instead) when that keeps another card in hand
  castable, and spends "any" energy on generic costs last. The pool
  empties at the end of every turn. The duel screen shows it as chips
  ("+1 ✨", "+1 🌸") next to the energy total.

### 5.8 Extra turns
An *extra turn* effect queues a turn for its controller. At the end of a turn,
only the active player's queued extra turns are checked: the same player then
takes a full new turn (dawn, draw, shrine drop). An extra turn gained during
the opponent's turn is taken right after its owner's next turn. Turns therefore
don't always alternate; the turn-80 safety cap still applies. The UI shows an
"Extra turn!" banner and a ⏳+N chip in the phase bar.

## 6. The run: a gauntlet of duels

```
New run ─▶ Opening draft (23 picks) ─▶ Duel 1 ─▶ Reward ─▶ Duel 2 ─▶ … ─▶ Duel 8 (boss) ─▶ Victory
                                         │ loss
                                         ▼
                           spend a Rebirth and retry, or the run ends
```

### 6.1 Opening draft
- You start with **only shrines** — the shrine base is attuned automatically
  (see 6.4) — and draft everything else.
- **23 picks**, each "choose 1 of 3" (4 with an upgrade). With the 17
  shrines that 6.4 attunes for 23 spells, the deck is **40 cards**, the size
  of the hand-built opponent decks (v0.3). Rerolls of an offer come from
  upgrades.
- **Draft guidance:** picks 1–3 are random across all elements. After that,
  offers are weighted toward your top two elements (≈ 70%), with at least one
  card from one of them in every offer, and the rest open (so pivots stay
  possible). Dual shrines for your elements appear as picks too. Colorless
  cards (a few talismans, two mythics) fit any deck, so a top-element slot can
  draw one too, at their share of the pool; the colorless mythics join the top
  elements' mythics, so they are offered about as often as an element's.
- Rarity weights: draft common 60 / uncommon 28 / rare 10 / mythic 2. Rewards
  after a normal duel 55 / 32 / 11 / 2, after an elite 35 / 40 / 20 / 5.
- Copy limits: at most 3 copies of a card, 1 of a mythic. Cards at their limit
  are no longer offered.

### 6.2 The gauntlet
8 duels: `normal, normal, normal, ELITE, normal, normal, ELITE, BOSS`.
Opponents are drawn from pools per tier with themed, hand-built decks of
38–42 cards (16–17 shrines, duals included, and 22–25 spells); later
slots use stronger opponents. The first duel (slot 0) only draws the gentlest
decks, since it is a new player's first fight. The gauntlet ladder is shown at all times, with
the next opponent's name, elements and passive visible before you fight.
Opponent life after the v0.2 rebalance: normal 10–16, elite 13–16, boss
18–24 (plus Thorn bonuses); see [BALANCE.md](BALANCE.md).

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
  size: `shrines = max(16, round(spells × 0.75))`, so 23 drafted spells get
  17 shrines and a pruned deck keeps at least 16. Spells are spirits, rites
  and talismans that don't make energy. Dual shrines you drafted count toward
  the shrine count, so auto-attune adds that many fewer basic shrines. Energy
  talismans are **extra** energy sources on top of it: they neither raise the
  shrine count nor replace a basic shrine, so drafting one is real ramp (an
  energy source that doesn't use the shrine drop), not a costly shrine.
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

Starting pool: most of the library is unlocked from the start (279 of 342
draftable cards, all primal mythics included), so the first run is already
fully playable with all five elements. The per-element seed packs add 9–10
cards each, and *elder spirits* adds 15 big rare spirits.

## 8. AI opponents
- Heuristic, rules-complete AI that uses the same engine API as the player.
  It values every v0.2 mechanic: talismans (cast whenever energy is spare),
  floating energy (plays an energy card only with the follow-up it enables),
  extra turns, wheels, sacrifice costs (paid with tokens first), Veiled and
  Everlasting when targeting, and the two-step combat of Quickstrike,
  Twofold and Thorns in its block/attack model.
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
- **Drag to play** (v0.2). Pick a hand card up by dragging it upward (at least
  10 px, mostly vertical; sideways swipes still scroll the hand) and release it
  above the hand:
  - spirits, talismans, shrines and untargeted rites are played wherever they
    are dropped; the field shows a "Release to place" drop zone and the phase
    bar says what releasing will do;
  - targeted cards make their legal targets glow; dropping on one casts it
    there, dropping anywhere else opens the normal targeting mode;
  - a card you can't play snaps back with a short reason ("Need 1 more
    energy", "Need 1 more Bloom");
  - releasing over the hand cancels; so do the enemy's turn starting, the
    window losing focus, or the duel ending.
  It uses Pointer Events with pointer capture, so it works with touch and mouse.
  The page doesn't scroll while a card is held, and a successful drop vibrates
  briefly (10 ms) where supported.
- **Tap to select, tap to act** still works everywhere. Tap a hand card to lift
  it and show its full text with a *Play* button; if it needs a target, valid
  targets glow and you tap one. Tap your spirits to toggle attackers; tap one of
  yours then an attacker to assign a block. One big contextual button: *Attack*
  / *Confirm attack* / *Confirm blocks* / *End turn*.
- **Press-and-hold** (430 ms without moving, or the ⓘ button) on any card shows
  full details and keyword explanations; a press-and-hold never starts a drag.
- Each side has a **talisman row** (art, name, the energy it makes; exhausted
  ones dimmed) above its shrines. Energy pool chips and the energy total sit
  in the shrine row.
- Enemy turns play out with short animated steps (cast card zooms to center,
  attacks pulse, damage numbers float); a speed setting can halve delays.
- Touch targets ≥ 44 px; text ≥ 12 px; safe-area insets respected; no hover-only
  UI; works offline.

### 9.1 Procedural card art
Every card has its own illustration, generated in code as an SVG
(`src/ui/art/`) and cached as a data URL per card id. It depends only on the
id, so a card always looks the same. A scene is layered from about 60 scenery
pieces: sky and time of day, sun or moon, distant silhouettes, mid-ground
scenery and ground in the element's palette (blended for multi-element
cards), then the card's glyph as the subject with aura, rim light and shadow.
Keywords add visual cues (drift wisps, Blightsting drips, Veiled shields, Everlasting
rings, Phantom after-images, Thorns brambles, and so on); rares get light
rays, mythics an aurora, sparkles and a foil sweep over the frame. Board and
hand tiles use a tighter "portrait" crop. All 352 illustrations generate in
about 100–200 ms in Chromium, about 10 KB each. The hidden gallery `?gallery`
(modes `=sm|md|lg|art|portrait`, filters `&el=`, `&type=`, `&rarity=`,
`&q=`) shows every card for visual review.

## 10. Content

### 10.1 v0.1 (first playable)
- 5 elements × 12 cards (spirits + rites) in the base set, plus 3 unlockable
  cards per element, 5 basic shrines, 5 allied dual shrines, 5 tokens, the
  first two-element cards and 5 elder spirits.
- 21 player relics (plus 9 boss-only passives), 16 opponents (9 normal,
  4 elite, 3 boss) with hand-built themed decks.
- All 6 upgrades, ≥ 8 unlock milestones, Thorn 1–5.

### 10.2 v0.2 additions
- **Expansion** (`src/data/sets/{bloom,tide,shade,ember,stone}.ts`): 20 cards
  per element (11 spirits, 7 rites, 2 talismans; one energy talisman each).
- **Two-element set** (`multi.ts`): the five non-allied dual shrines (so all ten
  pairs have one) and 20 two-element cards, two per pair.
- **Talismans** (`talismans.ts`): 12 talismans, three of them colorless.
- **Primal mythics** (`primal.ts`, 14 cards): original cards that echo the
  genre's legendary power cards: a free burst of three energy (*Starpetal
  Offering*), five free energy talismans (one per element), draw three for
  one energy, an extra turn (*Second Moonrise*), everyone starts their hand
  over (*The Forgetting Sea*), plus one signature mythic per element.
- **Echoes set** (`echoes_*.ts`, 101 cards): 17 cards per element and 16
  two-element/colorless cards (8 common, 5 uncommon, 3 rare, 1 mythic per
  element). It introduces the seven Echoes keywords (Twofold, Everlasting,
  Phantom, Daunting, Thorns, Riteflare, Perennial) and the genre's staple effects in
  the garden's own words (the one-energy dawn spirit, the cheap pump, team
  overruns, tutors, board wipes, an unfellable titan).
- **Rebalance**: Bloom was toned down, weak Ember and Stone cards buffed, and
  opponent life and decks retuned against a run-level simulation. Details,
  targets and every card change are in **[BALANCE.md](BALANCE.md)**.

### 10.3 Card counts (v0.2)
352 cards in all: 342 draftable, plus 5 basic shrines and 5 tokens. 63
draftable cards are gated behind unlocks (seed packs 9–10 per element, elder
spirits 15).

| Group | Spirits | Rites | Talismans | Shrines | Common | Uncommon | Rare | Mythic | Total |
|---|---|---|---|---|---|---|---|---|---|
| Bloom | 35 | 17 | 3 | – | 24 | 17 | 11 | 3 | 55 |
| Tide | 34 | 21 | 5 | – | 24 | 17 | 13 | 6 | 60 |
| Shade | 31 | 21 | 5 | – | 24 | 18 | 12 | 3 | 57 |
| Ember | 34 | 18 | 6 | – | 24 | 19 | 12 | 3 | 58 |
| Stone | 35 | 17 | 5 | – | 24 | 18 | 12 | 3 | 57 |
| Two-element | 22 | 14 | 1 | 10 | 7 | 29 | 11 | 0 | 47 |
| Colorless | 1 | 1 | 6 | – | 2 | 2 | 2 | 2 | 8 |
| **Total** | **192** | **109** | **31** | **10** | **129** | **120** | **73** | **20** | **342** |

## 11. Code architecture

```
src/
  engine/   rules engine — pure TypeScript, no DOM. types.ts is the shared contract
  data/     card, token, relic and opponent definitions + rules-text generator
            (cards.ts: shrines, tokens, base set; sets/*.ts: expansion, talismans,
            primal mythics, Echoes; builders.ts: card builders)
  ai/       opponent AI (uses only the engine API) + opponent round-robin sim
  run/      run state machine (draft, gauntlet, rewards, attunement) + meta progression & saves
            + run-level balance sim (balance.sim.ts)
  ui/       Preact components and screens, CSS; ui/art/ procedural card art;
            ui/duel/ the duel board, drag-to-play (drag.ts, DragLayer.tsx)
  main.tsx  entry: registers the game database, mounts the app, registers the service worker
public/     manifest, service worker, icons
docs/       this document, BALANCE.md (balance pass notes)
```

Key principles:
- The engine is **deterministic** given a seed: `applyAction(state, action)`
  returns a new state, never mutates its input. That makes saves, AI
  look-ahead and tests simple.
- Card behaviour is **data**, not code, so one definition drives the engine,
  the AI's evaluation and the rules text shown on the card.
- The UI never changes game state directly; it dispatches engine actions or
  calls run/meta functions.
- Saves from v0.1 load in v0.2: duels without talismans, pool or extra turns
  get empty defaults (`migrateDuel` in `run/storage.ts`).
