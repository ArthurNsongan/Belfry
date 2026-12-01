use serde::{Deserialize, Serialize};

pub const MAX_TITLE_CHARS: usize = 80;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum TaskColor {
    Amber,
    Spectral,
    Blood,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum Priority {
    Low,
    Normal,
    High,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
pub enum TaskStatus {
    Pending,
    Warning,
    Ringing,
    Done,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Task {
    pub id: String,
    pub title: String,
    /// Milliseconds since the Unix epoch, UTC. `None` = a note without alarm.
    #[serde(default)]
    pub due_at: Option<i64>,
    pub color: TaskColor,
    pub priority: Priority,
    pub status: TaskStatus,
    pub snooze_count: u32,
    pub created_at: i64,
}

/// Payload of the `add_task` command.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewTask {
    pub title: String,
    #[serde(default)]
    pub due_at: Option<i64>,
    pub color: TaskColor,
    pub priority: Priority,
}

/// Payload of the `update_task` command. Absent fields are left unchanged;
/// `dueAt: null` removes the alarm.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskPatch {
    pub title: Option<String>,
    #[serde(default, deserialize_with = "double_option")]
    pub due_at: Option<Option<i64>>,
    pub color: Option<TaskColor>,
    pub priority: Option<Priority>,
}

/// Distinguishes a missing field (`None`) from an explicit `null` (`Some(None)`).
fn double_option<'de, D: serde::Deserializer<'de>>(d: D) -> Result<Option<Option<i64>>, D::Error> {
    Option::<i64>::deserialize(d).map(Some)
}

pub fn clean_title(raw: &str) -> Result<String, String> {
    let title: String = raw.trim().chars().take(MAX_TITLE_CHARS).collect();
    if title.is_empty() {
        return Err("Title must not be empty".into());
    }
    Ok(title)
}

impl TaskPatch {
    /// Applies the patch. A new due time re-arms the reminder.
    pub fn apply(self, task: &mut Task) -> Result<(), String> {
        if let Some(t) = &self.title {
            task.title = clean_title(t)?;
        }
        if let Some(due) = self.due_at {
            task.due_at = due;
            if task.status != TaskStatus::Done {
                task.status = TaskStatus::Pending;
            }
        }
        if let Some(c) = self.color {
            task.color = c;
        }
        if let Some(p) = self.priority {
            task.priority = p;
        }
        Ok(())
    }
}

impl NewTask {
    /// Validates the input and builds a pending task.
    pub fn into_task(self, now: i64) -> Result<Task, String> {
        let title = clean_title(&self.title)?;
        Ok(Task {
            id: uuid::Uuid::new_v4().to_string(),
            title,
            due_at: self.due_at,
            color: self.color,
            priority: self.priority,
            status: TaskStatus::Pending,
            snooze_count: 0,
            created_at: now,
        })
    }
}

pub fn now_ms() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn new(title: &str) -> NewTask {
        NewTask { title: title.into(), due_at: Some(10), color: TaskColor::Amber, priority: Priority::Normal }
    }

    #[test]
    fn note_without_time_round_trips_and_old_files_load() {
        let mut n = new("note");
        n.due_at = None;
        let t = n.into_task(0).unwrap();
        let json = serde_json::to_string(&t).unwrap();
        assert!(json.contains("\"dueAt\":null"));
        let back: Task = serde_json::from_str(&json).unwrap();
        assert_eq!(back.due_at, None);
        // Files written before notes existed have a plain number.
        let old = json.replace("\"dueAt\":null", "\"dueAt\":42");
        assert_eq!(serde_json::from_str::<Task>(&old).unwrap().due_at, Some(42));
    }

    #[test]
    fn patch_distinguishes_missing_and_null() {
        let mut t = new("a").into_task(0).unwrap();
        let keep: TaskPatch = serde_json::from_str(r#"{"title":"b"}"#).unwrap();
        keep.apply(&mut t).unwrap();
        assert_eq!((t.title.as_str(), t.due_at), ("b", Some(10)));
        let clear: TaskPatch = serde_json::from_str(r#"{"dueAt":null}"#).unwrap();
        clear.apply(&mut t).unwrap();
        assert_eq!(t.due_at, None);
        t.status = TaskStatus::Ringing;
        let set: TaskPatch = serde_json::from_str(r#"{"dueAt":99}"#).unwrap();
        set.apply(&mut t).unwrap();
        assert_eq!((t.due_at, t.status), (Some(99), TaskStatus::Pending));
        let blank: TaskPatch = serde_json::from_str(r#"{"title":"  "}"#).unwrap();
        assert!(blank.apply(&mut t).is_err());
    }

    #[test]
    fn rejects_blank_titles() {
        assert!(new("").into_task(0).is_err());
        assert!(new("   \t ").into_task(0).is_err());
    }

    #[test]
    fn trims_and_truncates() {
        let t = new("  hi  ").into_task(0).unwrap();
        assert_eq!(t.title, "hi");
        let long = "x".repeat(200);
        assert_eq!(new(&long).into_task(0).unwrap().title.chars().count(), MAX_TITLE_CHARS);
    }

    #[test]
    fn serializes_camel_case() {
        let t = new("a").into_task(5).unwrap();
        let json = serde_json::to_string(&t).unwrap();
        assert!(json.contains("\"dueAt\":10"));
        assert!(json.contains("\"snoozeCount\":0"));
        assert!(json.contains("\"status\":\"Pending\""));
    }
}
