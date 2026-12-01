---
inclusion: always
---

# Project structure

```
Belfry/
├─ .kiro/
│  ├─ steering/          product, tech, structure (+ fileMatch guides)
│  ├─ specs/             alarm-scheduler, swarm-typography, bat-notch-ui
│  └─ hooks/             cargo-test-on-save, spec-sync
├─ src-tauri/            Rust backend
│  ├─ src/
│  │  ├─ main.rs         calls belfry_lib::run()
│  │  ├─ lib.rs          setup, tray, shortcut, IPC commands
│  │  ├─ model.rs        Task, TaskColor, Priority, TaskStatus
│  │  ├─ scheduler.rs    pure tick/snooze/complete + tokio loop + alarm queue
│  │  ├─ store.rs        tasks.json, atomic writes
│  │  ├─ hitbox.rs       click-through polling thread + pure hit test
│  │  └─ audio.rs        rodio thread, synthesized sounds
│  ├─ capabilities/default.json
│  └─ tauri.conf.json
├─ src/                  React frontend
│  ├─ types/task.ts      mirror of the Rust model
│  ├─ ipc.ts             invoke/listen wrapper + browser mock
│  ├─ App.tsx            idle | expanded | swarming | dispersing
│  ├─ components/        BatNotch, SwarmCanvas
│  ├─ engine/            spriteCache, textSampler, batPhysics
│  └─ styles.css
├─ scripts/              swarm-check.mjs (headless Chrome), webview-eval.mjs (CDP into WebView2), win-probe.ps1
└─ .github/workflows/build.yml
```

## Conventions
- Rust: one module per concern, pure functions with `#[cfg(test)] mod tests` beside them.
- TypeScript: strict mode. Engine code in `src/engine/` has no React imports.
- IPC event names are kebab-case: `tasks-changed`, `task-warning`, `alarm-fired`, `alarm-cleared`, `expand-notch`, `summon-test`.
- IPC command names are snake_case and match Rust function names.
