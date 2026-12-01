# Tasks: Bat-Notch UI

- [x] 1. Tauri window config: transparent, undecorated, always on top, skip taskbar, no shadow, hidden until positioned — _Req 1.1_
- [x] 2. `hitbox.rs`: pure point-in-rect test + polling thread with state-change-only toggle and `notch-hover` event — _Req 1.2–1.4_
- [x] 3. `ipc.ts`: typed wrapper and browser mock with 1 Hz scheduler — _Req 4_
- [x] 4. `BatNotch.tsx` collapsed: pill, hanging bats by priority, counter — _Req 2.1–2.3_
- [x] 5. Warning state: fidget + sonar rings — _Req 2.4_
- [x] 6. Expanded: spring animation, task list with countdowns, Done/Delete — _Req 3.1, 3.2_
- [x] 7. Quick add form and Summon swarm button — _Req 3.3, 3.4_
- [x] 8. `App.tsx` state machine and hit region reporting — _Req 1.3_
- [x] 9. Global shortcut and tray wiring — _Req 3.5_ (shortcut verified on Windows; tray built but not clicked in automated tests)
- [x] 10. Bundled fonts and transparent background — _Req 2.1_
- [x] 11. Follow primary-monitor resolution/scale changes; never steal focus on alarm; Esc as a temporary global shortcut — _Req 1.1, 3.5_
