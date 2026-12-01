# Design: Swarm Typography

## Pipeline
```
title ──► textSampler ──► targets (Float32Array x,y) + bbox
                              │
spriteCache (once) ──────────►├─► Swarm (batPhysics) ──► SwarmCanvas rAF loop ──► drawImage
notch bat positions ─────────►┘
```

## `textSampler.ts`
- Offscreen canvas at 1× CSS size. Font **Cinzel 900** (bundled). UnifrakturMaguntia was the first choice, but its hairlines vanish at 300 sample points, so it is used only for the notch logo. The sampler awaits `document.fonts.load` before rendering.
- Size: up to 18% of screen height, shrunk until the widest line fits 80% of width. If one line would fall under 10% of the height, split at the space closest to the middle (2 lines max). Below the 6% minimum, lines are ellipsized.
- Sampling: `getImageData`, then scan the text area with step `s` starting at 2 px. Increase `s` until the point count is ≤ 400. The finest step under the cap gives the most legible letters. Short titles land near 400 points and long ones never go above it.
- Returns `{ points: Float32Array, count, step, bbox, lines, fontSize }` in screen CSS pixels. Points get ±¼ step jitter so letters look organic.

## `spriteCache.ts`
- Bat silhouette drawn as a `Path2D` from a wing angle; 4 wing frames, played ping-pong.
- For each color (amber `#ffb347`, spectral `#7df9ff`, blood `#ff3b3b`): one dark variant (near-black body, colored rim) and one lit variant (glow baked with `shadowBlur` **only at cache time**, white hot core).
- Sprite canvas 64 px (bat 40 px + glow padding), rendered at 2× for HiDPI.

## `batPhysics.ts` (structure of arrays)
Fields: `x, y, vx, vy, tx, ty, size, flap, flapRate, seed, light, lightDelay, alpha, orbitA, orbitW`. Indices `< letters` are letter bats, the rest orbit.

Total bats: `n = ceil(letters / 0.75)`, so 75% sit on letters.

Letter bat size: `clamp(step × 1.35, 9, 30)` px. Bats are wider than tall, so a larger size smears the strokes sideways.

| Phase | Behavior |
|---|---|
| `converge` | Arrive steering. `desired = dir × maxSpeed × min(1, d/180)`, `force = (desired − v) × 7`, clamped to 5200 px/s². `maxSpeed = 900 px/s`. A swirl adds a perpendicular force (600 px/s² × min(1, d/400)). The phase ends when 92% of letter bats are within 6 px, or after 3.2 s. |
| `formed` | Letter bats: target + sine noise (±1.5 px), wings at 35% speed. Orbit bats: squircle path (`sign(cos)·|cos|^0.35`) hugging the bbox with a 60 px margin and per-bat lanes. A squircle rather than an ellipse keeps them off the first and last letters. Light ramps over 0.35 s after `lightDelay = 0.6 s × (x − bbox.x)/bbox.w`. Orbit bats glow at 35% at most. |
| `disperse` | Staggered take-off (0–0.5 s). Target = notch center. Speed and force ramp up. Within 120 px of the notch, alpha drops with distance and also by 2.5/s, so circling bats still vanish. Ends when no bat is visible (or after 6 s), then `onFinished()`. |

Spawn: bats come round-robin from the 4 edges, 40–120 px off-screen, with an initial velocity toward the center. The notch bats are spread evenly over the indices (stride `n / notchBats`) so they land on different letters.

`dt` is clamped to 1/30 s.

## `SwarmCanvas.tsx`
- Canvas sized `innerWidth·dpr × innerHeight·dpr`, context scaled by `dpr`.
- The rAF loop starts when an alarm arrives and is cancelled when the swarm reports `done` (and on effect cleanup, for StrictMode).
- A dark radial veil (`.swarm-box`) sits behind the bats so the glow reads on light desktops. Stacking: veil 0, canvas 1, buttons 2.
- Buttons are HTML, shown once the phase is `formed`. They stay **unarmed** (no pointer events, not reported as hit regions) for 800 ms, so a click the user was already making in another app cannot dismiss the alarm. No `autoFocus`, so typing elsewhere cannot hit them.
- Esc: in Tauri it is a global shortcut registered only while an alarm is shown (see bat-notch-ui). The window `keydown` listener covers the browser mock.
- Dev overlay: `?fps` shows fps, ms/frame and bat count, and exposes `window.__swarm`.

## Measured
Headless Chrome at 1920×1080, "TEAM MEETING 3PM": 430 bats, about 0.9 ms per frame (step + draw), rAF-limited at 60 fps or more. On Windows 11 WebView2 at 1920×1080, the text formed and was legible on a light IDE background.
