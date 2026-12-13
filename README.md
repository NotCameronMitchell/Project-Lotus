# Project Lotus

A mystic-garden **roguelite card duel** game for your phone. Draft a deck of
spirits and rites, then fight through a gauntlet of eight duels in which
spirits attack and block. What you earn carries over to the next run.

- Plays in a phone browser in portrait, one thumb, tap to select and tap to act.
- An installable web app (PWA) that works offline once loaded.
- Saves after every action. Close the tab mid-duel and pick up where you left off.
- All content is original: elements, cards, keywords, relics and opponents.

The full rules and design spec are in **[docs/DESIGN.md](docs/DESIGN.md)**.

## How to play

**A run.** You start with only shrines. Make **14 draft picks**, choosing one of
three cards each time. Then climb the gauntlet: three normal duels, an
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
| Main | Play up to **one shrine** per turn. Cast spirits and rites with **energy**: each shrine gives 1 energy of its element. Paying is automatic. |
| Combat | Choose attackers; attacking **exhausts** them. The defender assigns at most one blocker to each attacker. Damage is simultaneous, and unblocked damage hits the player. |
| Main 2 | Play more cards. Then end your turn: damage on spirits heals and "this turn" effects expire. |

- **Spirits** stay on the battlefield until they fall.
- **Rites** are one-shot effects. Afterwards they go to the **Fallen pile**.
- **Drawing from an empty deck** deals increasing damage to you (Wilting).

**Keywords.**

| Keyword | Effect |
|---|---|
| ⚡ Swift | Can attack the turn it arrives. |
| 🪶 Drift | Can only be blocked by Drift or Canopy spirits. |
| 🌳 Canopy | Can block Drift spirits. |
| ⚓ Rooted | Can't attack. |
| 🌿 Overgrow | Excess combat damage to its blocker goes through to the player. |
| ☠️ Venom | Any damage it deals to a spirit destroys that spirit. |
| 💗 Lifebond | You heal as much as it deals. |
| 👁️ Vigil | Attacking doesn't exhaust it. |

**Controls.**

- Tap a card in your hand to see it, then tap **Play**. If it needs a target,
  the valid ones glow: tap one.
- Tap your spirits to choose attackers.
- To block, tap your spirit, then the attacker it should block.
- Press and hold any card (or tap ⓘ) for full details.

**Between runs.** Petals 🪷 buy permanent upgrades in the **Lotus Tree**.
Milestones unlock new cards, relics and the **Thorn** difficulty levels.
The **Codex** lists every card and relic.

## Getting started

You need Node.js 22 or newer.

```bash
npm install
npm run dev        # dev server on all interfaces; open the printed URL on your phone (same Wi-Fi)
```

### Scripts

| Script | What it does |
|---|---|
| `npm run dev` | Vite dev server with hot reload (`--host`, so phones on your network can connect). |
| `npm run build` | Typecheck, then the production build into `dist/`. |
| `npm run preview` | Serves the built `dist/` locally (also `--host`). |
| `npm run typecheck` | `tsc --noEmit` (strict TypeScript). |
| `npm test` | Vitest unit tests: engine rules, content checks, AI, run/meta logic and duel UI logic. |
| `npm run sim` | Long AI-vs-AI balance simulation of every opponent against every other. Prints win rates per opponent and per card (about 1–2 minutes). `SIM_REPS=n` sets duels per pairing; `SIM_RELICS=0` turns opponent passives off. |
| `npm run smoke` | End-to-end mobile smoke test. Run `npm run build` first. Details below. |

**What the smoke test does.** It serves `dist/` with `vite preview` on a free
port and opens it in headless Chromium as a 390×844 touch phone. Then it plays
through real taps:

- the draft, two duels with a simple tap-bot, a reward, and a reload in the middle of a duel.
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
  data/     cards, tokens, relics, opponents, and the rules-text generator
  ai/       opponent AI (main phase, attacks, blocks) + balance sim (*.sim.ts)
  run/      run state machine (draft, gauntlet, rewards, attunement),
            meta progression, saves
  ui/       Preact app: store.ts (state + actions), App.tsx (router),
            screens/, duel/ (duel board), components/, CSS
  main.tsx  entry: registers the game data, mounts the app, registers the
            service worker, exposes the window.__lotus debug hook
public/     web manifest, service worker, icons
scripts/    smoke.mjs (Playwright smoke test), make-icons.mjs (icon generator)
docs/       DESIGN.md: game design and rules spec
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
