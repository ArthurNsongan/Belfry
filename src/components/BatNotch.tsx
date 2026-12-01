import { forwardRef, useEffect, useRef, useState, type FormEvent } from "react";

import type { NewTask, Priority, Task, TaskColor } from "../types/task";
import { COLOR_HEX } from "../types/task";
import "./BatNotch.css";

const MAX_BATS = 6;
const BAT_SIZE: Record<Priority, number> = { Low: 22, Normal: 26, High: 30 };
const COLORS: TaskColor[] = ["Amber", "Spectral", "Blood"];
const QUICK_MINS = [5, 15, 30, 60];
const NOTES_KEY = "belfry_notes_v1";

interface NoteItem {
  id: string;
  text: string;
  color: TaskColor;
  done: boolean;
  createdAt: number;
}

interface Props {
  tasks: Task[];
  expanded: boolean;
  ringing?: boolean;
  focusToken: number;
  onHover: (inside: boolean) => void;
  onFieldFocus: (focused: boolean) => void;
  onAdd: (t: NewTask) => Promise<void>;
  onDone: (id: string) => void;
  onDelete: (id: string) => void;
  onSummon: () => void;
}

export function clock(ms: number) {
  return new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function countdown(ms: number) {
  if (ms <= 0) return "now";
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m`;
  if (m > 0) return `${m}m ${String(sec).padStart(2, "0")}s`;
  return `${sec}s`;
}

/** Converts an "HH:MM" input to the next matching time, today or tomorrow. */
export function nextAt(hhmm: string, now = new Date()): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  if (!m) return null;
  const d = new Date(now);
  d.setHours(Number(m[1]), Number(m[2]), 0, 0);
  if (d.getTime() <= now.getTime()) d.setDate(d.getDate() + 1);
  return d.getTime();
}

function loadNotes(): NoteItem[] {
  try {
    const raw = localStorage.getItem(NOTES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function HangingBat({ task, now }: { task: Task; now: number }) {
  const size = BAT_SIZE[task.priority];
  const warning = task.status === "Warning" || task.status === "Ringing";
  const delay = (parseInt(task.id.replace(/\D/g, "").slice(0, 4) || "0", 10) % 50) / 10;
  // Urgency 0 (> 60m away) .. 1 (due now / warning) -> bat hangs lower & sways harder!
  const remainingMs = Math.max(0, task.dueAt - now);
  const urgency = warning ? 1 : Math.max(0, Math.min(1, 1 - remainingMs / (60 * 60_000)));
  const dropPx = Math.round(urgency * 22);
  const swayDeg = (1.4 + urgency * 7.5).toFixed(1);
  const swayDur = (3.6 - urgency * 2.2).toFixed(2);

  return (
    <span
      className={`hang-bat ${warning ? "warning" : ""}`}
      data-task-id={task.id}
      style={{
        width: size,
        height: size * 1.18,
        marginTop: dropPx,
        ["--hang-drop" as string]: `${dropPx}px`,
        ["--sway-deg" as string]: `${swayDeg}deg`,
        ["--sway-dur" as string]: `${swayDur}s`,
        ["--glow" as string]: COLOR_HEX[task.color],
        ["--blink-delay" as string]: `${delay}s`,
      }}
      title={`${task.title} • ${clock(task.dueAt)} (${countdown(task.dueAt - now)})`}
    >
      <svg viewBox="0 0 36 42" width={size} height={size * 1.18} aria-hidden>
        <use href="#bat-hang" />
        <circle className="eye" cx="14.7" cy="31.5" r="1.6" />
        <circle className="eye" cx="21.3" cy="31.5" r="1.6" />
      </svg>
      {warning && <span className="sonar" />}
    </span>
  );
}

export const BatNotch = forwardRef<HTMLDivElement, Props>(function BatNotch(p, ref) {
  const [now, setNow] = useState(Date.now());
  const [tab, setTab] = useState<"tasks" | "notes">("tasks");
  const [filter, setFilter] = useState<"active" | "done" | "all">("active");

  // Task form state
  const [title, setTitle] = useState("");
  const [mode, setMode] = useState<"in" | "at">("in");
  const [mins, setMins] = useState(15);
  const [at, setAt] = useState("");
  const [color, setColor] = useState<TaskColor>("Amber");
  const [priority, setPriority] = useState<Priority>("Normal");
  const [error, setError] = useState("");
  const titleRef = useRef<HTMLInputElement>(null);

  // Sticky notes (pense-bêtes) state
  const [notes, setNotes] = useState<NoteItem[]>(loadNotes);
  const [noteText, setNoteText] = useState("");
  const [noteColor, setNoteColor] = useState<TaskColor>("Spectral");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(NOTES_KEY, JSON.stringify(notes));
    } catch {
      /* ignore storage errors */
    }
  }, [notes]);

  const active = p.tasks.filter((t) => t.status !== "Done").sort((a, b) => a.dueAt - b.dueAt);
  const doneTasks = p.tasks.filter((t) => t.status === "Done").sort((a, b) => b.dueAt - a.dueAt);
  const visibleTasks = filter === "active" ? active : filter === "done" ? doneTasks : [...active, ...doneTasks];
  const anyWarning = active.some((t) => t.status === "Warning");
  const totalTasks = p.tasks.length;
  const donePct = totalTasks > 0 ? Math.round((doneTasks.length / totalTasks) * 100) : 0;

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), p.expanded ? 1000 : 15000);
    return () => clearInterval(id);
  }, [p.expanded]);

  useEffect(() => {
    if (p.focusToken > 0) {
      setTab("tasks");
      setTimeout(() => titleRef.current?.focus(), 60);
    }
  }, [p.focusToken]);

  async function submitTask(e: FormEvent) {
    e.preventDefault();
    const dueAt = mode === "in" ? Date.now() + Math.max(0, mins) * 60_000 : nextAt(at);
    if (!title.trim()) return setError("Name your reminder");
    if (dueAt === null) return setError("Pick a time");
    try {
      await p.onAdd({ title: title.trim(), dueAt, color, priority });
      setTitle("");
      setError("");
    } catch (err) {
      setError(String(err));
    }
  }

  function submitNote(e: FormEvent) {
    e.preventDefault();
    const text = noteText.trim();
    if (!text) return;
    setNotes((prev) => [
      { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, text, color: noteColor, done: false, createdAt: Date.now() },
      ...prev,
    ]);
    setNoteText("");
  }

  function toggleNote(id: string) {
    setNotes((prev) => prev.map((n) => (n.id === id ? { ...n, done: !n.done } : n)));
  }

  function deleteNote(id: string) {
    setNotes((prev) => prev.filter((n) => n.id !== id));
  }

  function copyNote(n: NoteItem) {
    navigator.clipboard?.writeText(n.text).catch(() => {});
    setCopiedId(n.id);
    setTimeout(() => setCopiedId((cur) => (cur === n.id ? null : cur)), 1200);
  }

  const next = active[0];
  const openNotesCount = notes.filter((n) => !n.done).length;

  return (
    <div
      ref={ref}
      className={`bat-notch-shell ${p.expanded ? "expanded" : ""} ${anyWarning ? "warning" : ""} ${p.ringing ? "ringing" : ""}`}
      onMouseEnter={() => p.onHover(true)}
      onMouseLeave={() => p.onHover(false)}
      onFocus={() => p.onFieldFocus(true)}
      onBlur={() => p.onFieldFocus(false)}
    >
      <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden>
        <defs>
          <linearGradient id="bat-cloak-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1b1427" />
            <stop offset="55%" stopColor="#0a0710" />
            <stop offset="100%" stopColor="#040307" />
          </linearGradient>
        </defs>
        <symbol id="bat-hang" viewBox="0 0 36 42">
          {/* Clean, stylized upside-down bat hanging from the outside rim of the notch. */}
          <path
            className="bat-body"
            fill="url(#bat-cloak-grad)"
            d="M15.4 0 L16.4 5.2 L19.6 5.2 L20.6 0 L21.4 6.2 C27.2 8.2 29.8 15.6 28.4 24.4 C27.2 30.2 23.6 33.4 21.4 35.6 L20.2 40.4 L18 37.6 L15.8 40.4 L14.6 35.6 C12.4 33.4 8.8 30.2 7.6 24.4 C6.2 15.6 8.8 8.2 14.6 6.2 Z"
          />
        </symbol>
      </svg>

      {/* Main Obsidian Notch Body */}
      <div className={`bat-notch ${p.expanded ? "expanded" : ""} ${anyWarning ? "warning" : ""} ${p.ringing ? "ringing" : ""}`}>
        <div className="notch-bar">
          <span className="notch-logo">
            {p.ringing && (
              <svg className="belfry-bell" viewBox="0 0 24 24" width="18" height="18" aria-hidden>
                <path
                  fill="currentColor"
                  d="M12 2a2 2 0 0 0-2 2v.3C7.1 5.1 5 7.8 5 11v4.6l-1.7 1.7a1 1 0 0 0 .7 1.7h16a1 1 0 0 0 .7-1.7L19 15.6V11c0-3.2-2.1-5.9-5-6.7V4a2 2 0 0 0-2-2Zm-2 18a2 2 0 1 0 4 0h-4Z"
                />
              </svg>
            )}
            Belfry
          </span>

          <div className="notch-pills">
            {openNotesCount > 0 && (
              <span className="notch-pill notes-pill" title={`${openNotesCount} pense-bête(s)`}>
                ✦ {openNotesCount}
              </span>
            )}
            <span className={`notch-pill ${active.length > 0 ? "has-tasks" : ""}`}>
              {active.length > 0 && (
                <span
                  className="counter-dot"
                  style={{ background: COLOR_HEX[next.color], boxShadow: `0 0 6px ${COLOR_HEX[next.color]}` }}
                />
              )}
              {active.length === 0 ? "Quiet" : `${active.length} · ${clock(next.dueAt)}`}
            </span>
          </div>
        </div>

        {p.expanded && (
          <div className="notch-panel">
            {/* Navigation Tabs: Task Manager vs Sticky Notes */}
            <div className="notch-tabs">
              <button
                type="button"
                className={`tab-btn ${tab === "tasks" ? "on" : ""}`}
                onClick={() => setTab("tasks")}
              >
                Tasks <span className="tab-badge">{active.length}</span>
              </button>
              <button
                type="button"
                className={`tab-btn ${tab === "notes" ? "on" : ""}`}
                onClick={() => setTab("notes")}
              >
                Pense-bêtes <span className="tab-badge">{openNotesCount}</span>
              </button>
            </div>

            {tab === "tasks" ? (
              <>
                {/* Mini Task Progress & Filters */}
                <div className="task-toolbar">
                  <div className="filter-pills">
                    {(["active", "done", "all"] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        className={`filter-btn ${filter === f ? "on" : ""}`}
                        onClick={() => setFilter(f)}
                      >
                        {f === "active" ? "Active" : f === "done" ? "Done" : "All"}
                      </button>
                    ))}
                  </div>
                  {totalTasks > 0 && (
                    <div className="progress-wrap" title={`${doneTasks.length}/${totalTasks} completed`}>
                      <span className="progress-track">
                        <span className="progress-fill" style={{ width: `${donePct}%` }} />
                      </span>
                      <span className="progress-label">{donePct}%</span>
                    </div>
                  )}
                </div>

                <ul className="task-list">
                  {visibleTasks.length === 0 && (
                    <li className="empty">
                      {filter === "done" ? "No completed tasks yet." : "The belfry is quiet."}
                    </li>
                  )}
                  {visibleTasks.map((t) => {
                    const isDone = t.status === "Done";
                    return (
                      <li
                        key={t.id}
                        className={`task-row ${t.status.toLowerCase()}`}
                        style={{ ["--glow" as string]: COLOR_HEX[t.color] }}
                      >
                        <span className="dot" />
                        <div className="task-main">
                          <span className="task-title" title={t.title}>{t.title}</span>
                          <span className={`prio-tag prio-${t.priority.toLowerCase()}`}>{t.priority}</span>
                        </div>
                        <span className="task-time">
                          <span className="clock-val">{clock(t.dueAt)}</span>
                          {!isDone && <em className="countdown-pill">{countdown(t.dueAt - now)}</em>}
                        </span>
                        <span className="row-actions">
                          {!isDone && (
                            <button className="icon-btn done-btn" title="Mark done" onClick={() => p.onDone(t.id)}>
                              ✓
                            </button>
                          )}
                          <button className="icon-btn del-btn" title="Delete" onClick={() => p.onDelete(t.id)}>
                            ✕
                          </button>
                        </span>
                      </li>
                    );
                  })}
                </ul>

                <form className="quick-add" onSubmit={submitTask}>
                  <input
                    ref={titleRef}
                    className="title-input"
                    placeholder="New task or reminder…"
                    value={title}
                    maxLength={80}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                  {/* One-click time presets */}
                  <div className="preset-row">
                    {QUICK_MINS.map((m) => (
                      <button
                        type="button"
                        key={m}
                        className={`preset-chip ${mode === "in" && mins === m ? "on" : ""}`}
                        onClick={() => {
                          setMode("in");
                          setMins(m);
                        }}
                      >
                        +{m === 60 ? "1h" : `${m}m`}
                      </button>
                    ))}
                    <div className="seg" style={{ marginLeft: "auto" }}>
                      <button type="button" className={mode === "in" ? "on" : ""} onClick={() => setMode("in")}>in</button>
                      <button type="button" className={mode === "at" ? "on" : ""} onClick={() => setMode("at")}>at</button>
                    </div>
                  </div>
                  <div className="form-row">
                    {mode === "in" ? (
                      <label className="mins">
                        <input type="number" min={0} max={1440} value={mins} onChange={(e) => setMins(Number(e.target.value))} />
                        min
                      </label>
                    ) : (
                      <input type="time" value={at} onChange={(e) => setAt(e.target.value)} />
                    )}
                    <span className="swatches">
                      {COLORS.map((c) => (
                        <button
                          type="button"
                          key={c}
                          title={c}
                          className={`swatch ${color === c ? "on" : ""}`}
                          style={{ background: COLOR_HEX[c], color: COLOR_HEX[c] }}
                          onClick={() => setColor(c)}
                        />
                      ))}
                    </span>
                    <select value={priority} onChange={(e) => setPriority(e.target.value as Priority)} title="Priority">
                      <option>Low</option>
                      <option>Normal</option>
                      <option>High</option>
                    </select>
                    <button type="submit" className="add-btn">Add</button>
                  </div>
                  {error && <div className="form-error">{error}</div>}
                </form>
              </>
            ) : (
              /* Sticky Notes / Pense-bêtes Tab */
              <div className="notes-section">
                <form className="quick-add note-form" onSubmit={submitNote}>
                  <input
                    className="title-input"
                    placeholder="Jot down a quick note…"
                    value={noteText}
                    maxLength={180}
                    onChange={(e) => setNoteText(e.target.value)}
                  />
                  <div className="form-row">
                    <span className="swatches">
                      {COLORS.map((c) => (
                        <button
                          type="button"
                          key={c}
                          title={c}
                          className={`swatch ${noteColor === c ? "on" : ""}`}
                          style={{ background: COLOR_HEX[c], color: COLOR_HEX[c] }}
                          onClick={() => setNoteColor(c)}
                        />
                      ))}
                    </span>
                    <button type="submit" className="add-btn">Pin Note</button>
                  </div>
                </form>

                <ul className="notes-list">
                  {notes.length === 0 && (
                    <li className="empty">No pinned notes yet. Jot down ideas, links, or reminders.</li>
                  )}
                  {notes.map((n) => (
                    <li
                      key={n.id}
                      className={`note-card ${n.done ? "done" : ""}`}
                      style={{ ["--glow" as string]: COLOR_HEX[n.color] }}
                    >
                      <button
                        type="button"
                        className={`note-check ${n.done ? "checked" : ""}`}
                        onClick={() => toggleNote(n.id)}
                        title={n.done ? "Uncheck" : "Check off"}
                      >
                        {n.done ? "✓" : ""}
                      </button>
                      <span className="note-text">{n.text}</span>
                      <span className="row-actions">
                        <button
                          type="button"
                          className="icon-btn done-btn"
                          title="Copy note"
                          onClick={() => copyNote(n)}
                        >
                          {copiedId === n.id ? "✓" : "⧉"}
                        </button>
                        <button
                          type="button"
                          className="icon-btn del-btn"
                          title="Delete note"
                          onClick={() => deleteNote(n.id)}
                        >
                          ✕
                        </button>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <button className="summon-btn" onClick={p.onSummon}>
              Summon Swarm
            </button>
          </div>
        )}
      </div>

      {/* Hanging Bats Roosting OUTSIDE & UNDERNEATH the Notch Rim */}
      {active.length > 0 && (
        <div className="bat-roost" aria-label="Active task bats">
          {active.slice(0, MAX_BATS).map((t) => (
            <HangingBat key={t.id} task={t} now={now} />
          ))}
        </div>
      )}
    </div>
  );
});
