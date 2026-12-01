# Requirements: Swarm Typography

## Introduction
When an alarm fires, a swarm of bats flies in and forms the task title in glowing letters, then flies back into the notch when the user dismisses it.

## Requirement 1: Text formation
**User story:** As a user, I want to read the reminder from across the room.

1. WHEN an alarm fires THEN THE swarm SHALL form the task title centered on screen.
2. THE sampler SHALL produce at most 400 target points (typically 220–400), using the finest sampling step that stays under the cap for the title.
3. WHEN the title is too wide for one line THEN THE sampler SHALL wrap it on at most 2 lines and shrink the font to fit 80% of the screen width.
4. THE formed text SHALL be legible: about 75% of bats sit on letter points, the rest orbit the text's bounding box.

## Requirement 2: Motion
1. WHEN the swarm spawns THEN bats SHALL start off-screen on all four edges. Bats that were sleeping in the notch SHALL start from their real on-screen position.
2. WHILE converging, each bat SHALL use arrive steering: desired speed proportional to `min(1, d / slowRadius)`, bounded steering force, plus a small swirl.
3. WHILE formed, letter bats SHALL hover with light sine noise and slower wing beats.
4. WHEN the text is formed THEN the bats SHALL light up in a wave from left to right (delay proportional to x).
5. WHEN the user clicks Done or Snooze THEN bats SHALL be pulled toward the notch, shrink and fade, and the frontend SHALL call `swarm_finished` once all are gone.

## Requirement 3: Controls
1. WHILE the swarm is formed THEN THE UI SHALL show spectral **Done** and **Snooze 5m** buttons under the text.
2. WHEN the user presses Esc during an alarm THEN THE system SHALL snooze the task for 5 minutes.
3. THE alarm SHALL NOT take keyboard focus, AND the buttons SHALL ignore clicks for 800 ms after they appear, so typing or clicking in another app cannot dismiss it by accident.

## Requirement 4: Performance
1. THE swarm SHALL render at 55 FPS or more with 400 bats at 1080p.
2. THE render loop SHALL run only while a swarm is active.
3. THE canvas SHALL be sharp on HiDPI screens (devicePixelRatio aware).
