// Composites all 5 captured 1920x1080 30 FPS scenes with 0.30s crossfades + muxes
// voiceover_1x_final.wav -> renders Belfry_Kiroween2026_Demo.mp4 (clean) +
// Belfry_Kiroween2026_Demo_Subtitled.mp4 (hard-subtitled) + .en.srt + 3x2 contact_sheet.jpg.
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const DIR = join(fileURLToPath(import.meta.url), "..");
const CLIPS = join(DIR, "clips_smooth");
const FFMPEG =
  "C:\\Users\\Omnia Pulsar\\AppData\\Local\\Microsoft\\WinGet\\Packages\\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\\ffmpeg-8.1.2-full_build\\bin\\ffmpeg.exe";

function runFfmpeg(args, label) {
  console.log(`\n[FFMPEG] ${label}...`);
  const r = spawnSync(FFMPEG, args, { stdio: "inherit" });
  if (r.status !== 0) throw new Error(`FFmpeg failed at: ${label}`);
}

// Exact durations matched to voiceover_1x_final.wav silence beats (total 139.0s = 2:19.0)
// Paragraph pauses: 31.55s, 61.20s, 88.25s, 125.46s, end 137.70s (+1.3s fade out)
const SCENES = [
  { file: "scene_01_moon_eclipse_hook.mp4", dur: 31.85 },
  { file: "scene_02_sonar_living_exits.mp4", dur: 29.95 },
  { file: "scene_03_notch_utility_perch.mp4", dur: 27.35 },
  { file: "scene_04_kiro_ide_rust.mp4", dur: 37.5 },
  { file: "scene_05_finale_outro.mp4", dur: 13.85 },
];
// Sum = 140.50s - 4 * 0.30s = 139.30s -> cleanly trimmed at 139.0s (2:19.0)

const FADE = 0.3;
const TOTAL = 139.0;
const args = ["-y"];
for (const s of SCENES) args.push("-t", String(s.dur), "-i", join(CLIPS, s.file));
args.push("-i", join(DIR, "voiceover_1x_final.wav")); // index 5

const filters = [];
let prev = "[0:v]";
let offset = 0;
for (let i = 1; i < SCENES.length; i++) {
  offset += SCENES[i - 1].dur - FADE;
  const out = i === SCENES.length - 1 ? "[vchain]" : `[v${i}]`;
  filters.push(`${prev}[${i}:v]xfade=transition=fade:duration=${FADE}:offset=${offset.toFixed(3)}${out}`);
  prev = out;
}
filters.push(`[vchain]fade=t=in:st=0:d=0.35,fade=t=out:st=${(TOTAL - 1.1).toFixed(1)}:d=1.1,format=yuv420p[vout]`);
filters.push(`[5:a]apad=pad_dur=3.0,atrim=0:${TOTAL.toFixed(1)},afade=t=in:st=0:d=0.1,afade=t=out:st=${(TOTAL - 1.2).toFixed(1)}:d=1.2[aout]`);

const outClean = join(DIR, "Belfry_Kiroween2026_Demo.mp4");
args.push(
  "-filter_complex",
  filters.join(";"),
  "-map",
  "[vout]",
  "-map",
  "[aout]",
  "-t",
  TOTAL.toFixed(1),
  "-c:v",
  "libx264",
  "-preset",
  "medium",
  "-crf",
  "18",
  "-r",
  "30",
  "-c:a",
  "aac",
  "-b:a",
  "192k",
  "-movflags",
  "+faststart",
  outClean,
);

runFfmpeg(args, "Render Master Clean 1080p MP4 (2:19.0)");

// Exact silence-aligned English .srt subtitles
const srt = `1
00:00:00,150 --> 00:00:06,200
Ordinary desktop notifications vanish in two seconds —
and you miss the meeting anyway.

2
00:00:06,550 --> 00:00:14,750
Meet Belfry: an always-on-top gothic notch that turns your reminders
into an impossible-to-ignore desktop spectacle.

3
00:00:15,200 --> 00:00:26,100
Pending tasks sleep upside down beneath the notch rim.
When time is up, the notch swings like a belfry bell, and 530 bats sweep across your screen —

4
00:00:26,300 --> 00:00:31,400
parting around a glowing full moon to spell your reminder in razor-sharp silhouette.

5
00:00:31,900 --> 00:00:41,800
Notice how the text comes alive: an echolocation sonar ring ripples outward from the notch,
lighting each bat right as the synthesized chirp hits it.

6
00:00:42,200 --> 00:00:51,600
Even once formed, the swarm never freezes. Scout bats loop around the moon,
and moving your cursor startles nearby bats out of the way before they flutter back.

7
00:00:52,000 --> 00:01:01,000
Click Snooze, and the letters morph into a glowing 5 that carries your task back to the notch.
Click Done, and they shatter into rising embers.

8
00:01:01,550 --> 00:01:14,500
Belfry is not just eye candy — it is a real daily command center.
The perch underneath acts as a live urgency graph:
the closer a deadline gets, the lower its bat hangs and the harder it sways.

9
00:01:14,900 --> 00:01:28,000
Hover the notch to manage tasks with one-click time presets, priority temperaments, and progress tracking,
or switch to pinned sticky notes with instant copy —
all inside a transparent click-through overlay that never interrupts your work.

10
00:01:28,600 --> 00:01:41,700
We built Belfry spec-first with Kiro inside our committed .kiro directory.
Three EARS specs defined the pure Rust scheduler, the swarm typography, and the notch UI.

11
00:01:42,000 --> 00:01:54,000
File-matched steering docs guard transparent overlay pitfalls in Rust and zero-allocation Canvas rules in TypeScript.
Post-save agent hooks automatically run our Rust unit and proptest suites.

12
00:01:54,400 --> 00:02:05,300
Zero sound files exist in this repository: every bell toll, sonar chirp, and wing flutter
is pure Rust math, running alongside a 60-FPS swarm engine.

13
00:02:05,800 --> 00:02:11,200
Offline-first, native on Windows and macOS,
and released under the MIT license.

14
00:02:11,400 --> 00:02:17,700
With Belfry, your reminders do not quietly slide off the corner of your screen —
they take flight.
`;

const srtPath = join(DIR, "Belfry_Kiroween2026_Demo.en.srt");
writeFileSync(srtPath, srt, "utf8");
console.log("[OK] Subtitles written ->", srtPath);

const outSub = join(DIR, "Belfry_Kiroween2026_Demo_Subtitled.mp4");
const srtEscaped = srtPath.replace(/\\/g, "/").replace(":", "\\:");
runFfmpeg(
  [
    "-y",
    "-i",
    outClean,
    "-vf",
    `subtitles='${srtEscaped}':force_style='FontName=Segoe UI,FontSize=15,PrimaryColour=&H00F8FAFC,OutlineColour=&H0009080E,BackColour=&H9009080E,BorderStyle=3,Outline=1.2,Shadow=0,MarginV=18'`,
    "-c:v",
    "libx264",
    "-preset",
    "medium",
    "-crf",
    "18",
    "-c:a",
    "copy",
    "-movflags",
    "+faststart",
    outSub,
  ],
  "Render Hard-Subtitled 1080p MP4",
);

const sheetPath = join(DIR, "contact_sheet.jpg");
runFfmpeg(
  [
    "-y",
    "-i",
    outSub,
    "-vf",
    "select='eq(n,550)+eq(n,1200)+eq(n,1700)+eq(n,2250)+eq(n,3100)+eq(n,3920)',scale=640:360,tile=3x2",
    "-frames:v",
    "1",
    "-q:v",
    "3",
    sheetPath,
  ],
  "Generate 6-Frame Visual QA Contact Sheet",
);

console.log("\n========================================================");
console.log("MASTER CLEAN MP4     ->", outClean);
console.log("MASTER SUBTITLED MP4 ->", outSub);
console.log("ENGLISH SUBTITLES    ->", srtPath);
console.log("QA CONTACT SHEET     ->", sheetPath);
console.log("========================================================");
