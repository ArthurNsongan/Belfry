# Tasks: Alarm Scheduler

- [x] 1. Define the task model in `model.rs` (serde camelCase, `NewTask` validation) — _Req 1_
- [x] 2. Implement pure `tick`, `snooze`, `complete` in `scheduler.rs` — _Req 2, 3_
- [x] 3. Unit tests for transitions, overdue-at-startup, snooze, complete — _Req 2, 3_
- [x] 4. Property tests (proptest) for the five scheduler invariants — _Req 2, 3_
- [x] 5. `AlarmQueue` with push / clear / swarm_finished / remove / skip_current / expire_busy, plus unit tests — _Req 4_
- [x] 6. Atomic JSON store with corrupt-file fallback, plus round-trip tests — _Req 5_
- [x] 7. Audio thread with sonar, flutter and bell synthesis; alarm repeat loop — _Req 6_ (synthesis unit-tested; playback not verified by ear)
- [x] 8. Tokio 1 Hz loop emitting `task-warning`, `alarm-fired`, `alarm-cleared`, `tasks-changed` — _Req 2, 4_
- [x] 9. IPC commands `list_tasks`, `add_task`, `complete_task`, `snooze_task`, `delete_task`, `trigger_test_swarm`, `set_hit_regions`, `swarm_finished` — _Req 1, 3, 4_
- [x] 10. `cargo test` green (25 tests)
