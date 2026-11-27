# Crystal Rush

An auto-roulette game with crystal multiplier strikes, built on a live-casino frontend stack: **React + TypeScript, PixiJS v8, Spine, Redux Toolkit, Storybook, WebSockets and Vite**.

Before every spin, 1–10 numbers are struck by lightning and charged with a 50×–500× multiplier. A straight-up bet on a struck number pays that multiple; an unstruck straight-up pays 29:1, and outside bets pay as usual.

**Play it:** https://pixijs-crystal-rush.vercel.app (add `?bet=6` for a shorter betting window)

> Portfolio demo. Credits only, no real-money play. Not certified, not connected to any operator.

## Run it

```bash
npm install
npm run dev                 # game with the round server running in a Web Worker
npm run server              # real WebSocket round server on ws://localhost:8787
# then open http://localhost:5173/?server=ws://localhost:8787
npm run storybook           # component library on http://localhost:6006
npm run build               # type-check + production build (deploys as a static site)
```

URL options: `?bet=6` shortens the betting window to 6 s; `?server=ws://…` connects to a WebSocket server; `?theme=classic` swaps the skin; `?noauto` turns the quality governor off; `?debug` exposes `window.__crystal` (scene + store).

## Architecture

```
React (DOM chrome) ──▶ Redux Toolkit store ◀── GameController ◀──▶ Transport ◀──▶ RoundEngine
   TopBar, StatusPill,       one source of          message queue         WebSocket       server/ws-server.ts (Node, ws)
   ChipRack, BetControls,    truth for UI           + presentation        or Worker       src/server/worker.ts (static demo)
   History, Notice           and scene              sequencing
                                   │
                                   ▼
                       PixiJS v8 GameScene
                       Wheel · Table · Lightning · Particles · WinBanner (Spine)
```

- **Server-authoritative.** `src/server/engine.ts` owns the clock, wallets, RNG (crypto, rejection-sampled), strikes and payouts. The client only sends bet snapshots (`PLACE_BETS`) and renders what it is told: `ROUND_OPEN → BETS_CLOSED → STRIKES → SPIN → SETTLE`. The same engine runs behind a real WebSocket server and inside a Web Worker, so the static Vercel build behaves exactly like the live one.
- **One message queue.** `GameController` queues presentation steps so a spin never starts before the strike sequence ends, and converts server time to client time on arrival.
- **Redux for state, Pixi for frames.** Bets, phase, balance and history live in Redux; per-frame animation never goes through it. The scene subscribes to the store and diffs bets into chip stacks.
- **Wall-clock animation.** The ball's flight is driven by `performance.now()`, so it lands on the server's number at the server's time even when frames drop.

## What to look at

| Area | Where | Notes |
| --- | --- | --- |
| Wheel | `src/game/scene/Wheel.ts`, `blender/` | Three Blender renders (base, rotor, turret) composited in 2D: the top-down rotor is squashed by the camera tilt and spun, the ball is simulated in polar coordinates and depth-sorted against the turret. A vector wheel is on screen first and the renders swap in when they arrive. |
| Table | `src/game/scene/Table.ts`, `layout.ts` | Landscape is a real perspective projection, so every bet spot is a quad with a polygon hit area. The static rail, felt and print are flattened to one texture. Portrait switches to a flat vertical table. |
| Strikes | `src/game/scene/Effects.ts` | The crystal on the wheel gathers light, then throws midpoint-displacement lightning at each number. Shards and sparks come from a pooled `ParticleContainer` (one atlas, one draw call). |
| Plates | `Table.addPlate` | Hexagon crystals with `FillGradient`, `BitmapText` multipliers, `GlowFilter` in HD mode; struck bets tuck into the cell corner. |
| Win | `src/game/scene/WinBanner.ts` | Spine coin (official `spine-pixi-v8` runtime), tiered count-up (win / big / mega / epic), winning number with colour and parity, tap to skip, coin shower. |
| Audio | `src/game/audio.ts` | Chip sounds from one audio sprite, everything else synthesised with Web Audio, both through a generated-impulse reverb. A quiet pad opens up while the crystal strikes. |
| Themes | `THEME` in `constants.ts` | `?theme=classic` reskins every material (green felt, walnut, copper) from one token object. |
| Stories | `src/stories/` | Every chrome component, plus a live PixiJS wheel story you can spin from Controls. |

![Wheel styleframe rendered in Blender](docs/wheel-styleframe.webp)

## Performance

Measured on the production build. "Critical" means what has to arrive before the first frame.

| | Before | After |
| --- | --- | --- |
| Critical JS + CSS (gzip) | 349 KB | 286 KB |
| Font files shipped | 36 | 8 (Latin subsets, 4 weights) |
| Spine atlas | 144 KB PNG, on the critical path | 37 KB WebP, loaded when idle |
| Wheel art | drawn at runtime | 53 KB (phone) or 114 KB (desktop) WebP, after first frame |

**Load**
- The HTML itself paints a splash before any script runs; it fades when the scene is ready.
- First frame needs only the engine, the UI and four font files. The rendered wheel, the Spine runtime (57 KB gzip) with its coin, the HD glow shader and the sound sprite all load after it; the game is playable without any of them.
- Spine registers its render pipe on import, so loading it late means installing that pipe on the live renderer by hand (`spineCoin.ts`).
- PixiJS runs with `skipExtensionImports`: only events and filters are registered. Its WebGPU and Canvas back ends stay in async chunks that are never fetched; the WebGL one is `modulepreload`ed.
- UI libraries and GSAP sit in their own long-lived chunks; every asset is content-hashed and served `immutable`.
- Phones and Lite mode take half-size wheel textures: under half the bytes, a quarter of the GPU memory.

**Frames**
- Static layers are flattened with `cacheAsTexture`: the room, the table (rail, felt, print, 13 labels) and the rotor numbers. A frame is a handful of quads plus live chips, plates and particles.
- Counters and numbers are `BitmapText` from one pre-built glyph atlas; particles are pooled, capped and share one texture source.
- Non-interactive layers set `eventMode = 'none'`; bet spots are bare containers with polygon hit areas.
- Device pixel ratio is capped at 2. Lite mode drops to 1, turns MSAA and the glow filter off and cuts the particle budget.
- A governor watches the frame rate: three seconds under 42 fps switches to Lite once and says so. `?noauto` disables it.
- The ticker stops in hidden tabs; the opaque canvas avoids alpha compositing with the page.

## Game feel and player safety

- Betting closes 350 ms early on the client and flushes the last bet snapshot, so late clicks never silently fail.
- Returns at or below the stake are never celebrated (no "losses disguised as wins").
- Keyboard: 1–5 pick a chip, Z or Backspace undoes. Buttons are real DOM buttons with visible focus.
- `prefers-reduced-motion` turns off shake, zoom and the ball flight.
- **HD / Lite** toggle: resolution cap, glow filters and particle budget. Low-core devices start in Lite. The ticker pauses in hidden tabs.

## Rules and maths

European single-zero wheel. Payouts: struck straight-up = multiplier:1, unstruck straight-up 29:1, dozens and columns 2:1, even-money bets 1:1. Strike counts and multipliers come from weighted tables in `src/game/constants.ts`. The weights are illustrative and not tuned to a target RTP; a production version would derive them from a simulated PAR sheet.

## Assets and licences

- **Wheel:** modelled and rendered for this project in Blender (Cycles). `blender/wheel_build.py` builds the scene, `blender/wheel_render.py` renders the passes.
- **Table, chips, particles, plates:** generated at runtime from vector code. Fonts: Unbounded and Hanken Grotesk (OFL, via Fontsource).
- **Chip sounds:** Kenney "Casino Audio" (CC0), packed into one sprite by `scripts/build-audio-sprite.py`. All other sound is synthesised in code.
- **Spine:** the coin skeleton and animation are Esoteric Software's official runtime example (`spine-runtimes/examples/coin`), re-skinned with original crystal art. Spine runtimes and examples are covered by the Spine Runtimes License; shipping a product with them needs a Spine Editor licence.

## Next steps

- Spine character rigged from original art (win dealer, idle loop).
- Vitest for `engine.ts` payouts and a Monte-Carlo RTP simulation.
- Playwright visual tests per game state (Storybook stories as fixtures).
- Racetrack and neighbour bets, splits and corners, bet history panel.
- KTX2/Basis textures for the wheel on low-memory phones; a rendered wheel for the classic theme.
