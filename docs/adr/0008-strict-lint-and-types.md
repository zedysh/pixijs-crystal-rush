# 8. Strict, type-aware lint; one TypeScript flag deferred

- Status: accepted
- Date: 2026-11-28

## Context

The code is asynchronous in the places where mistakes cost most: a round is a sequence of awaited steps, and a forgotten `await` is a race that only shows up under bad network timing.

## Decision

- ESLint 9 with `typescript-eslint`'s `strictTypeChecked` preset. The rules that earn their keep here: `no-floating-promises`, `no-misused-promises`, `switch-exhaustiveness-check` (a new message type will not compile until the controller handles it), `no-unnecessary-condition`, `no-non-null-assertion`.
- Two rules are relaxed, both common choices: arrow-shorthand callbacks may return a call's result (`() => doThing()`), and numbers are allowed in template strings.
- `no-console` allows `warn` and `error` only.
- TypeScript: `strict`, `noImplicitOverride`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax`, `noFallthroughCasesInSwitch`, `noUnusedLocals`, `noUnusedParameters`.
- Prettier formats; lint does not argue about style.

## Deferred

`noUncheckedIndexedAccess` is off. Turning it on reports about 60 places, most of them loops over arrays whose bounds are known. It is the right flag for this kind of code and should be turned on with the shared package, fixing those sites properly instead of scattering `!`.

## Consequences

- CI fails on an un-awaited promise, an unhandled message type or a dead condition.
- The lint run needs type information, so it is slower than a syntax-only lint (a few seconds here).
