---
inclusion: fileMatch
fileMatchPattern: 'src/engine/**'
---

# Swarm performance rules

Target: 55+ FPS with 400 bats on a 1080p screen in WebView2 / WKWebView.

- Pre-render every bat sprite (4 wing frames × dark/lit × 3 colors) once into offscreen canvases. Bake the glow into the texture.
- **Never** set `shadowBlur` or `filter` in the per-frame loop.
- Store bat state as a structure of arrays (`Float32Array` for x, y, vx, vy, tx, ty, ...). No per-bat objects in the hot loop.
- Draw with `drawImage` only. Use `globalAlpha` sparingly and reset it once per frame.
- The `requestAnimationFrame` loop runs only while a swarm is active. Cancel it when the swarm finishes.
- Clamp `dt` (max ~1/30 s) so a hidden tab does not make bats teleport.
- Text sampling targets 220–400 points with an adaptive step. Sample once per alarm, not per frame.
