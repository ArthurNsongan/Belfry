---
inclusion: always
---

# Product: Belfry

Belfry is a desktop reminder app for Kiroween 2026 (Costume Contest category).

## Concept
- A small black "Bat-Notch" hangs at the top center of the screen. Each pending reminder is a bat sleeping upside down inside it.
- When a reminder comes due, hundreds of bats burst in from all four screen edges and spell the task title in bioluminescent light.
- Clicking **Done** or **Snooze 5m** (or pressing Esc to snooze) sends the swarm back into the notch.

## Principles
- The overlay must never get in the way: the desktop stays clickable everywhere except on the notch and, during an alarm, the title box and its buttons.
- The spooky costume is the UI. Gothic type, amber / spectral / blood glows, synthesized sonar and bell sounds. No stock assets.
- Offline first. Fonts are bundled, sounds are synthesized, tasks live in a local JSON file.

## Users and flows
- Add a task from the expanded notch: title, "in N min" or a clock time, color.
- Five minutes before due, the task's bat gets restless and sonar rings leak out of the notch (Warning).
- At due time the swarm forms the title and a sound repeats every ~4 s until Done or Snooze.
- Several alarms at once are queued and shown one by one.
- Global shortcut `CmdOrCtrl+Shift+B` expands the notch. A tray menu offers New task, Summon test swarm, Quit.

## Language
All UI text, README and specs are in English.

## Out of scope (MVP)
Multi-monitor, recurring tasks, macOS signing/notarization, cloud sync.
