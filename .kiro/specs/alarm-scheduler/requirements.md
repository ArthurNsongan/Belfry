# Requirements: Alarm Scheduler

## Introduction
The Rust scheduler owns task state. It decides when a task enters Warning and Ringing, persists tasks, drives audio, and tells the frontend what to show.

## Requirement 1: Task model
**User story:** As a user, I want each reminder to have a title, a due time, a color and a priority, so the swarm can show it the way I chose.

1. THE system SHALL store each task with `id`, `title`, `due_at` (ms since epoch, UTC), `color` (Amber | Spectral | Blood), `priority` (Low | Normal | High), `status` (Pending | Warning | Ringing | Done), `snooze_count` and `created_at`.
2. WHEN a task is added with an empty or whitespace-only title THEN THE system SHALL reject it with an error.
3. WHEN a task is added THEN THE system SHALL trim the title and truncate it to 80 characters.

## Requirement 2: State transitions
**User story:** As a user, I want a heads-up before a reminder fires and an alarm exactly at due time.

1. WHEN `now >= due_at - 5 min` AND `now < due_at` AND the task is Pending THEN THE system SHALL move it to Warning.
2. WHEN `now >= due_at` AND the task is Pending or Warning THEN THE system SHALL move it to Ringing.
3. THE system SHALL NOT move any task to Ringing before its `due_at`.
4. WHEN `tick` is called twice with the same `now` THEN the second call SHALL produce no transitions.
5. WHEN a task is Done THEN THE system SHALL never move it to Ringing.
6. WHEN the app starts and a task is already overdue THEN THE system SHALL ring it immediately, exactly once.

## Requirement 3: Snooze and complete
1. WHEN the user snoozes a task for `m` minutes at `now` THEN THE system SHALL set `due_at >= now + m min`, set status Pending, and increment `snooze_count`.
2. WHEN the user completes a task THEN THE system SHALL set status Done and stop its sound.
3. WHEN the user deletes a task THEN THE system SHALL remove it from storage.

## Requirement 4: Alarm queue
1. WHILE an alarm is shown, WHEN another task starts ringing THEN THE system SHALL queue it.
2. WHEN the current alarm is cleared (Done or Snooze) and the swarm has finished THEN THE system SHALL present the next queued alarm.

## Requirement 5: Persistence
1. THE system SHALL save tasks to `app_data_dir()/tasks.json` after every change.
2. THE system SHALL write atomically (temp file then rename) so a crash never leaves a half-written file.
3. WHEN the file is missing or corrupt THEN THE system SHALL start with an empty list and not crash.

## Requirement 6: Audio
1. WHEN a task enters Warning THEN THE system SHALL play the sonar chirp once.
2. WHILE an alarm is active THEN THE system SHALL play the bell toll followed by the wing flutter every ~4 s.
3. WHEN the alarm is cleared THEN THE system SHALL stop the repeating sound.
4. IF no audio device is available THEN THE system SHALL keep running silently.
