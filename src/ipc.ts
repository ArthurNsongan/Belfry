// Typed IPC wrapper. Inside Tauri it uses invoke/listen. In a plain browser
// (no __TAURI_INTERNALS__) it falls back to an in-memory mock with its own
// 1 Hz scheduler, so the UI and the swarm can be demoed without the backend.

import type { NewTask, Rect, Task, TaskPatch } from "./types/task";
import { TEST_TASK_ID } from "./types/task";

export interface Events {
  "tasks-changed": Task[];
  "task-warning": Task;
  "alarm-fired": Task;
  "alarm-cleared": { id: string };
  "notch-hover": { inside: boolean };
  "expand-notch": null;
}
export type EventName = keyof Events;
type Unlisten = () => void;

export interface Api {
  listTasks(): Promise<Task[]>;
  addTask(task: NewTask): Promise<Task>;
  completeTask(id: string): Promise<void>;
  snoozeTask(id: string, mins: number): Promise<void>;
  updateTask(id: string, patch: TaskPatch): Promise<Task>;
  /** Undo for Done. A due time already past is dropped so undo never rings. */
  reopenTask(id: string): Promise<void>;
  clearDone(): Promise<void>;
  deleteTask(id: string): Promise<void>;
  triggerTestSwarm(title?: string): Promise<void>;
  setHitRegions(regions: Rect[]): Promise<void>;
  swarmFinished(): Promise<void>;
  /** Plays the sonar chirp (Rust audio) as the swarm's echolocation ring goes out. */
  sonarPing(): Promise<void>;
  listen<E extends EventName>(event: E, cb: (payload: Events[E]) => void): Promise<Unlisten>;
}

export const isTauri =
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in (window as unknown as Record<string, unknown>);

// ---------------------------------------------------------------------------
// Tauri implementation
// ---------------------------------------------------------------------------

function tauriApi(): Api {
  const core = import("@tauri-apps/api/core");
  const event = import("@tauri-apps/api/event");
  const invoke = async <T>(cmd: string, args?: Record<string, unknown>) =>
    (await core).invoke<T>(cmd, args);
  return {
    listTasks: () => invoke("list_tasks"),
    addTask: (task) => invoke("add_task", { task }),
    completeTask: (id) => invoke("complete_task", { id }),
    snoozeTask: (id, mins) => invoke("snooze_task", { id, mins }),
    updateTask: (id, patch) => invoke("update_task", { id, patch }),
    reopenTask: (id) => invoke("reopen_task", { id }),
    clearDone: () => invoke("clear_done"),
    deleteTask: (id) => invoke("delete_task", { id }),
    triggerTestSwarm: (title) => invoke("trigger_test_swarm", { title: title ?? null }),
    setHitRegions: (regions) => invoke("set_hit_regions", { regions }),
    swarmFinished: () => invoke("swarm_finished"),
    sonarPing: () => invoke("sonar_ping"),
    listen: async (name, cb) => (await event).listen(name, (e) => cb(e.payload as never)),
  };
}

// ---------------------------------------------------------------------------
// Browser mock (mirrors scheduler.rs)
// ---------------------------------------------------------------------------

const WARNING_LEAD_MS = 5 * 60 * 1000;
const STORAGE_KEY = "belfry.mock.tasks";

function mockApi(): Api {
  const listeners = new Map<EventName, Set<(p: unknown) => void>>();
  const emit = <E extends EventName>(name: E, payload: Events[E]) =>
    listeners.get(name)?.forEach((cb) => cb(payload));

  let tasks: Task[] = [];
  try {
    tasks = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
    tasks.forEach((t) => {
      if (t.status === "Ringing" || t.status === "Warning") t.status = "Pending";
    });
  } catch {
    tasks = [];
  }
  let current: string | null = null;
  const pending: string[] = [];
  let busy = false;
  let testTask: Task | null = null;

  const save = () => localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
  const broadcast = () => {
    save();
    emit("tasks-changed", structuredClone(tasks));
  };
  const find = (id: string) => (id === TEST_TASK_ID ? testTask : tasks.find((t) => t.id === id) ?? null);

  const present = (id: string) => {
    const t = find(id);
    if (t) emit("alarm-fired", structuredClone(t));
  };
  const push = (id: string) => {
    if (current === id || pending.includes(id)) return;
    if (current === null && !busy) {
      current = id;
      present(id);
    } else pending.push(id);
  };
  const clear = (id: string) => {
    if (current === id) {
      current = null;
      busy = true;
      emit("alarm-cleared", { id });
    } else {
      const i = pending.indexOf(id);
      if (i >= 0) pending.splice(i, 1);
    }
  };

  setInterval(() => {
    const now = Date.now();
    let changed = false;
    for (const t of tasks) {
      if (t.status === "Done" || t.status === "Ringing" || t.dueAt === null) continue;
      if (now >= t.dueAt) {
        t.status = "Ringing";
        changed = true;
        push(t.id);
      } else if (t.status === "Pending" && now >= t.dueAt - WARNING_LEAD_MS) {
        t.status = "Warning";
        changed = true;
        emit("task-warning", structuredClone(t));
      }
    }
    if (changed) broadcast();
  }, 1000);

  return {
    async listTasks() {
      return structuredClone(tasks);
    },
    async addTask(input) {
      const title = input.title.trim().slice(0, 80);
      if (!title) throw new Error("Title must not be empty");
      const task: Task = {
        ...input,
        title,
        id: crypto.randomUUID(),
        status: "Pending",
        snoozeCount: 0,
        createdAt: Date.now(),
      };
      tasks.push(task);
      broadcast();
      return task;
    },
    async completeTask(id) {
      const t = tasks.find((x) => x.id === id);
      if (t) t.status = "Done";
      clear(id);
      if (id === TEST_TASK_ID) testTask = null;
      broadcast();
    },
    async snoozeTask(id, mins) {
      const t = tasks.find((x) => x.id === id);
      if (t) {
        t.dueAt = Date.now() + Math.max(1, mins) * 60_000;
        t.status = "Pending";
        t.snoozeCount += 1;
      }
      clear(id);
      if (id === TEST_TASK_ID) testTask = null;
      broadcast();
    },
    async updateTask(id, patch) {
      const t = tasks.find((x) => x.id === id);
      if (!t) throw new Error("Task not found");
      if (patch.title !== undefined) {
        const title = patch.title.trim().slice(0, 80);
        if (!title) throw new Error("Title must not be empty");
        t.title = title;
      }
      if (patch.dueAt !== undefined) {
        t.dueAt = patch.dueAt;
        if (t.status !== "Done") t.status = "Pending";
        clear(id);
      }
      if (patch.color) t.color = patch.color;
      if (patch.priority) t.priority = patch.priority;
      broadcast();
      return structuredClone(t);
    },
    async reopenTask(id) {
      const t = tasks.find((x) => x.id === id);
      if (t && t.status === "Done") {
        t.status = "Pending";
        if (t.dueAt !== null && t.dueAt <= Date.now()) t.dueAt = null;
      }
      broadcast();
    },
    async clearDone() {
      tasks = tasks.filter((t) => t.status !== "Done");
      broadcast();
    },
    async deleteTask(id) {
      tasks = tasks.filter((t) => t.id !== id);
      clear(id);
      broadcast();
    },
    async triggerTestSwarm(title) {
      testTask = {
        id: TEST_TASK_ID,
        title: title?.trim() || "TEAM MEETING 3PM",
        dueAt: Date.now(),
        color: "Amber",
        priority: "High",
        status: "Ringing",
        snoozeCount: 0,
        createdAt: Date.now(),
      };
      push(TEST_TASK_ID);
    },
    async setHitRegions() {},
    // Audio is Rust-side; the browser preview stays silent.
    async sonarPing() {},
    async swarmFinished() {
      busy = false;
      if (current === null) {
        const next = pending.shift();
        if (next) {
          current = next;
          present(next);
        }
      }
    },
    async listen(name, cb) {
      if (!listeners.has(name)) listeners.set(name, new Set());
      const set = listeners.get(name)!;
      const fn = cb as (p: unknown) => void;
      set.add(fn);
      return () => set.delete(fn);
    },
  };
}

export const api: Api = isTauri ? tauriApi() : mockApi();
