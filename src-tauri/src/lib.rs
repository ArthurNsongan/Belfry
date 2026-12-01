mod audio;
mod hitbox;
mod model;
mod scheduler;
mod store;

use std::path::PathBuf;
use std::sync::{Arc, Mutex};

use chrono::{Local, TimeZone, Timelike};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Emitter, Manager, State, WebviewWindow};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers};
use tauri_plugin_notification::NotificationExt;

use audio::{AudioHandle, SoundCmd};
use hitbox::{Rect, SharedRegions};
use model::{now_ms, NewTask, Priority, Task, TaskColor, TaskPatch, TaskStatus};
use scheduler::AlarmQueue;

pub const TEST_TASK_ID: &str = "__test_swarm__";
const SHORTCUT: &str = "CmdOrCtrl+Shift+B";
const ESCAPE: &str = "Escape";

pub struct AppState {
    pub tasks: Mutex<Vec<Task>>,
    pub queue: Mutex<AlarmQueue>,
    pub test_task: Mutex<Option<Task>>,
    pub data_path: PathBuf,
    pub audio: AudioHandle,
    pub regions: SharedRegions,
}

fn main_window(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window("main")
}

/// Saves tasks to disk and sends the full list to the frontend.
pub fn persist_and_broadcast(app: &AppHandle) {
    let state = app.state::<AppState>();
    let tasks = state.tasks.lock().unwrap().clone();
    if let Err(e) = store::save(&state.data_path, &tasks) {
        eprintln!("[belfry] failed to save tasks: {e}");
    }
    let _ = app.emit("tasks-changed", tasks);
}

/// Shows the swarm for `id` (it must already be the queue's current alarm).
pub fn present_alarm(app: &AppHandle, id: &str) {
    let state = app.state::<AppState>();
    let task = if id == TEST_TASK_ID {
        state.test_task.lock().unwrap().clone()
    } else {
        state.tasks.lock().unwrap().iter().find(|t| t.id == id && t.status == TaskStatus::Ringing).cloned()
    };
    let Some(task) = task else {
        // Task vanished (deleted or done) while queued: move on.
        let next = state.queue.lock().unwrap().skip_current(id);
        if let Some(next) = next {
            present_alarm(app, &next);
        }
        return;
    };
    let _ = app.emit("alarm-fired", &task);
    // The belfry strikes the hour the task was due (local time), one stroke per bat wave.
    let due = task.due_at.unwrap_or_else(now_ms);
    let hour = Local.timestamp_millis_opt(due).single().map(|d| d.hour()).unwrap_or(0);
    state.audio.send(SoundCmd::AlarmStart { tolls: audio::toll_count(hour) });
    // Do not steal keyboard focus: the user may be typing. Esc is grabbed globally
    // only while the alarm is on screen.
    if let Err(e) = app.global_shortcut().register(ESCAPE) {
        eprintln!("[belfry] could not register Esc: {e}");
    }
    if task.id != TEST_TASK_ID {
        let _ = app.notification().builder().title("Belfry").body(&task.title).show();
    }
}

/// Clears an alarm after Done / Snooze / Delete.
fn clear_alarm(app: &AppHandle, id: &str) {
    let state = app.state::<AppState>();
    let was_current = state.queue.lock().unwrap().clear(id, now_ms());
    if was_current {
        state.audio.send(SoundCmd::AlarmStop);
        let _ = app.global_shortcut().unregister(ESCAPE);
        let _ = app.emit("alarm-cleared", serde_json::json!({ "id": id }));
    }
}

fn expand_notch(app: &AppHandle) {
    let _ = app.emit("expand-notch", ());
    if let Some(w) = main_window(app) {
        let _ = w.set_focus();
    }
}

// ---------------------------------------------------------------------------
// IPC commands
// ---------------------------------------------------------------------------

#[tauri::command]
fn list_tasks(state: State<AppState>) -> Vec<Task> {
    state.tasks.lock().unwrap().clone()
}

#[tauri::command]
fn add_task(app: AppHandle, state: State<AppState>, task: NewTask) -> Result<Task, String> {
    let task = task.into_task(now_ms())?;
    state.tasks.lock().unwrap().push(task.clone());
    persist_and_broadcast(&app);
    Ok(task)
}

#[tauri::command]
fn complete_task(app: AppHandle, state: State<AppState>, id: String) {
    if id == TEST_TASK_ID {
        *state.test_task.lock().unwrap() = None;
    } else if let Some(t) = state.tasks.lock().unwrap().iter_mut().find(|t| t.id == id) {
        scheduler::complete(t);
    }
    clear_alarm(&app, &id);
    persist_and_broadcast(&app);
}

#[tauri::command]
fn snooze_task(app: AppHandle, state: State<AppState>, id: String, mins: i64) {
    if id == TEST_TASK_ID {
        *state.test_task.lock().unwrap() = None;
    } else if let Some(t) = state.tasks.lock().unwrap().iter_mut().find(|t| t.id == id) {
        scheduler::snooze(t, now_ms(), mins);
    }
    clear_alarm(&app, &id);
    persist_and_broadcast(&app);
}

/// Edits title / due time / color / priority. Changing the due time of a ringing
/// task clears its alarm.
#[tauri::command]
fn update_task(app: AppHandle, state: State<AppState>, id: String, patch: TaskPatch) -> Result<Task, String> {
    let rescheduled = patch.due_at.is_some();
    let updated = {
        let mut tasks = state.tasks.lock().unwrap();
        let t = tasks.iter_mut().find(|t| t.id == id).ok_or("Task not found")?;
        patch.apply(t)?;
        t.clone()
    };
    if rescheduled {
        clear_alarm(&app, &id);
    }
    persist_and_broadcast(&app);
    Ok(updated)
}

/// Undo for Done.
#[tauri::command]
fn reopen_task(app: AppHandle, state: State<AppState>, id: String) {
    if let Some(t) = state.tasks.lock().unwrap().iter_mut().find(|t| t.id == id) {
        scheduler::reopen(t, now_ms());
    }
    persist_and_broadcast(&app);
}

/// Removes every completed task.
#[tauri::command]
fn clear_done(app: AppHandle, state: State<AppState>) {
    state.tasks.lock().unwrap().retain(|t| t.status != TaskStatus::Done);
    persist_and_broadcast(&app);
}

#[tauri::command]
fn delete_task(app: AppHandle, state: State<AppState>, id: String) {
    state.tasks.lock().unwrap().retain(|t| t.id != id);
    clear_alarm(&app, &id);
    persist_and_broadcast(&app);
}

#[tauri::command]
fn trigger_test_swarm(app: AppHandle, state: State<AppState>, title: Option<String>) {
    let title = title.map(|t| t.trim().to_string()).filter(|t| !t.is_empty());
    let task = Task {
        id: TEST_TASK_ID.into(),
        title: title.unwrap_or_else(|| "TEAM MEETING 3PM".into()),
        due_at: Some(now_ms()),
        color: TaskColor::Amber,
        priority: Priority::High,
        status: TaskStatus::Ringing,
        snooze_count: 0,
        created_at: now_ms(),
    };
    *state.test_task.lock().unwrap() = Some(task);
    let present = state.queue.lock().unwrap().push(TEST_TASK_ID.into());
    if let Some(id) = present {
        present_alarm(&app, &id);
    }
}

#[tauri::command]
fn set_hit_regions(state: State<AppState>, regions: Vec<Rect>) {
    *state.regions.lock().unwrap() = regions;
}

/// The swarm's echolocation ring has left the notch.
#[tauri::command]
fn sonar_ping(state: State<AppState>) {
    state.audio.send(SoundCmd::Sonar);
}

#[tauri::command]
fn swarm_finished(app: AppHandle, state: State<AppState>) {
    let next = state.queue.lock().unwrap().swarm_finished();
    if let Some(id) = next {
        present_alarm(&app, &id);
    }
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

fn build_tray(app: &tauri::App) -> tauri::Result<()> {
    let new_task = MenuItem::with_id(app, "new", "New task", true, Some(SHORTCUT))?;
    let summon = MenuItem::with_id(app, "summon", "Summon test swarm", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit Belfry", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&new_task, &summon, &quit])?;
    let mut tray = TrayIconBuilder::with_id("belfry-tray")
        .tooltip("Belfry")
        .menu(&menu)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "new" => expand_notch(app),
            "summon" => {
                let state = app.state::<AppState>();
                trigger_test_swarm(app.clone(), state, None);
            }
            "quit" => app.exit(0),
            _ => {}
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    use tauri_plugin_global_shortcut::ShortcutState;

    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_shortcuts([SHORTCUT])
                .expect("valid shortcut")
                .with_handler(|app, shortcut, event| {
                    if event.state != ShortcutState::Pressed {
                        return;
                    }
                    if shortcut.matches(Modifiers::empty(), Code::Escape) {
                        // Esc during an alarm snoozes it for 5 minutes.
                        let state = app.state::<AppState>();
                        let current = state.queue.lock().unwrap().current().map(str::to_owned);
                        if let Some(id) = current {
                            snooze_task(app.clone(), state, id, 5);
                        }
                    } else {
                        expand_notch(app);
                    }
                })
                .build(),
        )
        .setup(|app| {
            let data_dir = app.path().app_data_dir()?;
            let data_path = data_dir.join("tasks.json");
            let tasks = store::load(&data_path);
            let regions: SharedRegions = Arc::new(Mutex::new(Vec::new()));

            app.manage(AppState {
                tasks: Mutex::new(tasks),
                queue: Mutex::new(AlarmQueue::default()),
                test_task: Mutex::new(None),
                data_path,
                audio: audio::spawn(),
                regions: regions.clone(),
            });

            let window = app.get_webview_window("main").expect("main window");
            hitbox::fit_to_primary_monitor(&window)?;
            window.show()?;
            hitbox::spawn(window, regions);

            build_tray(app)?;
            scheduler::spawn_loop(app.handle().clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            list_tasks,
            add_task,
            complete_task,
            snooze_task,
            update_task,
            reopen_task,
            clear_done,
            delete_task,
            trigger_test_swarm,
            set_hit_regions,
            sonar_ping,
            swarm_finished
        ])
        .run(tauri::generate_context!())
        .expect("error while running Belfry");
}
