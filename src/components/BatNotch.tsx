import { forwardRef, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";

import { describeDue, parseQuick } from "../parse";
import type { NewTask, Priority, Task, TaskColor, TaskPatch } from "../types/task";
import { COLOR_HEX, byDue } from "../types/task";
import "./BatNotch.css";

const MAX_BATS = 6;
const BAT_SIZE: Record<Priority, number> = { Low: 22, Normal: 26, High: 30 };
const COLORS: TaskColor[] = ["Amber", "Spectral", "Blood"];
const PRIORITIES: Priority[] = ["Low", "Normal", "High"];
/** Notes saved by the earlier, browser-only "Pense-bêtes" tab; migrated once into tasks. */
const LEGACY_NOTES_KEY = "belfry_notes_v1";

type When = "auto" | "15m" | "1h" | "tomorrow" | "none";
const WHEN_LABEL: Record<When, string> = {
  auto: "Auto",
  "15m": "+15m",
  "1h": "+1h",
  tomorrow: "Tomorrow 9:00",
  none: "No time",
};

interface Props {
  tasks: Task[];
  expanded: boolean;
  ringing?: boolean;
  focusToken: number;
  onHover: (inside: boolean) => void;
  onFieldFocus: (focused: boolean) => void;
  onAdd: (t: NewTask) => Promise<unknown>;
  onUpdate: (id: string, patch: TaskPatch) => Promise<unknown>;
  onDone: (id: string) => void;
  onReopen: (id: string) => void;
  onDelete: (id: string) => void;
  onClearDone: () => void;
  onSummon: () => void;
}

export function clock(ms: number) {
  return new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function countdown(ms: number) {
  if (ms <= 0) return "now";
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m`;
  if (m > 0) return `${m}m`;
  return `${s}s`;
}

function tomorrowAt9(now = new Date()) {
  const d = new Date(now);
  d.setDate(d.getDate() + 1);
  d.setHours(9, 0, 0, 0);
  return d.getTime();
}

function resolveWhen(when: When, typed: number | null): number | null {
  const now = Date.now();
  switch (when) {
    case "15m": return now + 15 * 60_000;
    case "1h": return now + 60 * 60_000;
    case "tomorrow": return tomorrowAt9();
    case "none": return null;
    default: return typed;
  }
}

type Section = "Overdue" | "Today" | "Later" | "Pense-bêtes";

function sectionOf(t: Task, now: number): Section {
  if (t.dueAt === null) return "Pense-bêtes";
  if (t.status === "Ringing" || t.dueAt <= now) return "Overdue";
  const end = new Date(now);
  end.setHours(23, 59, 59, 999);
  return t.dueAt <= end.getTime() ? "Today" : "Later";
}

function HangingBat({ task, now }: { task: Task; now: number }) {
  const size = BAT_SIZE[task.priority];
  const warning = task.status === "Warning" || task.status === "Ringing";
  const delay = (parseInt(task.id.replace(/\D/g, "").slice(0, 4) || "0", 10) % 50) / 10;
  // Urgency 0 (> 60m away) .. 1 (due now / warning): the bat hangs lower and sways harder.
  const remainingMs = Math.max(0, (task.dueAt ?? now) - now);
  const urgency = warning ? 1 : Math.max(0, Math.min(1, 1 - remainingMs / (60 * 60_000)));
  const dropPx = Math.round(urgency * 22);
  return (
    <span
      className={`hang-bat ${warning ? "warning" : ""}`}
      data-task-id={task.id}
      style={{
        width: size,
        height: size * 1.18,
        marginTop: dropPx,
        ["--hang-drop" as string]: `${dropPx}px`,
        ["--sway-deg" as string]: `${(1.4 + urgency * 7.5).toFixed(1)}deg`,
        ["--sway-dur" as string]: `${(3.6 - urgency * 2.2).toFixed(2)}s`,
        ["--glow" as string]: COLOR_HEX[task.color],
        ["--blink-delay" as string]: `${delay}s`,
      }}
      title={task.dueAt !== null ? `${task.title} • ${describeDue(task.dueAt)}` : task.title}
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

function TaskRow(props: {
  task: Task;
  now: number;
  onUpdate: Props["onUpdate"];
  onDone: Props["onDone"];
  onReopen: Props["onReopen"];
  onDelete: Props["onDelete"];
}) {
  const { task: t, now } = props;
  const done = t.status === "Done";
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(t.title);
  const [rescheduling, setRescheduling] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    // Typing a time while renaming reschedules too ("Dentist at 16:00").
    const parsed = parseQuick(draft);
    const patch: TaskPatch = { title: parsed.title };
    if (parsed.dueAt !== null) patch.dueAt = parsed.dueAt;
    try {
      await props.onUpdate(t.id, patch);
      setEditing(false);
      setError("");
    } catch (e) {
      setError(String(e));
    }
  }

  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") save();
    if (e.key === "Escape") {
      setDraft(t.title);
      setEditing(false);
    }
  }

  function reschedule(dueAt: number | null) {
    setRescheduling(false);
    props.onUpdate(t.id, { dueAt }).catch(() => {});
  }

  const overdue = !done && t.dueAt !== null && t.dueAt <= now;

  return (
    <li
      className={`task-row ${t.status.toLowerCase()} ${overdue ? "overdue" : ""}`}
      style={{ ["--glow" as string]: COLOR_HEX[t.color] }}
    >
      <button
        type="button"
        className={`check ${done ? "checked" : ""}`}
        title={done ? "Undo" : "Mark done"}
        onClick={() => (done ? props.onReopen(t.id) : props.onDone(t.id))}
      >
        {done ? "✓" : ""}
      </button>

      <div className="task-main">
        {editing ? (
          <input
            className="row-edit"
            autoFocus
            value={draft}
            maxLength={120}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={onKey}
            onBlur={save}
          />
        ) : (
          <span
            className="task-title"
            title={`${t.title} — double-click to rename`}
            onDoubleClick={() => {
              if (done) return;
              setDraft(t.title);
              setEditing(true);
            }}
          >
            {t.priority === "High" && <span className="prio-flag" title="High priority">!</span>}
            {t.title}
          </span>
        )}
        {error && <span className="form-error">{error}</span>}
        {rescheduling && (
          <span className="resched">
            <button type="button" onClick={() => reschedule(Date.now() + 10 * 60_000)}>+10m</button>
            <button type="button" onClick={() => reschedule(Date.now() + 60 * 60_000)}>+1h</button>
            <button type="button" onClick={() => reschedule(tomorrowAt9())}>Tomorrow 9:00</button>
            {t.dueAt !== null && <button type="button" onClick={() => reschedule(null)}>No time</button>}
          </span>
        )}
      </div>

      {!done && (
        <button
          type="button"
          className={`time-pill ${t.dueAt === null ? "none" : ""}`}
          title="Change time"
          onClick={() => setRescheduling((v) => !v)}
        >
          {t.dueAt === null ? "⏰ add time" : overdue ? `overdue · ${clock(t.dueAt)}` : (
            <>
              {describeDue(t.dueAt).replace(/^today /, "")}
              <em>{countdown(t.dueAt - now)}</em>
            </>
          )}
        </button>
      )}

      <button type="button" className="icon-btn del-btn" title="Delete" onClick={() => props.onDelete(t.id)}>
        ✕
      </button>
    </li>
  );
}

export const BatNotch = forwardRef<HTMLDivElement, Props>(function BatNotch(p, ref) {
  const [now, setNow] = useState(Date.now());
  const [text, setText] = useState("");
  const [when, setWhen] = useState<When>("auto");
  const [color, setColor] = useState<TaskColor>("Amber");
  const [priority, setPriority] = useState<Priority>("Normal");
  const [showDone, setShowDone] = useState(false);
  const [error, setError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), p.expanded ? 1000 : 15000);
    return () => clearInterval(id);
  }, [p.expanded]);

  useEffect(() => {
    if (p.focusToken > 0) setTimeout(() => inputRef.current?.focus(), 60);
  }, [p.focusToken]);

  // One-time migration of the old browser-only notes into real (persisted) tasks.
  const migrated = useRef(false);
  useEffect(() => {
    if (migrated.current) return;
    migrated.current = true;
    let legacy: { text?: string; color?: TaskColor; done?: boolean }[] = [];
    try {
      legacy = JSON.parse(localStorage.getItem(LEGACY_NOTES_KEY) ?? "[]");
    } catch {
      /* unreadable: nothing to migrate */
    }
    if (!Array.isArray(legacy) || legacy.length === 0) return;
    (async () => {
      for (const n of legacy) {
        if (!n.text?.trim()) continue;
        const task = (await p.onAdd({ title: n.text, dueAt: null, color: n.color ?? "Spectral", priority: "Normal" })) as Task | undefined;
        if (n.done && task?.id) p.onDone(task.id);
      }
      localStorage.removeItem(LEGACY_NOTES_KEY);
    })().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const active = p.tasks.filter((t) => t.status !== "Done").sort(byDue);
  const done = p.tasks.filter((t) => t.status === "Done").sort((a, b) => b.createdAt - a.createdAt);
  const timed = active.filter((t) => t.dueAt !== null);
  const notes = active.length - timed.length;
  const anyWarning = active.some((t) => t.status === "Warning");
  const next = timed[0];

  const sections: [Section, Task[]][] = (["Overdue", "Today", "Later", "Pense-bêtes"] as Section[])
    .map((s) => [s, active.filter((t) => sectionOf(t, now) === s)] as [Section, Task[]])
    .filter(([, list]) => list.length > 0);

  const preview = text.trim() ? parseQuick(text) : null;
  const previewDue = preview ? resolveWhen(when, preview.dueAt) : null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!preview || !preview.title) return setError("Type a task, e.g. “Call mom at 18:00”");
    try {
      await p.onAdd({ title: preview.title, dueAt: previewDue, color, priority });
      setText("");
      setWhen("auto");
      setError("");
    } catch (err) {
      setError(String(err));
    }
  }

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
          <path
            className="bat-body"
            fill="url(#bat-cloak-grad)"
            d="M15.4 0 L16.4 5.2 L19.6 5.2 L20.6 0 L21.4 6.2 C27.2 8.2 29.8 15.6 28.4 24.4 C27.2 30.2 23.6 33.4 21.4 35.6 L20.2 40.4 L18 37.6 L15.8 40.4 L14.6 35.6 C12.4 33.4 8.8 30.2 7.6 24.4 C6.2 15.6 8.8 8.2 14.6 6.2 Z"
          />
        </symbol>
      </svg>

      <div className={`bat-notch ${p.expanded ? "expanded" : ""} ${anyWarning ? "warning" : ""} ${p.ringing ? "ringing" : ""}`}>
        <div className="notch-bar">
          <span className="notch-logo">Belfry</span>
          <div className="notch-pills">
            {notes > 0 && (
              <span className="notch-pill notes-pill" title={`${notes} pense-bête(s)`}>
                ✎ {notes}
              </span>
            )}
            <span className={`notch-pill ${next ? "has-tasks" : ""}`}>
              {next && (
                <span
                  className="counter-dot"
                  style={{ background: COLOR_HEX[next.color], boxShadow: `0 0 6px ${COLOR_HEX[next.color]}` }}
                />
              )}
              {next ? `${clock(next.dueAt!)} · ${next.title}` : notes > 0 ? "No reminders" : "Quiet"}
            </span>
          </div>
        </div>

        {p.expanded && (
          <div className="notch-panel">
            <form className="quick-add" onSubmit={submit}>
              <input
                ref={inputRef}
                className="title-input"
                placeholder="Add a task… “Call mom at 18:00”, “Gym in 30m”, “Buy milk”"
                value={text}
                maxLength={120}
                onChange={(e) => setText(e.target.value)}
              />
              <div className="when-row">
                {(Object.keys(WHEN_LABEL) as When[]).map((w) => (
                  <button
                    type="button"
                    key={w}
                    className={`preset-chip ${when === w ? "on" : ""}`}
                    onClick={() => setWhen(w)}
                    title={w === "auto" ? "Use the time written in the text, if any" : undefined}
                  >
                    {WHEN_LABEL[w]}
                  </button>
                ))}
              </div>
              <div className="form-row">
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
                <span className="seg" title="Priority">
                  {PRIORITIES.map((pr) => (
                    <button type="button" key={pr} className={priority === pr ? "on" : ""} onClick={() => setPriority(pr)}>
                      {pr}
                    </button>
                  ))}
                </span>
                <button type="submit" className="add-btn">Add</button>
              </div>
              {preview && (
                <div className="parse-preview">
                  <strong>{preview.title || "…"}</strong>
                  <span>{previewDue === null ? "pense-bête, no alarm" : `rings ${describeDue(previewDue)}`}</span>
                </div>
              )}
              {error && <div className="form-error">{error}</div>}
            </form>

            {sections.length === 0 && <div className="empty">Nothing to do. The belfry is quiet.</div>}
            {sections.map(([name, list]) => (
              <section key={name} className={`task-section sec-${name === "Pense-bêtes" ? "notes" : name.toLowerCase()}`}>
                <h3>
                  {name} <span>{list.length}</span>
                </h3>
                <ul className="task-list">
                  {list.map((t) => (
                    <TaskRow key={t.id} task={t} now={now} onUpdate={p.onUpdate} onDone={p.onDone} onReopen={p.onReopen} onDelete={p.onDelete} />
                  ))}
                </ul>
              </section>
            ))}

            {done.length > 0 && (
              <section className="task-section sec-done">
                <h3>
                  <button type="button" className="link-btn" onClick={() => setShowDone((v) => !v)}>
                    {showDone ? "▾" : "▸"} Done <span>{done.length}</span>
                  </button>
                  {showDone && (
                    <button type="button" className="link-btn clear" onClick={p.onClearDone}>
                      Clear
                    </button>
                  )}
                </h3>
                {showDone && (
                  <ul className="task-list">
                    {done.map((t) => (
                      <TaskRow key={t.id} task={t} now={now} onUpdate={p.onUpdate} onDone={p.onDone} onReopen={p.onReopen} onDelete={p.onDelete} />
                    ))}
                  </ul>
                )}
              </section>
            )}

            <div className="panel-footer">
              <span className="hint">Double-click a task to rename · click its time to reschedule</span>
              <button className="summon-btn" onClick={p.onSummon}>Test swarm</button>
            </div>
          </div>
        )}
      </div>

      {timed.length > 0 && (
        <div className="bat-roost" aria-label="Upcoming reminders">
          {timed.slice(0, MAX_BATS).map((t) => (
            <HangingBat key={t.id} task={t} now={now} />
          ))}
        </div>
      )}
    </div>
  );
});
