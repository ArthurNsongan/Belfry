# Tasks: Swarm Typography

- [x] 1. `spriteCache.ts`: Path2D bat silhouette, 4 wing frames, dark + lit variants per color — _Req 4_
- [x] 2. `textSampler.ts`: font fit, 2-line wrap, adaptive step to ≤ 400 points — _Req 1_
- [x] 3. `batPhysics.ts`: SoA state, spawn from 4 edges + notch positions — _Req 2.1_
- [x] 4. Converge phase with arrive steering and swirl — _Req 2.2_
- [x] 5. Formed phase with hover noise, orbit swarm, left-to-right light wave — _Req 1.4, 2.3, 2.4_
- [x] 6. Disperse phase toward the notch, shrink + fade, finished callback — _Req 2.5_
- [x] 7. `SwarmCanvas.tsx`: DPR-aware canvas, rAF only while active, Done / Snooze buttons, Esc — _Req 3, 4.2, 4.3_
- [x] 8. Verify in browser with the IPC mock: "TEAM MEETING 3PM" legible, FPS ≥ 55 at 400 bats — _Req 4.1_ (430 bats, ~0.9 ms/frame; `scripts/swarm-check.mjs`)
- [x] 9. Arm delay on the buttons and a dark veil for light desktops (found during Windows testing) — _Req 3.1_
