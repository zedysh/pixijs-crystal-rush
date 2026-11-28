# 5. A promise queue and `await` for round sequencing

- Status: accepted
- Date: 2026-11-27

## Context

The server sends `STRIKES`, `SPIN` and `SETTLE` on its own clock. Each triggers an animation that takes seconds. The next message can arrive before the last animation ends.

## Decision

The controller appends each presentation step to a single promise chain. A step is an `async` function that dispatches to the store and awaits a scene method (`await scene.playStrikes(...)`). Individual tweens inside the scene are GSAP.

The round's phases (`betting → closed → striking → spinning → result → payout`) are a field in the store, set by those steps. The server is what moves the round on; the client has no transitions of its own to guard.

## Alternatives

- **A state-machine library (XState).** Valuable when the client owns complex flow with nested or parallel states. Here the server drives the round and the client's flow is a straight line, so a queue is the smaller tool.
- **One GSAP master timeline per round.** Would make "skip to the end" trivial, but a round's steps arrive as separate messages over time and cannot be built up front.

## Consequences

- Steps cannot overlap, by construction.
- There is no cancellation: a step runs to its end. That is acceptable because rounds cannot be skipped in this game. The slot in this series, where spins can be skipped, handles it differently.
- An error in a step is caught and logged so the queue keeps moving.
