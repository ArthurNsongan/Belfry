# 🦇 Belfry

**Reminders that arrive as a swarm.** Belfry is a desktop reminder app for Windows and macOS, built with Rust + Tauri v2 for Kiroween 2026 (Costume Contest).

A small gothic **Bat-Notch** hangs at the top of your screen. Every pending reminder is a bat sleeping upside down inside it. When a reminder comes due, hundreds of bats burst in from all four edges of the screen and spell the task in bioluminescent light. Click **Done** or **Snooze 5m** (or press **Esc**) and they stream back into the notch.

![The swarm spelling a reminder](screenshots/2-formed.png)

| Swarm converging | Back to the belfry |
|---|---|
| ![](screenshots/1-converging.png) | ![](screenshots/3-dispersing.png) |

## Features
- **Bat-Notch**: a transparent, always-on-top, click-through overlay. Your desktop stays fully usable. Only the notch (and, during an alarm, the text and its buttons) catches the mouse.
- **Hover to expand**: task list with live countdowns, a quick-add form ("in N min" or "at HH:MM", color, priority) and a *Summon swarm* test button.
- **Warning**: 5 minutes before a reminder, its bat gets restless and sonar rings leak out of the notch, with a synthesized sonar chirp.
- **Swarm typography**: about 300–530 bats. 75 % land on points sampled from the title, the rest orbit the text. They light up in a left-to-right wave.
- **Synthesized audio** (no sound files): sonar chirp, wing flutter and an inharmonic church-bell toll, generated in Rust and played with `rodio`. The bell repeats every ~4 s until you react.
- **Alarm queue**: simultaneous reminders are presented one at a time.
- **Global shortcut** `Ctrl+Shift+B` (`Cmd+Shift+B` on macOS) opens the notch with the title field focused. The tray menu has *New task*, *Summon test swarm* and *Quit*.
- **Offline**: bundled fonts (Cinzel, UnifrakturMaguntia), tasks in a local JSON file written atomically.

## Install
Download the `.msi` / `.exe` (Windows) or `.dmg` (macOS) from the latest [GitHub Actions build](../../actions/workflows/build.yml) artifacts.

> macOS builds are unsigned. Right-click → Open the first time.

## Build from source
Requirements: Rust (stable), Node 20+, and the [Tauri v2 prerequisites](https://v2.tauri.app/start/prerequisites/) for your OS.

```bash
npm install
npx tauri dev        # full desktop app
npm run dev          # frontend only, in a browser, with a mocked backend
npx tauri build      # installers in src-tauri/target/release/bundle
```

Tests and checks:
```bash
cargo test --manifest-path src-tauri/Cargo.toml   # unit + property tests (scheduler, hit test, store, audio)
npm run build                                      # TypeScript typecheck + Vite build
```

Browser demo URLs (with `npm run dev`):
- `http://localhost:1420/?summon=TEAM%20MEETING%203PM` summons a swarm on load.
- Add `&fps` for an FPS / frame-time overlay.
- `node scripts/swarm-check.mjs` drives headless Chrome through a full swarm cycle and saves screenshots to `screenshots/`.

## How it works
```
 Rust (source of truth)                          WebView (React + canvas)
 ───────────────────────                         ─────────────────────────
 scheduler.rs  tick() @1 Hz ──task-warning──►    BatNotch  (CSS-animated SVG bats)
               AlarmQueue   ──alarm-fired───►    SwarmCanvas → batPhysics (Float32Array SoA)
 audio.rs      rodio thread ◄─ SoundCmd               ▲            textSampler, spriteCache
 store.rs      tasks.json (tmp + rename)              │
 hitbox.rs     cursor poll 40 ms ◄── set_hit_regions ─┘  (notch / text / buttons rects)
               set_ignore_cursor_events only on change
```
- **Click-through** is driven from Rust. The frontend reports its clickable rectangles. A thread polls the cursor every 40 ms, converts it to logical window coordinates and toggles `set_ignore_cursor_events` only when the state changes, which avoids DWM flicker. Because the webview gets no mouse events while click-through is on, Rust also emits `notch-hover`.
- **No focus stealing**: an alarm never grabs keyboard focus, since you might be typing. Esc is registered as a global shortcut only while an alarm is on screen. The buttons ignore clicks for 0.8 s after they appear, so a click you were already making in another app cannot dismiss the alarm.
- **Scheduler core is pure** (`tick(&mut [Task], now)`, `snooze`, `complete`) and covered by `proptest`. Properties: nothing rings before due; a repeated tick at the same `now` changes nothing; every overdue task rings exactly once; snooze always lands after `now + mins`; Done never rings.
- **Rendering**: bat sprites (4 wing frames × dark/lit × 3 colors) are pre-rendered once with the glow baked in. The frame loop only calls `drawImage`: no `shadowBlur`, and no per-bat objects. Measured in Chrome at 1920×1080: 60 fps, about 1 ms per frame with 430 bats.

## Built with Kiro
This project was developed spec-first in [Kiro](https://kiro.dev). Everything is in [`.kiro/`](.kiro):
- **Specs**: [`alarm-scheduler`](.kiro/specs/alarm-scheduler), [`swarm-typography`](.kiro/specs/swarm-typography), [`bat-notch-ui`](.kiro/specs/bat-notch-ui). Each has EARS requirements, a design and a task list that was ticked off during implementation.
- **Steering**: `product`, `tech` and `structure` are always included. `tauri-transparency` applies to `src-tauri/**` (overlay pitfalls) and `swarm-performance` applies to `src/engine/**` (canvas rules).
- **Hooks**: `cargo-test-on-save` runs the Rust test suite whenever a `.rs` file is saved. `spec-sync` asks the agent to re-check the swarm spec tasks and design whenever engine code changes.

## Known limitations
- Primary monitor only. The overlay follows resolution and scale changes.
- macOS builds come from CI and have not been verified on a Mac yet (transparency, notch placement).
- No recurring reminders.

## License
[MIT](LICENSE)
