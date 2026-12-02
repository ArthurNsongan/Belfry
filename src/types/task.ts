// Mirror of src-tauri/src/model.rs (serde camelCase).

export type TaskColor = "Amber" | "Spectral" | "Blood";
export type Priority = "Low" | "Normal" | "High";
export type TaskStatus = "Pending" | "Warning" | "Ringing" | "Done";

export interface Task {
  id: string;
  title: string;
  /** Milliseconds since the Unix epoch, UTC. `null` = a pense-bête (note, no alarm). */
  dueAt: number | null;
  color: TaskColor;
  priority: Priority;
  status: TaskStatus;
  snoozeCount: number;
  createdAt: number;
}

export interface NewTask {
  title: string;
  dueAt: number | null;
  color: TaskColor;
  priority: Priority;
}

/** Fields of `update_task`. Omitted = unchanged; `dueAt: null` removes the alarm. */
export interface TaskPatch {
  title?: string;
  dueAt?: number | null;
  color?: TaskColor;
  priority?: Priority;
}

/** Timed tasks first (soonest first), then notes (newest first). */
export function byDue(a: Task, b: Task): number {
  if (a.dueAt === null && b.dueAt === null) return b.createdAt - a.createdAt;
  if (a.dueAt === null) return 1;
  if (b.dueAt === null) return -1;
  return a.dueAt - b.dueAt;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const COLOR_HEX: Record<TaskColor, string> = {
  Amber: "#ffb347",
  Spectral: "#7df9ff",
  Blood: "#ff3b3b",
};

export const TEST_TASK_ID = "__test_swarm__";

/** Seconds between strokes of the hour. Same as `TOLL_GAP` in src-tauri/src/audio.rs. */
export const TOLL_GAP_S = 1.1;

/** Strokes the belfry strikes for a due time (local hour on a 12-hour clock): 1 to 12. */
export function tollCount(dueAt: number | null | undefined): number {
  const h = new Date(dueAt ?? Date.now()).getHours() % 12;
  return h === 0 ? 12 : h;
}
