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

URL options: `?bet=6` shortens the betting window to 6 s; `?server=ws://…` connects to a WebSocket server; `?debug` exposes `window.__crystal` (scene + store).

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
| Wheel | `src/game/scene/Wheel.ts` | Rotor drawn once with `Graphics`, `cacheAsTexture`'d, rotated by transform. Ball simulated in polar coordinates: track → deflectors → two hops → pocket. |
| Table | `src/game/scene/Table.ts` | One `Graphics` per spot with `pointertap`; hover lights every number an outside bet covers; landscape and vertical portrait layouts with upright labels. |
| Strikes | `src/game/scene/Effects.ts` | Midpoint-displacement lightning, additive blend, flash, shard bursts from a pooled `ParticleContainer` (one atlas, one draw call). |
| Plates | `Table.addPlate` | Hexagon crystals with `FillGradient`, `BitmapText` multipliers, `GlowFilter` in HD mode; struck bets tuck into the cell corner. |
| Win | `src/game/scene/WinBanner.ts` | Spine coin (official `spine-pixi-v8` runtime), tiered count-up (win / big / mega / epic), tap to skip, coin shower. |
| Audio | `src/game/audio.ts` | Every cue synthesised with Web Audio; swap in a Howler audio sprite without touching game code. |
| Stories | `src/stories/` | Every chrome component, plus a live PixiJS wheel story you can spin from Controls. |

## Game feel and player safety

- Betting closes 350 ms early on the client and flushes the last bet snapshot, so late clicks never silently fail.
- Returns at or below the stake are never celebrated (no "losses disguised as wins").
- Keyboard: 1–5 pick a chip, Z or Backspace undoes. Buttons are real DOM buttons with visible focus.
- `prefers-reduced-motion` turns off shake, zoom and the ball flight.
- **HD / Lite** toggle: resolution cap, glow filters and particle budget. Low-core devices start in Lite. The ticker pauses in hidden tabs.

## Rules and maths

European single-zero wheel. Payouts: struck straight-up = multiplier:1, unstruck straight-up 29:1, dozens and columns 2:1, even-money bets 1:1. Strike counts and multipliers come from weighted tables in `src/game/constants.ts`. The weights are illustrative and not tuned to a target RTP; a production version would derive them from a simulated PAR sheet.

## Assets and licences

- Art is generated at runtime from vector code (chips, wheel, table, particles). Fonts: Unbounded and Hanken Grotesk (OFL, via Fontsource).
- **Spine:** the coin skeleton and animation are Esoteric Software's official runtime example (`spine-runtimes/examples/coin`), re-skinned with original crystal art. Spine runtimes and examples are covered by the Spine Runtimes License; commercial use needs a Spine Editor licence. It is used here for evaluation and portfolio purposes only.
- Sound is synthesised in code, so there are no audio licences to clear.

## Next steps

- Spine character rigged from original art (win dealer, idle loop).
- Vitest for `engine.ts` payouts and a Monte-Carlo RTP simulation.
- Playwright visual tests per game state (Storybook stories as fixtures).
- Racetrack and neighbour bets, splits and corners, bet history panel.
