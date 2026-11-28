# 2. An imperative PixiJS scene, with React for the HTML chrome only

- Status: accepted
- Date: 2026-11-27

## Context

The target stack is React and PixiJS together. There are two ways to combine them: describe the PixiJS scene declaratively as React components (`@pixi/react`), or build the scene as ordinary PixiJS classes and let React own only the HTML around the canvas.

## Decision

The scene is plain PixiJS: classes that extend `Container`, created once and mutated. React renders the buttons, balance, history and dialogs as real HTML over the canvas, and mounts the scene from a single effect.

## Why

- A game scene changes every frame. Driving that through React's render cycle adds work to the hot path for no benefit.
- Game animation is sequences in time (strike, then spin, then count). Those read naturally as `await scene.spin()`; they do not read naturally as state that a component re-renders from.
- HTML is the right tool for controls: focus, keyboard, screen readers and text scaling come for free, and each component renders in Storybook from props.

## Alternatives

- **`@pixi/react` for everything.** Official and fine for mostly static scenes or small overlays. Not chosen for the reasons above. This is a judgement call, not a rule: a studio with a house style built on it would be a good reason to switch.

## Consequences

- React re-renders a few times a round, never per frame.
- The scene must manage its own lifecycle. PixiJS v8 initialises asynchronously and React's StrictMode mounts twice in development, so `destroy()` waits for `init()` before tearing down.
- Bet spots live in the canvas and are not keyboard-accessible yet (a known gap).
