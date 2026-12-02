import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import { BatNotch } from "./components/BatNotch";
import { SwarmCanvas } from "./components/SwarmCanvas";
import type { DismissKind, Point } from "./engine/batPhysics";
import { api, isTauri } from "./ipc";
import type { NewTask, Rect, Task } from "./types/task";

type Mode = "idle" | "expanded" | "swarming" | "dispersing";

const HIT_PAD = 6;
const COLLAPSE_DELAY_MS = 450;

const debug = (...args: unknown[]) => {
  if (import.meta.env.DEV) console.debug("[belfry]", ...args);
};

function rectOf(el: Element, pad = 0): Rect {
  const r = el.getBoundingClientRect();
  return { x: r.left - pad, y: r.top - pad, w: r.width + pad * 2, h: r.height + pad * 2 };
}

export default function App() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [mode, setMode] = useState<Mode>("idle");
  const [dismissKind, setDismissKind] = useState<DismissKind>("done");
  const [alarm, setAlarm] = useState<Task | null>(null);
  const [focusToken, setFocusToken] = useState(0);
  const [swarmRects, setSwarmRects] = useState<Rect[]>([]);
  const notchRef = useRef<HTMLDivElement>(null);
  const hovered = useRef(false);
  const collapseTimer = useRef<number | undefined>(undefined);
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const alarmRef = useRef(alarm);
  alarmRef.current = alarm;

  // ---- Backend events ----------------------------------------------------

  useEffect(() => {
    api.listTasks().then(setTasks);
    const subs = [
      api.listen("tasks-changed", setTasks),
      api.listen("alarm-fired", (task) => {
        debug("alarm-fired", task.id);
        setAlarm(task);
        setMode("swarming");
      }),
      api.listen("alarm-cleared", ({ id }) => {
        debug("alarm-cleared", id, modeRef.current);
        if (alarmRef.current?.id === id && modeRef.current === "swarming") setMode("dispersing");
      }),
      api.listen("notch-hover", ({ inside }) => onHover(inside)),
      api.listen("expand-notch", () => {
        if (modeRef.current === "idle" || modeRef.current === "expanded") {
          setMode("expanded");
          setFocusToken((n) => n + 1);
        }
      }),
    ];
    return () => {
      subs.forEach((s) => s.then((un) => un()));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Browser demo: ?summon=TEAM%20MEETING%203PM triggers a swarm on load.
  useEffect(() => {
    if (isTauri) return;
    const title = new URLSearchParams(location.search).get("summon");
    if (title === null) return;
    const id = window.setTimeout(() => api.triggerTestSwarm(title), 400);
    return () => window.clearTimeout(id);
  }, []);

  // ---- Hover expand / collapse -------------------------------------------

  const maybeCollapse = useCallback(() => {
    window.clearTimeout(collapseTimer.current);
    collapseTimer.current = window.setTimeout(() => {
      const focusedInside = !!notchRef.current?.contains(document.activeElement);
      if (!hovered.current && !focusedInside && modeRef.current === "expanded") setMode("idle");
    }, COLLAPSE_DELAY_MS);
  }, []);

  const onHover = useCallback(
    (inside: boolean) => {
      if (hovered.current === inside) return;
      hovered.current = inside;
      if (inside) {
        window.clearTimeout(collapseTimer.current);
        if (modeRef.current === "idle") setMode("expanded");
      } else {
        maybeCollapse();
      }
    },
    [maybeCollapse],
  );

  const onFieldFocus = useCallback(
    (focused: boolean) => {
      if (!focused) maybeCollapse();
    },
    [maybeCollapse],
  );

  // ---- Hit regions -------------------------------------------------------

  // Regions are sent in *physical* pixels of the window (CSS px × this webview's own
  // devicePixelRatio). Rust compares them with the raw cursor position, so a
  // disagreement between Tauri's scale factor and the webview's (DPI change,
  // zoom) can no longer offset the clickable zones.
  const lastSent = useRef("");
  const sendRegions = useCallback(() => {
    const css: Rect[] = [];
    if (notchRef.current) css.push(rectOf(notchRef.current, HIT_PAD));
    if (modeRef.current === "swarming") css.push(...swarmRectsRef.current);
    const dpr = window.devicePixelRatio || 1;
    const regions = css.map((r) => ({ x: r.x * dpr, y: r.y * dpr, w: r.w * dpr, h: r.h * dpr }));
    const json = JSON.stringify(regions.map((r) => [r.x, r.y, r.w, r.h].map(Math.round)));
    if (json === lastSent.current) return;
    lastSent.current = json;
    api.setHitRegions(regions).catch(() => {});
  }, []);
  const swarmRectsRef = useRef(swarmRects);
  swarmRectsRef.current = swarmRects;

  useLayoutEffect(() => {
    const el = notchRef.current;
    if (!el) return;
    const ro = new ResizeObserver(sendRegions);
    ro.observe(el);
    window.addEventListener("resize", sendRegions);
    // ResizeObserver misses position-only changes (recentering, DPI switch, the
    // spring overshoot settling): also re-measure after transitions and every 250 ms.
    el.addEventListener("transitionend", sendRegions);
    const poll = window.setInterval(sendRegions, 250);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", sendRegions);
      el.removeEventListener("transitionend", sendRegions);
      window.clearInterval(poll);
    };
  }, [sendRegions]);

  useLayoutEffect(sendRegions, [mode, swarmRects, sendRegions]);

  // ---- Swarm wiring ------------------------------------------------------

  const getNotchBats = useCallback((): Point[] => {
    const els = notchRef.current?.querySelectorAll("[data-task-id]") ?? [];
    return Array.from(els, (el) => {
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
  }, []);

  const getNotchCenter = useCallback((): Point => {
    const r = notchRef.current?.getBoundingClientRect();
    return r ? { x: r.left + r.width / 2, y: r.top + r.height * 0.5 } : { x: window.innerWidth / 2, y: 0 };
  }, []);

  const dismiss = useCallback((how: DismissKind) => {
    const a = alarmRef.current;
    if (!a || modeRef.current !== "swarming") return;
    debug("dismiss", how, a.id);
    setDismissKind(how);
    setMode("dispersing");
    (how === "done" ? api.completeTask(a.id) : api.snoozeTask(a.id, 5)).catch(console.error);
  }, []);

  const onFinished = useCallback(() => {
    debug("swarm finished");
    setAlarm(null);
    setSwarmRects([]);
    setMode(hovered.current ? "expanded" : "idle");
    api.swarmFinished().catch(console.error);
  }, []);

  const onAdd = useCallback((t: NewTask) => api.addTask(t), []);

  return (
    <>
      <SwarmCanvas
        alarm={alarm}
        dispersing={mode === "dispersing"}
        dismissKind={dismissKind}
        getNotchBats={getNotchBats}
        getNotchCenter={getNotchCenter}
        onDone={() => dismiss("done")}
        onSnooze={() => dismiss("snooze")}
        onFinished={onFinished}
        onHitRects={setSwarmRects}
      />
      <BatNotch
        ref={notchRef}
        tasks={tasks}
        expanded={mode === "expanded"}
        ringing={mode === "swarming"}
        focusToken={focusToken}
        onHover={onHover}
        onFieldFocus={onFieldFocus}
        onAdd={onAdd}
        onUpdate={(id, patch) => api.updateTask(id, patch)}
        onDone={(id) => api.completeTask(id).catch(console.error)}
        onReopen={(id) => api.reopenTask(id).catch(console.error)}
        onDelete={(id) => api.deleteTask(id).catch(console.error)}
        onClearDone={() => api.clearDone().catch(console.error)}
        onSummon={() => {
          setMode("idle");
          api.triggerTestSwarm().catch(console.error);
        }}
      />
    </>
  );
}
