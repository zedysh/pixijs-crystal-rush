# Performance

Budgets, what was measured, how, and what has not been measured yet.

## Budgets

| | Budget | Why |
| --- | --- | --- |
| JS + CSS before the first frame (gzip) | 300 KB | PixiJS, React, Redux and GSAP are the floor; the game's own code is the rest. |
| Images and fonts before the first frame | 450 KB at 1×, 700 KB at 2× | The look is rendered art; this is where the bytes go. |
| Loaded after the first frame | no limit, but never blocking | Spine, the glow shader and the sound sprite. |
| Frame rate | 60 fps on a mid-range phone in HD, never under 42 fps for 3 s without switching to Lite | The governor enforces the second half. |
| Device pixel ratio | capped at 2 (HD), 1 (Lite) | A 3× phone would quadruple fill-rate for no visible gain. |

## Measured

Production build (`npm run build`), served by `vite preview`, loaded in headless Chrome at 1440 × 900, device pixel ratio 1. Sizes are of the files requested before the HTML splash is removed. Measured 28 November 2026.

| | Measured | Budget |
| --- | --- | --- |
| JS + CSS before the first frame (gzip) | **297 KB** | 300 KB |
| Images and fonts before the first frame (1×) | **428 KB** | 450 KB |
| Requests before the first frame | 37 | — |
| Loaded later | Spine runtime (57 KB gzip) and coin, sound sprite | — |

### Not measured yet

- **Frame rate, memory and draw calls on real devices.** Everything above ran in headless Chrome with software rendering, which says nothing useful about a phone's GPU. The numbers that matter (fps in idle, strike and big-win states; GPU memory; draw calls) need a real iPhone and a mid-range Android. How to take them is below; this table is waiting for them.

| Device | Idle fps | Strike fps | Big-win fps | Draw calls (idle) | Notes |
| --- | --- | --- | --- | --- | --- |
| _to do_ | | | | | |

## How to measure

- **Frame rate:** open the game with `?debug`; `window.__crystal.scene.fps` is the governor's half-second average. Or use the Performance panel in Chrome DevTools with the phone attached over USB.
- **Draw calls and textures:** the [PixiJS DevTools](https://pixijs.io/devtools/) extension, or Spector.js for a single frame.
- **Load:** DevTools Network panel with cache disabled and "Fast 4G" throttling; note what arrives before the splash goes.
- **Governor:** `?noauto` turns it off so a slow device stays in HD while you profile.

## What keeps it fast

**Load**
- The HTML paints a splash before any script runs.
- PixiJS runs with `skipExtensionImports`: only events and filters are registered. The WebGPU and Canvas back ends stay in chunks that are never fetched; the WebGL one is `modulepreload`ed.
- Each render ships at two sizes and the scene picks by device pixels on screen, so a phone never downloads desktop textures.
- The rendered art gets 3.5 s to arrive. After that the game starts on the drawn table and vector wheel and swaps the renders in when they land.
- Spine (runtime and coin), the glow shader and the sounds load after the first frame. The game is playable without any of them.
- Fonts are four Latin-subset files. Assets are content-hashed and cached forever.

**Frames**
- Static layers are flattened with `cacheAsTexture`: the room, the table and the rotor numbers. A frame is a handful of quads plus live chips, plates and particles.
- Text that changes is `BitmapText` from one pre-built glyph atlas. `Text` is only used for labels that are drawn once and cached.
- Particles: one `ParticleContainer` per kind, pooled, capped by a budget (420 in HD, 90 in Lite), one texture source.
- A lightning bolt is built once as two `MeshRope`s and faded; it is never rebuilt per frame.
- Nothing is allocated in the ticker callback.
- Layers that take no input set `eventMode = 'none'`; bet spots are bare containers with polygon hit areas.
- The wheel and ball are driven by wall-clock time, so a dropped frame never changes where the ball lands or when.
- The ticker stops in hidden tabs.

**Lite mode** (toggle, automatic on slow devices, default on devices with four cores or fewer): resolution 1, no MSAA, no glow filter, no dust, about a fifth of the particles, half-size wheel textures.
