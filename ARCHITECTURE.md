# Architecture

How Crystal Rush is put together, and the rules that keep it that way. For the reasons behind each choice, see the decision records in [docs/adr](docs/adr).

## The one rule

**The server decides, the client animates.** The round server owns the clock, the wallet, the random numbers and the payout. The browser sends the player's bets and plays back what it is told. Nothing in `src/game`, `src/scene` or `src/ui` ever picks a number or works out a win.

## Layers

```mermaid
flowchart LR
  subgraph Browser
    UI["ui/ · React chrome<br/>buttons, balance, history"]
    Store["state/ · Redux Toolkit<br/>settled facts only"]
    Ctl["game/ · controller<br/>orders the round"]
    Scene["scene/ · PixiJS<br/>wheel, table, effects"]
    Net["net/ · transport"]
  end
  subgraph Server["Round server (Node, or a Web Worker in the demo)"]
    Eng["engine/ · rules, RNG, round, server"]
  end
  UI -- dispatches --> Store
  UI -- "player actions" --> Ctl
  Store -- "selectors" --> UI
  Ctl -- "dispatches facts" --> Store
  Ctl -- "calls steps, awaits them" --> Scene
  Ctl <--> Net
  Net <-- "JSON messages" --> Eng
```

| Folder | What lives there | May import |
| --- | --- | --- |
| `src/engine` | The game as pure TypeScript: rules, RNG, one round as functions, the message types, the round server. No DOM, no PixiJS. | nothing outside `engine` |
| `src/net` | The transport: a WebSocket with reconnect, or the same server in a Web Worker. | `engine` (types and parsers) |
| `src/state` | The Redux Toolkit slice. | `engine` |
| `src/game` | The controller that sequences a round, the audio engine, win tiers. | `engine`, `net`, `state`, `scene` (types and calls) |
| `src/scene` | Everything PixiJS: the scene, its parts, layout, textures, theme. | `engine` (types, rules for drawing), `game/audio`, `game/winTier` |
| `src/ui` | React components. Presentational: props in, callbacks out, no store access. | `engine` (types, formatting), `state` (types), `scene/art` (one image URL) |
| `server` | The Node entry point that puts `engine/server.ts` behind a WebSocket. | `engine` |

Two things are deliberately **not** allowed: `engine` importing anything from the browser side, and `ui` or `scene` talking to the transport. If a view needs something from the server, it arrives through the controller.

## Who owns which state

| State | Owner | Why |
| --- | --- | --- |
| Balance, round id, phase, the bets on the table, strikes, result, history | Redux store | The chrome and the scene both read it, and it changes a few times a round. |
| The undo stack, selected chip, sound and quality settings | Redux store | UI state the chrome renders. Settings are also saved to `localStorage`. |
| Ball position, wheel angle, chips in flight, count-up value, particles | The scene | It changes every frame. Putting it in Redux would re-render React 60 times a second for nothing. |
| The wallet, the open round, locked bets, the RNG | The server | The client must not be able to change them. |

The store never holds a value the client made up about money. The balance on screen during betting is `server balance − bets on the table`, computed in `App.tsx` for display only.

## One round

```mermaid
sequenceDiagram
  participant P as Player
  participant C as Controller
  participant S as Server
  participant V as Scene
  S->>C: ROUND_OPEN (closesAt)
  C->>V: roundOpened(), betting open
  P->>C: tap a spot
  C->>S: PLACE_BETS (whole table, debounced 120 ms)
  S->>C: BETS_ACCEPTED or BETS_REJECTED
  Note over C: 350 ms before closesAt: flush the last snapshot, lock the table
  S->>C: BETS_CLOSED (stake taken, new balance)
  S->>C: STRIKES
  C->>V: await playStrikes()
  S->>C: SPIN (number)
  C->>V: await spin(number)
  S->>C: SETTLE (payout, balance, wins)
  C->>V: payout() (not awaited)
  S->>C: ROUND_OPEN
```

Three details in the controller (`src/game/controller.ts`) are worth knowing:

- **One queue.** Server messages can arrive faster than the animations they trigger. Each presentation step is appended to a promise chain, so the wheel never spins before the last strike has landed, whatever the network does.
- **Server time.** `ROUND_OPEN` carries the server's clock. The controller converts `closesAt` to the client's clock when the message arrives (not when the queue reaches it), so the countdown is right even if the previous round's animation is still finishing.
- **The win banner is not awaited.** A long count-up must never eat into the next betting window, so `payout()` runs alongside the next `ROUND_OPEN`.

## The scene

`GameScene` owns the PixiJS `Application` and these layers, back to front:

| Layer | Contents | Notes |
| --- | --- | --- |
| `Room` | Floor render or drawn backdrop, light pools | Static. Flattened with `cacheAsTexture`: one quad. |
| `Dust` | Specks in the lamp light | One `ParticleContainer`. HD only. |
| world | Wheel, table, multiplier plates, chip stacks | One container, so the camera shake moves it as a unit. |
| fly layer | Chips travelling from the tray to the table | |
| `Lightning` | Dimmer, bolts (`MeshRope`), flash, flare | Additive. |
| `Particles` | Coins, shards, sparks | One `ParticleContainer`, pooled, capped by a budget. |
| `WinBanner` | Spine coin, title, `BitmapText` count-up | |

React mounts the scene once, from an effect in `App.tsx`. PixiJS v8 initialises asynchronously and throws if it is destroyed half way, which is exactly what React's StrictMode does in development (mount, unmount, mount). `GameScene.destroy()` therefore chains onto the init promise instead of tearing down directly.

Layout is one pure function, `computeLayout(width, height)` in `scene/layout.ts`. It returns where the wheel, the table and all 49 bet spots go, and it is tested on nine screen sizes. On a resize the scene asks for a new layout and rebuilds the table from it.

## Extension points

- **A new bet type** (splits, corners): add the key and its numbers to `engine/rules.ts`, its odds to `basePayout`, a spot to `scene/layout.ts`. `settle` and `validateBets` need no change. Tests in `rules.test.ts` check every family covers what it should.
- **A new look**: add a `Theme` in `scene/theme.ts`; for rendered art, re-run the Blender scripts. No scene code changes.
- **A real backend**: implement the messages in [docs/protocol.md](docs/protocol.md) and open the game with `?server=wss://…`. The Web Worker is not shipped in that case.

## Known gaps

Honest list of what a production game has and this demo does not: no player session (a reconnect gets a fresh demo wallet), no currency or localisation, no split or corner bets, no in-game history of past rounds, and the art is not yet shipped as GPU-compressed textures. `README.md` has the roadmap.
