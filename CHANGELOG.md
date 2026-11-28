# Changelog

Format: [Keep a Changelog](https://keepachangelog.com). Versions follow [SemVer](https://semver.org).

## [Unreleased]

## [0.3.0] - 2026-11-28

### Changed
- **Maths:** strike multiplier weights retuned. A straight-up bet used to return 104.3% (more than it took); it now returns 97.08%. Outside bets are unchanged at 97.30%.
- **Money is whole cents** in the engine, the protocol and the store. It was floats rounded to two decimals.
- Folder layout now matches Go!Boost Reels: `engine`, `net`, `state`, `game`, `scene`, `ui`.
- The RNG is injected into the server; draws and settling are pure functions (`engine/round.ts`).
- `WELCOME` carries a protocol `version`.
- Spine coin is created with the constructor (`Spine.from` is deprecated in the 4.3 runtime).

### Added
- ESLint (typescript-eslint strict, type-aware), Prettier, Vitest and a CI workflow.
- 117 tests: rules, round, return to player (exact and simulated), the server on a fake clock, protocol parsing, money, store, win tiers, layout, frame-rate governor.
- Messages are validated where they enter (`parseClientMessage`, `parseServerMessage`).
- `ARCHITECTURE.md`, `CONTRIBUTING.md`, decision records and docs for the protocol, maths, compliance and performance.

### Fixed
- A bet key such as `constructor` is no longer mistaken for a bet spot.
- Undo after doubling a spot that was near its limit now takes back the amount actually added.

## [0.2.0] - 2026-11-28

### Added
- Blender-rendered chips, shared by the table and the tray.
- Lightning drawn as textured ropes; dust in the lamp light (HD).
- Win banner escalates Big → Mega → Epic during the count.

## [0.1.0] - 2026-11-27

### Added
- First playable version: server-authoritative rounds over WebSocket or a Web Worker, PixiJS wheel and table, crystal strikes, Spine win coin, React chrome, Storybook.
- Classic look: wheel, table and floor rendered in Blender.
