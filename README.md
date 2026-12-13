# Project Lotus

A mystic-garden **roguelite card duel** game for your phone. Draft a deck of
spirits, rites and talismans, then fight through a gauntlet of eight duels in
which spirits attack and block. What you earn carries over to the next run.

- Plays in a phone browser in portrait with one thumb: **drag a card** from your
  hand onto the board to play it, or tap it and press Play.
- **352 cards** (342 you can draft) across five elements, with 17 keywords,
  talismans, and 20 mythic cards, including the "primal" set of game-warping
  power cards.
- Every card has its own **procedurally drawn illustration**, generated in code
  (no image files).
- An installable web app (PWA) that works offline once loaded.
- Saves after every action. Close the tab mid-duel and pick up where you left off.
- All content is original: elements, cards, keywords, relics and opponents.

The full rules and design spec are in **[docs/DESIGN.md](docs/DESIGN.md)**; the
v0.2 balance pass is written up in **[docs/BALANCE.md](docs/BALANCE.md)**.

## How to play

**A run.** You start with only shrines. Make **14 draft picks**, choosing one of
three cards each time (mythics are rare, and a deck holds at most one copy of
each). Then climb the gauntlet: three normal duels, an
**elite**, two more normal duels, another elite, and finally the **boss**.

- **Rewards.** After each win, take one of three cards or skip it for petals.
  Elites also offer a relic, and you may **prune** (remove) a card after
  duels 2, 4 and 6.
- **Losing.** Losing a duel spends a **Rebirth**, and you face the same opponent
  again with a fresh shuffle. With no Rebirths left, the run ends.

**A duel.** Both players start with a 7-card hand, and the player may mulligan.
Bring the opponent's life to 0 to win.

| Step | What happens |
|---|---|
| Dawn | Ready your shrines and spirits, then draw a card. The player who goes first skips the turn-1 draw. |
| Main | Play up to **one shrine** per turn. Cast spirits, rites and talismans with **energy**: each shrine gives 1 energy of its element. Paying is automatic. |
| Combat | Choose attackers; attacking **exhausts** them. The defender assigns at most one blocker to each attacker. Damage is simultaneous (Quickstrike and Twofold spirits strike first), and unblocked damage hits the player. |
| Main 2 | Play more cards. Then end your turn: damage on spirits heals, "this turn" effects expire and unspent floating energy is lost. |

- **Spirits** stay on the battlefield until they fall.
- **Rites** are one-shot effects. Afterwards they go to the **Fallen pile**.
- **Talismans** are permanent objects: they never leave play and can't attack,
  block or be damaged. Some exhaust for energy like a shrine (without using
  your shrine drop); others have an ongoing bonus or trigger.
- Some cards add **floating energy** for the turn, give you an **extra turn**,
  make both players shuffle their hand and Fallen pile back and draw anew,
  **offer up** your weakest spirit as a cost (no spirit to offer, no cast), or
  **search** your deck for a card.
- **Drawing from an empty deck** deals increasing damage to you (Wilting).

**Keywords.**

| Keyword | Effect |
|---|---|
| ⚡ Swift | Can attack the turn it arrives. |
| 🪶 Drift | Can only be blocked by Drift or Canopy spirits. |
| 🌳 Canopy | Can block Drift spirits. |
| ⚓ Rooted | Can't attack. |
| 🌿 Overgrow | Excess combat damage to its blocker goes through to the player. |
| ☠️ Blightsting | Any damage it deals to a spirit destroys that spirit. |
| 💗 Lifebond | You heal as much as it deals. |
| 👁️ Vigil | Attacking doesn't exhaust it. |
| 🗡️ Quickstrike | Deals combat damage before spirits without Quickstrike. |
| 🛡️ Veiled | Can't be the target of your opponent's rites or abilities. |
| ⚔️ Twofold | Deals combat damage twice: first with Quickstrike spirits, then again at the normal time. |
| ♾️ Everlasting | Can't be destroyed by damage, Blightsting or destroy effects. |
| 👻 Phantom | Can't be blocked. |
| 😱 Daunting | Can't be blocked by spirits with less power. |
| 🌵 Thorns | Whenever a spirit deals combat damage to this, this deals 1 damage to that spirit. |
| 🕯️ Riteflare | After each rite you cast resolves, this gets +1/+1 this turn. |
| 🔁 Perennial | When this falls, return it to its owner's hand. |

**Controls.**

- **Drag to play:** slide a card up out of your hand and let go over the board.
  If it needs a target, the valid ones glow: drop it on one (or let go anywhere
  else to pick the target with a tap). A card you can't afford snaps back and
  says what's missing. Let go over the hand to cancel. Sideways swipes still
  scroll the hand.
- **Or tap:** tap a card in your hand to see it, then tap **Play**. If it needs
  a target, the valid ones glow: tap one.
- Tap your spirits to choose attackers.
- To block, tap your spirit, then the attacker it should block.
- Press and hold any card (or tap ⓘ) for full details.

**Between runs.** Petals 🪷 buy permanent upgrades in the **Lotus Tree**.
Milestones unlock new cards, relics and the **Thorn** difficulty levels.
The **Codex** lists every card (filter by element, type and rarity) and relic.

## Getting started

You need Node.js 22 or newer.

```bash
npm install
npm run dev        # dev server on all interfaces; open the printed URL on your phone (same Wi-Fi)
```

Add `?gallery` to the URL to browse every card face and illustration
(`?gallery=sm`, `=lg`, `=art`, `=portrait`; filter with `&el=bloom`,
`&type=talisman`, `&rarity=mythic` or `&q=text`).

### Scripts

| Script | What it does |
|---|---|
| `npm run dev` | Vite dev server with hot reload (`--host`, so phones on your network can connect). |
| `npm run build` | Typecheck, then the production build into `dist/`. |
| `npm run preview` | Serves the built `dist/` locally (also `--host`). |
| `npm run typecheck` | `tsc --noEmit` (strict TypeScript). |
| `npm test` | Vitest unit tests: engine rules, content checks (every set), card art, AI, run/meta logic and duel UI logic. |
| `npm run sim` | Long AI-vs-AI balance simulations (about 3–4 minutes on 4 cores): every opponent against every other (`SIM_REPS=n` duels per pairing, `SIM_RELICS=0` turns opponent passives off), then a run-level sim that drafts and plays whole runs for 15 deck plans (`BAL_QUICK=1` for a quick pass, `BAL_SEEDS=n` for more seeds). See [docs/BALANCE.md](docs/BALANCE.md). |
| `npm run smoke` | End-to-end mobile smoke test. Run `npm run build` first. Details below. |

**What the smoke test does.** It serves `dist/` with `vite preview` on a free
port and opens it in headless Chromium as a 390×844 touch phone. Then it plays
through real taps:

- the draft, two duels with a simple tap-bot, a reward, and a reload in the middle of a duel.
  The bot plays cards by real drag gestures (touch and mouse) about half the time and
  with tap + Play otherwise; every duel must play at least one card by drag.
  If the simple bot loses, later duels use an AI-guided bot: the game AI picks each move
  and the bot performs it with taps;
- then it fast-forwards the rest of the run with the AI playing both seats;
- finally it visits the run-end screen, the Lotus Tree and the Codex.

It fails on any console or page error. Screenshots go to `screenshots/smoke/`.

The smoke test needs Playwright with Chromium, which is not a project
dependency: `npm i -D playwright && npx playwright install chromium`, or use a
global install. Optional environment variables:

- `SMOKE_HEADFUL=1` shows the browser.
- `SMOKE_SLOW=1` keeps normal animation speed.
- `SMOKE_VIEWPORT=360x640` tests another phone size (the default is 390x844).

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
            types.ts is the shared contract.
  data/     cards, tokens, relics, opponents, and the rules-text generator.
            cards.ts holds shrines, tokens and the base set; sets/ holds the
            expansion, talismans, primal mythics and the Echoes set
  ai/       opponent AI (main phase, attacks, blocks) + opponent sim (*.sim.ts)
  run/      run state machine (draft, gauntlet, rewards, attunement),
            meta progression, saves, run-level balance sim
  ui/       Preact app: store.ts (state + actions), App.tsx (router),
            screens/, duel/ (duel board, drag-to-play), art/ (procedural
            card art and the ?gallery page), components/, CSS
  main.tsx  entry: registers the game data, mounts the app, registers the
            service worker, exposes the window.__lotus debug hook
public/     web manifest, service worker, icons
scripts/    smoke.mjs (Playwright smoke test), make-icons.mjs (icon generator)
docs/       DESIGN.md: game design and rules spec; BALANCE.md: balance notes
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
