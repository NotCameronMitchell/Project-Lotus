# Project Lotus — Game Design Document

> A mystic-garden roguelite card duel game for phones. You sow a deck of
> spirits and rites, then walk the Moonpath: a run of duels where spirits
> attack and block. Lose too often and the run ends; what you earn carries
> into the next run.

Status: **v0.3.1 — the Bud (Drop 2)**. v0.1 was the first playable; v0.2 added
procedural card art, drag-to-play, a much larger card library and a rebalance.
v0.3.0 brings the Bud: played cards and abilities wait before they happen, so
either player can answer. It also adds Windsown cards, Spurs, Nips, Thickets,
the 17 cards of the **Small Hours** set, 40-card decks, sound and haptics, and
renames six keywords, 51 cards and the meta screens (see the glossary,
section 10). Balance is in [BALANCE.md](BALANCE.md). v0.3.1 (Drop 2) adds
new card art (9.1) and the **Almanac**, the rulebook inside the game, with
one-time notes in duels (9). The Almanac is the rules page players read now;
this document is the full design and the reference it is written from.

Everything here is original: element names, keywords, card names and rules
terms are our own. The game belongs to the "duel card game" genre (resources,
spirits that attack and block, one-shot rites) but does not reuse any existing
game's cards, terms, art or symbols. Sections 3 to 10 are written in the
game's own player-facing words and are checked by the originality test; names
in `code` are internal identifiers.

---

## 1. Pillars

1. **Duels that feel like a real card game.** Summon spirits, attack, block,
   trade, race, and answer the other side's plays before they happen. Both
   sides play by the same rules; the AI plays real decks.
2. **Every run is a new deck.** You start with nothing but shrines and sow
   everything else. Five elements, many viable pairs.
3. **Built for a phone.** Portrait, one thumb. Drag a card from the hand onto
   the board to play it, or tap it and press *Play*: every action works with
   taps alone, so nothing depends on a precise drag. The game pauses only when
   you hold a play that fits the moment. Runs save after every action and
   resume instantly.
4. **Always something to come back for.** Petals buy permanent upgrades;
   milestones unlock new cards, relics and harder difficulty levels.

## 2. Platform & tech

| Topic | Decision |
|---|---|
| Delivery | Installable web app (PWA): plays in the phone browser, "Add to Home Screen", works offline via a service worker, with an update toast when a new version waits |
| Stack | TypeScript + Preact + Vite. No game engine. CSS for visuals and animation |
| Art | Drawn in code, no image assets: every card gets a procedural SVG illustration (see 9.1) inside a CSS card frame |
| Sound | Synthesized with Web Audio (no audio files); haptics through the iOS 18+ switch tick and Android vibration |
| AI | Runs in a Web Worker, so its thinking never blocks a frame (with an in-thread fallback) |
| Save | `localStorage` (meta progress + the in-progress run, saved after every action) |
| Hosting | Static files, built with `base: './'` so any static host (e.g. GitHub Pages) works |
| Tests | Vitest unit tests (engine, AI, content, run logic, duel UI logic) + AI-vs-AI simulation (`npm run sim`) + Playwright mobile smoke tests at 390×844 and 360×640 |

Target devices: phones 360–430 px wide in portrait, iPhone (iOS 18+) first.
Must also be usable on a desktop browser (centered column, max width ~480 px).

<!-- player-facing -->

## 3. The world: five elements

The Lotus Garden is a spirit realm where five elemental currents meet. Each
card belongs to one or two elements, or to none (colorless).

| Element | Glyph | Palette | Identity | Strengths |
|---|---|---|---|---|
| **Bloom** | 🌸 | pink → green | growth, renewal | sturdy spirits, permanent buffs, Greenling tokens, "another spirit arrives" payoffs, shrine ramp and extra energy, Canopy, Nettle, Perennial |
| **Tide** | 🌊 | teal → blue | flow, trickery | card draw, rite payoffs ("after each rite you cast"), searching for rites, bounce, exhausting, most of the Nips, Drift, Phantom, Veiled |
| **Shade** | 🌑 | violet → black | decay, bargains | destroy effects, drain, Blightsting, offerings and "an ally falls" payoffs, recall, discard, paying life for power, Looming |
| **Ember** | 🔥 | orange → red | passion, speed | direct damage, Swift, Whipcrack, Shears, Riteflare, cheap aggressive spirits, Overgrow |
| **Stone** | 🪨 | sand → slate | endurance, order | high toughness, Rooted walls, Unbowed, Veiled, Everlasting, Pebble tokens, team buffs, Heartsap, conditional removal |

Each element also keeps deliberate weaknesses (checked by the content tests):
Bloom has no removal, card draw or evasion; Tide has small bodies and no
destroy or burn; Shade has no healing or burn; Ember has no healing, draw or
destroy; Stone has no burn, drain, draw or evasion.

**The wheel** (neighbors are *allied*, used for dual shrines and AI themes):
Bloom → Tide → Shade → Ember → Stone → Bloom.

## 4. Card types

| Type | What it is |
|---|---|
| **Shrine** | Resource card. Play at most one per turn, in your own main phase with nothing budding. Exhaust it for 1 energy of its element. Dual shrines make either of two elements and arrive exhausted; there is one for each of the ten element pairs. Playing a shrine never buds. |
| **Spirit** | A being with **power / toughness**, keywords and abilities. It stays on the field until it falls or is returned. A normal spirit is cast in your own main phase with nothing budding; a spirit with the **Windsown** keyword can be cast whenever you have a say, even on the other player's turn or mid-combat. |
| **Rite** | A one-shot effect; afterwards the card goes to its owner's **Fallen pile**. Every rite is either **Windsown** (cast it whenever you have a say: on either turn, mid-combat, or on top of the Bud) or **Handsown** (cast it only in your own main phase, while nothing is budding). The type line says which: "Windsown rite — Ember". |
| **Talisman** | A permanent object. It stays on the field for the rest of the duel; it can't attack, block or be damaged. Some exhaust for energy like a shrine, others have a lasting bonus, an ability or a Spur. Cast like a normal spirit (main phase, nothing budding). |
| **Token** | A spirit made by an effect. Not a real card: it never goes to the hand, the deck or the Fallen pile (it simply vanishes). Tokens have no abilities. |

**Which rites are Windsown.** The quick, aimed plays: single-target tricks and
removal, card draw, search, recall, drain, healing, life loss, damage to a
player, offerings and every Nip. **Handsown** are the big plays that shape the
game: extra turns, wheels, ramp, extra energy, discard, mythics, anything
costing 5 or more, effects that hit a whole side (sweepers), token makers and
team pumps. The rule reads the card's own data, with no exceptions: 62 rites
are Windsown and 54 Handsown. Twelve spirits carry the Windsown keyword.

Rarities: **common**, **uncommon**, **rare** and **mythic**. Rarity sets how
often a card is offered and, below mythic, complexity more than raw power.
**Mythics** are the game-warping top tier: about 2% of card offers, and a deck
may hold at most **one copy** of each (other cards: at most three).

### Costs
A cost is generic energy (any element) plus a list of element **pips**.
E.g. `2🔥🔥` = 2 generic + 2 Ember = 4 total. Paying a cost exhausts that many
shrines (or energy talismans, or uses floating energy); the game **pays for
you** with the best combination, keeping flexible shrines ready when it can,
so you never pick shrines by hand. On the other player's turn it keeps ready
whatever your Windsown cards and Spurs still need. Costs are paid when a card
buds and are never refunded, even if the card is nipped or drops.

## 5. Duel rules

**In one paragraph.** Each turn runs Dawn → main → combat → main → Dusk. When
you cast a card or use a Spur it doesn't happen at once: it closes into
**the Bud**, a lotus bud floating over the field, and the other player gets a
**say**: they may **slip in** a Windsown card or a Spur on top, or let it be.
When both players let it be, the newest item **unfurls** (happens) first.
Abilities that cards set off on their own bud the same way. Three short
moments in each turn let either side act even when nothing is budding:
**Rustle** (before attackers), **Brink** (after blocks) and **Dusk** (end of
turn). The game only stops for you when you hold a play that fits the moment
(5.11).

### 5.1 Setup
- Each side has a deck, shuffled from the duel's seed. Your deck is the one
  you sowed (40 cards after a full Sowing); opponents play hand-built decks
  of 40–41 cards.
- Life: you start at 20 (+ upgrades and relics); the opponent's life is set by
  the opponent.
- The duel says who goes first (you, except against one boss).
- Each side draws **7**. **Hand smoothing:** an opening hand is redrawn (up to
  3 times, silently) until it holds between 2 and 5 shrines, when the deck
  makes that possible. This applies to both sides.
- **Replant** (you only, before the first turn): shuffle your hand back and
  draw anew. Your free replants (1, or 2 with Clear Water) draw 7; each one
  after them draws one fewer card. At most 3 replants. The opponent never
  replants.

### 5.2 Turn structure and combat

The table says what happens in each step and who gets the first say.

| Step | What happens | First say |
|---|---|---|
| **Dawn** | Ready your shrines, spirits and talismans; spirits that arrived last turn are no longer new; your shrine drop resets. Your dawn abilities bud (a short say, "Dawn · before the draw", exists only while they wait). Then dawn relics, then **draw 1 card** (the player who goes first skips the draw on turn 1). | the player whose turn it is, only while abilities bud |
| **Main 1** | Play up to **one shrine** per turn; cast anything you can pay for; use Spurs. Each card or Spur buds, and the other player gets a say before it unfurls. Handsown cards and normal spirits need an empty Bud. The other player gets no say in your main phase unless something buds. | you act freely |
| **Rustle** | Tap `Attack` to go to combat: Rustle opens. "They're about to attack": the last chance to exhaust, bounce or remove a would-be attacker. | the defender |
| **Attackers** | Choose attackers among your **ready** spirits (not exhausted, not Rooted, and not new this turn unless Swift). Attacking exhausts a spirit unless it is Unbowed. "When attacking" abilities bud ("Before blocks"). Choosing no attacker goes straight to Main 2. | you |
| **Blocks** | The defender may first cast Windsown cards (a Windsown spirit cast now can block at once), then assigns each ready spirit to block **at most one** attacker. **Several spirits may block the same attacker together: a Thicket.** Each blocker must be able to block that attacker on its own (Drift, Looming, Phantom). When no block is possible and the defender holds nothing to cast there, the step is skipped. | the defender |
| **Brink** | "Blocks are set": the last chance before blows land, with the **Glimpse** showing what will happen. Pumps, protection, removal and Nips. With a Thicket, the attacker's controller may set the **Rake** here. Brink opens even when nothing blocked, so you can pump an unblocked attacker. | the attacker, then the defender |
| **Blows** | Combat damage, in one or two steps (below). After each step, Nettle pricks, strike abilities and fall abilities bud ("Between blows", "After blows"). | the player whose turn it is, only while abilities bud |
| **Main 2** | Play cards again (a shrine only if you haven't played one this turn). | you act freely |
| **Dusk** | Tap `End turn`: Dusk opens, the last chance to act this turn. Then the turn ends: damage on spirits is removed, "this turn" effects end, and both players' floating energy empties. Abilities that bud now get a short say ("After Dusk"). No hand-size limit. If you have an **extra turn** waiting, you take the next turn (5.10). | the player whose turn it isn't |

**Says and windows.** Rustle, Brink and Dusk are **windows**: each closes when
both players let it be in turn with nothing budding. Whenever something is
budding, the two players take turns to answer:
- After you add a card or Spur, the other player always gets a say before you
  can add another: you can't add two in a row.
- When both let it be in turn, the top item unfurls. Then the player whose
  turn it is gets the next say, and so on until the Bud is empty.
- When nobody holds a fitting play, a cast, its answers, its unfurl and the
  abilities that follow play out in one smooth sequence: you see them happen
  but are not asked.

**Damage.** A blocked attacker deals its power to its blockers, split by the
Rake; each blocker deals its full power to the attacker it blocks. An
unblocked attacker deals its power to the defending player. Damage is
simultaneous within a step. Power below 0 counts as 0.
- **Damage steps.** If any spirit in combat has **Whipcrack** or **Shears**
  when damage begins, there are two steps: first the Whipcrack and Shears
  spirits (attackers and blockers), then every spirit without Whipcrack that
  is still in combat (so Shears spirits deal damage again). Who strikes in
  which step is fixed when damage begins. Between the steps a short say exists
  only while abilities bud.
- **Blocked stays blocked.** An attacker that was blocked deals no damage if
  all its blockers are gone, unless it has **Overgrow** (then all of it goes
  to the player). A spirit removed before damage deals and takes nothing.
- **Overgrow:** damage reaches the defending player only once every blocker
  has been assigned lethal damage (lethal = toughness minus damage already
  marked, at least 1; 1 against **Blightsting**).
- **Heartsap** heals its controller for the damage it deals; **Blightsting**
  makes any damage it deals to a spirit lethal. Both are part of the blow
  itself and never bud.
- **Nettle:** each spirit that deals combat damage to a Nettle spirit gets
  pricked once for that step. The prick is an ability of the Nettle spirit's
  controller: it buds after the step and deals 1 damage when it unfurls (with
  the Nettle spirit's Blightsting and Heartsap as they were at the blow), even
  if the Nettle spirit has fallen meanwhile. Prick damage is not combat damage:
  no strike ability, no prick in return. An attacker raking three Nettle
  blockers gets three pricks.
- Spirits with damage ≥ toughness (or Blightsting damage) fall, except
  **Everlasting** ones. **The game-over check happens here**, in each damage
  step right after the damage and before any ability of that step buds.
- *On strike* abilities happen when a spirit deals combat damage to a player.

**The Rake.** An attacker splits its damage freely among its current blockers;
all of it must be assigned, in any order. The best split is set for you: it
fells the most valuable blockers it can (by card cost), avoids Nettle
blockers on ties, and puts leftover damage on a blocker that is already
falling, then on a survivor. A blocker with **Everlasting** can't be felled,
so the automatic split never counts it as a kill: it gets leftover damage only
when no survivor without Nettle can take it, and with Overgrow it takes its
lethal only on the way to the player. Leftover damage goes on a Nettle blocker
only when every other blocker has Nettle too, so it never pricks your attacker
for nothing. The `Rake` chip appears at your Brink when the
split can change who falls, and stays while a split you set still stands; tap
it to set your own (Overgrow's player row
opens once every blocker has lethal). A Shears attacker splits again among its
surviving blockers in the second step, always automatically. The Rake can't
be set between blows.

**Mid-combat changes.** Legality of a block is checked once, when it is
declared: a later power or keyword change never undoes it. Exhausting a
declared attacker or blocker changes nothing in combat; exhausting a spirit
before blocks stops it from blocking. Damage uses current power and toughness,
so a pump at Brink counts.

### 5.3 Winning, drawing from an empty deck
- A player at **0 or less life loses**. If both hit 0 at the same moment, you
  (the human) lose.
- **Wilting:** drawing from an empty deck deals 1 damage, then 2, then 3… to
  that player (a count per player). This ends stalled duels.
- Safety valve: reaching turn 80 ends the duel as your loss ("the garden
  withers").

### 5.4 Keywords

18 keywords. Keywords appear only on spirits (printed, or granted by an
effect; Windsown is printed only). Keyword names are our own; v0.3 gave six of
them livelier names (Twofold → **Shears**, Daunting → **Looming**,
Quickstrike → **Whipcrack**, Vigil → **Unbowed**, Lifebond → **Heartsap**,
Thorns → **Nettle**). Old saves load unchanged.

| Keyword | Glyph | Rule |
|---|---|---|
| **Swift** | ⚡ | Can attack and Spur the turn it arrives. |
| **Drift** | 🪶 | Can only be blocked by spirits with Drift or Canopy. |
| **Canopy** | 🌳 | Can block spirits with Drift. |
| **Rooted** | ⚓ | Can't attack. (It can block and Spur.) |
| **Overgrow** | 🌿 | Excess combat damage to its blockers hits the defending player. |
| **Blightsting** | ☠️ | Any damage it deals to a spirit destroys that spirit. |
| **Heartsap** | 💗 | Damage it deals also heals its controller by that much. |
| **Unbowed** | 👁️ | Attacking doesn't exhaust it (so it can still Spur at Brink). |
| **Whipcrack** | 🗡️ | Deals combat damage before spirits without Whipcrack. |
| **Veiled** | 🛡️ | Can't be the target of your opponent's rites, Spurs or abilities. Checked again when they unfurl, so granting Veiled in answer makes them drop. It doesn't protect a spirit that is still budding. |
| **Shears** | ⚔️ | Deals combat damage twice: first alongside Whipcrack spirits, then again at the normal time. |
| **Everlasting** | ♾️ | Can't be destroyed by damage, Blightsting or destroy effects. It still falls at toughness 0 or less, and can still be returned to hand or offered up. |
| **Phantom** | 👻 | Can't be blocked. |
| **Looming** | 😱 | Can't be blocked by spirits with less power (each blocker of a Thicket is checked). |
| **Nettle** | 🌵 | Whenever a spirit deals combat damage to this, this deals 1 damage to that spirit. (The prick buds after the blow.) |
| **Riteflare** | 🕯️ | After each rite you cast unfurls, this gets +1/+1 this turn. (The bonus buds as its own ability; never for a nipped or dropped rite.) |
| **Perennial** | 🔁 | When this falls, return it to its owner's hand. (It buds; the card returns only if it is still in the Fallen pile.) |
| **Windsown** | 🌬️ | You may cast this spirit whenever you could cast a Windsown rite. |

Content rules keep keywords readable: no duplicates on one card, no Phantom
with Drift or Looming, no Shears with Whipcrack, no Rooted with Phantom or
Looming, Looming only on spirits with power, no Perennial tokens.

### 5.5 The Bud: casting, answering and unfurling

**What buds.** Every cast card (rites, spirits, talismans), every Spur use, and
every ability (5.6). **What never buds:** shrine plays, making energy, combat
damage itself (with Heartsap and Blightsting), lasting bonuses, relic effects,
readying, the draw, and the end of the turn.

**Slip in.** Whenever you have a say, you may cast a Windsown card or use a
Spur: it goes on top of the Bud and unfurls first. On the other player's turn,
tap `Slip in` to be woken at your next chance.

**Unfurl.** The Bud unfurls from the outside in: the newest item happens
first. A spirit or talisman arrives when it unfurls (as a new object: anything
that was aimed at it before it left play no longer finds it). A rite takes
effect and goes to the Fallen pile.

**Targets and drops.** Each card, Spur or ability has **at most one chosen
target**, picked when it is cast or used (drag it onto the target, or tap
one). Random picks (a random enemy spirit, a random discard) are made when it
unfurls. When it unfurls, its target is checked again: if the target is gone
or no longer legal (it left play, became Veiled against you, grew too strong
for a "power 2 or less" limit…), it **drops** and does nothing at all, not
even its untargeted parts ("Slack Tide drops: its target is gone."). A rite
that drops still goes to the Fallen pile, and costs stay paid. A spirit always
arrives; only its ability can drop. A rite with no legal target can't be
cast; a spirit with no legal target can, and its arrival ability looks for a
target again when it buds.

**Nip.** A Nip cancels a budding card, Spur or ability: it never unfurls.
- A nipped card goes to its owner's Fallen pile (where it can be recalled); a
  nipped Spur or ability simply vanishes. Costs stay paid, and a nipped card
  never happened: no arrival, no fall, no "after each rite" bonus.
- Each Nip names what it can hit: "rite", "card" (rites, spirits and
  talismans), "Spur" or "ability". Only **The Bell Left Unrung** can nip
  abilities.
- You can only nip the other player's items.

**Stake N.** Some Nips cancel unless the caster **stakes N**: pays N energy to
keep the item budding. When the enemy's Stake Nip unfurls against your item
and you can pay, you are asked: "Stake 2 to keep Cinder Arrow budding?", with
`Stake 2` and `Don't stake` and no default answer. If you can't pay, the item
is simply nipped. The opponent decides its own Stakes ("Old Ruo stakes 2!").

**Offerings.** A rite that offers up spirits ("Offer up your weakest spirit")
makes its offering as you cast it: the offered spirits fall at once and their
abilities bud above the rite. So a nipped rite still costs them. You need
enough spirits to offer, or you can't cast it.

**The Bud cap.** The Bud holds at most **12 cards and Spurs**. Abilities don't
count and always bud.

**Floating energy** from "add energy" effects lasts the whole turn, through
every step and say, so you can spend it on Windsown cards, Spurs and Stakes
in any later moment of the same turn. Both pools empty at the end of the turn.

### 5.6 Abilities & effects

An **ability** is something a card does on its own. Each starts with its
label:
- *On arrival* (when the spirit or talisman arrives), *On fall*, *On strike*
  (combat damage to a player), *When attacking*, *At dawn* (start of its
  controller's turn);
- *After each rite you cast unfurls* (only for rites that really unfurled);
- *Whenever another spirit arrives under your control* (tokens included);
- *Whenever another spirit you control falls* (spirits falling together see
  each other);
- the keyword abilities Riteflare, Perennial and Nettle's prick.

**Abilities bud.** Every ability buds like a card ("The Gleaner's ability
buds."), so either player can slip in before it happens: protect the spirit it
would hit, or nip it with The Bell Left Unrung. The Bud sheet shows it as the
card's echo with its label ("Someone Brought Matches · On arrival → your Elk in
the Bracken"). An ability unfurls even if its card has left play meanwhile;
only its "this spirit" parts then do nothing.

**Both sides at once.** When both players' abilities bud at the same moment,
those of the player whose turn it isn't unfurl first.

**"Which unfurls first?"** When two or more of your own abilities bud at the
same moment and their order could change the result, a sheet asks for the
order. It comes filled in with a sensible order (Perennial first, then
summons, then team bonuses, then the rest, offerings last), so one tap on
`Let them bud` accepts it; tap ↑ to move a row up. Identical copies collapse
into one "×N" row that you can `Split`. The sheet never appears when the order
can't matter (copies of the same ability, or abilities that only add life,
energy, cards, bonuses or identical tokens); on drafted decks it comes about
once in five duels.

**Aiming abilities.** An arrival ability keeps the target you chose when you
cast the spirit, as long as that target stays legal. If it is gone when the
ability buds: with one legal target left, it is aimed there for you; with
several, the banner "Its target is gone: choose another" asks you to tap one;
with none, the ability "finds no target" and nothing of it happens (the spirit
stays). The arriving spirit can never be its own target.

**Lasting abilities.** *Anthem*: "Other [element] spirits you control get
+X/+Y". Talismans can have anthems ("[Element] spirits you control get
+X/+Y") and the abilities *At dawn*, *On arrival*, "after each rite" and the
two "whenever a spirit…" kinds.

**Effects** (used by rites, abilities, Spurs and relics), the same data driving
the rules, the AI and the card text: damage, heal, draw, discard (opponent,
random), buff (+X/+Y this turn or permanently), grant a keyword, destroy,
bounce (return to its owner's hand), exhaust, summon tokens, drain (opponent
loses, you gain), lose life, ramp a shrine from the deck into play, recall
(return a spirit card from your Fallen pile to hand), and:
- **add energy**: energy of one element, or of any element, into your floating
  pool until the end of the turn (5.9);
- **extra turn** (5.10);
- **wheel**: each player shuffles their hand and Fallen pile into their deck,
  then draws N (the player whose turn it is shuffles first; drawing from an
  empty deck Wilts as usual);
- **offer up**: your weakest spirit(s) fall, chosen for you: tokens first, then
  the lowest power + toughness, never the card's own target or the spirit
  whose ability it is. Inside an ability (an arrival, a talisman's dawn), the
  offering is made when the ability unfurls, and with nothing to offer the
  ability does nothing more;
- **search**: put a random card of a type (spirit, rite, talisman or shrine)
  from your deck into your hand. You never see which card the enemy found,
  only its type;
- **nip** (5.5).

Rules text is generated from this data, so the card face always matches the
game. Repeated effects read as one sentence ("Put two shrines from your deck
into play exhausted.", "Deal 2 damage to a random enemy spirit, twice.").

### 5.7 Spurs

A **Spur** is an effect a spirit or talisman can use again and again.
"Spur 1🔥: Deal 1 damage to target enemy spirit." means: whenever you have a
say, exhaust this card and pay 1🔥 to use the effect. Some Spurs cost life
instead ("Spur, lose 2 life: Draw a card."), and a bare "Spur:" costs only the
exhaust.
- The effect buds like a card: it can be nipped, and it still happens if its
  card leaves play.
- A card has at most one Spur, and using it always exhausts the card, so each
  Spur works once per round. A life cost needs more life than it costs.
- A spirit can't Spur the turn it arrives (💤) unless it has Swift; it readies
  at your Dawn. Talismans can Spur the turn they arrive.
- An attacking spirit is exhausted, so it can't Spur, unless it is Unbowed. A
  blocker or an Unbowed attacker can Spur at Brink: it becomes exhausted but
  stays in combat and still deals damage.
- 16 cards have a Spur (six older cards gained one in v0.3, and ten are new).

### 5.8 Relics
Run-level passive powers held by you (and used as elite and boss passives). Relic
effects never bud. Examples: +3 starting life; start each duel with an extra
shrine in play; your Ember spirits get +1/+0; heal 1 at each dawn; your first
spirit each duel gets a permanent +1/+1; your damage rites deal +1; start each
duel with a Greenling token; the enemy starts each duel with 3 less life.

### 5.9 Talismans and the energy pool
- **Talismans** are cast like normal spirits (main phase, nothing budding, same
  target rules) and arrive ready. Casting one does not use your shrine drop
  and does not count as casting a spirit (no first-spirit relic bonus, no
  "another spirit arrives" abilities).
- A talisman that makes energy is an **energy talisman**: exhaust it for 1
  energy of one of its elements, exactly like a shrine. It readies at its
  owner's Dawn. "Fivefold Prism" makes energy of any element.
- Talismans are never affected by spirit effects and never leave play: board
  wipes, wheels and offerings don't touch them.
- The **energy pool** holds floating energy from "add energy" effects. It is
  normally spent before shrines and talismans: element energy pays matching
  pips (or generic), "any" energy pays any pip (or generic). Paying plans the
  pool and the ready shrines together, so it keeps a floating energy (and
  exhausts a ready shrine instead) when that keeps another card in hand
  castable. The pool empties at the end of every turn. The duel screen shows
  it as chips ("+1 ✨", "+1 🌸") next to the energy total, and the **Tailwind**
  chip shows the ready energy you are holding for Windsown plays.

### 5.10 Extra turns
An extra-turn effect queues a turn for its caster. At the end of a turn, only
the queued extra turns of the player whose turn it was are checked: the same
player then takes a full new turn (Dawn, draw, shrine drop). Extra-turn rites
are Handsown, so you only ever gain one in your own main phase. Turns
therefore don't always alternate; the turn-80 safety valve still applies. The
duel shows an "Extra turn!" banner and a ⏳+N chip in the phase bar.

### 5.11 Pauses: Light sleep, Wide awake, Till dawn and Slip in

The game asks for your say only when it matters. When you hold no play that
fits, every budding item unfurls on its own and play goes on.
- **Light sleep** (the default): the game wakes you only when you hold a play
  that fits this moment, and sleeps through the rest. It wakes you whenever
  the enemy casts a card or uses a Spur (on either turn, including on top of
  yours) and you hold a play, at every Brink where you hold a play, at
  the enemy's Rustle if you hold a play that targets an enemy spirit, at the
  enemy's Dusk if you hold a Windsown spirit, an untargeted Windsown rite or
  a usable Spur, and once when an enemy ability that harms your spirits buds
  and you hold a play that can protect them (or any enemy ability, if you
  hold a Nip that can hit abilities). Your own abilities and harmless enemy
  ones never wake you.
- **Wide awake:** wake me at every moment I could cast or Spur anything (a
  run of identical copies counts once).
- **Slip in** (enemy turn, when you hold a play): wake me at my next chance,
  once.
- **Till dawn** (enemy turn): no pauses until your next Dawn. You still
  choose blocks, and anything only you can decide (the order of your
  abilities, a new target, a Stake).
- At your Brink the game also stops for you when the Rake can change who
  falls, or while a split you set still stands, even with nothing to cast.
- The opponent's pace never gives its hand away: every moment where it could
  answer shows "Old Ruo considers…" for the same fixed 0.3 s, whether or not
  it holds anything.

## 6. The run: the Moonpath

```
New run ─▶ Sowing (23 seeds) ─▶ Duel 1 ─▶ Harvest ─▶ Duel 2 ─▶ … ─▶ Duel 8 (boss) ─▶ Victory
                                    │ loss
                                    ▼
                      spend a Rebirth and retry, or the run ends
```

### 6.1 The Sowing
- You start with **only shrines** — the shrine base is attuned for you
  (see 6.4) — and sow everything else.
- **23 seeds** (picks), each "choose 1 of 3" (4 with Wider Petals). With the
  17 shrines that 6.4 attunes for 23 spells, the deck is **40 cards**, the
  size of the hand-built opponent decks. **Reseeds** (from the Seed Swap
  upgrade) replace an offer.
- **Guidance:** seeds 1–3 are random across all elements. After that, offers
  lean toward your top two elements (≈ 70%), with at least one card from one
  of them in every offer, and the rest open (so pivots stay possible). Dual
  shrines for your elements appear as seeds too. Colorless cards (a few
  talismans, two mythics) fit any deck, so a top-element slot can offer one
  too, at their share of the pool.
- Rarity weights: Sowing common 60 / uncommon 28 / rare 10 / mythic 2.
  Harvest after a normal duel 55 / 32 / 11 / 2, after an elite 35 / 40 / 20 / 5.
- Copy limits: at most 3 copies of a card, 1 of a mythic. Cards at their limit
  are no longer offered.
- When the Sowing ends, "Garden planted" shows your deck, then the Moonpath.

### 6.2 The Moonpath
8 duels: `normal, normal, normal, ELITE, normal, normal, ELITE, BOSS`.
Opponents are drawn from pools per tier with themed, hand-built decks of
40–41 cards (16–17 shrines, duals included, and 23–24 spells); later slots use
stronger opponents. The first duel only draws the gentlest decks, since it is
a new player's first fight. Every elite and boss deck holds at least two
Windsown cards. The ladder is shown at all times, with the next opponent's
name, elements and passive visible before you fight. Opponent life after the
v0.3 rebalance: normal 8–14, elite 9–16, boss 14–15 (plus Thorn bonuses); see
[BALANCE.md](BALANCE.md).

### 6.3 Harvest between duels
- After every win: **take 1 of 3 cards** (or skip it for +5 petals).
- After an elite: also **take 1 of 3 relics**. Each slot picks a rarity first
  (common 60 / uncommon 30 / rare 10; 45 / 35 / 20 at the second elite), then
  an unowned relic of that rarity.
- After duels 2, 4 and 6: you may **prune** (remove) one card from your deck.
- Petals: +10 per normal win, +20 per elite, +40 for the boss, multiplied by
  the difficulty bonus. Petals earned are kept even if the run is lost.

### 6.4 Shrine attunement
- Basic shrines are not sown; the deck's **shrine count** tracks your deck
  size: `max(16, round(spells × 0.75))`, so 23 spells get 17 shrines and a
  pruned deck keeps at least 16. Spells are spirits, rites and talismans that
  don't make energy. Dual shrines you took count toward the shrine count, so
  attunement adds that many fewer basic shrines. Energy talismans are
  **extra** energy sources on top of it.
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
**Lotus Tree** (Home shows when it can grow):

| Upgrade | Levels | Effect |
|---|---|---|
| Deep Roots | 3 | +2 starting life per level |
| Second Bloom | 2 | +1 Rebirth per level |
| Clear Water | 1 | +1 free replant |
| Seed Swap | 3 | +1 Reseed per level (usable on any card offer) |
| Wider Petals | 1 | card offers show 4 choices instead of 3 |
| Keepsake | 1 | when your opening Sowing ends, gain a random common relic that suits your deck |

**Unlocks** are earned by these milestones:
- win a second duel in one run while an element is one of your deck's two
  main elements: that element's seed pack (extra cards in the Sowing and
  Harvest offers);
- beat an elite: the elder spirits;
- beat a boss: the ancient relics;
- win a run at Thorn N−1: **Thorn** N.

Each **Thorn** difficulty level adds +20% petals, and they stack:

| Thorn | Adds |
|---|---|
| 1 | enemies +2 life per Thorn level |
| 2 | elites and the boss get +5 more life |
| 3 | one fewer Rebirth (min 0) |
| 4 | enemy spirits get +1/+0 |
| 5 | elites and the boss start each duel with an extra shrine in play |

**The Herbarium** holds every card and relic you have found, pressed and
filed, with filters by type, Windsown or Handsown, rarity, keyword, Spur and
set (the 17 new cards are the set **Small Hours**). Most of the library is
unlocked from the start (296 of 359 draftable cards, all mythics included), so
the first run is already fully playable with all five elements. The seed packs
add 9–10 cards each, and *elder spirits* adds 15 big rare spirits.

## 8. AI opponents
- A rules-complete AI that plays by the same rules as you, and only on what it
  could know: it never reads your hand. It thinks in the background, so the
  screen never freezes while it does.
- **Main phase:** play the best shrine (the element its hand needs most), then
  repeatedly cast the card with the highest value it can afford, picking
  targets by trying the result and scoring the board. It keeps energy up for
  Windsown plays and Spurs when that is worth more.
- **Answers:** when it has a say, it compares letting the Bud unfurl with each
  fitting answer: a Nip on a costly or lethal play, protection for a spirit
  your removal aims at, removal or a pump at Brink, an ambush blocker. It never
  stops for its own abilities or harmless ones of yours.
- **Choices:** it orders its own simultaneous abilities, picks a new target for
  an ability that lost its own, and decides whether to stake, all by fixed
  rules on public facts.
- **Attacks:** attack with spirits that can't be blocked badly (counting
  Thickets and the Rake), all-in when the damage is lethal through any
  possible blocks, hold back defenders when behind.
- **Blocks:** block when the blocker survives or trades up, gang up in a
  Thicket when that fells the attacker, chump-block only to prevent lethal
  damage.
- Each opponent has an AI style (aggro / midrange / control) that tunes the
  scoring weights.

## 9. Mobile UX
- **Portrait layout**, top to bottom: enemy bar (portrait, life, hand, deck,
  shrines, the 🌙 Till dawn pill on their turn) → enemy field → the phase bar
  (the Bud chip on the left, the title and hint, the main button on the
  right) → your field → your shrines and talismans → your bar (life, deck,
  Fallen pile, Tailwind) → hand.
- **One button that means "go on".** It sits bottom right, at the thumb, and
  its label names what happens next: `Unfurl`, `To arms` (close Rustle),
  `To blows` (close Brink), `To dawn` (close Dusk), `End turn`, `Attack ×N`,
  `Confirm blocks`, `Let them bud`. It ignores taps for a moment after it
  changes, so a double tap never fires twice. A choice with two equal answers
  (`Stake 2` · `Don't stake`) has no default.
- **The phase bar says why play stopped:** "Your turn", "Old Ruo slips in!",
  "Rustle · they're about to attack", "Brink · blocks are set", "Dusk · last
  chance this turn", "Budding · Cinder Arrow → their Elk in the Bracken", with
  hints such as "Dawn · before the draw", "Before blocks", "Between blows",
  "After blows" and "After Dusk" when abilities bud. Card names are never cut;
  long titles wrap.
- **The Bud chip** (a closed bud and `×N`) appears while anything buds; its
  ring is gold when yours is on top and violet when theirs is, and it pulses
  when the enemy slips in. Tap it for **the Bud sheet**: every item, newest
  first, with its owner, target and cost, the Bud reminder, and for abilities
  their label ribbon and the reminder that abilities bud like cards.
- **Drag to play.** Pick a hand card up by dragging it upward (at least 10 px,
  mostly vertical; sideways swipes still scroll the hand) and release it above
  the hand:
  - spirits, talismans, shrines and untargeted rites are played wherever they
    are dropped; the field shows a "Release to place" zone;
  - targeted cards make their legal targets glow; dropping on one casts it
    there, dropping anywhere else opens the normal target mode;
  - a Nip dragged over the Bud fans out the budding items as targets;
  - a card you can't play snaps back with a short reason ("Need 1 more
    energy", "Handsown rites wait for your main phase, with nothing
    budding.");
  - releasing over the hand cancels; so does a choice of yours opening.
  It works with touch and mouse. The page doesn't scroll while a card is held.
- **Tap to select, tap to act** works everywhere. Tap a hand card to lift it
  and show its full text with a *Play* button; if it needs a target, valid
  targets glow and you tap one.
- **What you can play glows.** When you have a say, castable Windsown cards
  glow (🌬️ in the corner). Dim cards show why: 💧 not enough energy, ☀ main
  phase only, ✋ not your say (Slip in), 🎯 no target, a closed bud for "Bud
  full".
- **Attacking:** in your main phase, tap ready spirits to plan attackers (gold
  outline), then `Attack ×N`. A long press on `Attack` selects every able
  attacker.
- **Blocking:** tap a blocker, then an attacker; tap another blocker and the
  same attacker to grow a **Thicket**. The attacker shows its blockers fanned
  and a chip `Thicket ×2 · 5 vs 4` (power vs total toughness). Illegal joins
  shake with a reason ("Needs Drift or Canopy to block it.").
- **The Glimpse** shows, during blocks and at Brink, what the fight does if
  nobody adds anything more: 🥀 falls, −N damage taken, ? left to chance, and
  each player's life change. It updates live while you drag or aim a trick.
- **The Rake sheet** opens from the `Rake` chip: per blocker "needs N" (🌵 on
  Nettle blockers), tap a row to add 1 damage, press and hold to clear it,
  `Auto` restores the best split, `Confirm` sets yours.
- **Spurs:** a ✴️ gem on a spirit's bottom edge or a talisman chip shows the
  Spur is usable now (greyed with 💤 while the spirit is new). Tap it for the
  Spur's text and a `Spur` button.
- **Your choices:** the "Which unfurls first?" sheet (↑ buttons, `Split` for
  copies, `Let them bud`), the re-aim banner "Its target is gone: choose
  another", and the stake prompt (a small card with the question, what the
  Nip will do, and the energy it would spend). None of them can be dismissed
  or times out, and none is chosen for you.
- **The enemy turn** plays out in short steps: a cast card rises, holds large
  in the centre (longer while you press it) and docks in the Bud chip, with a
  dashed line to its target; attacks pulse; damage numbers float. Hold the
  enemy-turn button to speed it up. Banners: "Old Ruo slips in!", "Blown in!"
  (a Windsown spirit arrived on the wind, on the other player's turn or
  mid-combat), "Old Ruo stakes 2!", "Cinder Arrow drops". At your Dawn,
  **While you slept** sums up the turn you slept through ("While you slept:
  Old Ruo cast Receding Wave, attacked with 2, you lost 3."); tap it for the
  log.
- **Press-and-hold** (or the ⓘ button) on any card shows its full details,
  keyword and term reminders, and for offering rites the line "Offered as you
  cast: a nipped rite still costs them."
- **The duel menu** holds the turn number, the duel log, the wake setting and
  the feel options, without leaving the duel.
- **The Almanac** is the game's rulebook: the rules of duels and runs in
  eleven sections, from First steps to Notes, with a real card beside each
  keyword. It opens from Home, from Settings, from a note's `Read more` (at
  that rule), and as the Herbarium's third tab. It works offline.
- **Notes:** the first time something new happens in a duel (the Bud, a Nip,
  a Thicket, the Rake…), a short note explains it, once. `Got it` closes it;
  `Read more` opens the Almanac at that rule. The Almanac keeps every note,
  and *Tips* in Settings turns them off. On a new save, Home shows a
  three-page welcome; a save from v0.3.0 sees "What's new in the Bud" once.
- **Settings:** *Feel* (sound and volume, music, haptics, calm motion, fast
  animations), *Duel* (Wake me: Light sleep or Wide awake; Auto-end; Tips),
  *Data* (export the save, reset progress), and *About* (the version and the
  Almanac).
- **Sound and haptics.** Every play, blow and fall has its own synthesized
  sound. Your own taps, drags and confirms get the iPhone's haptic tick
  (iOS 18+); enemy moments get sound and a visual pulse instead, because an
  iPhone allows haptics only during your own touch. Android phones vibrate.
  Calm motion swaps travel for gentle fades and stops the shaking.
- Touch targets ≥ 44 px; text ≥ 12 px (11 px on compact card faces);
  safe-area insets respected; no hover-only UI; works offline, and a toast
  offers `Refresh` when a new version is ready.

### 9.1 Card art
Every card has its own illustration, generated in code as an SVG
(`src/ui/art/`) and cached as a data URL per card id. It depends only on the
id, so a card always looks the same. A scene is layered from about 60 scenery
pieces: sky and time of day, sun or moon, distant silhouettes, mid-ground
scenery and ground in the element's palette (blended for two-element cards),
then the card's glyph as the subject with aura, rim light and shadow.
Keywords add visual cues (drift wisps, Blightsting drips, Veiled shields,
Everlasting rings, Phantom after-images, Nettle brambles, and so on); rares get
light rays, mythics an aurora, sparkles and a sweep of light over the frame.
Board and hand tiles use a tighter "portrait" crop. The hidden gallery
`?gallery` (modes `=sm|md|lg|art|portrait`, filters `&el=`, `&type=`,
`&rarity=`, `&q=`) shows every card for visual review.

v0.3.1 (Drop 2) relights every scene and adds:
- **110 hand-drawn subjects** in place of the glyph: the 20 mythics, the Spur
  cards, people and faces, modern objects, and 24 rites. They load as their
  own small chunk; until it arrives (or if it can't), a card shows its glyph.
- **Motifs** behind rites, **sigils and vistas** for shrines and a **still
  life** for talismans.
- **Frames** by rarity (a gem on every face and spirit tile) and by timing:
  Windsown and Handsown cards look different at a glance.
- **Drawn icons** for the game's own symbols, the **card back**, and the duel
  **playmat**.
- The **Lotus Display** typeface for titles (from Fraunces, under the SIL Open
  Font License; the licence ships beside the font).

Drawn faces are turned into images once and kept in the browser's storage,
so they come back at once on the next visit. A card still looks the same
every time.

## 10. Glossary

The game's own words, with the reminder each shows in play.

| Term | Meaning |
|---|---|
| **the Bud** | Cast cards, Spurs and abilities wait in the Bud. When both players let it be, the newest unfurls first. The chip reads `Bud ×2`. |
| **Budding** | Waiting in the Bud: it hasn't happened yet. Slip in, or Unfurl to let it happen. |
| **ability** | Something a card does on its own (On arrival, At dawn, Whenever…). It buds like a card, so either player can slip in. |
| **Unfurl** | Let everything budding unfurl, newest first. You're asked again only if something new buds that you can answer. |
| **Slip in** | Cast a Windsown card or use a Spur while something is budding: yours goes on top and unfurls first. On their turn, tap Slip in to pause at your next chance. |
| **a say** | Your turn to act or to let it be, in a window or while something buds. |
| **Nip** | Cancel target budding card, Spur or ability: it never unfurls. A nipped card goes to its owner's Fallen pile. |
| **Stake N** | Nip it unless its caster stakes N: they may pay N to keep it budding. You're asked when it's yours. |
| **drops** | If the target of a rite, Spur or ability is gone or no longer legal when it unfurls, it drops and does nothing. |
| **Windsown** | A rite you can cast whenever you have a say: on either turn, mid-combat, or on top of the Bud. As a spirit keyword: you may cast this spirit whenever you could cast a Windsown rite. 🌬️ |
| **Handsown** | A rite you can cast only in your own main phase, while nothing is budding. |
| **Spur** | "Spur 1🔥:" means: whenever you have a say, exhaust this card and pay 1🔥 to use the effect. ✴️ |
| **Thicket** | Two or more of your spirits block one attacker together. Each must be able to block it on its own. |
| **Rake** | How an attacker splits its damage across its Thicket. The best split is set for you; tap Rake to change it. |
| **Glimpse** | Combat preview: 🥀 falls, −N damage taken, ? left to chance. |
| **Rustle** | Before attackers: the last chance before attackers are chosen; the defender acts first. Closed by `To arms`. |
| **Brink** | After blocks: the last chance before blows land; the attacker acts first, then the defender. Closed by `To blows`. |
| **Dusk** | End of turn: the last chance to act this turn; the player whose turn it isn't acts first. Closed by `To dawn`. |
| **Dawn** | The start of a turn: ready everything, dawn abilities, then draw. |
| **Light sleep** | Default: the game wakes you only when you hold a play that fits this moment, and sleeps through the rest. |
| **Wide awake** | Wake me at every moment I could cast or Spur anything. |
| **Till dawn** | No pauses until your next Dawn. You still choose blocks, and anything only you can decide. 🌙 |
| **Tailwind** | Ready energy you're holding that can carry a Windsown card or Spur in. |
| **While you slept** | A one-line summary of what the enemy did on their turn, shown at your Dawn. |
| **Blown in!** | A Windsown spirit just arrived on the wind: on the other player's turn or mid-combat. |
| **"… slips in!"** | The enemy put a card or Spur on top of yours. |
| **Which unfurls first?** | The sheet that asks the order of your own abilities when it could matter. The top one unfurls first. |
| **the stake prompt** | "Stake 2 to keep Cinder Arrow budding?" — `Stake 2` or `Don't stake`. |
| **Fallen pile** | Where fallen spirits, used rites and nipped cards go. |
| **falls** | A spirit falls when its damage reaches its toughness, or when it is destroyed or offered up. 🥀 |
| **exhausted / ready** | An exhausted card is bowed: it was used this round. Everything of yours readies at your Dawn. |
| **arrives** | A spirit or talisman arrives when its card unfurls. A new spirit (💤) can't attack or Spur until your next turn, unless it is Swift. |
| **offer up** | Your weakest spirit falls as part of a cost (tokens first). Offered as you cast: a nipped rite still costs them. |
| **Wilting** | Drawing from an empty deck deals 1, then 2, then 3… damage. |
| **Replant** | Shuffle your hand back and draw anew (one fewer card after your free replants). |
| **Sowing** | Building your deck at the start of a run: 23 seeds, each one card of 3. |
| **Reseed** | Replace a card offer (from the Seed Swap upgrade). |
| **Harvest** | After a win: take one card, or skip it for petals; after an elite, also a relic; sometimes prune a card. |
| **The Moonpath** | A run: eight duels from dusk to dawn. |
| **Rebirth** | A second chance at a lost duel. With none left, the run ends. |
| **Herbarium** | Every card and relic you've found, pressed and filed. |
| **Lotus Tree** | Where petals buy permanent upgrades. |
| **petals** 🪷 | The currency you keep between runs. |
| **Thorn 1–5** | Difficulty levels; each adds +20% petals. |
| **Small Hours** | The set of 17 cards new in v0.3: the quiet hours after midnight. |

<!-- /player-facing -->

## 11. Content

### 11.1 v0.1 (first playable)
- 5 elements × 12 cards (spirits + rites) in the base set, plus 3 unlockable
  cards per element, 5 basic shrines, 5 allied dual shrines, 5 tokens, the
  first two-element cards and 5 elder spirits.
- 21 player relics (plus 9 boss-only passives), 16 opponents (9 normal,
  4 elite, 3 boss) with hand-built themed decks.
- All 6 upgrades, ≥ 8 unlock milestones, Thorn 1–5.

### 11.2 v0.2 additions
- **Expansion** (`src/data/sets/{bloom,tide,shade,ember,stone}.ts`): 20 cards
  per element (11 spirits, 7 rites, 2 talismans; one energy talisman each).
- **Two-element set** (`multi.ts`): the five non-allied dual shrines (so all ten
  pairs have one) and 20 two-element cards, two per pair.
- **Talismans** (`talismans.ts`): 12 talismans, three of them colorless.
- **Primal mythics** (`primal.ts`, 14 cards): five free energy talismans (one
  per element), three free energy at once (*Starpetal Offering*), draw three
  for one energy, an extra turn (*Second Moonrise*), everyone starts their
  hand over (*The Forgetting Sea*), plus one signature mythic per element.
- **Echoes set** (`echoes_*.ts`, 101 cards): 17 cards per element and 16
  two-element/colorless cards. It introduced seven keywords (now Shears,
  Everlasting, Phantom, Looming, Nettle, Riteflare, Perennial).
- **Rebalance**: see [BALANCE.md](BALANCE.md).

### 11.3 v0.3.0 additions (Drop 1)
- **Rules:** the Bud and its says, Windsown and Handsown rites (62 / 54), the
  Windsown keyword on 12 spirits, Spurs on 16 cards, Nips and Stakes,
  Thickets and the Rake, the windows Rustle, Brink and Dusk, and abilities on
  the Bud with the order sheet and re-aiming.
- **Small Hours** (`src/data/sets/budding.ts`, ids `bd_`, 17 cards, all
  unlocked): seven Nips (four Tide, one Tide/Shade, one Shade, one Stone),
  five Spur spirits and five Spur talismans.
- **Renames:** six keywords and 51 cards (ids unchanged, so saves load), and
  the meta labels Sowing, Reseed, Harvest, Herbarium, The Moonpath and
  Replant.
- **40-card decks:** a 23-seed Sowing and opponent decks of 40–41 cards.
- **Feel:** synthesized sound and music, haptics, combat choreography, calm
  motion, the update toast and offline play of every screen.
- **Rebalance** for the new rules and deck size: see [BALANCE.md](BALANCE.md).

### 11.4 v0.3.1 additions (Drop 2)
- **Art:** 110 hand-drawn subjects, rite motifs, shrine sigils and vistas,
  talisman still lifes, rarity and timing frames, drawn icons, the card back,
  the playmat and the Lotus Display typeface (9.1).
- **The Almanac** and one-time **notes** in duels, the welcome page for new
  players and "What's new in the Bud" for v0.3.0 saves (9).
- **Meta polish:** the versus row and win chips on the Moonpath, a Pressed
  leaf on the run end, the last Thorn remembered, and locked cards in the
  Herbarium shown greyed with how to unlock them.
- No rule, card or AI change: balance is as in v0.3.0
  ([BALANCE.md](BALANCE.md)), and v0.3.0 saves load, mid-duel too.

### 11.5 Card counts (v0.3.1, as in v0.3.0)
369 cards in all: 359 draftable, plus 5 basic shrines and 5 tokens. 63
draftable cards are gated behind unlocks (seed packs 9–10 per element, elder
spirits 15). v0.2 had 352 (342 draftable); Small Hours adds 17: Bloom 2,
Tide 6, Shade 3, Ember 2, Stone 3, Tide/Shade 1.

## 12. Code architecture

```
src/
  engine/   rules engine — pure TypeScript, no DOM. types.ts is the shared contract;
            bud.ts (the Bud, says, windows, Spurs, Nips and Stakes), triggers.ts
            (abilities on the Bud), rake.ts (Thickets, the Rake and the Glimpse)
  data/     card, token, relic and opponent definitions + rules-text generator
            (cards.ts: shrines, tokens, base set; sets/*.ts: expansion, talismans,
            primal mythics, Echoes, Small Hours; speed.ts: rite speed)
  ai/       opponent AI (main phase, answers and choices, combat) + round-robin sim
  run/      run state machine (Sowing, Moonpath, Harvest, attunement) + meta progression
            & saves + run-level balance sim (balance.sim.ts)
  ui/       Preact components and screens, CSS; ui/art/ procedural card art;
            ui/duel/ the duel board, copy.ts (every duel string), the AI worker client;
            ui/feel/ sound, music and haptics
  main.tsx  entry: registers the game database, mounts the app, registers the service worker
public/     manifest, service worker, icons
docs/       this document, BALANCE.md (balance notes), v0.3-PLAN.md (the v0.3 build plan)
```

Key principles:
- The engine is **deterministic** given a seed: `applyAction(state, action)`
  returns a new state, never mutates its input. That makes saves, AI
  look-ahead and tests simple. Passes for a side that holds no option happen
  inside the action (`autoAdvance`), so a cast, its answers and its unfurl
  share one event batch and one save.
- Card behaviour is **data**, not code, so one definition drives the engine,
  the AI's evaluation and the rules text shown on the card.
- The UI never changes game state directly; it dispatches engine actions or
  calls run/meta functions.
- Saves from v0.2 load in v0.3: a v1 duel is migrated losslessly to v2 (an
  empty Bud, no choices, combat without a split; `migrateDuel` in
  `run/storage.ts`), and renamed cards and keywords keep their ids.
