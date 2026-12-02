// Swarm simulation, structure-of-arrays. No allocations in step()/draw().
// Features:
// 1. Full Moon Eclipse behind razor-sharp black backlit silhouette text
// 2. Echolocation sonar ring from the notch revealing each letter bat
// 3. Staggered bell-toll waves from the belfry notch
// 4. Living text (wandering scouts + interactive cursor repulsion)
// 5. Distinct exits: "done" -> rising embers, "snooze" -> morphs into "5" and flies to notch
// 6. Priority temperament: Low (calm), Normal (majestic), High (530 crimson-eyed vortex + shake)

import type { Priority, Rect, TaskColor } from "../types/task";
import { COLOR_HEX, TOLL_GAP_S } from "../types/task";
import { FRAME_COUNT, SPRITE_SCALE, frameFor, getSprites, type SpriteSet } from "./spriteCache";
import { SWARM_FONT_FAMILY, sampleGlyph, type TextSample } from "./textSampler";

export type Phase = "converge" | "formed" | "disperse" | "done";
export type DismissKind = "done" | "snooze";

export const LETTER_SHARE = 0.35;
const MAX_SPEED = 860;
const MAX_FORCE = 4600;
const STEER_GAIN = 6.2;
const SLOW_RADIUS = 190;
const ARRIVED_PX = 6;
const ARRIVED_SHARE = 0.92;
const CONVERGE_TIMEOUT = 2.9;
const SONAR_SPEED = 1180; // px/s expanding from the notch
const LIGHT_FADE_S = 0.28;
const DISPERSE_SHRINK_RADIUS = 120;
const SNOOZE_HOLD_S = 0.85;
const EMBER_COUNT = 220;
const CURSOR_RADIUS = 125;
/** How much letter bats fade once the crisp text is shown (1 = fully gone). */
const LETTER_FADE_ON_TEXT = 0.9;
/**
 * Curtain: a staggered grid of bats that closes the whole screen around the moon,
 * one wave per stroke (at most CURTAIN_WAVES). At 1080p one bat per CELL_W × CELL_H.
 */
const CELL_W = 34;
const CELL_H = 17;
const CURTAIN_BAT = 58;
/** The grid is coarsened on large screens so the count stays bounded. */
const MAX_CURTAIN = 4000;
const CURTAIN_WAVES = 4;
/** Same tone as the sprite membrane, so the backing reads as more overlapping bats. */
const CURTAIN_FILL = "#07050b";
/** A curtain bat freezes (and is baked into a static layer) this close and this slow. */
const FREEZE_PX = 2.5;
const FREEZE_SPEED = 45;
/** `depth` value marking curtain bats; ambient layers are 0..2. */
const CURTAIN_DEPTH = 3;
// Values of `frozen`.
const FLYING = 0;
const TO_BAKE = 1;
const BAKED = 2;

/** Bell shockwave rings, one per stroke of the hour. */
const TOLL_RING_SPEED = 900; // px/s
const TOLL_RING_LIFE = 1.8; // s

export interface Point {
  x: number;
  y: number;
}

export interface SwarmOptions {
  sample: TextSample;
  viewW: number;
  viewH: number;
  color: TaskColor;
  priority?: Priority;
  /** Screen positions of bats hanging outside the notch; they take off from there. */
  notchBats: Point[];
  /** Where bats return on disperse and where sonar / bell ripples originate. */
  notchCenter: Point;
  /** Strokes of the hour (1..12). Each stroke releases one wave of ambient bats. */
  tolls?: number;
  /** Moon radius; defaults to moonRadius(viewW, viewH). */
  moonR?: number;
  random?: () => number;
}

/** Moon radius for a view. The moon is centered at (viewW / 2, viewH * 0.42). */
export function moonRadius(viewW: number, viewH: number): number {
  return Math.max(150, Math.min(viewW * 0.32, viewH * 0.5));
}

/**
 * Widest line that stays on the pale disc: the chord ~0.2·R off the center line
 * (where a two-line title's lines sit), minus a margin for the glyph rim.
 */
export function textWidthOnMoon(r: number): number {
  return 2 * Math.sqrt(r * r - (0.2 * r) ** 2) * 0.88;
}

/**
 * Staggered grid covering the view (plus a margin so the edges stay filled), with
 * a round opening for the moon (the opaque backing is cut to the disc when drawn).
 */
export function curtainGrid(
  w: number,
  h: number,
  moon: { x: number; y: number; r: number },
  random: () => number,
) {
  const k = Math.max(1, Math.sqrt((w * h) / (CELL_W * CELL_H) / MAX_CURTAIN));
  const cw = CELL_W * k;
  const ch = CELL_H * k;
  const pts: number[] = [];
  let row = 0;
  for (let y = -ch / 2; y < h + ch; y += ch, row++) {
    const off = row % 2 ? cw / 2 : 0;
    for (let x = -cw / 2 + off; x < w + cw; x += cw) {
      const px = x + (random() - 0.5) * cw * 0.35;
      const py = y + (random() - 0.5) * ch * 0.4;
      const d = Math.hypot(px - moon.x, py - moon.y);
      // Wingtips of the first ring may overlap the rim: a ragged, living edge.
      if (d < moon.r + cw * 0.2) continue;
      pts.push(px, py);
    }
  }
  return {
    points: Float32Array.from(pts),
    count: pts.length / 2,
    batSize: CURTAIN_BAT * k,
    cellW: cw,
    cellH: ch,
  };
}

/** Pre-renders the glowing pale Full Moon disc + corona once at swarm creation. */
function buildMoonCanvas(
  cx: number,
  cy: number,
  radius: number,
  viewW: number,
  viewH: number,
  hex: string,
): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  c.width = Math.max(1, Math.round(viewW * dpr));
  c.height = Math.max(1, Math.round(viewH * dpr));
  const ctx = c.getContext("2d");
  if (!ctx) return null;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // 1. Wide atmospheric moonlight halo tinted subtly by task color
  const halo = ctx.createRadialGradient(cx, cy, radius * 0.72, cx, cy, radius * 2.15);
  halo.addColorStop(0, "rgba(255, 248, 232, 0.38)");
  halo.addColorStop(0.35, `${hex}38`);
  halo.addColorStop(0.7, `${hex}12`);
  halo.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 2.15, 0, Math.PI * 2);
  ctx.fill();

  // 2. Luminous pale Full Moon disc (black silhouette text pops dramatically on this)
  const disc = ctx.createRadialGradient(cx - radius * 0.18, cy - radius * 0.2, radius * 0.08, cx, cy, radius);
  disc.addColorStop(0, "#fffdf7");
  disc.addColorStop(0.58, "#f3ead8");
  disc.addColorStop(0.86, "#d7cde0");
  disc.addColorStop(1, "#a799bc");
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();

  // 3. Subtle lunar maria (craters) clipped inside the moon disc
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.clip();
  const craters: [number, number, number, number][] = [
    [-0.28, -0.22, 0.24, 0.08],
    [0.22, -0.14, 0.28, 0.07],
    [-0.12, 0.28, 0.22, 0.06],
    [0.34, 0.26, 0.16, 0.07],
    [0.02, -0.45, 0.18, 0.05],
  ];
  for (const [ox, oy, r, op] of craters) {
    const cg = ctx.createRadialGradient(
      cx + ox * radius,
      cy + oy * radius,
      0,
      cx + ox * radius,
      cy + oy * radius,
      r * radius,
    );
    cg.addColorStop(0, `rgba(92, 82, 114, ${op})`);
    cg.addColorStop(1, "rgba(92, 82, 114, 0)");
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(cx + ox * radius, cy + oy * radius, r * radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // 4. Delicate crisp lunar rim
  ctx.strokeStyle = "rgba(255, 252, 240, 0.65)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();

  return c;
}

/**
 * Pre-renders razor-sharp backlit black silhouette text in Cinzel 900 with a subtle
 * pale moonlight rim so every letter (T, E, M...) reads instantaneously against the moon.
 */
function buildEclipseTextCanvas(
  sample: TextSample,
  viewW: number,
  viewH: number,
  hex: string,
): HTMLCanvasElement | null {
  if (typeof document === "undefined" || sample.lines.length === 0) return null;
  const c = document.createElement("canvas");
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  c.width = Math.max(1, Math.round(viewW * dpr));
  c.height = Math.max(1, Math.round(viewH * dpr));
  const ctx = c.getContext("2d");
  if (!ctx) return null;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.font = `900 ${Math.round(sample.fontSize)}px ${SWARM_FONT_FAMILY}`;
  if ("letterSpacing" in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = "0.05em";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  const lineH = sample.fontSize * 1.05;
  const cy = viewH * 0.42;
  const top = cy - (lineH * (sample.lines.length - 1)) / 2;

  // 1. Thin pale rim: the text sits entirely on the moon, so a wide blurry halo would
  //    only soften the letter edges.
  ctx.lineJoin = "round";
  ctx.shadowColor = hex;
  ctx.shadowBlur = 8;
  ctx.lineWidth = Math.max(3, sample.fontSize * 0.04);
  ctx.strokeStyle = "rgba(255, 250, 240, 0.9)";
  sample.lines.forEach((l, i) => ctx.strokeText(l, viewW / 2, top + i * lineH));

  // 2. Crisp obsidian-black silhouette fill (black on pale moon = maximum readability)
  ctx.shadowBlur = 0;
  ctx.fillStyle = "#08060e";
  sample.lines.forEach((l, i) => ctx.fillText(l, viewW / 2, top + i * lineH));

  // 3. Delicate accent hairline inner rim
  ctx.lineWidth = Math.max(1.2, sample.fontSize * 0.016);
  ctx.strokeStyle = hex;
  ctx.globalAlpha = 0.65;
  sample.lines.forEach((l, i) => ctx.strokeText(l, viewW / 2, top + i * lineH));

  return c;
}

export class Swarm {
  readonly n: number;
  readonly letters: number;
  phase: Phase = "converge";
  phaseTime = 0;
  time = 0;
  readonly bbox: Rect;
  onPhase?: (p: Phase) => void;

  private x: Float32Array;
  private y: Float32Array;
  private vx: Float32Array;
  private vy: Float32Array;
  private tx: Float32Array;
  private ty: Float32Array;
  private size: Float32Array;
  private flap: Float32Array;
  private flapRate: Float32Array;
  private seed: Float32Array;
  private light: Float32Array; // 0 -> 1 revealed by sonar
  private sonarFlash: Float32Array; // brief bright flash right as sonar ring passes
  private lightDelay: Float32Array;
  private releaseDelay: Float32Array; // staggered bell-toll wave release
  private alpha: Float32Array;
  private depth: Float32Array; // 0 = far misty, 1 = mid, 2 = near foreground
  private orbitA: Float32Array;
  private orbitW: Float32Array;
  private orbitRx: Float32Array;
  private orbitRy: Float32Array;
  private orbitCx: Float32Array;
  private orbitCy: Float32Array;
  private rot: Float32Array;
  private wanderT: Float32Array; // > 0 when a letter bat peels off for a living swoop

  // Snooze "5" targets
  private snoozeX: Float32Array | null = null;
  private snoozeY: Float32Array | null = null;

  // Done embers particle pool
  private embX = new Float32Array(EMBER_COUNT);
  private embY = new Float32Array(EMBER_COUNT);
  private embVx = new Float32Array(EMBER_COUNT);
  private embVy = new Float32Array(EMBER_COUNT);
  private embLife = new Float32Array(EMBER_COUNT);
  private embSize = new Float32Array(EMBER_COUNT);
  private embersActive = false;

  // Curtain bats are indices [cStart, n).
  private readonly cStart: number;
  private frozen: Uint8Array; // FLYING | TO_BAKE | BAKED
  private patchRx: number;
  private patchRy: number;
  private layer: HTMLCanvasElement | null = null;
  private layerCtx: CanvasRenderingContext2D | null = null;
  private base: HTMLCanvasElement | null = null;
  private baseCtx: CanvasRenderingContext2D | null = null;
  private layerDirty = false;

  private dismissKind: DismissKind = "done";
  private tolls: number;
  /** Strokes already struck (their shockwave rings are drawn). */
  private tollsStruck = 0;
  private priority: Priority;
  private hex: string;
  private sprites: SpriteSet;
  private moonCanvas: HTMLCanvasElement | null;
  private eclipseTextCanvas: HTMLCanvasElement | null;
  private moonCx: number;
  private moonCy: number;
  private moonR: number;
  private moonAlpha = 0;
  private textAlpha = 0;
  private stormVeilAlpha = 0;
  private sonarTime = -1;
  private nextScoutAt = 0.6;
  private cursorX = -9999;
  private cursorY = -9999;
  private shakeMag = 0;
  private notch: Point;
  private viewW: number;
  private viewH: number;

  constructor(o: SwarmOptions) {
    const rnd = o.random ?? Math.random;
    this.priority = o.priority ?? "Normal";
    this.hex = COLOR_HEX[o.color];
    this.tolls = Math.max(1, Math.min(12, Math.round(o.tolls ?? 3)));

    // Priority temperament: Low = calm 220, Normal = 380, High = full 530 crimson-eyed storm!
    const ambientCount = this.priority === "High" ? 530 : this.priority === "Low" ? 220 : 380;
    const speedScale = this.priority === "High" ? 1.2 : this.priority === "Low" ? 0.72 : 1.0;

    this.letters = o.sample.count;
    this.bbox = o.sample.bbox;
    this.sprites = getSprites(o.color);
    this.notch = o.notchCenter;
    this.viewW = o.viewW;
    this.viewH = o.viewH;

    // Moon geometry centered right behind the text
    this.moonCx = o.viewW / 2;
    this.moonCy = o.viewH * 0.42;
    // The caller sizes the text to fit inside this disc (see moonRadius()).
    this.moonR = o.moonR ?? moonRadius(o.viewW, o.viewH);
    this.moonCanvas = buildMoonCanvas(this.moonCx, this.moonCy, this.moonR, o.viewW, o.viewH, this.hex);
    this.eclipseTextCanvas = buildEclipseTextCanvas(o.sample, o.viewW, o.viewH, this.hex);

    const grid = curtainGrid(o.viewW, o.viewH, { x: this.moonCx, y: this.moonCy, r: this.moonR }, rnd);
    // Large enough that the patches of a jittered staggered grid overlap everywhere:
    // once the curtain has landed, nothing behind it shows through.
    this.patchRx = grid.cellW * 0.95;
    this.patchRy = grid.cellH * 1.1;
    this.cStart = this.letters + ambientCount;
    this.n = this.cStart + grid.count;
    this.frozen = new Uint8Array(this.n);
    const curtainWaves = Math.min(this.tolls, CURTAIN_WAVES);

    const n = this.n;
    const f = () => new Float32Array(n);
    this.x = f(); this.y = f(); this.vx = f(); this.vy = f();
    this.tx = f(); this.ty = f(); this.size = f(); this.flap = f(); this.flapRate = f();
    this.seed = f(); this.light = f(); this.sonarFlash = f(); this.lightDelay = f();
    this.releaseDelay = f(); this.alpha = f(); this.depth = f();
    this.orbitA = f(); this.orbitW = f(); this.rot = f(); this.wanderT = f();
    this.orbitRx = f(); this.orbitRy = f(); this.orbitCx = f(); this.orbitCy = f();

    const letterSize = Math.min(26, Math.max(12, o.sample.step * 1.18));
    const cx = this.moonCx;
    const cy = this.moonCy;

    const notchStride = o.notchBats.length ? Math.max(1, Math.floor(this.cStart / o.notchBats.length)) : 0;
    for (let i = 0; i < n; i++) {
      const s = rnd();
      this.seed[i] = s;
      this.alpha[i] = 1;
      this.flap[i] = rnd();
      this.orbitA[i] = rnd() * Math.PI * 2;
      this.orbitW[i] = (0.26 + rnd() * 0.42) * speedScale * (rnd() < 0.5 ? -1 : 1);

      if (i < this.letters) {
        this.tx[i] = o.sample.points[i * 2];
        this.ty[i] = o.sample.points[i * 2 + 1];
        this.size[i] = letterSize * (0.88 + rnd() * 0.16);
        this.depth[i] = 1;
        // Sonar delay = distance from the notch / SONAR_SPEED
        const distNotch = Math.hypot(this.tx[i] - this.notch.x, this.ty[i] - this.notch.y);
        this.lightDelay[i] = distNotch / SONAR_SPEED;
        this.releaseDelay[i] = 0;
      } else if (i >= this.cStart) {
        const g = i - this.cStart;
        this.tx[i] = grid.points[g * 2];
        this.ty[i] = grid.points[g * 2 + 1];
        this.size[i] = grid.batSize * (0.85 + rnd() * 0.4);
        this.depth[i] = CURTAIN_DEPTH;
        // The curtain closes one wave per stroke (capped so the screen fills fast).
        this.releaseDelay[i] = (g % curtainWaves) * TOLL_GAP_S;
      } else {
        // 3 depth layers for cinematic parallax (0: far misty, 1: mid, 2: near big)
        const dLayer = s < 0.35 ? 0 : s < 0.8 ? 1 : 2;
        this.depth[i] = dLayer;
        this.size[i] = dLayer === 0 ? 22 + rnd() * 14 : dLayer === 1 ? 36 + rnd() * 22 : 56 + rnd() * 30;
        this.orbitCx[i] = o.viewW * (0.04 + rnd() * 0.92);
        this.orbitCy[i] = o.viewH * (0.04 + rnd() * 0.92);
        this.orbitRx[i] = o.viewW * (0.14 + rnd() * 0.36);
        this.orbitRy[i] = o.viewH * (0.12 + rnd() * 0.34);
        // One wave per stroke of the hour, in step with the Rust bell (TOLL_GAP_S apart).
        const wave = i % this.tolls;
        this.releaseDelay[i] = wave * TOLL_GAP_S;
      }

      this.flapRate[i] = (2.1 + rnd() * 1.15) * (this.priority === "Low" ? 0.82 : this.priority === "High" ? 1.18 : 1.0);

      let sx: number, sy: number;
      const curtain = i >= this.cStart;
      const nb = notchStride > 0 && i % notchStride === 0 ? o.notchBats[i / notchStride] : undefined;
      if (curtain) {
        // Fly straight in from the nearest edge: the curtain closes from the borders inward.
        const gx = this.tx[i];
        const gy = this.ty[i];
        const off = 60 + rnd() * 160;
        const along = (rnd() - 0.5) * 240;
        const m = Math.min(gx, o.viewW - gx, gy, o.viewH - gy);
        if (m === gy) { sx = gx + along; sy = -off; }
        else if (m === o.viewH - gy) { sx = gx + along; sy = o.viewH + off; }
        else if (m === gx) { sx = -off; sy = gy + along; }
        else { sx = o.viewW + off; sy = gy + along; }
      } else if (nb) {
        sx = nb.x;
        sy = nb.y;
      } else if (i >= this.letters && i % 5 === 0) {
        // Some ambient waves burst straight out of the ringing belfry notch!
        sx = this.notch.x + (rnd() - 0.5) * 80;
        sy = this.notch.y + 10;
      } else {
        const off = 30 + rnd() * 180;
        const t = rnd();
        switch (i % 4) {
          case 0: sx = t * o.viewW; sy = -off; break;
          case 1: sx = o.viewW + off; sy = t * o.viewH; break;
          case 2: sx = t * o.viewW; sy = o.viewH + off; break;
          default: sx = -off; sy = t * o.viewH;
        }
      }
      this.x[i] = sx;
      this.y[i] = sy;
      const dx = (curtain ? this.tx[i] : cx) - sx;
      const dy = (curtain ? this.ty[i] : cy) - sy;
      const d = Math.hypot(dx, dy) || 1;
      const v = (260 + rnd() * 260) * speedScale;
      this.vx[i] = (dx / d) * v + (rnd() - 0.5) * 180;
      this.vy[i] = (dy / d) * v + (rnd() - 0.5) * 180;
    }

    if (this.priority === "High") this.shakeMag = 6;
    this.updateOrbitTargets(0);
  }

  /** Interactive cursor repulsion: scares nearby bats while the text is formed. */
  setCursor(x: number, y: number) {
    this.cursorX = x;
    this.cursorY = y;
  }

  disperse(kind: DismissKind = "done") {
    if (this.phase === "disperse" || this.phase === "done") return;
    this.dismissKind = kind;

    if (kind === "done") {
      // Spawn rising glowing embers from the letter bats' positions!
      this.embersActive = true;
      for (let e = 0; e < EMBER_COUNT; e++) {
        const src = e % Math.max(1, this.letters);
        this.embX[e] = this.x[src] + (Math.random() - 0.5) * 18;
        this.embY[e] = this.y[src] + (Math.random() - 0.5) * 14;
        this.embVx[e] = (Math.random() - 0.5) * 65;
        this.embVy[e] = -(70 + Math.random() * 170);
        this.embLife[e] = 0.8 + Math.random() * 1.1;
        this.embSize[e] = 2 + Math.random() * 4.5;
      }
    } else {
      // Snooze: sample a crisp "5" right in front of the moon so bats carry it back to the notch!
      const pts = sampleGlyph("5", this.moonCx, this.moonCy, Math.min(180, this.moonR * 1.15), this.letters);
      this.snoozeX = new Float32Array(this.letters);
      this.snoozeY = new Float32Array(this.letters);
      for (let i = 0; i < this.letters; i++) {
        this.snoozeX[i] = pts[i * 2];
        this.snoozeY[i] = pts[i * 2 + 1];
      }
    }

    // Everyone takes off again: drop the baked curtain.
    this.frozen.fill(FLYING);
    this.layerDirty = true;
    this.setPhase("disperse");
  }

  private setPhase(p: Phase) {
    this.phase = p;
    this.phaseTime = 0;
    if (p === "formed") {
      this.sonarTime = 0; // Launch echolocation sonar pulse from the notch!
      if (this.priority === "High") this.shakeMag = 5;
    }
    this.onPhase?.(p);
  }

  private updateOrbitTargets(dt: number) {
    const padX = -20;
    const padY = -20;
    const moonKeepout = this.moonR * 0.92;
    for (let i = this.letters; i < this.cStart; i++) {
      this.orbitA[i] += this.orbitW[i] * dt * 1.15;
      const a = this.orbitA[i];
      let gx = this.orbitCx[i] + Math.cos(a) * this.orbitRx[i];
      let gy = this.orbitCy[i] + Math.sin(a * 1.3 + this.seed[i] * 6.28) * this.orbitRy[i];

      // Gently part mid/near ambient bats around the pale moon disc so it glows with real depth!
      if (this.depth[i] >= 1) {
        const mdx = gx - this.moonCx;
        const mdy = gy - this.moonCy;
        const md = Math.hypot(mdx, mdy) || 1;
        if (md < moonKeepout) {
          gx = this.moonCx + (mdx / md) * moonKeepout;
          gy = this.moonCy + (mdy / md) * moonKeepout;
        }
      }

      this.tx[i] = Math.max(padX, Math.min(this.viewW - padX, gx));
      this.ty[i] = Math.max(padY, Math.min(this.viewH - padY, gy));
    }
  }

  step(dtRaw: number) {
    if (this.phase === "done") return;
    const dt = Math.min(dtRaw, 1 / 30);
    this.time += dt;
    this.phaseTime += dt;
    this.updateOrbitTargets(dt);

    const n = this.n;
    const { x, y, vx, vy, tx, ty, rot } = this;
    const formed = this.phase === "formed";
    const dispersing = this.phase === "disperse";
    const rotLerp = Math.min(1, dt * 8);
    let arrived = 0;
    let visible = 0;

    // Each stroke of the hour: a shockwave ring from the notch and a small jolt
    // (none for Low priority, stronger for High).
    const stroke = Math.floor(this.time / TOLL_GAP_S);
    if (!dispersing && stroke < this.tolls && stroke >= this.tollsStruck) {
      this.tollsStruck = stroke + 1;
      const jolt = this.priority === "High" ? 5 : this.priority === "Normal" ? 2 : 0;
      this.shakeMag = Math.max(this.shakeMag, jolt);
    }
    if (this.shakeMag > 0.05) this.shakeMag *= Math.max(0, 1 - dt * 6);
    else this.shakeMag = 0;

    // Storm darkness & Full Moon eclipse fade
    const targetVeil = dispersing ? 0 : 0.72;
    this.stormVeilAlpha += (targetVeil - this.stormVeilAlpha) * Math.min(1, dt * (dispersing ? 2.4 : 1.7));

    const targetMoon = dispersing ? (this.dismissKind === "snooze" && this.phaseTime < SNOOZE_HOLD_S ? 0.85 : 0) : 1;
    this.moonAlpha += (targetMoon - this.moonAlpha) * Math.min(1, dt * (dispersing ? 3.2 : 1.5));

    // Sonar ring advances outward from the notch once formed
    if (this.sonarTime >= 0) this.sonarTime += dt;

    // Eclipse silhouette text reveals cleanly as sonar washes over the moon
    const moonDist = Math.hypot(this.moonCx - this.notch.x, this.moonCy - this.notch.y);
    const sonarReachedMoon = formed && this.sonarTime >= (moonDist - this.moonR * 0.4) / SONAR_SPEED;
    const targetText = sonarReachedMoon ? 1 : 0;
    this.textAlpha += (targetText - this.textAlpha) * Math.min(1, dt * (dispersing ? 6.0 : 3.2));

    // Living text (#4): periodically detach a random letter bat to swoop around the moon and return
    if (formed && this.letters > 0 && this.phaseTime > this.nextScoutAt) {
      this.nextScoutAt = this.phaseTime + 0.45 + Math.random() * 0.45;
      const scout = Math.floor(Math.random() * this.letters);
      if (this.wanderT[scout] <= 0) this.wanderT[scout] = 1.6;
    }

    // Update rising embers when Done
    let liveEmbers = 0;
    if (this.embersActive) {
      for (let e = 0; e < EMBER_COUNT; e++) {
        if (this.embLife[e] <= 0) continue;
        this.embLife[e] -= dt;
        this.embVx[e] += Math.sin(this.time * 4 + e) * 35 * dt;
        this.embX[e] += this.embVx[e] * dt;
        this.embY[e] += this.embVy[e] * dt;
        if (this.embLife[e] > 0) liveEmbers++;
      }
    }

    for (let i = 0; i < n; i++) {
      const letter = i < this.letters;
      const curtain = i >= this.cStart;
      // A landed curtain bat stays put (baked into the static layer) until dispersal.
      if (curtain && !dispersing && this.frozen[i] !== FLYING) continue;

      // Waits for its stroke of the hour, even after the text has formed.
      if (!dispersing && this.time < this.releaseDelay[i]) {
        visible++;
        continue;
      }

      let gx = tx[i];
      let gy = ty[i];

      if (dispersing) {
        if (this.dismissKind === "done") {
          if (letter) {
            // Letter bats dissolve immediately into the rising embers!
            this.alpha[i] = Math.max(0, this.alpha[i] - dt * 4.5);
            gx = x[i] + (this.seed[i] - 0.5) * 120;
            gy = y[i] - 180;
          } else {
            // Ambient black bats scatter outward & return to the belfry notch. The
            // curtain leaves over a longer window so the screen empties gradually.
            if (this.phaseTime < this.seed[i] * (curtain ? 0.9 : 0.35)) {
              gx += Math.sin(this.time * 2 + i) * 2;
            } else {
              gx = this.notch.x + (this.seed[i] - 0.5) * 40;
              gy = this.notch.y;
            }
          }
        } else {
          // Snooze: letter bats morph into a glowing "5" for SNOOZE_HOLD_S, then swoop into the notch!
          if (letter && this.phaseTime < SNOOZE_HOLD_S && this.snoozeX && this.snoozeY) {
            gx = this.snoozeX[i];
            gy = this.snoozeY[i];
          } else if (this.phaseTime < SNOOZE_HOLD_S * 0.6 + this.seed[i] * 0.35 && !letter) {
            gx = tx[i];
            gy = ty[i];
          } else {
            gx = this.notch.x + (this.seed[i] - 0.5) * 34;
            gy = this.notch.y;
          }
        }
      } else if (formed && letter) {
        if (this.wanderT[i] > 0) {
          // Living scout swoop loop around the moon
          this.wanderT[i] = Math.max(0, this.wanderT[i] - dt);
          const ang = (1.6 - this.wanderT[i]) * 4.2 + this.seed[i] * 6.28;
          gx = tx[i] + Math.cos(ang) * 95;
          gy = ty[i] + Math.sin(ang) * 65 - 24;
        } else {
          gx += Math.sin(this.time * 1.25 + this.seed[i] * 31) * 0.9;
          gy += Math.cos(this.time * 1.05 + this.seed[i] * 17) * 1.1;
        }
      }

      const dx = gx - x[i];
      const dy = gy - y[i];
      const d = Math.hypot(dx, dy);
      if (letter && d < ARRIVED_PX) arrived++;

      if (curtain && !dispersing && d < FREEZE_PX && Math.hypot(vx[i], vy[i]) < FREEZE_SPEED) {
        x[i] = gx;
        y[i] = gy;
        vx[i] = vy[i] = 0;
        this.frozen[i] = TO_BAKE;
        continue;
      }

      const maxSpeed = dispersing
        ? MAX_SPEED * (0.8 + Math.min(1.5, this.phaseTime))
        : letter
          ? MAX_SPEED
          : MAX_SPEED * (0.55 + this.depth[i] * 0.16);
      const speed = maxSpeed * Math.min(1, d / SLOW_RADIUS);
      let desX = 0;
      let desY = 0;
      if (d > 0.001) {
        desX = (dx / d) * speed;
        desY = (dy / d) * speed;
      }
      let fx = (desX - vx[i]) * STEER_GAIN;
      let fy = (desY - vy[i]) * STEER_GAIN;

      // Interactive cursor repulsion (#4)
      if (formed) {
        const cdx = x[i] - this.cursorX;
        const cdy = y[i] - this.cursorY;
        const cd = Math.hypot(cdx, cdy);
        if (cd > 0.1 && cd < CURSOR_RADIUS) {
          const push = (1 - cd / CURSOR_RADIUS) * 3400;
          fx += (cdx / cd) * push;
          fy += (cdy / cd) * push;
        }
      }

      if (!formed && d > 1) {
        const swirl = (dispersing ? 280 : 460) * Math.min(1, d / 400) * (this.seed[i] < 0.5 ? 1 : -1);
        fx += (-dy / d) * swirl;
        fy += (dx / d) * swirl;
      }
      const force = dispersing ? MAX_FORCE * 1.65 : MAX_FORCE;
      const fl = Math.hypot(fx, fy);
      if (fl > force) {
        fx = (fx / fl) * force;
        fy = (fy / fl) * force;
      }
      vx[i] += fx * dt;
      vy[i] += fy * dt;
      x[i] += vx[i] * dt;
      y[i] += vy[i] * dt;

      const targetRot =
        formed && letter && this.wanderT[i] <= 0
          ? Math.sin(this.time * 1.1 + this.seed[i] * 23) * 0.05
          : Math.max(-0.44, Math.min(0.44, vx[i] / 460));
      rot[i] += (targetRot - rot[i]) * rotLerp;

      const slow = formed && letter && this.wanderT[i] <= 0 ? 0.38 : 1;
      this.flap[i] += this.flapRate[i] * slow * dt;

      // Sonar ring reveals each letter bat as the ring sweeps across it!
      if (formed && letter) {
        const elapsed = this.phaseTime - this.lightDelay[i];
        if (elapsed > 0) {
          this.light[i] = Math.min(1, elapsed / LIGHT_FADE_S);
          // Brief neon flash peak right as the echolocation ring touches the bat
          this.sonarFlash[i] = elapsed < 0.45 ? Math.sin((elapsed / 0.45) * Math.PI) : 0;
        }
      } else if (dispersing && this.dismissKind === "snooze" && letter) {
        // Keep Snooze "5" bats glowing brightly in neon
        this.sonarFlash[i] = 1;
      }

      if (dispersing) {
        const nd = Math.hypot(this.notch.x - x[i], this.notch.y - y[i]);
        const minWait = this.dismissKind === "snooze" ? SNOOZE_HOLD_S : this.seed[i] * 0.35;
        if (nd < DISPERSE_SHRINK_RADIUS && this.phaseTime > minWait) {
          const byDistance = Math.max(0, nd / DISPERSE_SHRINK_RADIUS - 0.05);
          this.alpha[i] = Math.max(0, Math.min(this.alpha[i] - dt * 3.0, byDistance + 0.3));
        }
        if (this.alpha[i] > 0.02) visible++;
      }
    }

    if (this.phase === "converge") {
      if (arrived >= this.letters * ARRIVED_SHARE || this.phaseTime >= CONVERGE_TIMEOUT) this.setPhase("formed");
    } else if (dispersing && ((visible === 0 && liveEmbers === 0) || this.phaseTime > 5.5)) {
      this.setPhase("done");
    }
  }

  private drawBat(
    ctx: CanvasRenderingContext2D,
    sprite: HTMLCanvasElement,
    bx: number,
    by: number,
    s: number,
    r: number,
    a: number,
  ) {
    const half = s / 2;
    ctx.globalAlpha = a;
    if (Math.abs(r) > 0.015) {
      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(r);
      ctx.drawImage(sprite, -half, -half, s, s);
      ctx.restore();
    } else {
      ctx.drawImage(sprite, bx - half, by - half, s, s);
    }
  }

  private drawAmbientLayer(ctx: CanvasRenderingContext2D, layer: number, alphaScale: number) {
    const sprites = this.priority === "High" ? this.sprites.darkRed : this.sprites.dark;
    const { x, y, rot } = this;
    for (let i = this.letters; i < this.cStart; i++) {
      if (this.depth[i] !== layer) continue;
      if (this.phase !== "disperse" && this.time < this.releaseDelay[i]) continue;
      const a = this.alpha[i] * alphaScale;
      if (a <= 0.02) continue;
      const frame = frameFor(this.flap[i]) % FRAME_COUNT;
      const s = this.size[i] * SPRITE_SCALE * (0.4 + 0.6 * this.alpha[i]);
      this.drawBat(ctx, sprites[frame], x[i], y[i], s, rot[i], a);
    }
  }

  /** Creates (or clears) the two static curtain layers: opaque base patches + baked bats. */
  private ensureCurtainLayers(ctx: CanvasRenderingContext2D) {
    const scale = ctx.getTransform().a || 1;
    const w = Math.round(this.viewW * scale);
    const h = Math.round(this.viewH * scale);
    const make = (): [HTMLCanvasElement, CanvasRenderingContext2D] => {
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const cx = c.getContext("2d")!;
      cx.setTransform(scale, 0, 0, scale, 0, 0);
      return [c, cx];
    };
    if (!this.layer || this.layer.width !== w || this.layer.height !== h) {
      [this.layer, this.layerCtx] = make();
      [this.base, this.baseCtx] = make();
      this.layerDirty = false;
    } else if (this.layerDirty) {
      this.layerCtx!.clearRect(0, 0, this.viewW, this.viewH);
      this.baseCtx!.clearRect(0, 0, this.viewW, this.viewH);
      this.layerDirty = false;
    }
  }

  /**
   * The curtain. Landed bats are baked once (opaque patch on the base layer, bat on
   * the layer above) so the still wall costs two drawImage calls per frame.
   */
  private drawCurtain(ctx: CanvasRenderingContext2D) {
    if (this.cStart >= this.n) return;
    const sprites = this.priority === "High" ? this.sprites.darkRed : this.sprites.dark;
    const { frozen, x, y } = this;
    this.ensureCurtainLayers(ctx);
    const base = this.baseCtx!;
    const layer = this.layerCtx!;

    let baking = false;
    for (let i = this.cStart; i < this.n; i++) {
      if (frozen[i] !== TO_BAKE) continue;
      if (!baking) {
        base.beginPath();
        baking = true;
      }
      base.moveTo(x[i] + this.patchRx, y[i]);
      base.ellipse(x[i], y[i], this.patchRx, this.patchRy, 0, 0, Math.PI * 2);
    }
    if (baking) {
      base.fillStyle = CURTAIN_FILL;
      base.fill();
      // Cut the backing cleanly to the moon disc: a crisp rim, no muddy halo ring.
      base.save();
      base.globalCompositeOperation = "destination-out";
      base.beginPath();
      base.arc(this.moonCx, this.moonCy, this.moonR, 0, Math.PI * 2);
      base.fill();
      base.restore();
    }
    if (baking) {
      for (let i = this.cStart; i < this.n; i++) {
        if (frozen[i] !== TO_BAKE) continue;
        const s = this.size[i] * SPRITE_SCALE;
        layer.drawImage(sprites[frameFor(this.flap[i]) % FRAME_COUNT], x[i] - s / 2, y[i] - s / 2, s, s);
        frozen[i] = BAKED;
      }
    }
    ctx.globalAlpha = 1;
    ctx.drawImage(this.base!, 0, 0, this.viewW, this.viewH);
    ctx.drawImage(this.layer!, 0, 0, this.viewW, this.viewH);

    // Curtain bats still in flight.
    const dispersing = this.phase === "disperse";
    for (let i = this.cStart; i < this.n; i++) {
      if (frozen[i] !== FLYING) continue;
      if (!dispersing && this.time < this.releaseDelay[i]) continue;
      const a = this.alpha[i];
      if (a <= 0.02) continue;
      const s = this.size[i] * SPRITE_SCALE * (0.4 + 0.6 * a);
      this.drawBat(ctx, sprites[frameFor(this.flap[i]) % FRAME_COUNT], x[i], y[i], s, this.rot[i], a);
    }
  }

  private drawSonarRings(ctx: CanvasRenderingContext2D) {
    if (this.sonarTime < 0) return;
    const maxR = Math.hypot(this.viewW, this.viewH) * 0.95;
    for (let k = 0; k < 3; k++) {
      const t = this.sonarTime - k * 0.22;
      if (t <= 0) continue;
      const r = t * SONAR_SPEED;
      if (r > maxR) continue;
      const fade = Math.max(0, 1 - r / maxR);
      ctx.save();
      ctx.strokeStyle = this.hex;
      ctx.globalAlpha = fade * (k === 0 ? 0.72 : 0.35);
      ctx.lineWidth = k === 0 ? 3 : 1.5;
      ctx.beginPath();
      ctx.arc(this.notch.x, this.notch.y, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  /** Bronze shockwaves from the belfry, one per stroke already struck. */
  private drawTollRings(ctx: CanvasRenderingContext2D) {
    ctx.save();
    ctx.strokeStyle = "#ffd384";
    for (let k = 0; k < this.tollsStruck; k++) {
      const t = this.time - k * TOLL_GAP_S;
      if (t <= 0 || t > TOLL_RING_LIFE) continue;
      const r = 30 + t * TOLL_RING_SPEED;
      const fade = Math.pow(1 - t / TOLL_RING_LIFE, 1.5);
      ctx.beginPath();
      ctx.arc(this.notch.x, this.notch.y, r, 0, Math.PI * 2);
      // Wide soft band, then a crisp edge.
      ctx.globalAlpha = fade * 0.14;
      ctx.lineWidth = 22;
      ctx.stroke();
      ctx.globalAlpha = fade * 0.55;
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawEmbers(ctx: CanvasRenderingContext2D) {
    if (!this.embersActive) return;
    ctx.save();
    for (let e = 0; e < EMBER_COUNT; e++) {
      const life = this.embLife[e];
      if (life <= 0) continue;
      const a = Math.min(1, life * 1.1);
      const r = this.embSize[e] * (0.4 + 0.6 * a);
      ctx.globalAlpha = a;
      ctx.fillStyle = e % 3 === 0 ? "#fff6e0" : this.hex;
      ctx.beginPath();
      ctx.arc(this.embX[e], this.embY[e], r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  draw(ctx: CanvasRenderingContext2D) {
    ctx.clearRect(0, 0, this.viewW, this.viewH);
    if (this.phase === "done") return;

    const shaking = this.shakeMag > 0.1;
    if (shaking) {
      ctx.save();
      ctx.translate((Math.random() - 0.5) * this.shakeMag * 2, (Math.random() - 0.5) * this.shakeMag * 2);
    }

    // 1. Atmospheric night sky darkening veil
    if (this.stormVeilAlpha > 0.01) {
      ctx.fillStyle = `rgba(5, 3, 10, ${this.stormVeilAlpha.toFixed(3)})`;
      ctx.fillRect(0, 0, this.viewW, this.viewH);
    }

    // 2. Far misty depth layer of the black swarm (behind the moon)
    this.drawAmbientLayer(ctx, 0, 0.48);

    // 2b. Bell shockwaves, behind the moon so the disc stays clean for the text.
    this.drawTollRings(ctx);

    // 3. Full Moon Eclipse opening behind the reminder text!
    if (this.moonCanvas && this.moonAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = this.moonAlpha;
      ctx.drawImage(this.moonCanvas, 0, 0, this.viewW, this.viewH);
      ctx.restore();
    }

    // 3b. Curtain filling the whole screen around the moon.
    this.drawCurtain(ctx);

    // 4. Mid & Near sweeping black swarm framing the moon (3D depth!)
    this.drawAmbientLayer(ctx, 1, 0.86);
    this.drawAmbientLayer(ctx, 2, 0.96);

    // 5. Echolocation sonar rings radiating from the belfry notch
    this.drawSonarRings(ctx);

    // 6. Razor-sharp backlit black silhouette text in Cinzel 900 on the pale moon
    if (this.eclipseTextCanvas && this.textAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = this.textAlpha;
      ctx.drawImage(this.eclipseTextCanvas, 0, 0, this.viewW, this.viewH);
      ctx.restore();
    }

    // 7. Letter bats (backlit eclipse silhouettes, flashing neon as sonar hits or during Snooze "5").
    // Once the crisp text is up, the bats that formed it fade back so they no longer
    // texture the letters; scouts on a swoop stay fully visible to keep the text alive.
    const { dark, eclipse, lit } = this.sprites;
    const settled = this.phase === "formed" ? this.textAlpha : 0;
    for (let i = 0; i < this.letters; i++) {
      const onText = this.wanderT[i] <= 0 ? 1 - LETTER_FADE_ON_TEXT * settled : 1;
      const a = this.alpha[i] * onText;
      if (a <= 0.02) continue;
      const frame = frameFor(this.flap[i]) % FRAME_COUNT;
      const s = this.size[i] * SPRITE_SCALE * (0.4 + 0.6 * a);
      const l = this.light[i];
      const flash = this.sonarFlash[i];
      const baseSprite = l > 0.5 ? eclipse[frame] : dark[frame];
      this.drawBat(ctx, baseSprite, this.x[i], this.y[i], s, this.rot[i], a);
      if (flash > 0.04) {
        this.drawBat(ctx, lit[frame], this.x[i], this.y[i], s, this.rot[i], a * flash);
      }
    }

    // 8. Rising glowing embers on Done
    this.drawEmbers(ctx);

    if (shaking) ctx.restore();
    ctx.globalAlpha = 1;
  }
}
