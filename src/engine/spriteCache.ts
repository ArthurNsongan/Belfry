// Pre-rendered anatomical bat sprites (design/bat-study.html, "Onyx & Gilt").
//
// The wing is a jointed skeleton (shoulder, elbow, wrist, digits II to V) posed
// for each frame of an asymmetric wingbeat, with the membrane rebuilt around it:
// - downstroke: arm and hand fully extended, membrane taut;
// - upstroke: the wrist leads upward while the hand folds, digits close and hang,
//   giving the bat's "M" silhouette. Insect wings stay rigid; bat wings do not.
// Gradients, bones and glow are baked at cache time; the frame loop only calls drawImage.
//
// - `dark`: onyx membrane, discreet gilt bones, task-colour eyes. Ambient swarm + curtain.
// - `darkRed`: same with glowing crimson eyes (High priority).
// - `eclipse`: backlit silhouette for letter bats in front of the full moon.
// - `lit`: luminous bat, the sonar flash and the Snooze "5".

import type { TaskColor } from "../types/task";
import { COLOR_HEX } from "../types/task";

/** Frames per full wingbeat cycle (played in order, not ping-pong). */
export const FRAME_COUNT = 8;
/** Sprite canvas edge in px. The bat itself spans BAT_PX; the rest is glow padding. */
export const SPRITE_PX = 88;
export const BAT_PX = 56;
/** Multiply a bat's on-screen width by this to get the drawn sprite size. */
export const SPRITE_SCALE = SPRITE_PX / BAT_PX;
/** Sprite pixels per CSS pixel (rendered at 2x for HiDPI). */
const RES = 2;
/** Design wingspan is 594 units; unit space has a wingspan of 1.0. */
const UNIT = 1 / 594;

// ---------------------------------------------------------------------------
// Skeleton, in design units (right wing; the left is mirrored). Screen y is down.
// ---------------------------------------------------------------------------

type V = [number, number];
const SHOULDER: V = [12, -24];
const HIP: V = [13, 42];
const KNEE: V = [38, 62];
const ANKLE: V = [46, 78];
const L_HUMERUS = 62;
const L_FOREARM = 82;
/** Rest angle of each bone at a level wing (radians, screen space). */
const HUMERUS_REST = -0.26;
const FOREARM_REST = -0.3;
/**
 * Digits II to V: [angle of the first phalanx relative to the forearm, length,
 * extra bend of the second phalanx, length, design width of the first phalanx].
 */
const DIGITS: [number, number, number, number, number][] = [
  [0.145, 65, 0.2, 44, 2.2],
  [0.357, 70, 0.26, 80, 2.4],
  [0.96, 69, 0.28, 77, 2.2],
  [1.61, 70, 0.29, 62, 2.1],
];

interface Pose {
  /** Arm elevation, radians: positive raises the wing. */
  lift: number;
  /** Hand fold 0 (extended) .. 1 (folded). */
  fold: number;
}

/**
 * Pose at phase t (0..1). t = 0 is the top of the stroke; the downstroke (wing
 * extended) runs to t = 0.5, the upstroke (hand folded, peak at t = 0.75) back up.
 */
function poseAt(t: number): Pose {
  const a = Math.PI * 2 * t;
  return { lift: 0.15 + 0.75 * Math.cos(a), fold: Math.pow(Math.max(0, -Math.sin(a)), 0.8) };
}

interface Rig {
  elbow: V;
  wrist: V;
  /** Leading-edge normal of the forearm (points away from the trailing edge). */
  lead: V;
  knuckles: V[];
  tips: V[];
}

const dir = (a: number): V => [Math.cos(a), Math.sin(a)];
const add = (p: V, d: V, k: number): V => [p[0] + d[0] * k, p[1] + d[1] * k];
const lerp = (p: V, q: V, k: number): V => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];

function buildRig({ lift, fold }: Pose): Rig {
  const elbow = add(SHOULDER, dir(HUMERUS_REST - 0.55 * lift), L_HUMERUS);
  // On the upstroke the wrist leads: the forearm rises above the arm's lift.
  const fa = FOREARM_REST - lift - 0.5 * fold;
  const wrist = add(elbow, dir(fa), L_FOREARM);
  // Folding turns the hand down, closes the fan of digits and shortens it in view.
  const turn = 1.5 * fold;
  const spread = 1 - 0.65 * fold;
  const shrink = 1 - 0.3 * fold;
  const knuckles: V[] = [];
  const tips: V[] = [];
  for (const [a, l1, bend, l2] of DIGITS) {
    const a1 = fa + turn + a * spread;
    const k = add(wrist, dir(a1), l1 * shrink);
    knuckles.push(k);
    tips.push(add(k, dir(a1 + bend * (1 + 0.8 * fold)), l2 * shrink));
  }
  return { elbow, wrist, lead: [Math.sin(fa), -Math.cos(fa)], knuckles, tips };
}

/** Membrane outline: propatagium, hand membrane with scalloped trailing edge, arm membrane to the ankle. */
function membranePath(r: Rig, fold: number): Path2D {
  const p = new Path2D();
  const { wrist, lead, tips, knuckles } = r;
  // Slack between digit tips: the trailing edge sags toward the wrist, more when folding.
  const slack = 0.3 + 0.14 * fold;
  const scallop = (from: V, to: V, toward: V) => {
    const c = lerp(lerp(from, to, 0.5), toward, slack);
    p.quadraticCurveTo(c[0], c[1], to[0], to[1]);
  };
  p.moveTo(SHOULDER[0], SHOULDER[1] - 2);
  // Propatagium: a fold of skin ahead of the arm, from the shoulder to the wrist.
  const pro = add(r.elbow, lead, 15);
  const w = add(wrist, lead, 4);
  p.quadraticCurveTo(pro[0], pro[1], w[0], w[1]);
  // Leading edge along digit II to the wingtip (digit III).
  const k2 = add(knuckles[0], lead, 2);
  p.lineTo(k2[0], k2[1]);
  p.lineTo(tips[0][0], tips[0][1]);
  p.lineTo(tips[1][0], tips[1][1]);
  scallop(tips[1], tips[2], wrist);
  scallop(tips[2], tips[3], wrist);
  scallop(tips[3], ANKLE, lerp(wrist, HIP, 0.55));
  p.lineTo(HIP[0], HIP[1]);
  p.closePath();
  return p;
}

const TAIL_MEMBRANE = new Path2D("M-15,44 Q-40,62 -46,78 Q0,108 46,78 Q40,62 15,44 Z");
const EAR = new Path2D("M4,-56 C9,-70 15,-88 20,-102 C27,-88 24,-66 15,-52 Z");
const INNER_EAR = new Path2D("M8,-58 C12,-70 16,-83 19,-94 C22,-82 20,-67 14,-56 Z");

/** A design unit is ~0.19 sprite px, so bones are thickened and floored to stay visible. */
function boneWidth(w: number, k: number): number {
  return Math.max(w * k, 7);
}

interface Look {
  m0: string;
  m1: string;
  mAlpha: number;
  edge: string;
  edgeAlpha: number;
  edgeWidth: number;
  bone: string;
  /** Arm bones (humerus, forearm, leg). */
  boneAlpha: number;
  /** Finger bones: kept quieter than the arm so the hand never reads as insect veins. */
  digitAlpha: number;
  boneK: number;
  body0: string;
  body1: string;
  ear: string;
  eye: string;
  eyeR: number;
  /** Glow around the eyes, in CSS px. */
  eyeGlow?: number;
  /** Baked halo colour and blur in CSS px, or none. */
  halo?: string;
  haloBlur?: number;
}

function makeCanvas(): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = c.height = SPRITE_PX * RES;
  const ctx = c.getContext("2d")!;
  ctx.scale(RES, RES);
  ctx.translate(SPRITE_PX / 2, SPRITE_PX / 2);
  ctx.scale(BAT_PX * UNIT, BAT_PX * UNIT);
  return [c, ctx];
}

function line(ctx: CanvasRenderingContext2D, a: V, b: V, width: number) {
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(a[0], a[1]);
  ctx.lineTo(b[0], b[1]);
  ctx.stroke();
}

function drawHalfWing(ctx: CanvasRenderingContext2D, look: Look, pose: Pose, r: Rig, mirror: 1 | -1) {
  ctx.save();
  ctx.scale(mirror, 1);
  const membrane = membranePath(r, pose.fold);

  // Membrane: lighter where the skin stretches from the wrist, darker at the trailing edge.
  const g = ctx.createLinearGradient(r.wrist[0], r.wrist[1], r.tips[2][0], r.tips[2][1]);
  g.addColorStop(0, look.m0);
  g.addColorStop(1, look.m1);
  ctx.globalAlpha = look.mAlpha;
  ctx.fillStyle = g;
  ctx.fill(membrane);

  ctx.globalAlpha = look.edgeAlpha;
  ctx.strokeStyle = look.edge;
  ctx.lineJoin = "round";
  ctx.lineWidth = look.edgeWidth;
  ctx.stroke(membrane);

  ctx.strokeStyle = look.bone;
  ctx.lineCap = "round";
  // Digits first (quiet), arm bones on top (strong): a jointed limb, not a vein fan.
  ctx.globalAlpha = look.digitAlpha;
  DIGITS.forEach(([, , , , w], d) => {
    line(ctx, r.wrist, r.knuckles[d], boneWidth(w, look.boneK));
    line(ctx, r.knuckles[d], r.tips[d], boneWidth(w * 0.6, look.boneK));
  });
  ctx.globalAlpha = look.boneAlpha;
  line(ctx, SHOULDER, r.elbow, boneWidth(5.4, look.boneK));
  line(ctx, r.elbow, r.wrist, boneWidth(4.4, look.boneK));
  line(ctx, HIP, KNEE, boneWidth(2.8, look.boneK));
  line(ctx, KNEE, ANKLE, boneWidth(2.2, look.boneK));
  // Thumb claw at the wrist, pointing forward along the leading edge.
  const thumb = add(r.wrist, r.lead, 14);
  line(ctx, r.wrist, thumb, boneWidth(2.4, look.boneK));
  ctx.fillStyle = look.bone;
  ctx.beginPath();
  ctx.arc(r.wrist[0], r.wrist[1], boneWidth(3.6, look.boneK) * 0.55, 0, Math.PI * 2);
  ctx.arc(r.elbow[0], r.elbow[1], boneWidth(3.2, look.boneK) * 0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawBody(ctx: CanvasRenderingContext2D, look: Look) {
  const body = ctx.createRadialGradient(-4, -24, 2, -4, -24, 70);
  body.addColorStop(0, look.body0);
  body.addColorStop(1, look.body1);

  ctx.globalAlpha = look.mAlpha;
  ctx.fillStyle = look.m1;
  ctx.fill(TAIL_MEMBRANE);
  ctx.globalAlpha = look.edgeAlpha;
  ctx.strokeStyle = look.edge;
  ctx.lineWidth = look.edgeWidth;
  ctx.stroke(TAIL_MEMBRANE);

  ctx.globalAlpha = 1;
  for (const s of [1, -1]) {
    ctx.save();
    ctx.scale(s, 1);
    ctx.fillStyle = body;
    ctx.fill(EAR);
    ctx.globalAlpha = 0.75;
    ctx.fillStyle = look.ear;
    ctx.fill(INNER_EAR);
    ctx.restore();
  }
  // Furry torso and head, a touch fuller than the study so the body reads at swarm size.
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.ellipse(0, 8, 21, 42, 0, 0, Math.PI * 2);
  ctx.ellipse(0, -46, 17.5, 16, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  if (look.eyeGlow) {
    ctx.shadowColor = look.eye;
    ctx.shadowBlur = look.eyeGlow * RES;
  }
  ctx.fillStyle = look.eye;
  ctx.beginPath();
  ctx.arc(-6.8, -47, look.eyeR, 0, Math.PI * 2);
  ctx.arc(6.8, -47, look.eyeR, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function render(look: Look, t: number): HTMLCanvasElement {
  const [c, ctx] = makeCanvas();
  const pose = poseAt(t);
  const rig = buildRig(pose);
  const paint = () => {
    drawHalfWing(ctx, look, pose, rig, 1);
    drawHalfWing(ctx, look, pose, rig, -1);
    drawBody(ctx, look);
  };
  if (look.halo) {
    // Wide then tight halo under the crisp bat. Cache time only.
    ctx.save();
    ctx.shadowColor = look.halo;
    const blur = look.haloBlur ?? 10;
    for (const b of [blur, blur / 3]) {
      ctx.shadowBlur = b * RES;
      paint();
    }
    ctx.restore();
  }
  paint();
  return c;
}

/** Hex colour mixed toward white by t (0..1). */
function whiten(hex: string, t: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (s: number) => Math.round(((n >> s) & 255) + (255 - ((n >> s) & 255)) * t);
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}

const GILT = "#c9a96e";

function looks(hex: string) {
  const dark: Look = {
    m0: "#2a2230", m1: "#08070b", mAlpha: 1, edge: GILT, edgeAlpha: 0.2, edgeWidth: 5,
    bone: GILT, boneAlpha: 0.4, digitAlpha: 0.16, boneK: 2.2,
    body0: "#3a3036", body1: "#0a080b", ear: "#4a3a33", eye: hex, eyeR: 3.8, eyeGlow: 2,
  };
  const darkRed: Look = { ...dark, eye: "#ff3b3b", eyeR: 4.2, eyeGlow: 4 };
  /** Backlit by the moon: dark plum membrane so the black bones show through, pale rim. */
  const eclipse: Look = {
    m0: "#2a2034", m1: "#0b0810", mAlpha: 0.97, edge: "#fff8eb", edgeAlpha: 0.6, edgeWidth: 6,
    bone: "#040306", boneAlpha: 0.9, digitAlpha: 0.6, boneK: 2.2,
    body0: "#16121b", body1: "#040306", ear: "#2a2034", eye: hex, eyeR: 3.6, eyeGlow: 2,
    halo: hex, haloBlur: 6,
  };
  const lit: Look = {
    m0: whiten(hex, 0.25), m1: hex, mAlpha: 0.92, edge: whiten(hex, 0.7), edgeAlpha: 0.9, edgeWidth: 5,
    bone: whiten(hex, 0.85), boneAlpha: 1, digitAlpha: 0.7, boneK: 2.6,
    body0: whiten(hex, 0.1), body1: "#1a1016", ear: hex, eye: "#ffffff", eyeR: 4,
    halo: hex, haloBlur: 10,
  };
  return { dark, darkRed, eclipse, lit };
}

export interface SpriteSet {
  dark: HTMLCanvasElement[];
  darkRed: HTMLCanvasElement[];
  eclipse: HTMLCanvasElement[];
  lit: HTMLCanvasElement[];
}

const cache = new Map<TaskColor, SpriteSet>();
const PHASES = Array.from({ length: FRAME_COUNT }, (_, k) => k / FRAME_COUNT);

export function getSprites(color: TaskColor): SpriteSet {
  let set = cache.get(color);
  if (!set) {
    const l = looks(COLOR_HEX[color]);
    set = {
      dark: PHASES.map((t) => render(l.dark, t)),
      darkRed: PHASES.map((t) => render(l.darkRed, t)),
      eclipse: PHASES.map((t) => render(l.eclipse, t)),
      lit: PHASES.map((t) => render(l.lit, t)),
    };
    cache.set(color, set);
  }
  return set;
}

/** Frame index for a wing phase in cycles (0..1 is one full wingbeat, in order). */
export function frameFor(phase: number): number {
  return Math.floor((phase - Math.floor(phase)) * FRAME_COUNT) % FRAME_COUNT;
}
