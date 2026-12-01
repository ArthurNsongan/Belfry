---
inclusion: always
---

# Tech stack

## Desktop shell
- Tauri v2 (Rust). Plugins: `tauri-plugin-global-shortcut`, `tauri-plugin-notification`.
- Rust crates: `tokio` (scheduler loop), `chrono`, `serde`/`serde_json`, `uuid`, `rodio` (exact version pinned) for synthesized audio. Dev: `proptest`.

## Frontend
- Vite + React 19 + TypeScript. Package manager: **npm** (no pnpm on the dev machine).
- Plain CSS, no Tailwind. Fonts via `@fontsource` packages so they are bundled for offline use:
  "UnifrakturMaguntia" for titles, "Cinzel" for UI.
- Swarm rendering on a single `<canvas>` 2D context. No WebGL dependency.

## Commands
- `npm install` then `npm run dev` runs the frontend alone with a browser IPC mock.
- `npx tauri dev` runs the full desktop app.
- `cargo test` in `src-tauri/` runs unit and property tests.
- `npm run build` runs the typecheck and the Vite build.

## Rules
- The Rust scheduler is the source of truth for task state. The frontend only renders and sends commands.
- Keep scheduler logic pure (`tick`, `snooze`, `complete` take `now` as a parameter) so it can be property-tested.
- Times cross the IPC boundary as integer milliseconds since the Unix epoch, UTC.
- Never block the main thread. Audio runs on its own thread because `rodio`'s output stream is not `Send`.
