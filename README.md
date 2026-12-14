# Crystal Rush

An auto-roulette game with crystal multiplier strikes, built on a live-casino frontend stack: **React + TypeScript, PixiJS v8, Spine, Redux Toolkit, Storybook, WebSockets and Vite**. The wheel, table and floor are modelled and rendered in Blender, then composited and animated in 2D.

![The table on desktop](docs/classic-table.webp)

Before every spin, 1–10 numbers are struck by lightning and charged with a 50×–500× multiplier. A straight-up bet on a struck number pays that multiple; an unstruck straight-up pays 29:1, and outside bets pay as usual.

**Play it:** https://pixijs-crystal-rush.vercel.app (add `?bet=6` for a shorter betting window)

> Portfolio demo. Credits only, no real-money play. Not certified, not connected to any operator.

## Run it

Node 22.

```bash
npm install
npm run dev                 # game with the round server running in a Web Worker
npm run server              # real WebSocket round server on ws://localhost:8787
# then open http://localhost:5173/?server=ws://localhost:8787
npm run storybook           # component library on http://localhost:6006
```

| Script | What it does |
| --- | --- |
| `npm run typecheck` | TypeScript, strict |
| `npm run lint` | ESLint (typescript-eslint strict, type-aware) and a Prettier check |
| `npm run format` | Prettier, write |
| `npm test` | Vitest: 117 tests |
| `npm run build` | Type-check and production build (a static site) |
| `npm run build-storybook` | Static Storybook |

URL options: `?bet=6` shortens the betting window to 6 s; `?server=ws://…` connects to a WebSocket server; `?theme=crystal` swaps the skin; `?noauto` turns the quality governor off; `?debug` opens the debug panel (see below) and exposes `window.__crystal` (scene, store, controller); `?spector` adds Spector.js.

## Debug tools

Add `?debug` to any URL, local or live (https://www.deme.codes/games/casino/crystal-rush/play?debug), or press the debug key, <kbd>`</kbd> (left of 1), on any page: it reloads with `?debug`. Once the tools are on, the same key hides and shows every debug panel; they keep measuring while hidden. `?debug=hidden` loads them out of sight, ready for the key. A panel opens on the right:

| | |
| --- | --- |
| **Stats** | Frame rate (and the worst frame), frame time with a graph, CPU time inside `renderer.render`, and per frame: draw calls, triangles, shader and texture binds, render-target switches, texture and buffer uploads. Then GPU textures and their estimated memory, scene size (objects, how many are drawn, by kind), interactive objects, renderer, resolution, GPU and JS heap. Loading: time from navigation to playable and to DOM ready, JS and other bytes downloaded (compressed; textures load in PixiJS's worker, so they are under GPU textures), and long main-thread tasks over 50 ms. |
| **Time** | Pause, step one frame, slow motion. Moves the Pixi ticker, the shared ticker and GSAP together. |
| **Draw** | Boxes over everything that draws, coloured by kind (sprite, text, graphics, mesh, particles, Spine), and every hit area in red, perspective included. Renderer resolution, to see what fill rate costs. |
| **Inspect** | The scene graph and the texture list (biggest first) in the console; the frame saved as a PNG; the game's own state. |
| **Spector.js** | `?spector` starts [Spector.js](https://spector.babylonjs.com) before PixiJS creates its WebGL context; "Capture one frame" lists every GL call with its state, shader source, textures and the framebuffer after each draw. |
| **PixiJS DevTools** | The page registers with the [PixiJS DevTools](https://chromewebstore.google.com/detail/pixijs-devtools/aamddddknhcagpehecnhphigffljadon) extension: scene tree, live properties, textures and render instructions in a Chrome DevTools tab. |
| **Game** | Quality (HD/Lite) and a log of the game state. |

Draw calls are counted by wrapping the WebGL context's draw methods (PixiJS v8 has no counter), so they include everything: the batcher, filters, masks, render textures and Spine. None of it is in the bundle a player downloads: `src/debug` loads with a dynamic import only when the URL asks for it.

## Documentation

| | |
| --- | --- |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Layers, who owns which state, one round step by step, the scene |
| [docs/protocol.md](docs/protocol.md) | Every message between client and server, with examples |
| [docs/math.md](docs/math.md) | Payouts, strike tables, return to player and how it is tested |
| [docs/compliance.md](docs/compliance.md) | Which casino rules the game was designed for, where the code is, what is missing |
| [docs/performance.md](docs/performance.md) | Budgets, measurements, how to measure |
| [docs/adr](docs/adr) | Eight short decision records: what was chosen, what else was considered |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Conventions and how to add a bet, a message or a component |
| [CHANGELOG.md](CHANGELOG.md) | What changed, by version |

## Architecture

```
src/engine/     the game, as pure TypeScript: no DOM, no Pixi
  rules.ts        wheel, bets, payouts, strike tables, limits, round clock
  round.ts        one round as pure functions: validate, draw, settle
  math.ts         return to player, derived from the tables
  server.ts       the round server: clock, wallets, RNG, payouts
  protocol.ts     the JSON messages and their parsers
  rng.ts          one interface, two generators: crypto for play, seeded for tests
  money.ts        whole cents, and how they are shown
  worker.ts       the server in a Web Worker, for the static demo
server/         the same server class behind a WebSocket (Node, `ws`)
src/net/        transport: WebSocket with reconnect, or the worker; the game cannot tell which
src/state/      Redux Toolkit slice: settled facts, nothing per-frame
src/game/       controller (orders each round), audio, win tiers
src/scene/      PixiJS: wheel, table, strikes, particles, win banner, layout, theme
src/ui/         React chrome, presentational only, so every piece renders in Storybook
blender/        the wheel, table, floor and chip models and render scripts
```

- **Server-authoritative.** `src/engine/server.ts` owns the clock, wallets, RNG (crypto, rejection-sampled), strikes and payouts. The client only sends bet snapshots (`PLACE_BETS`) and renders what it is told: `ROUND_OPEN → BETS_CLOSED → STRIKES → SPIN → SETTLE`. The same class runs behind a real WebSocket server and inside a Web Worker, so the static Vercel build behaves exactly like the live one.
- **One message queue.** `GameController` queues presentation steps so a spin never starts before the strike sequence ends, and converts server time to client time on arrival. Rounds the player did not see (a hidden tab, or a queue that fell behind) are applied at once, without animation, so a returning tab joins the current round instead of replaying the ones it missed; a late spin is shortened so the ball still lands at the server's time.
- **Redux for state, Pixi for frames.** Bets, phase, balance and history live in Redux; per-frame animation never goes through it. The controller pushes bet changes to the scene, which diffs them into chip stacks.
- **Wall-clock animation.** The ball's flight is driven by `performance.now()`, so it lands on the server's number at the server's time even when frames drop.
- **Money is whole cents** from the engine to the store; it becomes a decimal only when printed.

## What to look at

| Area | Where | Notes |
| --- | --- | --- |
| Wheel | `src/scene/Wheel.ts`, `blender/` | Three Blender renders (base, rotor, turret) composited in 2D: the top-down rotor is squashed by the camera tilt and spun, the ball is simulated in polar coordinates and depth-sorted against the turret. If the renders are slow to arrive, a vector wheel starts the game and is swapped out. |
| Table | `src/scene/Table.ts`, `layout.ts`, `art.ts` | The cloth is one rendered sprite per orientation (perspective on desktop, top-down on phones). Blender exports every bet spot's corners as seen by the render camera (`layout.json`), so each spot is a quad with a polygon hit area that sits on the print to the pixel. The same table can be drawn with Graphics instead: that is the fallback on very short screens and the whole crystal theme. |
| Art pipeline | `blender/classic_build.py`, `classic_render.py`, `scripts/process-classic-renders.py` | One script builds the scene, one renders the passes and the spot layout, one crops, compresses and writes the metadata the game reads. Re-skinning the game is a re-render, not a rewrite. |
| Strikes | `src/scene/Effects.ts` | The crystal on the wheel gathers light, then throws midpoint-displacement lightning at each number. Every bolt is two additive `MeshRope`s cut from one small gradient strip (a wide tinted glow and a thin white core), so the edges are soft and the ends taper; a faint leader flickers first. Shards and sparks come from a pooled `ParticleContainer` (one atlas, one draw call), and in HD a second one drifts dust through the lamp light. |
| Plates | `Table.addPlate` | Hexagon crystals with `FillGradient`, `BitmapText` multipliers, `GlowFilter` in HD mode; struck bets tuck into the cell corner. |
| Win | `src/scene/WinBanner.ts` | Spine coin (official `spine-pixi-v8` runtime) and a count-up that escalates: a big win starts as "Big win" and is renamed "Mega" and "Epic" as the counter passes each threshold, each step with its own coin shower, shake and fanfare while the room dims. Winning number with colour and parity, tap to skip. |
| Chips | `blender/chips.py`, `art.ts` | The five chips are one rendered strip (32 KB). The same image is cut into Pixi textures for the stacks and used as a CSS sprite for the tray, so the chip you pick is the chip that lands. If it fails to load, the vector chips stay. |
| Audio | `src/game/audio.ts` | Chip sounds from one audio sprite, everything else synthesised with Web Audio, both through a generated-impulse reverb. A quiet pad opens up while the crystal strikes. |
| Themes | `THEME` in `src/scene/theme.ts` | Classic (mahogany, green felt, copper) is the default. `?theme=crystal` reskins every material from one token object and draws the table in code, with its own wheel renders. |
| Stories | `src/stories/` | Every chrome component, plus a live PixiJS wheel story you can spin from Controls. |

![Wheel styleframe rendered in Blender](docs/classic-wheel-styleframe.webp)

## Tests

`npm test` runs 117 tests in under ten seconds, all in Node:

- **Rules:** every bet covers the numbers it should, the wheel is a valid European wheel, the tables are well formed.
- **Round:** bet validation at and over every limit, settling for struck and unstruck wins, zero, mixed tables; draws are distinct, sorted, reproducible and uniform (chi-square).
- **Return to player:** exact from the tables, and by a 250,000-round seeded simulation through the real settle code.
- **Server:** a whole round on a fake clock, in order; stake taken at close; late, stale and oversized bets refused; two players, one result; late joiners; reproducible from a seed.
- **Protocol:** malformed and unknown messages are dropped at both ends.
- **Store:** chip placement against every limit, undo, clear, double, repeat, the phases of a round.
- **Layout:** all 49 bet spots on screen on nine screen sizes.
- **Frame-rate governor:** warm-up, short dips, the three-second rule.

## Performance

Production build, headless Chrome at 1440 × 900: **297 KB** of JS and CSS (gzip) and **428 KB** of images and fonts before the first frame; Spine and the sounds load after it. Frame rate on real phones has not been measured yet. Budgets, method and the full list of what keeps it fast are in [docs/performance.md](docs/performance.md).

## Game feel and player safety

- Betting closes 350 ms early on the client and flushes the last bet snapshot, so late clicks never silently fail.
- Returns at or below the stake are never celebrated (no "losses disguised as wins").
- Keyboard: 1–5 pick a chip, Z or Backspace undoes. Buttons are real DOM buttons with visible focus.
- `prefers-reduced-motion` turns off shake, zoom and the ball flight.
- **HD / Lite** toggle: resolution cap, glow filters and particle budget. Low-core devices start in Lite. The ticker pauses in hidden tabs.

## Rules and maths

European single-zero wheel. A struck straight-up pays its multiplier (50 to 500) to 1, an unstruck one 29 to 1, dozens and columns 2 to 1, even-money bets 1 to 1.

| Bet | Return to player |
| --- | --- |
| Any outside bet | 97.30% |
| Straight-up | 97.08% |

Both figures are derived from the tables in `src/engine/rules.ts` and guarded by tests. The derivation is in [docs/math.md](docs/math.md). The model is illustrative, not certified.

## Assets and licences

- **Wheel, table, floor:** modelled and rendered for this project in Blender (Cycles), all geometry and materials procedural, no third-party models or textures. `blender/classic_build.py` + `classic_render.py` make the default look, `wheel_build.py` + `wheel_render.py` the crystal wheel. The print on the cloth and wheel is set in Arial and Trebuchet MS from the machine that rendered it.
- **Chips:** modelled and rendered for this project by `blender/chips.py`, labels set in Unbounded (OFL, a copy is in `blender/fonts/`). The crystal theme draws its chips in code.
- **Particles, plates, lightning:** generated at runtime from vector code. Fonts: Unbounded and Hanken Grotesk (OFL, via Fontsource).
- **Chip sounds:** Kenney "Casino Audio" (CC0), packed into one sprite by `scripts/build-audio-sprite.py`. All other sound is synthesised in code.
- **Spine:** the coin skeleton and animation are Esoteric Software's official runtime example (`spine-runtimes/examples/coin`), re-skinned with original crystal art. Spine runtimes and examples are covered by the Spine Runtimes License; shipping a product with them needs a Spine Editor licence.

## Next steps

- Spine character rigged from original art (win dealer, idle loop).
- One workspace with Go!Boost Reels and the shared modules as packages (see [ADR 7](docs/adr/0007-two-repos-shared-modules.md)).
- Frame rate and memory measured on real phones.
- A player session, so a reconnect returns the round in progress.
- Playwright visual tests per game state (Storybook stories as fixtures).
- Racetrack and neighbour bets, splits and corners, bet history panel.
- KTX2/Basis textures for the renders on low-memory phones.
- A rendered ball with a baked reflection, and a specular sweep on the rotor as it turns.
- Produced music stems and sound effects in place of the synthesised ones.
