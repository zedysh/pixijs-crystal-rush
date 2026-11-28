# 1. A server-authoritative engine, shared by a Node server and a Web Worker

- Status: accepted
- Date: 2026-11-27

## Context

A real-money game cannot let the player's device decide outcomes or hold the wallet. This demo also has to run as a static site with no backend, so that anyone with the link can play it.

## Decision

The whole game (rules, RNG, round clock, wallets, payouts) is one class, `RoundServer`, in pure TypeScript with no DOM or PixiJS. It runs in two places without changes:

- behind a WebSocket in Node (`server/ws-server.ts`), which is the shape of a real deployment;
- in a Web Worker in the browser (`src/engine/worker.ts`), for the static demo.

The client talks to a `Transport` interface and cannot tell which one it has.

## Alternatives

- **Outcome logic in the client, no server.** Simplest, and wrong for the domain: it would show the opposite of how casino games are built.
- **A hosted backend for the demo.** Realistic, but one more thing to run and pay for, and a dead link the day it stops.

## Consequences

- The client is forced to be a renderer of messages from day one. Moving to a real backend is a URL.
- The engine is trivially testable: no browser, a seeded RNG, a fake clock.
- The worker is a stand-in. It decides outcomes on the player's device, which production must never do; this is stated in the code and in `docs/compliance.md`.
