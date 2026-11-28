# 6. The pace of play is set by the server clock

- Status: accepted
- Date: 2026-11-28

## Context

Regulators limit how fast a game may be played and ban features that speed it up. For table games the UK's floor is five seconds per game cycle.

## Decision

Rounds run on the server's clock for the whole table. The client has no control that shortens a round: no skip, no turbo, no autoplay. The betting window can be shortened for demos, but only within 3 to 30 seconds and only for an empty table.

`minRoundMs()` computes the shortest possible round from the timing table, and a unit test asserts it stays above five seconds, so a future timing tweak cannot quietly break the rule.

## Consequences

- There is no jurisdiction switch in this game because no configuration of it can be too fast. The slot in this series, where pace is in the player's hands, carries explicit rule sets.
- The only thing a player can skip is the win count-up, which changes nothing about when the next round starts.
