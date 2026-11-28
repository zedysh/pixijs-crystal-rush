# 3. Redux holds settled facts; the scene holds animation

- Status: accepted
- Date: 2026-11-27

## Context

Both the React chrome and the PixiJS scene need the game's state. Some of it changes a few times a round (phase, balance, bets); some changes every frame (ball angle, a count-up).

## Decision

One Redux Toolkit slice holds what is settled: phase, the balance as last confirmed by the server, the bets on the table, strikes, result, history, settings. Anything that changes per frame stays inside the scene and never enters the store.

The scene does not read the store. The controller subscribes and pushes what changed (`scene.setBets`, `scene.applyQuality`).

## Consequences

- React renders only when something a person can read has changed.
- The reducers are pure functions of small actions, so the betting rules (limits, undo, double, repeat) are unit-tested without a browser.
- The store is a module-level singleton, which makes controller tests share state. Passing the store in would be cleaner; it is on the list.
