# Design: Alarm Scheduler

## Modules
| Module | Responsibility |
|---|---|
| `model.rs` | `Task`, `TaskColor`, `Priority`, `TaskStatus`, `NewTask` (serde, camelCase on the wire) |
| `scheduler.rs` | Pure `tick`, `snooze`, `complete`; `AlarmQueue`; tokio loop `spawn_loop` |
| `store.rs` | `load(path) -> Vec<Task>`, `save(path, &[Task])` with temp file + rename |
| `audio.rs` | `AudioHandle(Sender<SoundCmd>)`, dedicated thread owning the rodio stream |

## Pure core
```rust
pub enum Transition { Warned(String), Rang(String) }
pub const WARNING_LEAD_MS: i64 = 5 * 60 * 1000;
pub fn tick(tasks: &mut [Task], now: i64) -> Vec<Transition>;
pub fn snooze(task: &mut Task, now: i64, mins: i64);
pub fn complete(task: &mut Task);
```
`tick` is idempotent for a fixed `now`: it only changes a task whose status is behind what `now` implies, and each status only moves forward (Pending → Warning → Ringing). A task overdue at startup goes straight from Pending to Ringing, which yields one `Rang` and no `Warned`.

## Shared state
`AppState { tasks: Mutex<Vec<Task>>, queue: Mutex<AlarmQueue>, data_path, audio, hit_regions }`.

`AlarmQueue { current: Option<String>, pending: VecDeque<String>, swarm_busy: bool }`:
- `push(id)`: if `current` is none and the swarm is idle, the task becomes current and the loop emits `alarm-fired`; otherwise the id is queued (deduplicated).
- `clear(id)`: if `id == current`, sets `current = None`, `swarm_busy = true` (disperse animation running), emits `alarm-cleared`.
- `swarm_finished()`: sets `swarm_busy = false`, pops the next id and fires it.
- `remove(id)`: drops an id from the pending queue (Done/Delete on a queued task).

## Loop (1 Hz)
1. Lock tasks, `tick(now)`, collect transitions.
2. For each `Warned`: emit `task-warning`, play `Sonar`.
3. For each `Rang`: push to queue. If it became current: emit `alarm-fired { task }`, start `AlarmLoop`, send an OS notification.
4. If anything changed: save and emit `tasks-changed`.

## Audio
Sounds are pre-synthesized once into `Vec<f32>` at 44.1 kHz mono and played through `rodio::buffer::SamplesBuffer`.
- **Sonar chirp**: 180 ms sine, exponential frequency sweep 2 kHz → 6 kHz, attack 5 ms, exponential decay, three echoes at −8 dB steps.
- **Wing flutter**: 12 bursts of white noise through a one-pole low-pass (~900 Hz), each 25 ms with a 40 ms period and random jitter.
- **Bell toll**: partials at 0.5, 1, 1.183, 1.506, 2, 2.514, 3.011 × 220 Hz, each decaying exponentially with its own time constant, 3.5 s total.
- `AlarmLoop`: the thread plays bell + flutter, then waits 4 s on `recv_timeout`. `Stop` breaks the loop.

## Startup and robustness
- `store::load` resets `Ringing`/`Warning` to `Pending`, so a task that was ringing when the app quit rings again on the next start.
- `AlarmQueue::expire_busy`: if the frontend never calls `swarm_finished` within 8 s of a clear, the queue unblocks on its own.
- `AlarmQueue::skip_current`: if the task to present was deleted while queued, the next one is presented directly.
- The test swarm uses the reserved id `__test_swarm__` and goes through the same queue.

## Error handling
- Store errors are logged with `eprintln!` and never panic.
- Audio init failure leaves the thread draining commands without playing.

## Testing
Unit tests and `proptest` in `scheduler.rs`:
- nothing rings before `due_at`
- a repeated `tick` at the same `now` yields no new transitions
- every overdue task rings exactly once over any increasing time sequence
- `snooze` gives `due_at >= now + mins`
- a Done task never rings
