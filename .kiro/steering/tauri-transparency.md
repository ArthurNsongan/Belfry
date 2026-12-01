---
inclusion: fileMatch
fileMatchPattern: 'src-tauri/**'
---

# Tauri transparent overlay rules

- `app.macOSPrivateApi: true` in `tauri.conf.json` and the `macos-private-api` feature on the `tauri` crate are both required for a transparent window on macOS.
- The window is `transparent`, `decorations: false`, `alwaysOnTop`, `skipTaskbar`, `shadow: false`, `resizable: false`, and starts `visible: false`. Show it only after it has been positioned and sized.
- Do not use real fullscreen. Size the window to the logical size of `primary_monitor()`. Fullscreen on macOS creates a separate Space.
- Click-through: call `set_ignore_cursor_events` **only when the desired state changes**. Calling it every poll causes DWM flicker on Windows.
- Coordinates: `cursor_position()` and `outer_position()` are physical pixels. Subtract the window origin, divide by `scale_factor()`, then compare against the logical CSS-pixel rectangles sent by the frontend.
- `html`, `body` and `#root` must have a transparent background, or the overlay turns black on Windows.
