# Design: Bat-Notch UI

## App state machine (`App.tsx`)
```
idle ──hover/shortcut──► expanded ──leave──► idle
  │                         │
  └──── alarm-fired ────────┴──► swarming ──Done/Snooze──► dispersing ──finished──► idle
```
- `alarm-fired { task }` always wins: the notch collapses and the swarm takes over.
- On `dispersing → idle` the frontend calls `swarm_finished`, and the backend may immediately fire the next queued alarm.

## Hit regions
- `App` keeps refs to the notch element and, during a swarm, to the title box and button bar.
- A `ResizeObserver` + state changes recompute `getBoundingClientRect()` for each, padded by 6 px, and send them with `set_hit_regions([{x,y,w,h}])` (CSS pixels). Sends are deduplicated by JSON comparison.
- While the swarm is converging or dispersing, only the notch is a hit region, so the user can keep working.

## Rust `hitbox.rs`
- Thread loop, 40 ms sleep: `cursor_position()` (physical, screen) minus `outer_position()`, divided by `scale_factor()`, then `point_in_any(regions, x, y)`.
- Keeps `last_ignore: Option<bool>`; calls `set_ignore_cursor_events(!inside)` only on change.
- Also emits `notch-hover { inside }` on change, because the webview does not receive mouse events while click-through is on. The frontend uses it to expand/collapse.
- Every ~2 s it re-fits the window to the primary monitor (position + size − 1 px of height so Windows does not treat it as a fullscreen app and hide the taskbar). Found during testing: the user's display changed from 2400×1350 @125% to 1920×1080 mid-session, and the overlay kept the stale size.

## Keyboard and focus
- An alarm never calls `set_focus()`. A first version did, together with `autoFocus` on Done, and the user's normal typing and clicking dismissed alarms within seconds.
- Esc is registered as a **global shortcut only while an alarm is on screen** (`present_alarm` registers it, `clear_alarm` unregisters it). The handler snoozes the queue's current alarm for 5 minutes.
- `CmdOrCtrl+Shift+B` (always registered) emits `expand-notch` and focuses the window so the title field can take input.

## BatNotch component
- Collapsed: 220 × 34 px. Expanded: 380 px wide, height auto (max 70vh), spring via `cubic-bezier(.34,1.56,.64,1)` on width/height/border-radius.
- Bats: inline SVG `<symbol id="bat-hang">` reused with `<use>`. Size: Low 14 px, Normal 18 px, High 22 px. Each bat gets a `data-task-id` so the swarm can read its screen position.
- Animations: `breathe` (scaleY 1 → 1.06, 3 s), `blink` (eyes opacity, random delay), `fidget` (rotate ±12°, 0.4 s) for Warning, `sonar` rings (pseudo elements, scale 0.4 → 2.4, fade).
- Form: title input, a mode toggle "in" (minutes number) / "at" (time input), color swatches, priority select, Add button. Enter submits.

## Styling
- Fonts: Cinzel (UI), UnifrakturMaguntia (titles and the notch logo), bundled via `@fontsource`.
- Palette: notch `#07060a`, trim `#3a2a4a`, text `#d9cbe8`, amber `#ffb347`, spectral `#7df9ff`, blood `#ff3b3b`.
