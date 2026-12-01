# Requirements: Bat-Notch UI

## Introduction
The Bat-Notch is the always-visible home of the reminders: a small gothic pill at the top center of the screen, inside a transparent click-through overlay.

## Requirement 1: Overlay window
1. THE app SHALL use one transparent, undecorated, always-on-top window covering the primary monitor, hidden from the taskbar, without shadow.
2. THE desktop SHALL stay clickable everywhere except inside the current hit regions.
3. THE hit regions SHALL be: the notch (collapsed or expanded); during an alarm, also the title box and the buttons.
4. THE backend SHALL toggle click-through only when the cursor enters or leaves a hit region.

## Requirement 2: Collapsed notch
1. THE notch SHALL be a black pill with gothic trim, `border-radius: 0 0 18px 18px`, centered at the top.
2. THE notch SHALL show one hanging SVG bat per pending task (5 max), sized by priority, breathing and blinking with CSS animations.
3. THE notch SHALL show a counter like `3 tasks • 14:30` (count and next due time).
4. WHEN a task is in Warning THEN its bat SHALL fidget and sonar rings SHALL spill out of the notch.

## Requirement 3: Expanded notch
1. WHEN the cursor hovers the notch THEN it SHALL expand with a spring animation.
2. THE expanded notch SHALL list tasks with live countdowns, and each row SHALL offer Done and Delete.
3. THE expanded notch SHALL include a quick form: title, "in N min" or a clock time, color, priority.
4. THE expanded notch SHALL include a "Summon swarm" button that triggers a test swarm.
5. WHEN the global shortcut `CmdOrCtrl+Shift+B` is pressed THEN the notch SHALL expand and the title field SHALL get focus.
6. WHEN the cursor leaves and no field is focused THEN the notch SHALL collapse after a short delay.

## Requirement 4: Browser mock
1. WHEN `__TAURI_INTERNALS__` is absent THEN `ipc.ts` SHALL use an in-memory mock that implements the same commands and events, including a 1 Hz scheduler, so the UI can be demoed in a plain browser.
