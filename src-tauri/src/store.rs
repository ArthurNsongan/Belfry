//! Task persistence: a JSON file written atomically (temp file, then rename).

use std::fs;
use std::io::Write;
use std::path::Path;

use crate::model::{Task, TaskStatus};

/// Loads tasks. A missing or corrupt file yields an empty list.
/// Tasks saved while ringing are reset to Pending so they ring again on startup.
pub fn load(path: &Path) -> Vec<Task> {
    let Ok(bytes) = fs::read(path) else {
        return Vec::new();
    };
    match serde_json::from_slice::<Vec<Task>>(&bytes) {
        Ok(mut tasks) => {
            for t in &mut tasks {
                if matches!(t.status, TaskStatus::Ringing | TaskStatus::Warning) {
                    t.status = TaskStatus::Pending;
                }
            }
            tasks
        }
        Err(e) => {
            eprintln!("[belfry] tasks file is corrupt ({e}), starting empty");
            let _ = fs::rename(path, path.with_extension("json.corrupt"));
            Vec::new()
        }
    }
}

pub fn save(path: &Path, tasks: &[Task]) -> std::io::Result<()> {
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir)?;
    }
    let tmp = path.with_extension("json.tmp");
    {
        let mut f = fs::File::create(&tmp)?;
        f.write_all(&serde_json::to_vec_pretty(tasks)?)?;
        f.sync_all()?;
    }
    // On Windows and Unix, rename over an existing file replaces it.
    fs::rename(&tmp, path)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::{Priority, TaskColor};

    fn task(id: &str, status: TaskStatus) -> Task {
        Task {
            id: id.into(),
            title: format!("task {id}"),
            due_at: Some(42),
            color: TaskColor::Spectral,
            priority: Priority::High,
            status,
            snooze_count: 2,
            created_at: 1,
        }
    }

    #[test]
    fn round_trip() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("nested").join("tasks.json");
        let tasks = vec![task("a", TaskStatus::Pending), task("b", TaskStatus::Done)];
        save(&path, &tasks).unwrap();
        save(&path, &tasks).unwrap(); // overwrite works
        assert_eq!(load(&path), tasks);
        assert!(!path.with_extension("json.tmp").exists());
    }

    #[test]
    fn ringing_is_reset_on_load() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("tasks.json");
        save(&path, &[task("a", TaskStatus::Ringing)]).unwrap();
        assert_eq!(load(&path)[0].status, TaskStatus::Pending);
    }

    #[test]
    fn missing_or_corrupt_is_empty() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("tasks.json");
        assert!(load(&path).is_empty());
        fs::write(&path, b"{not json").unwrap();
        assert!(load(&path).is_empty());
    }
}
