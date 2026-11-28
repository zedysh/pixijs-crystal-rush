# Compliance and safer play

What this demo does about the rules real-money games must follow, where the code is, and what is missing. It is a portfolio project: **it is not certified and cannot be used for real-money play.** This page shows the rules were designed for, not that they have been audited.

## Who decides the outcome

| Requirement | Here | Code | Test |
| --- | --- | --- | --- |
| Outcomes come from the server's RNG, never from the client | The round server draws the strikes and the number. The client receives them as messages. | `engine/server.ts`, `engine/round.ts` | `server.test.ts` "is reproducible from a seed" |
| Unbiased random numbers | Platform CSPRNG with rejection sampling (no modulo bias) | `engine/rng.ts` | `rng.test.ts`; chi-square in `round.test.ts` |
| The result is fixed before it is shown and cannot be changed by what is shown | Both draws happen when betting closes; the animation is played back from them | `RoundServer.closeBets` | `server.test.ts` "pays exactly what settle() says" |
| The client cannot change its balance | The wallet lives on the server; every message carries the balance to display | `engine/server.ts` | `server.test.ts` "never lets a balance go below zero" |
| Input from the client is not trusted | Messages are parsed and bets validated before use | `engine/protocol.ts`, `engine/round.ts` | `protocol.test.ts`, `round.test.ts` |

**The Web Worker.** In the static demo the round server runs in a Web Worker in the player's own browser. That is a stand-in so the demo needs no backend; it would not be acceptable in production, where the outcome must be decided on a remote server. The game code cannot tell the two apart (`net/transport.ts`), so moving to a real server is a URL, and the worker file is then not shipped.

## Game design rules

The [UK Gambling Commission's RTS 14](https://www.gamblingcommission.gov.uk/standards/remote-gambling-and-software-technical-standards/rts-14-responsible-product-design) is used as the reference because it is public and strict. Other markets differ; in a real product these are configuration per jurisdiction (the slot in this series, Go!Boost Reels, has that as code).

| Rule | Here | Code | Test |
| --- | --- | --- | --- |
| **Speed of play.** A casino game other than a slot must take at least 5 seconds per game cycle. | A round is clocked by the server and cannot be shorter than 15.4 s even with the shortest betting window (3 s). The default is over 24 s. There is no way to skip or speed up a round. | `engine/rules.ts` `TIMING`, `minRoundMs` | `rules.test.ts` "cannot run a round in under 5 seconds" |
| **No celebrating a return at or below the stake.** | A round that returns less than or exactly what was staked gets no banner, no coins and no fanfare. The status line says "Returned 5.00", not "You won". | `game/winTier.ts` `celebrates`, `game/controller.ts` | `winTier.test.ts` "is false for a loss, a partial return and a push" |
| **No autoplay, turbo or slam stop.** | None exist. Every bet is placed by the player each round ("Repeat" re-places the last table but still needs a press). | — | — |
| **Limits are enforced by the server.** | Table and spot limits are checked on the server; the client's own checks are a convenience. | `engine/round.ts` `validateBets` | `round.test.ts` |
| **Rules and return are available to the player.** | The info dialog states the payouts, the limits and the return to player. The return is computed from the engine's own tables, so the dialog cannot disagree with the game. | `ui/components.tsx` `InfoDialog`, `engine/math.ts` | `rtp.test.ts` |

## Accessibility and motion

- All controls are real HTML buttons with visible focus; 1–5 pick a chip, Z or Backspace undoes.
- `prefers-reduced-motion` turns off the camera shake, the zoom and the ball's flight.
- Bet spots are in the canvas and are not reachable by keyboard or screen reader. That is a known gap (see below).

## Not implemented

A real-money release would also need these. Most are provided by the operator's platform around the game, but the game has to support them:

- Display of **net position** and **time played** in the session, and reality-check prompts.
- Access to **game history** for past rounds from inside the game.
- **Session handling**: authentication, and returning an interrupted round to the player after a disconnect.
- Per-jurisdiction configuration (stake caps, feature switches, wording).
- Keyboard and screen-reader access to the bet spots, and a spoken result.
- Certification of the RNG and the game by an accredited test lab.
