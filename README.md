# Project Lotus

A mystic-garden **roguelite card duel** game for your phone. Sow a deck of
spirits, rites and talismans, then walk the Moonpath: eight duels in which
spirits attack and block, and every play can be answered before it happens.
What you earn carries over to the next run.

- Plays in a phone browser in portrait with one thumb: **drag a card** from your
  hand onto the board to play it, or tap it and press Play. Built for iPhone
  (iOS 18+) first, with haptics on your own taps; Android phones vibrate.
- **The Bud** (v0.3): a played card or Spur closes into a lotus bud and waits.
  The other player may slip in an answer on top; when both let it be, the
  newest unfurls first. Abilities bud too, and the game pauses only when you
  hold a play that fits the moment.
- **369 cards** (359 you can sow) across five elements, with 18 keywords,
  Windsown and Handsown rites, Spurs, Nips, talismans and 20 mythic cards,
  including the 17 cards of the new **Small Hours** set.
- **40-card decks:** a 23-seed Sowing, against hand-built opponent decks of
  40–41 cards.
- Every card has its own **illustration, drawn in code** (no image files), and
  every sound is synthesized (no audio files). v0.3.1 adds 110 hand-drawn
  subjects (the mythics, Spur cards, people, modern objects and 24 rites),
  rite motifs, shrine sigils, frames by rarity and timing, drawn icons, a card
  back, a duel playmat and the Lotus Display title face (from Fraunces, SIL
  Open Font License).
- **The Almanac**, the rulebook inside the game: every rule of duels and runs,
  with real cards beside the keywords. Short one-time **notes** explain each
  new thing the first time it happens in a duel, and `Read more` opens the
  Almanac at that rule. New players get a three-page welcome.
- An installable web app (PWA) that works offline once loaded, with a toast
  when a new version is ready.
- Saves after every action. Close the tab mid-duel and pick up where you left
  off; v0.2 and v0.3.0 saves load in v0.3.1, mid-duel too.
- All content is original: elements, cards, keywords, rules terms, relics and
  opponents.

In the game, the rules are in the **Almanac** (Home, Settings, or the
Herbarium's third tab). The full design and rules reference is
**[docs/DESIGN.md](docs/DESIGN.md)**; the balance passes are written up in
**[docs/BALANCE.md](docs/BALANCE.md)**; the v0.3 build plan is
[docs/v0.3-PLAN.md](docs/v0.3-PLAN.md).

## How to play

**A run.** You start with only shrines. **Sow** your deck: 23 seeds, each one
card of three (mythics are rare, and a deck holds at most one copy of each).
Shrines are added for you, so the deck ends at 40 cards. Then walk **the
Moonpath**: three normal duels, an **elite**, two more normal duels, another
elite, and finally the **boss**.

- **Harvest.** After each win, take one of three cards or skip it for petals.
  Elites also offer a relic, and you may **prune** (remove) a card after
  duels 2, 4 and 6.
- **Losing.** Losing a duel spends a **Rebirth**, and you face the same opponent
  again with a fresh shuffle. With no Rebirths left, the run ends.

**A duel.** Both players start with a 7-card hand, and you may **Replant**
(shuffle it back and draw anew). Bring the opponent's life to 0 to win.

| Step | What happens |
|---|---|
| Dawn | Ready your shrines and spirits, then draw a card. The player who goes first skips the turn-1 draw. |
| Main | Play up to **one shrine** per turn. Cast spirits, rites and talismans with **energy**: each shrine gives 1 energy of its element. Paying is automatic. Each card buds, and the other player may answer before it unfurls. |
| Rustle | Before attackers: the defender's last chance to stop a would-be attacker. |
| Combat | Choose attackers; attacking **exhausts** them. The defender blocks; several spirits may block one attacker together (a **Thicket**), and the attacker splits its damage among them (the **Rake**, set for you). |
| Brink | After blocks: the last chance for tricks before blows land. The **Glimpse** shows who will fall. |
| Main 2 | Play more cards. |
| Dusk | The last chance to act this turn. Then damage on spirits heals, "this turn" effects end and floating energy is lost. |

- **Spirits** stay on the field until they fall.
- **Rites** are one-shot effects. Afterwards they go to the **Fallen pile**.
  **Windsown** rites (🌬️) can be cast whenever you have a say, even on the
  enemy's turn or on top of the Bud; **Handsown** rites only in your own main
  phase, with nothing budding. Some spirits are Windsown too.
- **Talismans** are permanent objects: they never leave play and can't attack,
  block or be damaged. Some exhaust for energy like a shrine (without using
  your shrine drop); others have a lasting bonus, an ability or a Spur.
- **Spurs:** "Spur 1🔥: …" means exhaust the card and pay 1🔥 to use the effect,
  whenever you have a say. **Nips** cancel a budding card; a **Stake** Nip lets
  the caster pay to keep it (you're asked).
- **Abilities** (On arrival, At dawn, Whenever…) bud like cards. When two of
  yours could happen in either order, a small sheet asks "Which unfurls
  first?", already filled in, so one tap on `Let them bud` accepts it.
- Some cards add **floating energy** for the turn, give you an **extra turn**,
  make both players shuffle their hand and Fallen pile back and draw anew,
  **offer up** your weakest spirit as a cost (no spirit to offer, no cast), or
  **search** your deck for a card.
- **Drawing from an empty deck** deals increasing damage to you (Wilting).

**Keywords.**

| Keyword | Effect |
|---|---|
| ⚡ Swift | Can attack and Spur the turn it arrives. |
| 🪶 Drift | Can only be blocked by spirits with Drift or Canopy. |
| 🌳 Canopy | Can block spirits with Drift. |
| ⚓ Rooted | Can't attack. |
| 🌿 Overgrow | Excess combat damage to its blockers hits the defending player. |
| ☠️ Blightsting | Any damage it deals to a spirit destroys that spirit. |
| 💗 Heartsap | Damage it deals also heals its controller by that much. |
| 👁️ Unbowed | Attacking doesn't exhaust it. |
| 🗡️ Whipcrack | Deals combat damage before spirits without Whipcrack. |
| 🛡️ Veiled | Can't be the target of your opponent's rites, Spurs or abilities. |
| ⚔️ Shears | Deals combat damage twice: first alongside Whipcrack spirits, then again at the normal time. |
| ♾️ Everlasting | Can't be destroyed by damage, Blightsting or destroy effects. |
| 👻 Phantom | Can't be blocked. |
| 😱 Looming | Can't be blocked by spirits with less power. |
| 🌵 Nettle | Whenever a spirit deals combat damage to this, this deals 1 damage to that spirit. |
| 🕯️ Riteflare | After each rite you cast unfurls, this gets +1/+1 this turn. |
| 🔁 Perennial | When this falls, return it to its owner's hand. |
| 🌬️ Windsown | You may cast this spirit whenever you could cast a Windsown rite. |

**Controls.**

- **Drag to play:** slide a card up out of your hand and let go over the board.
  If it needs a target, the valid ones glow: drop it on one (or let go anywhere
  else to pick the target with a tap). A card you can't play snaps back and
  says why. Let go over the hand to cancel. Sideways swipes still scroll the
  hand.
- **Or tap:** tap a card in your hand to see it, then tap **Play**. If it needs
  a target, the valid ones glow: tap one.
- **The main button** (bottom right) always means "go on" and names what
  happens next: `Unfurl`, `To arms`, `To blows`, `To dawn`, `End turn`,
  `Attack ×N`, `Confirm blocks`.
- **Attack:** tap your ready spirits to plan attackers, then `Attack ×N`
  (long-press `Attack` to select them all).
- **Block:** tap your spirit, then the attacker it should block; tap another
  spirit and the same attacker to make a Thicket. At your Brink, the `Rake`
  chip lets you change how your attacker splits its damage.
- **Spurs:** tap the ✴️ gem on a spirit or talisman.
- **The Bud:** tap the Bud chip in the phase bar to see everything budding,
  newest first.
- **On the enemy's turn:** tap `Slip in` to be woken at your next chance, or
  the 🌙 **Till dawn** pill for no pauses until your Dawn. Hold the enemy-turn
  button to speed it up. At your Dawn, "While you slept" sums up their turn.
- Press and hold any card (or tap ⓘ) for full details.
- **Notes:** a short note shows the first time something new happens.
  `Got it` closes it; `Read more` opens the Almanac at that rule.
- **Settings:** sound and volume, music, haptics, calm motion, fast
  animations, **Wake me** (Light sleep: pause only for plays that fit the
  moment; Wide awake: pause at every chance), Auto-end and **Tips** (the
  notes on or off). The duel menu reaches them without leaving the duel.
  Settings also opens the Almanac.

**Between runs.** Petals 🪷 buy permanent upgrades in the **Lotus Tree**.
Milestones unlock new cards, relics and the **Thorn** difficulty levels.
The **Herbarium** lists every card and relic you've found (filter by type,
Windsown or Handsown, rarity, keyword, Spur and set), with the Almanac as its
third tab.

## Getting started

You need Node.js 22 or newer.

```bash
npm install
npm run dev        # dev server on all interfaces; open the printed URL on your phone (same Wi-Fi)
```

Add `?gallery` to the URL to browse every card face and illustration
(`?gallery=sm`, `=lg`, `=art`, `=portrait`; filter with `&el=bloom`,
`&type=talisman`, `&rarity=mythic` or `&q=text`). Add `?sfx` for the sound
board: every sound cue, the music and a row of haptic patterns to try on your
phone.

### Scripts

| Script | What it does |
|---|---|
| `npm run dev` | Vite dev server with hot reload (`--host`, so phones on your network can connect). |
| `npm run build` | Typecheck, then the production build into `dist/`. |
| `npm run preview` | Serves the built `dist/` locally (also `--host`). |
| `npm run typecheck` | `tsc --noEmit` (strict TypeScript). |
| `npm test` | Vitest unit tests: engine rules (the Bud, windows, abilities, Thickets), content and originality checks (every set), card art, AI, run/meta logic, saves and duel UI logic. |
| `npm run sim` | Long AI-vs-AI balance simulations (about 5–6 minutes on 4 cores): every opponent against every other (`SIM_REPS=n` duels per pairing, `SIM_RELICS=0` turns opponent passives off), then a run-level sim that sows and plays whole runs for 15 deck plans, with an AI-proxy pass that counts how often a human would be woken (`BAL_QUICK=1` for a quick pass, `BAL_SEEDS=n` for more seeds). The full run checks the release targets and fails on a miss. See [docs/BALANCE.md](docs/BALANCE.md). |
| `npm run smoke` | End-to-end mobile smoke test. Run `npm run build` first. Details below. |
| `node scripts/offline.mjs` | Builds the app twice and checks offline play and the update toast. |
| `node scripts/gallery-audit.mjs` | Checks that no card face overflows at three sizes and three screen widths. |
| `node scripts/art-bench.mjs` | Times card art at two sizes and checks that drawn faces come back from the browser's cache after a reload, that a held-back art chunk shows the stand-in emoji first, and that no drawn subject sinks into a dark scene. Run `npm run build` first. |

**What the smoke test does.** It serves `dist/` with `vite preview` on a free
port and opens it in headless Chromium as a 390×844 touch phone. Then it plays
through real taps:

- Settings, the `?sfx` sound board, the Sowing, duels with a simple tap-bot
  (later an AI-guided one), a Harvest, and a reload in the middle of a duel.
  The bots play cards by real drag gestures (touch and mouse) about half the
  time and with tap + Play otherwise, and answer every say and choice with the
  real buttons; every duel must play at least one card by drag;
- then it fast-forwards the rest of the run with the AI playing both seats;
- it visits the run-end screen, the Lotus Tree and the Herbarium;
- then it builds a smoke-mode bundle (`dist-smoke/`, with dev-only fixture
  hooks that the production build never contains) and plays the duel scenes
  at 390×844 and 360×640: the Bud, Slip in, Spurs, Thickets and the Rake, the
  Glimpse, the order sheet, the stake prompt, a re-aim, ability rows and the
  decision beats;
- it checks the welcome page, "What's new in the Bud", the Almanac (online
  and offline) and plays a tour of every one-time note;
- last, a 10-turn duel at 4× CPU throttle must show no long task over 100 ms.

Every screen is checked for overflow, 44 px tap targets and the 12 px text
floor. It fails on any console or page error. Screenshots go to
`screenshots/smoke/`.

The smoke test needs Playwright with Chromium, which is not a project
dependency: `npm i -D playwright && npx playwright install chromium`, or use a
global install. Optional environment variables:

- `SMOKE_HEADFUL=1` shows the browser.
- `SMOKE_SLOW=1` keeps normal animation speed.
- `SMOKE_VIEWPORT=360x640` tests another phone size (the default is 390x844).
- `SMOKE_ONLY=run` or `SMOKE_ONLY=scenes` runs one part only;
  `SMOKE_SCENES=thicket,rake` runs only those scenes.

CI (`.github/workflows/ci.yml`) runs `npm ci`, the typecheck, the tests and the
build on every push and pull request.

## Install on your phone

1. Open the deployed site, or `npm run dev` / `npm run preview` on your network, in the phone's browser.
2. **iPhone (Safari):** tap Share, then **Add to Home Screen**.
   **Android (Chrome):** open the ⋮ menu, then **Add to Home screen** / **Install app**.
3. Launch **Lotus** from the home screen. It opens full-screen in portrait and,
   after the first load, works offline. A service worker caches the app; it is
   only active in production builds served over HTTPS (or `localhost`), such as
   GitHub Pages. A plain-HTTP LAN address still plays, but not offline.

## Deploy to GitHub Pages

The build is fully static, and Vite uses `base: './'`, so `dist/` works from
any sub-path (for example `https://<user>.github.io/project-lotus/`).

**By hand:**

```bash
npm run build
npx gh-pages -d dist   # or push the contents of dist/ to a gh-pages branch
```

Then set **Settings → Pages → Source** to that branch.

**With Actions (set up):** `.github/workflows/deploy.yml` tests, builds and
publishes the game on every push to `main` (or run it by hand from the Actions
tab). One-time setup: **Settings → Pages → Build and deployment → Source:
GitHub Actions**. The game is then at
`https://notcameronmitchell.github.io/Project-Lotus/`.

When you release an update, bump `VERSION` in `public/sw.js`. Installed copies
then drop their old offline cache. Navigations are network-first, so online
players get the new version straight away.

## Project structure

```
src/
  engine/   rules engine: pure TypeScript, deterministic, no DOM.
            types.ts is the shared contract; bud.ts holds the Bud and its
            says, triggers.ts abilities on the Bud, rake.ts Thickets and
            the Rake
  data/     cards, tokens, relics, opponents, and the rules-text generator.
            cards.ts holds shrines, tokens and the base set; sets/ holds the
            expansion, talismans, primal mythics, the Echoes set and
            Small Hours (budding.ts)
  ai/       opponent AI (main phase, answers and choices, combat) +
            opponent sim (*.sim.ts)
  run/      run state machine (Sowing, Moonpath, Harvest, attunement),
            meta progression, saves and their migration, run-level balance sim
  ui/       Preact app: store.ts (state + actions), App.tsx (router),
            screens/, duel/ (duel board, drag-to-play, copy.ts with every
            duel string, the AI worker), feel/ (sound, music, haptics),
            art/ (card art: scenes, drawn subjects, motifs, sigils, the
            raster cache and the ?gallery page), almanac/ (the Almanac,
            notes, welcome), components/ (with the icon set), fonts/, CSS
  main.tsx  entry: registers the game data, mounts the app, registers the
            service worker, exposes the window.__lotus debug hook
public/     web manifest, service worker, icons
scripts/    smoke.mjs + smoke/ (Playwright smoke test), offline.mjs,
            gallery-audit.mjs, art-bench.mjs, make-icons.mjs (icon generator)
docs/       DESIGN.md: game design and rules; BALANCE.md: balance notes;
            v0.3-PLAN.md: the v0.3 build plan
```

The engine is deterministic for a given seed. `applyAction(state, action)`
returns a new state and never mutates its input, which keeps saves, AI
look-ahead and tests simple. Card behaviour is data, so one definition drives
the engine, the AI and the rules text on the card.

## Contributing

Issues and pull requests are welcome. Please keep `npm run typecheck`,
`npm test` and `npm run build` green, and keep all content original.

## License

This project is licensed under the MIT License. See [LICENSE](LICENSE) for details.
