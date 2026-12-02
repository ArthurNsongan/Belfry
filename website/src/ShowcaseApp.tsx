import { useCallback, useEffect, useRef, useState } from "react";

import { BatNotch } from "../../src/components/BatNotch";
import { SwarmCanvas } from "../../src/components/SwarmCanvas";
import type { DismissKind, Point } from "../../src/engine/batPhysics";
import { COLOR_HEX, type NewTask, type Priority, type Task, type TaskColor, type TaskPatch } from "../../src/types/task";

const REPO = "ArthurNsongan/Belfry";
const REPO_URL = `https://github.com/${REPO}`;
const RELEASES_URL = `${REPO_URL}/releases`;
const LATEST_RELEASE_PAGE = `${REPO_URL}/releases/tag/latest`;
const ACTIONS_URL = `${REPO_URL}/actions`;
const KIRO_TREE_URL = `${REPO_URL}/tree/main/.kiro`;

interface ReleaseAsset {
  name: string;
  browser_download_url: string;
  size: number;
}

interface ReleaseInfo {
  name: string;
  tag_name: string;
  published_at: string;
  html_url: string;
  assets: ReleaseAsset[];
}

interface WorkflowRun {
  id: number;
  name: string;
  head_sha: string;
  head_commit?: { message?: string };
  status: string;
  conclusion: string | null;
  html_url: string;
  created_at: string;
}

type KiroTab = "specs" | "steering" | "hooks" | "proptest" | "audio";

const PRESET_TITLES = ["TEAM MEETING 3PM", "DEPLOY RELEASE", "TAKE A BREAK", "BELFRY"];
const COLORS: TaskColor[] = ["Amber", "Spectral", "Blood"];
const PRIORITIES: { value: Priority; label: string; desc: string }[] = [
  { value: "Low", label: "Low", desc: "220 calm bats" },
  { value: "Normal", label: "Normal", desc: "380 bats" },
  { value: "High", label: "High", desc: "530 red-eyed storm + shake" },
];

const KIRO_TABS: Record<
  KiroTab,
  { label: string; path: string; badge: string; summary: string; bullets: string[]; snippet: string }
> = {
  specs: {
    label: "EARS Specs",
    path: ".kiro/specs/{alarm-scheduler, swarm-typography, bat-notch-ui}/",
    badge: "3 Complete Specs",
    summary:
      "Every subsystem started as EARS requirements, a Mermaid architectural design, and a dependency-ordered task list before implementation.",
    bullets: [
      "alarm-scheduler: pure tick(tasks, now), alarm queue, atomic JSON store.",
      "swarm-typography: Cinzel 900 sampling, Full Moon Eclipse, sonar reveal, Snooze '5' & Done embers.",
      "bat-notch-ui: transparent click-through overlay, urgency perch outside the notch, zero focus stealing.",
    ],
    snippet: `// .kiro/specs/swarm-typography/requirements.md
WHEN an alarm transitions to Ringing
THE SYSTEM SHALL unleash a 3-layer bat swarm across the viewport,
open a pale full moon behind backlit Cinzel 900 silhouette text,
and reveal letter bats along an expanding echolocation sonar ring.`,
  },
  steering: {
    label: "Steering Docs",
    path: ".kiro/steering/*.md",
    badge: "Always + FileMatch",
    summary:
      "Context-targeted steering files inject strict engineering guardrails only when editing matching directories—zero prompt bloat.",
    bullets: [
      "Always included: product.md, tech.md, structure.md (offline-first, gothic craft, no focus stealing).",
      "fileMatch src-tauri/**: tauri-transparency.md prevents Windows DWM click-through flicker.",
      "fileMatch src/engine/**: swarm-performance.md enforces Float32Array SoA & zero per-frame shadowBlur.",
    ],
    snippet: `---
inclusion: fileMatch
fileMatchPattern: "src/engine/**"
---
# Swarm performance rules
- Pre-render every bat sprite once into offscreen canvases (bake glow at cache time).
- NEVER set shadowBlur or filter inside the 60 FPS frame loop.
- Store bat state as Float32Array Structure-of-Arrays (zero per-frame allocations).`,
  },
  hooks: {
    label: "Agent Hooks",
    path: ".kiro/hooks/*.json",
    badge: "PostFileSave Automation",
    summary:
      "Event-driven Kiro hooks verify Rust invariants and keep specs synchronized automatically on every file save.",
    bullets: [
      "cargo-test-on-save.json: runs the entire Rust unit + proptest suite whenever any .rs file is saved.",
      "spec-sync.json: prompts Kiro to re-check swarm-typography design & tasks whenever engine code changes.",
    ],
    snippet: `{
  "name": "cargo-test-on-save",
  "trigger": { "type": "onSave", "patterns": ["src-tauri/src/**/*.rs"] },
  "action": {
    "type": "shell",
    "command": "cargo test --manifest-path src-tauri/Cargo.toml"
  }
}`,
  },
  proptest: {
    label: "Rust + Proptest",
    path: "src-tauri/src/{scheduler,hitbox,store,audio}.rs",
    badge: "25 / 25 Passing",
    summary:
      "Randomized property-based tests (256 generated cases per property) mathematically verify scheduler & hitbox invariants.",
    bullets: [
      "Nothing ever rings before dueAt; repeated ticks at the same timestamp are idempotent.",
      "Every overdue task rings once; Snooze always lands strictly after now + mins; Done never re-fires.",
      "Logical cursor hitbox containment & DPI coordinate conversion hold for arbitrary screen rectangles.",
    ],
    snippet: `proptest! {
  #[test]
  fn center_is_inside(x in -5000.0..5000.0f64, y in -5000.0..5000.0f64,
                      w in 1.0..2000.0f64, h in 1.0..2000.0f64) {
    let r = Rect { x, y, w, h };
    prop_assert!(r.contains(x + w / 2.0, y + h / 2.0));
    prop_assert!(!r.contains(x + w, y));
  }
}`,
  },
  audio: {
    label: "Pure Rust Audio",
    path: "src-tauri/src/audio.rs",
    badge: "0 Audio Files",
    summary:
      "No MP3s, no WAVs, no copyrighted samples. All three Belfry sounds are synthesized mathematically in Rust on a dedicated rodio thread.",
    bullets: [
      "Church Bell: 7 inharmonic partials with independent exponential decay envelopes.",
      "Echolocation Sonar: 2 → 6 kHz exponential sine sweep with 3 decaying echoes.",
      "Wing Flutter: 12 staggered bursts of low-passed noise (~900 Hz one-pole filter).",
    ],
    snippet: `// src-tauri/src/audio.rs — pure mathematical synthesis
let partials = [
  (0.5, 0.35, 2.6), (1.0, 0.50, 1.8), (1.183, 0.32, 1.4),
  (1.506, 0.25, 1.1), (2.0, 0.22, 0.9), (2.514, 0.14, 0.7),
];
// Verified by cargo test: audible peak > 0.05, zero clipping <= 1.0`,
  },
};

function formatBytes(bytes: number): string {
  if (!bytes) return "";
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(1)} MB`;
}

function initialDemoTasks(): Task[] {
  const now = Date.now();
  return [
    {
      id: "demo-1",
      title: "Team Meeting 3PM",
      dueAt: now + 4 * 60_000,
      color: "Amber",
      priority: "High",
      status: "Warning",
      snoozeCount: 0,
      createdAt: now - 30 * 60_000,
    },
    {
      id: "demo-2",
      title: "Deploy Release v1.0",
      dueAt: now + 22 * 60_000,
      color: "Spectral",
      priority: "Normal",
      status: "Pending",
      snoozeCount: 0,
      createdAt: now - 15 * 60_000,
    },
    {
      id: "demo-3",
      title: "Stretch & Hydrate",
      dueAt: now + 52 * 60_000,
      color: "Blood",
      priority: "Low",
      status: "Pending",
      snoozeCount: 0,
      createdAt: now - 5 * 60_000,
    },
  ];
}

export default function ShowcaseApp() {
  // Interactive Notch + Swarm state
  const [tasks, setTasks] = useState<Task[]>(initialDemoTasks);
  const [expanded, setExpanded] = useState(false);
  const [alarm, setAlarm] = useState<Task | null>(null);
  const [dispersing, setDispersing] = useState(false);
  const [dismissKind, setDismissKind] = useState<DismissKind>("done");
  const notchRef = useRef<HTMLDivElement>(null);
  const hovered = useRef(false);
  const collapseTimer = useRef<number | undefined>(undefined);

  // Playground controls
  const [customTitle, setCustomTitle] = useState("TEAM MEETING 3PM");
  const [customColor, setCustomColor] = useState<TaskColor>("Amber");
  const [customPriority, setCustomPriority] = useState<Priority>("High");

  // Kiro explorer tab
  const [kiroTab, setKiroTab] = useState<KiroTab>("specs");
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  // Live GitHub Release & Actions CI metadata
  const [release, setRelease] = useState<ReleaseInfo | null>(null);
  const [releaseStatus, setReleaseStatus] = useState<"loading" | "ready" | "fallback">("loading");
  const [runs, setRuns] = useState<WorkflowRun[]>([]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        let res = await fetch(`https://api.github.com/repos/${REPO}/releases/tags/latest`);
        if (!res.ok) res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`);
        if (!res.ok) throw new Error("No release yet");
        const data: ReleaseInfo = await res.json();
        if (!cancelled) {
          setRelease(data);
          setReleaseStatus("ready");
        }
      } catch {
        if (!cancelled) setReleaseStatus("fallback");
      }

      try {
        const r = await fetch(`https://api.github.com/repos/${REPO}/actions/runs?per_page=3`);
        if (r.ok) {
          const j = await r.json();
          if (!cancelled && Array.isArray(j.workflow_runs)) setRuns(j.workflow_runs);
        }
      } catch {
        /* ignore rate-limit / offline */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const copyText = useCallback((id: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedCmd(id);
    setTimeout(() => setCopiedCmd((cur) => (cur === id ? null : cur)), 1500);
  }, []);

  const maybeCollapse = useCallback(() => {
    window.clearTimeout(collapseTimer.current);
    collapseTimer.current = window.setTimeout(() => {
      const focusedInside = !!notchRef.current?.contains(document.activeElement);
      if (!hovered.current && !focusedInside) setExpanded(false);
    }, 420);
  }, []);

  const onHover = useCallback(
    (inside: boolean) => {
      hovered.current = inside;
      if (inside) {
        window.clearTimeout(collapseTimer.current);
        if (!alarm) setExpanded(true);
      } else {
        maybeCollapse();
      }
    },
    [alarm, maybeCollapse],
  );

  const onFieldFocus = useCallback(
    (focused: boolean) => {
      if (!focused) maybeCollapse();
    },
    [maybeCollapse],
  );

  const getNotchBats = useCallback((): Point[] => {
    const els = notchRef.current?.querySelectorAll("[data-task-id]") ?? [];
    return Array.from(els, (el) => {
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
  }, []);

  const getNotchCenter = useCallback((): Point => {
    const r = notchRef.current?.getBoundingClientRect();
    return r ? { x: r.left + r.width / 2, y: r.top + r.height * 0.5 } : { x: window.innerWidth / 2, y: 20 };
  }, []);

  const launchSwarm = useCallback((title: string, color: TaskColor, priority: Priority) => {
    setExpanded(false);
    setDispersing(false);
    setAlarm({
      id: `swarm-${Date.now()}`,
      title: title.trim() || "BELFRY",
      dueAt: Date.now(),
      color,
      priority,
      status: "Ringing",
      snoozeCount: 0,
      createdAt: Date.now(),
    });
  }, []);

  const dismiss = useCallback((kind: DismissKind) => {
    setDismissKind(kind);
    setDispersing(true);
  }, []);

  const onAddTask = useCallback(async (t: NewTask) => {
    setTasks((prev) => [
      ...prev,
      {
        id: `demo-${Date.now()}`,
        title: t.title,
        dueAt: t.dueAt ?? null,
        color: t.color,
        priority: t.priority,
        status: t.dueAt && t.dueAt - Date.now() <= 5 * 60_000 ? "Warning" : "Pending",
        snoozeCount: 0,
        createdAt: Date.now(),
      },
    ]);
  }, []);

  const onUpdateTask = useCallback(async (id: string, patch: TaskPatch) => {
    setTasks((prev) =>
      prev.map((t) =>
        t.id === id
          ? {
              ...t,
              ...(patch.title !== undefined ? { title: patch.title } : {}),
              ...(patch.dueAt !== undefined ? { dueAt: patch.dueAt } : {}),
              ...(patch.color !== undefined ? { color: patch.color } : {}),
              ...(patch.priority !== undefined ? { priority: patch.priority } : {}),
            }
          : t,
      ),
    );
  }, []);

  const winExe = release?.assets.find((a) => a.name.toLowerCase().endsWith(".exe"));
  const winMsi = release?.assets.find((a) => a.name.toLowerCase().endsWith(".msi"));
  const macDmg = release?.assets.find((a) => a.name.toLowerCase().endsWith(".dmg"));

  const buildDate = release?.published_at
    ? new Date(release.published_at).toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : null;

  const activeKiro = KIRO_TABS[kiroTab];

  return (
    <div className="site-root">
      {/* Real Live Belfry Bat-Notch at Top of Viewport */}
      <BatNotch
        ref={notchRef}
        tasks={tasks}
        expanded={expanded && !alarm}
        ringing={!!alarm && !dispersing}
        focusToken={0}
        onHover={onHover}
        onFieldFocus={onFieldFocus}
        onAdd={onAddTask}
        onUpdate={onUpdateTask}
        onDone={(id) => setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, status: "Done" } : t)))}
        onReopen={(id) => setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, status: "Pending" } : t)))}
        onDelete={(id) => setTasks((prev) => prev.filter((t) => t.id !== id))}
        onClearDone={() => setTasks((prev) => prev.filter((t) => t.status !== "Done"))}
        onSummon={() => launchSwarm(customTitle, customColor, customPriority)}
      />

      {/* Real 60 FPS Full Moon Eclipse Swarm Overlay */}
      <SwarmCanvas
        alarm={alarm}
        dispersing={dispersing}
        dismissKind={dismissKind}
        getNotchBats={getNotchBats}
        getNotchCenter={getNotchCenter}
        onDone={() => dismiss("done")}
        onSnooze={() => dismiss("snooze")}
        onFinished={() => {
          setAlarm(null);
          setDispersing(false);
        }}
        onHitRects={() => {}}
      />

      {/* Top Navigation */}
      <nav className="top-nav">
        <div className="nav-inner">
          <span className="nav-hint">Hover the Bat-Notch above to try it live</span>
          <div className="nav-links">
            <a href="#about">About</a>
            <a href="#playground">Test Swarm</a>
            <a href="#downloads">Downloads &amp; CI</a>
            <a href="#kiro">Built with Kiro</a>
            <a href="#faq">FAQ</a>
            <a href={REPO_URL} target="_blank" rel="noreferrer" className="nav-gh">
              GitHub ↗
            </a>
          </div>
        </div>
      </nav>

      {/* HERO */}
      <header className="hero">
        <div className="hero-moon-glow" aria-hidden />
        <div className="hero-badge">Kiroween 2026 · Costume Contest · Native Rust + Tauri v2</div>
        <h1 className="hero-brand">Belfry</h1>
        <p className="hero-tagline">Reminders That Arrive as a Swarm.</p>
        <p className="hero-sub">
          An always-on-top gothic desktop notch for Windows &amp; macOS. Pending tasks hang outside the notch by
          urgency—when time is up, the notch swings like a bell and <strong>530 bats</strong> part around a full moon to
          spell your reminder.
        </p>

        <div className="hero-ctas">
          <button
            type="button"
            className="cta-primary"
            onClick={() => launchSwarm(customTitle, customColor, customPriority)}
          >
            🦇 Test the Swarm Live
          </button>
          <a href="#downloads" className="cta-secondary">
            ⬇ Download Windows &amp; macOS Setups
          </a>
        </div>

        {/* 30-Second Judge Brief */}
        <div className="brief-strip">
          <div>
            <span className="brief-k">What it does</span>
            <p>Turns desktop reminders into a 60 FPS Full Moon Eclipse bat storm—calm while you work, unmissable when due.</p>
          </div>
          <div>
            <span className="brief-k">Who it&apos;s for</span>
            <p>Anyone with notification blindness who wants a fast, offline-first daily task &amp; sticky-note notch.</p>
          </div>
          <div>
            <span className="brief-k">Why Kiro</span>
            <p>Built spec-first with EARS specs, file-matched steering, PostFileSave test hooks, and 25 Rust/proptest checks.</p>
          </div>
        </div>

        <div className="hero-stats">
          <div>
            <strong>530+</strong>
            <span>60 FPS Bats</span>
          </div>
          <div>
            <strong>0 Files</strong>
            <span>Pure Rust Audio</span>
          </div>
          <div>
            <strong>40 ms</strong>
            <span>Click-Through Poll</span>
          </div>
          <div>
            <strong>Every Commit</strong>
            <span>Auto-Rebuilt CI Setups</span>
          </div>
        </div>
      </header>

      {/* ABOUT & ARCHITECTURE */}
      <section id="about" className="section">
        <div className="section-head">
          <span className="eyebrow">About Belfry</span>
          <h2>Silent While You Focus. Impossible to Ignore When It Counts.</h2>
          <p>
            Ordinary OS toasts vanish in two seconds while you&apos;re deep in code. Belfry replaces passive banners with
            a living, respectful desktop companion engineered in Rust + Tauri v2.
          </p>
        </div>

        <div className="about-grid">
          <article className="about-card">
            <h3>How the Desktop Overlay Works</h3>
            <p>
              Belfry runs as a single transparent, always-on-top window covering your primary monitor. A dedicated Rust
              thread polls cursor coordinates every <strong>40 ms</strong> and toggles{" "}
              <code>set_ignore_cursor_events</code> only when entering or leaving the notch or active alarm buttons—zero
              DWM flicker, zero stolen keyboard focus, and a <strong>0.8 s click-guard</strong> so a click you were
              already making in another app can never accidentally dismiss an alarm.
            </p>
            <div className="arch-diagram" aria-label="Belfry Architecture">
              <div className="arch-box">
                <span className="arch-tag">Rust Core (src-tauri)</span>
                <strong>scheduler.rs · hitbox.rs · audio.rs · store.rs</strong>
                <small>Pure 1 Hz tick, atomic JSON, 40 ms click-through, rodio synthesis</small>
              </div>
              <span className="arch-arrow">⇄ Tauri IPC ⇄</span>
              <div className="arch-box">
                <span className="arch-tag">WebView UI (React + Canvas)</span>
                <strong>BatNotch.tsx · SwarmCanvas.tsx · batPhysics.ts</strong>
                <small>Urgency perch, natural-language quick add, Float32Array 60 FPS SoA</small>
              </div>
            </div>
          </article>

          <article className="about-card">
            <h3>Everyday Shortcuts &amp; Ergonomics</h3>
            <ul className="shortcut-list">
              <li>
                <kbd>Ctrl + Shift + B</kbd>
                <span>Open notch &amp; focus quick-add from any app (<code>Cmd + Shift + B</code> on macOS)</span>
              </li>
              <li>
                <kbd>Esc</kbd>
                <span>Global shortcut while ringing to Snooze 5m (morphs letters into a glowing &ldquo;5&rdquo;)</span>
              </li>
              <li>
                <kbd>Hover Notch</kbd>
                <span>Expands smoothly into Task Manager + natural-language parser (<code>&quot;dentist in 20m&quot;</code>)</span>
              </li>
              <li>
                <kbd>System Tray</kbd>
                <span>Quick access to New Task, Summon Test Swarm, and Quit</span>
              </li>
              <li>
                <kbd>100% Offline</kbd>
                <span>Bundled fonts (Cinzel &amp; UnifrakturMaguntia), atomic local JSON store, zero telemetry</span>
              </li>
            </ul>
          </article>
        </div>
      </section>

      {/* LIVE INTERACTIVE SWARM PLAYGROUND */}
      <section id="playground" className="section">
        <div className="section-head">
          <span className="eyebrow">Interactive Browser Sandbox</span>
          <h2>Test the Full Moon Eclipse Swarm Live</h2>
          <p>
            Runs Belfry&apos;s exact production Canvas engine right in your browser. Sweep your cursor across the formed
            letters to scatter bats, then compare <strong>Snooze 5m</strong> (morphs into a glowing &ldquo;5&rdquo;) vs.{" "}
            <strong>Done</strong> (shatters into 220 rising embers).
          </p>
        </div>

        <div className="playground-card">
          <div className="pg-row">
            <label className="pg-label" htmlFor="swarm-title">
              Reminder Text
            </label>
            <input
              id="swarm-title"
              className="pg-input"
              value={customTitle}
              maxLength={48}
              placeholder="Type your reminder…"
              onChange={(e) => setCustomTitle(e.target.value)}
            />
            <div className="pg-chips">
              {PRESET_TITLES.map((t) => (
                <button
                  key={t}
                  type="button"
                  className={`pg-chip ${customTitle === t ? "on" : ""}`}
                  onClick={() => setCustomTitle(t)}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div className="pg-grid">
            <div className="pg-group">
              <span className="pg-label">Moonlight Accent</span>
              <div className="pg-colors">
                {COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={`pg-color-btn ${customColor === c ? "on" : ""}`}
                    style={{ ["--c" as string]: COLOR_HEX[c] }}
                    onClick={() => setCustomColor(c)}
                  >
                    <span className="pg-swatch" style={{ background: COLOR_HEX[c] }} />
                    {c}
                  </button>
                ))}
              </div>
            </div>

            <div className="pg-group">
              <span className="pg-label">Priority Temperament</span>
              <div className="pg-prios">
                {PRIORITIES.map((pr) => (
                  <button
                    key={pr.value}
                    type="button"
                    className={`pg-prio-btn ${customPriority === pr.value ? "on" : ""}`}
                    onClick={() => setCustomPriority(pr.value)}
                  >
                    <strong>{pr.label}</strong>
                    <span>{pr.desc}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="pg-footer">
            <button
              type="button"
              className="cta-primary"
              onClick={() => launchSwarm(customTitle, customColor, customPriority)}
            >
              🦇 Summon Swarm Now
            </button>
            <span className="pg-tip">
              Tip: Press <kbd>Esc</kbd> to trigger Snooze &ldquo;5&rdquo;, or hover the top Bat-Notch to add tasks.
            </span>
          </div>
        </div>
      </section>

      {/* DOWNLOADS + GITHUB ACTIONS ARTIFACTS + UNSIGNED NOTICE */}
      <section id="downloads" className="section">
        <div className="section-head">
          <span className="eyebrow">Native Desktop Setups &amp; CI Artifacts</span>
          <h2>Download Belfry for Windows &amp; macOS</h2>
          <p>
            Every commit pushed to <code>main</code> runs <code>tsc</code>, <code>vite build</code>, and all 25 Rust/
            <code>proptest</code> tests on GitHub Actions, then compiles fresh Windows &amp; macOS setups and publishes
            them both as <strong>GitHub Actions Artifacts</strong> and to the public rolling <code>latest</code> release.
          </p>
        </div>

        {/* Continuous Build Status Bar */}
        <div className="ci-banner">
          <div className="ci-status">
            <span className="ci-pulse" />
            <div>
              <strong>Continuous Delivery — Rebuilt on Every Commit</strong>
              <p>
                {releaseStatus === "ready" && release
                  ? `Latest rolling release: ${release.name}${buildDate ? ` · Published ${buildDate}` : ""}`
                  : "Fresh Windows (.exe / .msi) & Universal macOS (.dmg) setups are automatically compiled by GitHub Actions on every push to main."}
              </p>
            </div>
          </div>
          <div className="ci-links">
            <a href={LATEST_RELEASE_PAGE} target="_blank" rel="noreferrer" className="ci-link">
              Rolling Latest Release ↗
            </a>
            <a href={ACTIONS_URL} target="_blank" rel="noreferrer" className="ci-link">
              CI Artifacts ↗
            </a>
          </div>
        </div>

        {/* OS Download Cards */}
        <div className="dl-grid">
          <article className="dl-card">
            <div className="dl-head">
              <span className="dl-icon">🪟</span>
              <div>
                <h3>Windows x64</h3>
                <span className="dl-sub">Windows 10 / 11 · WebView2 Native Overlay</span>
              </div>
            </div>
            <div className="dl-buttons">
              <a
                href={winExe?.browser_download_url ?? LATEST_RELEASE_PAGE}
                target="_blank"
                rel="noreferrer"
                className="dl-btn primary"
              >
                <span>Download Setup (.exe)</span>
                <em>{winExe ? formatBytes(winExe.size) : "Latest Release"}</em>
              </a>
              <a
                href={winMsi?.browser_download_url ?? LATEST_RELEASE_PAGE}
                target="_blank"
                rel="noreferrer"
                className="dl-btn"
              >
                <span>Download MSI Installer (.msi)</span>
                <em>{winMsi ? formatBytes(winMsi.size) : "Latest Release"}</em>
              </a>
            </div>
          </article>

          <article className="dl-card">
            <div className="dl-head">
              <span className="dl-icon">🍎</span>
              <div>
                <h3>macOS Universal</h3>
                <span className="dl-sub">Apple Silicon (M1–M4) &amp; Intel · Universal Binary</span>
              </div>
            </div>
            <div className="dl-buttons">
              <a
                href={macDmg?.browser_download_url ?? LATEST_RELEASE_PAGE}
                target="_blank"
                rel="noreferrer"
                className="dl-btn primary"
              >
                <span>Download Disk Image (.dmg)</span>
                <em>{macDmg ? formatBytes(macDmg.size) : "Latest Release"}</em>
              </a>
              <a href={RELEASES_URL} target="_blank" rel="noreferrer" className="dl-btn">
                <span>Browse All Releases &amp; Tags</span>
                <em>GitHub ↗</em>
              </a>
            </div>
          </article>
        </div>

        {/* Live CI Workflow Runs & Build From Source */}
        <div className="artifacts-grid">
          <div className="artifacts-card">
            <div className="ac-head">
              <h3>GitHub Actions Build Artifacts</h3>
              <a href={ACTIONS_URL} target="_blank" rel="noreferrer">
                All runs ↗
              </a>
            </div>
            <p className="ac-desc">
              Each workflow run uploads raw <code>belfry-windows-latest</code> and <code>belfry-macos-latest</code>{" "}
              bundle artifacts before updating the public <code>latest</code> release.
            </p>
            {runs.length > 0 ? (
              <ul className="runs-list">
                {runs.map((r) => (
                  <li key={r.id}>
                    <a href={r.html_url} target="_blank" rel="noreferrer">
                      <span className={`run-dot ${r.conclusion ?? r.status}`} />
                      <span className="run-sha">{r.head_sha.slice(0, 7)}</span>
                      <span className="run-msg">{(r.head_commit?.message ?? r.name).split("\n")[0]}</span>
                      <span className="run-badge">{r.conclusion ?? r.status}</span>
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="runs-fallback">
                Open{" "}
                <a href={ACTIONS_URL} target="_blank" rel="noreferrer">
                  GitHub Actions → Build Belfry
                </a>{" "}
                to inspect live runs and download per-commit <code>.msi</code>, <code>.exe</code>, and <code>.dmg</code>{" "}
                artifacts.
              </div>
            )}
          </div>

          <div className="artifacts-card">
            <div className="ac-head">
              <h3>Or Build From Source</h3>
              <button
                type="button"
                className="copy-mini"
                onClick={() =>
                  copyText("src", `git clone ${REPO_URL}.git && cd Belfry && npm install && npx tauri dev`)
                }
              >
                {copiedCmd === "src" ? "✓ Copied" : "Copy"}
              </button>
            </div>
            <p className="ac-desc">Requires Rust (stable) and Node 20+. Compiles natively in under a minute:</p>
            <pre className="code-snippet">
              {`git clone ${REPO_URL}.git
cd Belfry
npm install
npx tauri dev        # run desktop overlay
npx tauri build      # build local installer`}
            </pre>
          </div>
        </div>

        {/* Prominent Unsigned Build Notice */}
        <div className="unsigned-warning" role="note">
          <div className="uw-title">⚠️ Important Notice — Unsigned Open-Source Builds</div>
          <p>
            Belfry is a free MIT open-source project and its automated CI setups are currently{" "}
            <strong>not code-signed</strong> with a commercial Apple Developer or Windows Authenticode certificate. Your
            OS will display a standard unknown-publisher warning on first launch:
          </p>
          <div className="uw-cols">
            <div>
              <strong>On Windows (SmartScreen)</strong>
              <p>
                Click <strong>More info</strong> → <strong>Run anyway</strong> to launch the installer.
              </p>
            </div>
            <div>
              <div className="uw-row-head">
                <strong>On macOS (Gatekeeper)</strong>
                <button
                  type="button"
                  className="copy-mini"
                  onClick={() => copyText("mac", "xattr -cr /Applications/Belfry.app")}
                >
                  {copiedCmd === "mac" ? "✓ Copied" : "Copy xattr"}
                </button>
              </div>
              <p>
                <strong>Right-click</strong> <code>Belfry.app</code> → <strong>Open</strong> on first launch, or run{" "}
                <code>xattr -cr /Applications/Belfry.app</code>.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* BUILT WITH KIRO DEEP DIVE */}
      <section id="kiro" className="section">
        <div className="section-head">
          <span className="eyebrow">Built with Kiro · Spec-First Workflow</span>
          <h2>Inside Our Committed <code>.kiro/</code> Directory</h2>
          <p>
            Instead of raw vibe coding, Belfry was engineered with Kiro&apos;s full spec-driven pipeline—EARS
            requirements, file-matched steering, PostFileSave hooks, and property-based Rust tests.
          </p>
        </div>

        <div className="kiro-panel">
          <div className="kiro-tabs" role="tablist">
            {(Object.keys(KIRO_TABS) as KiroTab[]).map((key) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={kiroTab === key}
                className={`kiro-tab ${kiroTab === key ? "on" : ""}`}
                onClick={() => setKiroTab(key)}
              >
                {KIRO_TABS[key].label}
              </button>
            ))}
            <a href={KIRO_TREE_URL} target="_blank" rel="noreferrer" className="kiro-browse">
              Browse .kiro/ on GitHub ↗
            </a>
          </div>

          <div className="kiro-body">
            <div className="kiro-info">
              <div className="kiro-meta">
                <span className="kiro-badge">{activeKiro.badge}</span>
                <code>{activeKiro.path}</code>
              </div>
              <p className="kiro-summary">{activeKiro.summary}</p>
              <ul className="kiro-bullets">
                {activeKiro.bullets.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
            </div>
            <pre className="code-snippet kiro-code">{activeKiro.snippet}</pre>
          </div>
        </div>
      </section>

      {/* FEATURES GRID */}
      <section id="features" className="section">
        <div className="section-head">
          <span className="eyebrow">Craft &amp; Engineering</span>
          <h2>Built to Be Unforgettable—and Genuinely Useful</h2>
        </div>

        <div className="feat-grid">
          <article className="feat-card">
            <span className="feat-num">01</span>
            <h3>Full Moon Eclipse</h3>
            <p>
              Up to 530 black bats across 3 depth layers part around a textured pale full moon, framing razor-sharp
              Cinzel 900 backlit silhouette text.
            </p>
          </article>
          <article className="feat-card">
            <span className="feat-num">02</span>
            <h3>Sonar Reveal &amp; Living Swarm</h3>
            <p>
              An echolocation ring expands from the notch to illuminate each bat. Scout bats loop around the moon, and
              moving your cursor startles nearby bats.
            </p>
          </article>
          <article className="feat-card">
            <span className="feat-num">03</span>
            <h3>Two Distinct Exits</h3>
            <p>
              <strong>Snooze 5m</strong> morphs the letters into a glowing &ldquo;5&rdquo; flying back into the notch.{" "}
              <strong>Done</strong> shatters the reminder into 220 rising embers.
            </p>
          </article>
          <article className="feat-card">
            <span className="feat-num">04</span>
            <h3>Urgency Perch &amp; Quick Add</h3>
            <p>
              Hanging bats drop lower and sway harder as deadlines approach. Hover the notch for natural-language task
              capture, priority tags, and completion filters.
            </p>
          </article>
          <article className="feat-card">
            <span className="feat-num">05</span>
            <h3>100% Synthesized Rust Audio</h3>
            <p>
              Zero external sound files. Inharmonic church-bell partials, 2→6 kHz sonar chirps, and wing flutter are
              generated live in Rust via <code>rodio</code>.
            </p>
          </article>
          <article className="feat-card">
            <span className="feat-num">06</span>
            <h3>Click-Through &amp; Focus-Safe</h3>
            <p>
              Your desktop stays 100% clickable beneath the transparent overlay. Alarms never steal keyboard focus and
              arm buttons after 0.8 s to prevent accidental clicks.
            </p>
          </article>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="section">
        <div className="section-head">
          <span className="eyebrow">FAQ &amp; Transparency</span>
          <h2>Common Questions</h2>
        </div>

        <div className="faq-list">
          <details className="faq-item" open>
            <summary>Why are the Windows and macOS setups unsigned?</summary>
            <p>
              Code-signing certificates cost hundreds of dollars per year. Because Belfry is a free, MIT-licensed
              open-source hackathon project, every commit is compiled publicly on GitHub Actions runners so you can
              inspect the exact source code and build logs—then bypass SmartScreen or Gatekeeper in one click.
            </p>
          </details>
          <details className="faq-item">
            <summary>Does Belfry send any data or telemetry to the cloud?</summary>
            <p>
              No. The desktop app is 100% offline-first: fonts are bundled locally, audio is synthesized mathematically
              in Rust, and tasks are persisted atomically to a local JSON file on your machine.
            </p>
          </details>
          <details className="faq-item">
            <summary>Will the overlay block clicks or steal focus while I&apos;m typing?</summary>
            <p>
              Never. Rust polls the cursor every 40 ms and keeps the window click-through everywhere except the notch
              and active alarm controls. Alarms never grab keyboard focus, and buttons ignore clicks for the first 0.8 s
              so you cannot accidentally dismiss a reminder mid-click.
            </p>
          </details>
          <details className="faq-item">
            <summary>How do updates work when new commits land?</summary>
            <p>
              Every push to <code>main</code> triggers our GitHub Actions matrix (<code>windows-latest</code> and{" "}
              <code>macos-latest</code>), runs all TypeScript and Rust tests, builds fresh <code>.exe</code>,{" "}
              <code>.msi</code>, and universal <code>.dmg</code> bundles, and automatically updates the rolling{" "}
              <code>latest</code> release linked right on this page.
            </p>
          </details>
        </div>
      </section>

      <footer className="site-footer">
        <div>
          <strong className="footer-brand">Belfry</strong> · MIT Open Source · Built with Rust, Tauri v2, React &amp;
          Kiro
        </div>
        <div className="footer-links">
          <a href={REPO_URL} target="_blank" rel="noreferrer">
            Source Code
          </a>
          <a href={KIRO_TREE_URL} target="_blank" rel="noreferrer">
            .kiro/ Directory
          </a>
          <a href={LATEST_RELEASE_PAGE} target="_blank" rel="noreferrer">
            Latest Setups
          </a>
          <a href={ACTIONS_URL} target="_blank" rel="noreferrer">
            GitHub Actions
          </a>
        </div>
      </footer>
    </div>
  );
}
