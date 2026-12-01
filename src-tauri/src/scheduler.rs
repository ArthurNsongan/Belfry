//! Alarm scheduling. The pure core (`tick`, `snooze`, `complete`, `AlarmQueue`)
//! takes `now` as a parameter so it can be property-tested. `spawn_loop` wires
//! it to the app at 1 Hz.

use std::collections::VecDeque;

use crate::model::{Task, TaskStatus};

pub const WARNING_LEAD_MS: i64 = 5 * 60 * 1000;
pub const MINUTE_MS: i64 = 60 * 1000;
/// If the frontend never reports the end of a disperse animation, unblock the queue after this.
pub const SWARM_BUSY_TIMEOUT_MS: i64 = 8_000;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Transition {
    Warned(String),
    Rang(String),
}

/// Advances every task to the status implied by `now`. Statuses only move forward,
/// so calling `tick` again with the same `now` yields no transitions.
pub fn tick(tasks: &mut [Task], now: i64) -> Vec<Transition> {
    let mut out = Vec::new();
    for t in tasks.iter_mut() {
        // Notes without a due time never warn or ring.
        let Some(due) = t.due_at else { continue };
        match t.status {
            TaskStatus::Done | TaskStatus::Ringing => {}
            TaskStatus::Pending | TaskStatus::Warning if now >= due => {
                t.status = TaskStatus::Ringing;
                out.push(Transition::Rang(t.id.clone()));
            }
            TaskStatus::Pending if now >= due.saturating_sub(WARNING_LEAD_MS) => {
                t.status = TaskStatus::Warning;
                out.push(Transition::Warned(t.id.clone()));
            }
            _ => {}
        }
    }
    out
}

/// Pushes the task back by `mins` minutes from `now`.
pub fn snooze(task: &mut Task, now: i64, mins: i64) {
    task.due_at = Some(now.saturating_add(mins.max(1).saturating_mul(MINUTE_MS)));
    task.status = TaskStatus::Pending;
    task.snooze_count = task.snooze_count.saturating_add(1);
}

pub fn complete(task: &mut Task) {
    task.status = TaskStatus::Done;
}

/// Undoes `complete`. A due time already in the past is dropped (the task becomes
/// a note) so that undoing never fires an alarm straight away.
pub fn reopen(task: &mut Task, now: i64) {
    if task.status != TaskStatus::Done {
        return;
    }
    task.status = TaskStatus::Pending;
    if task.due_at.is_some_and(|d| d <= now) {
        task.due_at = None;
    }
}

/// Presents ringing tasks one at a time.
#[derive(Debug, Default)]
pub struct AlarmQueue {
    current: Option<String>,
    pending: VecDeque<String>,
    /// Set while the disperse animation of the previous alarm is running.
    busy_since: Option<i64>,
}

impl AlarmQueue {
    pub fn current(&self) -> Option<&str> {
        self.current.as_deref()
    }

    pub fn is_idle(&self) -> bool {
        self.current.is_none() && self.busy_since.is_none()
    }

    /// Queues a ringing task. Returns the id if it should be presented right now.
    pub fn push(&mut self, id: String) -> Option<String> {
        if self.current.as_deref() == Some(id.as_str()) || self.pending.contains(&id) {
            return None;
        }
        if self.is_idle() {
            self.current = Some(id.clone());
            Some(id)
        } else {
            self.pending.push_back(id);
            None
        }
    }

    /// Clears the current alarm. Returns true if `id` was the one on screen.
    pub fn clear(&mut self, id: &str, now: i64) -> bool {
        if self.current.as_deref() == Some(id) {
            self.current = None;
            self.busy_since = Some(now);
            true
        } else {
            self.remove(id);
            false
        }
    }

    /// Called when the disperse animation ends. Returns the next id to present.
    pub fn swarm_finished(&mut self) -> Option<String> {
        self.busy_since = None;
        if self.current.is_some() {
            return None;
        }
        self.current = self.pending.pop_front();
        self.current.clone()
    }

    /// Unblocks the queue if the frontend never reported the end of the animation.
    pub fn expire_busy(&mut self, now: i64) -> Option<String> {
        match self.busy_since {
            Some(t) if now - t >= SWARM_BUSY_TIMEOUT_MS => self.swarm_finished(),
            _ => None,
        }
    }

    pub fn remove(&mut self, id: &str) {
        self.pending.retain(|p| p != id);
    }

    /// The current alarm can no longer be shown (task gone): present the next one directly.
    pub fn skip_current(&mut self, id: &str) -> Option<String> {
        if self.current.as_deref() != Some(id) {
            return None;
        }
        self.current = self.pending.pop_front();
        self.current.clone()
    }
}

// ---------------------------------------------------------------------------
// Runtime loop
// ---------------------------------------------------------------------------

pub fn spawn_loop(app: tauri::AppHandle) {
    use tauri::{Emitter, Manager};

    use crate::{audio::SoundCmd, AppState};

    tauri::async_runtime::spawn(async move {
        let mut interval = tokio::time::interval(std::time::Duration::from_secs(1));
        interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
        loop {
            interval.tick().await;
            let state = app.state::<AppState>();
            let now = crate::model::now_ms();

            let (transitions, warned): (Vec<Transition>, Vec<Task>) = {
                let mut tasks = state.tasks.lock().unwrap();
                let tr = tick(&mut tasks, now);
                let warned = tr
                    .iter()
                    .filter_map(|t| match t {
                        Transition::Warned(id) => tasks.iter().find(|x| &x.id == id).cloned(),
                        _ => None,
                    })
                    .collect();
                (tr, warned)
            };

            for task in &warned {
                let _ = app.emit("task-warning", task);
            }
            if !warned.is_empty() {
                state.audio.send(SoundCmd::Sonar);
            }

            let mut to_present = Vec::new();
            {
                let mut queue = state.queue.lock().unwrap();
                for t in &transitions {
                    if let Transition::Rang(id) = t {
                        if let Some(id) = queue.push(id.clone()) {
                            to_present.push(id);
                        }
                    }
                }
                if let Some(id) = queue.expire_busy(now) {
                    to_present.push(id);
                }
            }
            for id in to_present {
                crate::present_alarm(&app, &id);
            }

            if !transitions.is_empty() {
                crate::persist_and_broadcast(&app);
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::{Priority, TaskColor};
    use proptest::prelude::*;

    fn task(id: &str, due_at: i64) -> Task {
        note_or_task(id, Some(due_at))
    }

    fn note_or_task(id: &str, due_at: Option<i64>) -> Task {
        Task {
            id: id.into(),
            title: id.into(),
            due_at,
            color: TaskColor::Amber,
            priority: Priority::Normal,
            status: TaskStatus::Pending,
            snooze_count: 0,
            created_at: 0,
        }
    }

    #[test]
    fn pending_warns_then_rings() {
        let due = 10 * MINUTE_MS;
        let mut ts = vec![task("a", due)];
        assert!(tick(&mut ts, due - WARNING_LEAD_MS - 1).is_empty());
        assert_eq!(tick(&mut ts, due - WARNING_LEAD_MS), vec![Transition::Warned("a".into())]);
        assert_eq!(ts[0].status, TaskStatus::Warning);
        assert!(tick(&mut ts, due - 1).is_empty());
        assert_eq!(tick(&mut ts, due), vec![Transition::Rang("a".into())]);
        assert_eq!(ts[0].status, TaskStatus::Ringing);
        assert!(tick(&mut ts, due + 1000).is_empty());
    }

    #[test]
    fn overdue_at_startup_rings_immediately_without_warning() {
        let mut ts = vec![task("a", 1_000)];
        assert_eq!(tick(&mut ts, 1_000_000), vec![Transition::Rang("a".into())]);
    }

    #[test]
    fn snooze_resets_to_pending() {
        let mut t = task("a", 0);
        t.status = TaskStatus::Ringing;
        snooze(&mut t, 100, 5);
        assert_eq!(t.status, TaskStatus::Pending);
        assert_eq!(t.due_at, Some(100 + 5 * MINUTE_MS));
        assert_eq!(t.snooze_count, 1);
    }

    #[test]
    fn snoozing_a_note_gives_it_a_time() {
        let mut t = note_or_task("a", None);
        snooze(&mut t, 100, 10);
        assert_eq!(t.due_at, Some(100 + 10 * MINUTE_MS));
    }

    #[test]
    fn reopen_never_rings_immediately() {
        let mut past = task("a", 50);
        complete(&mut past);
        reopen(&mut past, 100);
        assert_eq!((past.status, past.due_at), (TaskStatus::Pending, None));
        let mut ts = vec![past];
        assert!(tick(&mut ts, 100).is_empty());

        let mut future = task("b", 500);
        complete(&mut future);
        reopen(&mut future, 100);
        assert_eq!((future.status, future.due_at), (TaskStatus::Pending, Some(500)));

        let mut pending = task("c", 500);
        reopen(&mut pending, 100);
        assert_eq!(pending.status, TaskStatus::Pending, "no-op unless Done");
    }

    #[test]
    fn completed_task_is_done() {
        let mut t = task("a", 0);
        complete(&mut t);
        let mut ts = vec![t];
        assert!(tick(&mut ts, i64::MAX / 2).is_empty());
    }

    #[test]
    fn queue_presents_one_at_a_time() {
        let mut q = AlarmQueue::default();
        assert_eq!(q.push("a".into()), Some("a".into()));
        assert_eq!(q.push("b".into()), None);
        assert_eq!(q.push("b".into()), None, "deduplicated");
        assert_eq!(q.push("c".into()), None);
        assert_eq!(q.current(), Some("a"));

        assert!(q.clear("a", 0));
        assert_eq!(q.current(), None);
        // Still dispersing: nothing new is presented.
        assert_eq!(q.push("d".into()), None);
        assert_eq!(q.swarm_finished(), Some("b".into()));

        // Removing a queued id skips it.
        q.remove("c");
        assert!(q.clear("b", 0));
        assert_eq!(q.swarm_finished(), Some("d".into()));
        assert!(q.clear("d", 0));
        assert_eq!(q.swarm_finished(), None);
        assert!(q.is_idle());
    }

    #[test]
    fn queue_busy_expires() {
        let mut q = AlarmQueue::default();
        q.push("a".into());
        q.push("b".into());
        q.clear("a", 1_000);
        assert_eq!(q.expire_busy(1_000 + SWARM_BUSY_TIMEOUT_MS - 1), None);
        assert_eq!(q.expire_busy(1_000 + SWARM_BUSY_TIMEOUT_MS), Some("b".into()));
    }

    #[test]
    fn skip_current_moves_on_without_waiting() {
        let mut q = AlarmQueue::default();
        q.push("a".into());
        q.push("b".into());
        assert_eq!(q.skip_current("x"), None);
        assert_eq!(q.skip_current("a"), Some("b".into()));
        assert_eq!(q.skip_current("b"), None);
        assert!(q.is_idle());
    }

    #[test]
    fn clearing_a_queued_id_removes_it() {
        let mut q = AlarmQueue::default();
        q.push("a".into());
        q.push("b".into());
        assert!(!q.clear("b", 0));
        assert!(q.clear("a", 0));
        assert_eq!(q.swarm_finished(), None);
    }

    // ---- property tests ---------------------------------------------------

    const T_MAX: i64 = 1_000_000_000;

    fn arb_status() -> impl Strategy<Value = TaskStatus> {
        prop_oneof![
            Just(TaskStatus::Pending),
            Just(TaskStatus::Warning),
            Just(TaskStatus::Done),
        ]
    }

    /// Mix of timed tasks and notes (about 1 in 5 has no due time).
    fn arb_tasks() -> impl Strategy<Value = Vec<Task>> {
        let due = prop_oneof![4 => (0..T_MAX).prop_map(Some), 1 => Just(None)];
        prop::collection::vec((due, arb_status()), 0..20).prop_map(|v| {
            v.into_iter()
                .enumerate()
                .map(|(i, (due, st))| {
                    let mut t = note_or_task(&i.to_string(), due);
                    t.status = st;
                    t
                })
                .collect()
        })
    }

    proptest! {
        #[test]
        fn nothing_rings_before_due(mut tasks in arb_tasks(), now in 0..T_MAX) {
            let before: Vec<Task> = tasks.clone();
            for tr in tick(&mut tasks, now) {
                if let Transition::Rang(id) = tr {
                    let t = before.iter().find(|t| t.id == id).unwrap();
                    prop_assert!(t.due_at.is_some_and(|d| now >= d));
                }
            }
            for t in &tasks {
                if t.status == TaskStatus::Ringing {
                    prop_assert!(t.due_at.is_some_and(|d| now >= d));
                }
            }
        }

        #[test]
        fn notes_never_warn_or_ring(mut tasks in arb_tasks(), mut times in prop::collection::vec(0..T_MAX, 1..20)) {
            times.sort();
            for now in times {
                for tr in tick(&mut tasks, now) {
                    let id = match &tr { Transition::Warned(id) | Transition::Rang(id) => id };
                    prop_assert!(tasks.iter().find(|t| &t.id == id).unwrap().due_at.is_some());
                }
            }
        }

        #[test]
        fn tick_is_idempotent(mut tasks in arb_tasks(), now in 0..T_MAX) {
            tick(&mut tasks, now);
            let snapshot = tasks.clone();
            prop_assert!(tick(&mut tasks, now).is_empty());
            prop_assert_eq!(tasks, snapshot);
        }

        #[test]
        fn overdue_tasks_ring_exactly_once(
            mut tasks in arb_tasks(),
            mut times in prop::collection::vec(0..T_MAX, 1..30),
        ) {
            times.sort();
            let last = *times.last().unwrap();
            let mut rang = std::collections::HashMap::<String, usize>::new();
            for now in times {
                for tr in tick(&mut tasks, now) {
                    if let Transition::Rang(id) = tr {
                        *rang.entry(id).or_default() += 1;
                    }
                }
            }
            for t in &tasks {
                let n = rang.get(&t.id).copied().unwrap_or(0);
                match t.due_at {
                    _ if t.status == TaskStatus::Done => prop_assert_eq!(n, 0),
                    Some(due) if due <= last => prop_assert_eq!(n, 1, "task {} due {} last {}", t.id, due, last),
                    _ => prop_assert_eq!(n, 0),
                }
            }
        }

        #[test]
        fn snooze_pushes_due_after_now(due in 0..T_MAX, now in 0..T_MAX, mins in 1i64..240) {
            let mut t = task("a", due);
            t.status = TaskStatus::Ringing;
            snooze(&mut t, now, mins);
            prop_assert!(t.due_at.is_some_and(|d| d >= now + mins * MINUTE_MS));
            prop_assert_eq!(t.status, TaskStatus::Pending);
        }

        #[test]
        fn done_never_rings(due in 0..T_MAX, mut times in prop::collection::vec(0..T_MAX, 1..20)) {
            times.sort();
            let mut ts = vec![task("a", due)];
            complete(&mut ts[0]);
            for now in times {
                prop_assert!(tick(&mut ts, now).is_empty());
            }
            prop_assert_eq!(ts[0].status, TaskStatus::Done);
        }
    }
}
