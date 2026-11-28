# 7. Two repositories with a declared list of shared modules, for now

- Status: accepted, to be revisited
- Date: 2026-11-28

## Context

Crystal Rush and Go!Boost Reels share code: the transport, the RNG, the particle system, the win banner, the Spine loader, the frame-rate governor, the lint and format configuration. The right home for that is a shared package in a monorepo (`packages/game-core`, `packages/pixi-kit`, a config package), which is how studios structure a portfolio of games.

Each game is also meant to be read on its own, from its own repository link.

## Decision

Keep two repositories for now. The shared files are kept **identical** in both and are free of game-specific imports:

| File | Purpose |
| --- | --- |
| `eslint.config.js`, `.prettierrc`, `vitest.config.ts`, `.github/workflows/ci.yml` | Tooling |
| `src/engine/rng.ts` (+ test) | RNG interface, crypto and seeded generators |
| `src/scene/QualityGovernor.ts` (+ test) | Frame-rate measurement and the Lite-mode rule |
| `src/scene/spineCoin.ts` | Spine runtime and coin, lazy-loaded |

`src/net/transport.ts`, the particle system and the win banner have the same design in both games but have drifted in detail; they are the first candidates to unify.

## Consequences

- Duplication is explicit and listed, not silent.
- A fix to a shared file has to be made twice. That cost is the reason this decision is temporary.
- Next step: one workspace (npm or pnpm) with `apps/*` and `packages/*`, the files above moved into packages and consumed as TypeScript source.
