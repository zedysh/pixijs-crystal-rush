# 4. Money as whole cents

- Status: accepted
- Date: 2026-11-28
- Supersedes: floats rounded to two decimals (versions before 0.3.0)

## Context

The first version held amounts as floating-point numbers and rounded to two decimals after each operation. Binary floats cannot represent most decimal fractions exactly, so correctness depended on remembering to round everywhere, on both sides of the wire.

## Decision

Every amount is an integer number of cents: in the engine, in every message and in the store. The type is `Cents`. Amounts become decimal text only when formatted for the screen (`formatCents`). The server rejects any amount that is not a safe, non-negative integer and a multiple of the smallest bet.

## Alternatives

- **A branded type** (`number & { __brand: 'Cents' }`) would stop a plain number being passed where money is expected. Not done yet: `Cents` is a documented alias, and the server-side validation is what actually protects the wallet. Worth adding with the shared package.
- **A decimal library.** Unnecessary: stakes are multiples of 50 cents and payouts are whole multiples of the stake, so integers are exact.

## Consequences

- No rounding code anywhere in the engine or the store.
- A different currency needs its minor-unit exponent in the formatter (yen has none, dinar has three); the integer rule stays.
