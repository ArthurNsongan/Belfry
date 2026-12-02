import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { Swarm, moonRadius, textWidthOnMoon, type DismissKind, type Phase, type Point } from "../engine/batPhysics";
import { describeDue } from "../parse";
import { SWARM_FONT_FAMILY, sampleText } from "../engine/textSampler";
import { api } from "../ipc";
import type { Rect, Task } from "../types/task";
import { COLOR_HEX, TEST_TASK_ID, tollCount } from "../types/task";

interface Props {
  alarm: Task | null;
  dispersing: boolean;
  dismissKind: DismissKind;
  getNotchBats: () => Point[];
  getNotchCenter: () => Point;
  onDone: () => void;
  onSnooze: () => void;
  onFinished: () => void;
  onHitRects: (rects: Rect[]) => void;
}

const ARM_DELAY_MS = 800;
const showFps = typeof location !== "undefined" && new URLSearchParams(location.search).has("fps");

export function SwarmCanvas(p: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const buttonsRef = useRef<HTMLDivElement>(null);
  const swarmRef = useRef<Swarm | null>(null);
  const rafRef = useRef(0);
  const props = useRef(p);
  props.current = p;

  const [phase, setPhase] = useState<Phase | null>(null);
  const [bbox, setBbox] = useState<Rect | null>(null);
  const [fps, setFps] = useState({ fps: 0, ms: 0, bats: 0 });

  // Build a swarm when an alarm arrives.
  useEffect(() => {
    const alarm = p.alarm;
    if (!alarm) return;
    let cancelled = false;

    (async () => {
      // The sampler needs the bundled font, not a fallback.
      try {
        await document.fonts.load(`900 100px ${SWARM_FONT_FAMILY}`, alarm.title);
      } catch {
        /* fall back to whatever is available */
      }
      if (cancelled) return;
      const canvas = canvasRef.current!;
      const dpr = window.devicePixelRatio || 1;
      const w = window.innerWidth;
      const h = window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      const ctx = canvas.getContext("2d")!;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingQuality = "high";

      // The title is sized to stay on the pale moon: black letters on the black
      // curtain would be unreadable.
      const moonR = moonRadius(w, h);
      const sample = sampleText(alarm.title, w, h, Math.random, textWidthOnMoon(moonR));
      const swarm = new Swarm({
        sample,
        moonR,
        viewW: w,
        viewH: h,
        color: alarm.color,
        priority: alarm.priority,
        notchBats: props.current.getNotchBats(),
        notchCenter: props.current.getNotchCenter(),
        tolls: tollCount(alarm.dueAt),
      });
      swarm.onPhase = (ph) => {
        setPhase(ph);
        // The echolocation ring leaves the notch as the text forms.
        if (ph === "formed") api.sonarPing().catch(() => {});
      };
      swarmRef.current = swarm;
      if (showFps) (window as unknown as { __swarm?: Swarm }).__swarm = swarm;
      setBbox(sample.bbox);
      setPhase("converge");

      let last = performance.now();
      let frames = 0;
      let work = 0;
      let fpsT = last;
      const loop = (now: number) => {
        const dt = (now - last) / 1000;
        last = now;
        const w0 = performance.now();
        swarm.step(dt);
        swarm.draw(ctx);
        if (showFps) {
          work += performance.now() - w0;
          frames++;
          if (now - fpsT >= 500) {
            setFps({ fps: Math.round((frames * 1000) / (now - fpsT)), ms: work / frames, bats: swarm.n });
            frames = 0;
            work = 0;
            fpsT = now;
          }
        }
        if (swarm.phase === "done") {
          rafRef.current = 0;
          swarmRef.current = null;
          setPhase(null);
          setBbox(null);
          props.current.onFinished();
          return;
        }
        rafRef.current = requestAnimationFrame(loop);
      };
      rafRef.current = requestAnimationFrame(loop);
    })();

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    };
  }, [p.alarm]);

  // Stop the loop on unmount.
  useEffect(() => () => cancelAnimationFrame(rafRef.current), []);

  useEffect(() => {
    if (p.dispersing) swarmRef.current?.disperse(p.dismissKind);
  }, [p.dispersing, p.dismissKind]);

  // Interactive cursor repulsion while the swarm is active.
  useEffect(() => {
    if (!p.alarm || p.dispersing) return;
    const onMove = (e: MouseEvent) => swarmRef.current?.setCursor(e.clientX, e.clientY);
    const onLeave = () => swarmRef.current?.setCursor(-9999, -9999);
    window.addEventListener("mousemove", onMove, { passive: true });
    window.addEventListener("mouseleave", onLeave);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseleave", onLeave);
    };
  }, [p.alarm, p.dispersing]);

  const formed = phase === "formed" && !p.dispersing && !!p.alarm;
  // Buttons take clicks only after a short delay, so a click the user was already
  // making in another app (now under the overlay) cannot dismiss the alarm.
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!formed) return setArmed(false);
    const id = window.setTimeout(() => setArmed(true), ARM_DELAY_MS);
    return () => window.clearTimeout(id);
  }, [formed]);
  const interactive = formed && armed;

  // Report clickable rects (title box + buttons) while the text is formed.
  useLayoutEffect(() => {
    if (!interactive) {
      props.current.onHitRects([]);
      return;
    }
    const rects: Rect[] = [];
    for (const el of [boxRef.current, buttonsRef.current]) {
      if (!el) continue;
      const r = el.getBoundingClientRect();
      rects.push({ x: r.left, y: r.top, w: r.width, h: r.height });
    }
    props.current.onHitRects(rects);
  }, [interactive, bbox]);

  // Esc snoozes.
  useEffect(() => {
    if (!p.alarm || p.dispersing) return;
    const onKey = (e: KeyboardEvent) => {
      // In Tauri, Esc is a global shortcut handled by Rust; this covers the browser mock
      // and the case where the overlay already has focus.
      if (e.key === "Escape") props.current.onSnooze();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [p.alarm, p.dispersing]);

  const accent = p.alarm ? COLOR_HEX[p.alarm.color] : "#7df9ff";

  return (
    <div className="swarm-layer" style={{ ["--accent" as string]: accent }}>
      <canvas ref={canvasRef} className="swarm-canvas" />
      {bbox && (
        <div
          ref={boxRef}
          className={`swarm-box ${interactive ? "on" : ""}`}
          style={{ left: bbox.x - 24, top: bbox.y - 24, width: bbox.w + 48, height: bbox.h + 48 }}
          aria-live="assertive"
          aria-label={p.alarm?.title}
        />
      )}
      {bbox && formed && p.alarm && (
        <div className="swarm-caption" style={{ top: bbox.y + bbox.h + 18 }}>
          {p.alarm.dueAt !== null && p.alarm.id !== TEST_TASK_ID ? `Due ${describeDue(p.alarm.dueAt)}` : "Test swarm"}
          {p.alarm.snoozeCount > 0 && ` · snoozed ${p.alarm.snoozeCount}×`}
        </div>
      )}
      {bbox && formed && (
        <div
          ref={buttonsRef}
          className={`swarm-buttons ${armed ? "" : "unarmed"}`}
          style={{ top: bbox.y + bbox.h + 72 }}
        >
          {/* No autoFocus: the user may be typing elsewhere when the alarm fires. */}
          <button className="spectral-btn" onClick={() => p.onDone()}>
            Done
          </button>
          <button className="spectral-btn ghost" onClick={() => p.onSnooze()}>
            Snooze 5m
          </button>
        </div>
      )}
      {showFps && phase && (
        <div className="fps">
          {fps.fps} fps · {fps.ms.toFixed(2)} ms/frame · {fps.bats} bats
        </div>
      )}
    </div>
  );
}
