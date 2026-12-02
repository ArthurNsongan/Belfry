// Renders a title offscreen and samples its filled pixels into 220–320 target
// points, in screen CSS pixels, centered on the viewport.

import type { Rect } from "../types/task";

/** Lower bound of the target range: short titles at max font size land well above it. */
export const MIN_POINTS = 220;
export const MAX_POINTS = 320;
const MIN_STEP = 2;
const MAX_STEP = 48;

/** Bold, legible font for the swarm. Fraktur is too ornate to read at 300 points. */
export const SWARM_FONT_FAMILY = '"Cinzel", "Times New Roman", serif';
const FONT_WEIGHT = 900;

export interface TextSample {
  points: Float32Array; // x0, y0, x1, y1, ...
  count: number;
  step: number;
  bbox: Rect;
  lines: string[];
  fontSize: number;
}

function font(size: number) {
  return `${FONT_WEIGHT} ${Math.round(size)}px ${SWARM_FONT_FAMILY}`;
}

/** Splits at the space closest to the middle. */
export function splitInTwo(text: string): [string, string] | null {
  const mid = text.length / 2;
  let best = -1;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === " " && (best < 0 || Math.abs(i - mid) < Math.abs(best - mid))) best = i;
  }
  if (best < 0) return null;
  return [text.slice(0, best).trim(), text.slice(best + 1).trim()];
}

export function layoutLines(
  ctx: CanvasRenderingContext2D,
  title: string,
  viewW: number,
  viewH: number,
  maxWidth = viewW * 0.8,
): { lines: string[]; size: number } {
  const maxW = maxWidth;
  const maxSize = viewH * 0.18;
  const minSize = viewH * 0.05;
  // Measured with the same letter spacing the text is drawn with.
  const spaced = "letterSpacing" in ctx;
  const widest = (lines: string[], size: number) => {
    ctx.font = font(size);
    if (spaced) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = "0.05em";
    return Math.max(...lines.map((l) => ctx.measureText(l).width));
  };
  const fit = (lines: string[], cap: number) => {
    const w = widest(lines, 100);
    return Math.min(cap, (100 * maxW) / Math.max(1, w));
  };

  const one = [title];
  const oneSize = fit(one, maxSize);
  if (oneSize >= viewH * 0.1) return { lines: one, size: oneSize };

  const two = splitInTwo(title);
  if (two) {
    const twoSize = fit(two, maxSize * 0.85);
    if (twoSize > oneSize) {
      if (twoSize >= minSize) return { lines: two, size: twoSize };
      return { lines: two.map((l) => ellipsize(ctx, l, minSize, maxW)), size: minSize };
    }
  }
  if (oneSize >= minSize) return { lines: one, size: oneSize };
  return { lines: [ellipsize(ctx, title, minSize, maxW)], size: minSize };
}

function ellipsize(ctx: CanvasRenderingContext2D, text: string, size: number, maxW: number) {
  ctx.font = font(size);
  if (ctx.measureText(text).width <= maxW) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(t + "…").width > maxW) t = t.slice(0, -1);
  return t.trimEnd() + "…";
}

function countAt(data: Uint8ClampedArray, w: number, h: number, step: number, box: Rect): number {
  let n = 0;
  const x0 = Math.max(0, Math.floor(box.x));
  const y0 = Math.max(0, Math.floor(box.y));
  const x1 = Math.min(w, Math.ceil(box.x + box.w));
  const y1 = Math.min(h, Math.ceil(box.y + box.h));
  for (let y = y0 + (step >> 1); y < y1; y += step) {
    for (let x = x0 + (step >> 1); x < x1; x += step) {
      if (data[(y * w + x) * 4 + 3] > 128) n++;
    }
  }
  return n;
}

/**
 * `maxWidth` bounds the widest line (default 80% of the view). The swarm passes the
 * width of the moon so the title never spills onto the dark curtain, where black
 * letters would be unreadable.
 */
export function sampleText(
  title: string,
  viewW: number,
  viewH: number,
  random = Math.random,
  maxWidth?: number,
): TextSample {
  const w = Math.max(1, Math.round(viewW));
  const h = Math.max(1, Math.round(viewH));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;

  const text = title.trim() || "…";
  const { lines, size } = layoutLines(ctx, text, w, h, maxWidth);
  ctx.font = font(size);
  if ("letterSpacing" in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = "0.05em";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#fff";
  const lineH = size * 1.05;
  const cy = h * 0.42;
  const top = cy - (lineH * (lines.length - 1)) / 2;
  lines.forEach((l, i) => ctx.fillText(l, w / 2, top + i * lineH));

  // Only scan the area the text can occupy.
  const area: Rect = { x: w * 0.08, y: top - lineH, w: w * 0.84, h: lineH * (lines.length + 1) };
  const data = ctx.getImageData(0, 0, w, h).data;

  // Count decreases as step grows. Take the finest step that stays under the
  // cap: more points means more legible letters.
  let step = MIN_STEP;
  let n = countAt(data, w, h, step, area);
  while (n > MAX_POINTS && step < MAX_STEP) n = countAt(data, w, h, ++step, area);

  const points = new Float32Array(n * 2);
  let k = 0;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const x0 = Math.max(0, Math.floor(area.x));
  const y0 = Math.max(0, Math.floor(area.y));
  const x1 = Math.min(w, Math.ceil(area.x + area.w));
  const y1 = Math.min(h, Math.ceil(area.y + area.h));
  const jitter = step * 0.08;
  for (let y = y0 + (step >> 1); y < y1; y += step) {
    for (let x = x0 + (step >> 1); x < x1; x += step) {
      if (data[(y * w + x) * 4 + 3] > 128 && k < n) {
        const px = x + (random() - 0.5) * jitter;
        const py = y + (random() - 0.5) * jitter;
        points[k * 2] = px;
        points[k * 2 + 1] = py;
        k++;
        if (px < minX) minX = px;
        if (py < minY) minY = py;
        if (px > maxX) maxX = px;
        if (py > maxY) maxY = py;
      }
    }
  }
  if (k === 0) {
    minX = maxX = w / 2;
    minY = maxY = cy;
  }
  const pad = step;
  return {
    points: points.subarray(0, k * 2),
    count: k,
    step,
    bbox: { x: minX - pad, y: minY - pad, w: maxX - minX + 2 * pad, h: maxY - minY + 2 * pad },
    lines,
    fontSize: size,
  };
}

/** Samples a single bold glyph (e.g. "5" for Snooze) centered at (cx, cy) into `targetCount` points. */
export function sampleGlyph(
  glyph: string,
  cx: number,
  cy: number,
  fontSize: number,
  targetCount: number,
): Float32Array {
  const out = new Float32Array(targetCount * 2);
  if (typeof document === "undefined" || targetCount <= 0) return out;
  const box = Math.max(64, Math.ceil(fontSize * 1.4));
  const canvas = document.createElement("canvas");
  canvas.width = box;
  canvas.height = box;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return out;

  ctx.font = font(fontSize);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#fff";
  ctx.fillText(glyph, box / 2, box / 2);

  const data = ctx.getImageData(0, 0, box, box).data;
  const pts: number[] = [];
  const step = Math.max(2, Math.floor(box / 36));
  for (let y = 0; y < box; y += step) {
    for (let x = 0; x < box; x += step) {
      if (data[(y * box + x) * 4 + 3] > 128) {
        pts.push(cx + (x - box / 2), cy + (y - box / 2));
      }
    }
  }
  const avail = pts.length / 2;
  if (avail === 0) {
    for (let i = 0; i < targetCount; i++) {
      out[i * 2] = cx;
      out[i * 2 + 1] = cy;
    }
    return out;
  }
  for (let i = 0; i < targetCount; i++) {
    const idx = Math.floor((i / targetCount) * avail) % avail;
    out[i * 2] = pts[idx * 2];
    out[i * 2 + 1] = pts[idx * 2 + 1];
  }
  return out;
}
