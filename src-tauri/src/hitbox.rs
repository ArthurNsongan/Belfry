//! Click-through control. The overlay ignores the cursor everywhere except inside
//! the hit regions reported by the frontend (logical CSS pixels, window-relative).

use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct Rect {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

impl Rect {
    pub fn contains(&self, px: f64, py: f64) -> bool {
        self.w > 0.0 && self.h > 0.0 && px >= self.x && px < self.x + self.w && py >= self.y && py < self.y + self.h
    }
}

pub fn point_in_any(regions: &[Rect], x: f64, y: f64) -> bool {
    regions.iter().any(|r| r.contains(x, y))
}

/// Converts a physical screen cursor position into window-relative logical pixels.
pub fn to_logical(cursor: (f64, f64), window_origin: (f64, f64), scale: f64) -> (f64, f64) {
    let s = if scale > 0.0 { scale } else { 1.0 };
    ((cursor.0 - window_origin.0) / s, (cursor.1 - window_origin.1) / s)
}

pub type SharedRegions = Arc<Mutex<Vec<Rect>>>;

/// Covers the primary monitor without real fullscreen (which would create a
/// separate Space on macOS). One pixel short of the full height so Windows does
/// not treat the overlay as a fullscreen app and hide the taskbar.
/// Returns true if the window geometry changed.
pub fn fit_to_primary_monitor(window: &tauri::WebviewWindow) -> tauri::Result<bool> {
    use tauri::{PhysicalPosition, PhysicalSize};

    let Some(m) = window.primary_monitor()?.or(window.current_monitor()?) else {
        return Ok(false);
    };
    let pos = *m.position();
    let size = PhysicalSize::new(m.size().width, m.size().height.saturating_sub(1));
    let (cur_pos, cur_size) = (window.outer_position()?, window.outer_size()?);
    if cur_pos == PhysicalPosition::new(pos.x, pos.y) && cur_size == size {
        return Ok(false);
    }
    window.set_position(PhysicalPosition::new(pos.x, pos.y))?;
    window.set_size(size)?;
    Ok(true)
}

/// Polls the cursor every 40 ms and toggles click-through only when the state changes.
/// Emits `notch-hover { inside }` on change, because the webview receives no mouse
/// events while click-through is on.
pub fn spawn(window: tauri::WebviewWindow, regions: SharedRegions) {
    use tauri::Emitter;

    std::thread::Builder::new()
        .name("belfry-hitbox".into())
        .spawn(move || {
            let mut last_inside: Option<bool> = None;
            // Start fully click-through.
            let _ = window.set_ignore_cursor_events(true);
            for tick in 0u64.. {
                std::thread::sleep(Duration::from_millis(40));
                // Follow resolution / scaling / primary-monitor changes (every ~2 s).
                if tick % 50 == 49 {
                    if let Err(e) = fit_to_primary_monitor(&window) {
                        eprintln!("[belfry] refit failed: {e}");
                    }
                }
                let (Ok(cursor), Ok(origin), Ok(scale)) =
                    (window.cursor_position(), window.outer_position(), window.scale_factor())
                else {
                    continue;
                };
                let (x, y) = to_logical((cursor.x, cursor.y), (origin.x as f64, origin.y as f64), scale);
                let inside = point_in_any(&regions.lock().unwrap(), x, y);
                if last_inside != Some(inside) {
                    if window.set_ignore_cursor_events(!inside).is_ok() {
                        last_inside = Some(inside);
                    }
                    let _ = window.emit("notch-hover", serde_json::json!({ "inside": inside }));
                }
            }
        })
        .expect("spawn hitbox thread");
}

#[cfg(test)]
mod tests {
    use super::*;
    use proptest::prelude::*;

    #[test]
    fn edges() {
        let r = Rect { x: 10.0, y: 0.0, w: 100.0, h: 30.0 };
        assert!(r.contains(10.0, 0.0));
        assert!(r.contains(109.9, 29.9));
        assert!(!r.contains(110.0, 10.0));
        assert!(!r.contains(9.9, 10.0));
        assert!(!r.contains(50.0, 30.0));
    }

    #[test]
    fn empty_rect_contains_nothing() {
        let r = Rect { x: 0.0, y: 0.0, w: 0.0, h: 10.0 };
        assert!(!r.contains(0.0, 0.0));
        assert!(!point_in_any(&[], 0.0, 0.0));
    }

    #[test]
    fn logical_conversion() {
        assert_eq!(to_logical((300.0, 150.0), (100.0, 50.0), 2.0), (100.0, 50.0));
        assert_eq!(to_logical((10.0, 10.0), (0.0, 0.0), 0.0), (10.0, 10.0));
    }

    proptest! {
        #[test]
        fn center_is_inside(x in -5000.0..5000.0f64, y in -5000.0..5000.0f64, w in 1.0..2000.0f64, h in 1.0..2000.0f64) {
            let r = Rect { x, y, w, h };
            prop_assert!(r.contains(x + w / 2.0, y + h / 2.0));
            prop_assert!(!r.contains(x + w, y));
            prop_assert!(!r.contains(x - 0.5, y));
        }
    }
}
