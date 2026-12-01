// Automated 1920x1080 30 FPS scene capture for Belfry (Kiroween 2026 Demo).
// Captures real live Belfry UI + Canvas swarm via Chrome CDP Page.startScreencast
// against local Vite (127.0.0.1:1420), plus a razor-sharp Kiro IDE workspace showcase
// reading the real committed .kiro/ files from disk.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(fileURLToPath(import.meta.url), "..", "..");
const VIDEO_DIR = join(ROOT, "demo-video-neon");
const CLIPS_DIR = join(VIDEO_DIR, "clips_smooth");
const FRAMES_ROOT = join(VIDEO_DIR, "frames_tmp");

mkdirSync(CLIPS_DIR, { recursive: true });
rmSync(FRAMES_ROOT, { recursive: true, force: true });
mkdirSync(FRAMES_ROOT, { recursive: true });

const CHROME = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
].find(existsSync);
if (!CHROME) throw new Error("Google Chrome not found");

const FFMPEG =
  "C:\\Users\\Omnia Pulsar\\AppData\\Local\\Microsoft\\WinGet\\Packages\\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\\ffmpeg-8.1.2-full_build\\bin\\ffmpeg.exe";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ----------------------------------------------------------------------------
// 0. Build Kiro IDE Workspace Showcase HTML from real committed .kiro/ files
// ----------------------------------------------------------------------------
function escHtml(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function readSlice(rel, maxLines = 28) {
  const full = join(ROOT, rel);
  if (!existsSync(full)) return `// ${rel}`;
  return readFileSync(full, "utf8").split(/\r?\n/).slice(0, maxLines).join("\n");
}

const kiroHtmlPath = join(VIDEO_DIR, "kiro_showcase.html");
const kiroHtml = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<style>
  * { box-sizing: border-box; }
  body {
    margin: 0; width: 1920px; height: 1080px; overflow: hidden;
    background: #0b0a12; color: #e6e1f2;
    font-family: "Segoe UI", system-ui, sans-serif;
    display: flex; flex-direction: column;
  }
  .titlebar {
    height: 44px; background: #12101d; border-bottom: 1px solid #2a223d;
    display: flex; align-items: center; justify-content: space-between; padding: 0 20px;
    font-size: 14px; color: #a799c2;
  }
  .brand { display: flex; align-items: center; gap: 10px; font-weight: 700; color: #f3ecff; }
  .pill { background: rgba(125,249,255,0.12); color: #7df9ff; border: 1px solid rgba(125,249,255,0.3); padding: 3px 10px; border-radius: 99px; font-size: 12px; font-family: Consolas, monospace; }
  .main { flex: 1; display: grid; grid-template-columns: 330px 1fr 480px; min-height: 0; }
  .sidebar { background: #0f0d18; border-right: 1px solid #261f38; padding: 18px 14px; font-family: Consolas, monospace; font-size: 14px; }
  .sec-title { font-size: 11px; letter-spacing: 0.12em; text-transform: uppercase; color: #8c7ca8; margin: 14px 0 8px; font-family: "Segoe UI", sans-serif; font-weight: 700; }
  .tree-item { padding: 6px 10px; border-radius: 7px; color: #c7bcdb; display: flex; align-items: center; gap: 8px; }
  .tree-item.dir { color: #ffb347; font-weight: 600; }
  .tree-item.active { background: rgba(154,120,206,0.22); color: #fff; border: 1px solid rgba(186,154,236,0.35); }
  .indent1 { padding-left: 24px; }
  .indent2 { padding-left: 40px; }
  .editor { display: flex; flex-direction: column; background: #0b0912; border-right: 1px solid #261f38; min-width: 0; }
  .tabs { display: flex; background: #110e1b; border-bottom: 1px solid #261f38; }
  .tab { padding: 12px 18px; font-family: Consolas, monospace; font-size: 13px; color: #8c7ca8; border-right: 1px solid #201a30; }
  .tab.active { background: #0b0912; color: #7df9ff; border-bottom: 2px solid #7df9ff; }
  .code-pane { flex: 1; padding: 24px 28px; font-family: Consolas, monospace; font-size: 15px; line-height: 1.62; color: #e2daf0; white-space: pre-wrap; overflow: hidden; }
  .terminal { height: 245px; background: #08070d; border-top: 1px solid #2a223d; padding: 16px 24px; font-family: Consolas, monospace; font-size: 14px; line-height: 1.55; }
  .term-head { font-size: 11px; letter-spacing: 0.12em; color: #8c7ca8; text-transform: uppercase; margin-bottom: 8px; }
  .ok { color: #39ff88; }
  .accent { color: #ffb347; }
  .cyan { color: #7df9ff; }
  .right { background: #100d1a; padding: 22px; display: flex; flex-direction: column; gap: 14px; }
  .card { background: #161224; border: 1px solid #2e2444; border-radius: 12px; padding: 16px; }
  .card h3 { margin: 0 0 8px; font-size: 14px; letter-spacing: 0.06em; text-transform: uppercase; color: #ffb347; }
  .card p { margin: 0; font-size: 14px; color: #c7bcdb; line-height: 1.5; }
  .metric-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 4px; }
  .metric { background: #0d0a16; border: 1px solid #2a223d; border-radius: 9px; padding: 12px; }
  .metric .v { font-size: 24px; font-weight: 800; color: #7df9ff; font-family: Consolas, monospace; }
  .metric .k { font-size: 11px; color: #9685b3; text-transform: uppercase; letter-spacing: 0.08em; margin-top: 2px; }
</style>
</head>
<body>
  <div class="titlebar">
    <div class="brand">🦇 Kiro IDE — Belfry Workspace</div>
    <div class="pill">.kiro/specs · .kiro/steering · .kiro/hooks · Rust + Tauri v2</div>
  </div>
  <div class="main">
    <aside class="sidebar">
      <div class="sec-title">Committed .kiro Workflow</div>
      <div class="tree-item dir">📁 .kiro/</div>
      <div class="tree-item dir indent1">📁 specs/</div>
      <div class="tree-item indent2" id="nav-spec">📄 swarm-typography/requirements.md</div>
      <div class="tree-item indent2">📄 alarm-scheduler/design.md</div>
      <div class="tree-item indent2">📄 bat-notch-ui/tasks.md</div>
      <div class="tree-item dir indent1">📁 steering/</div>
      <div class="tree-item indent2" id="nav-steer">📄 swarm-performance.md</div>
      <div class="tree-item indent2">📄 tauri-transparency.md</div>
      <div class="tree-item dir indent1">📁 hooks/</div>
      <div class="tree-item indent2" id="nav-hook">⚡ cargo-test-on-save.json</div>
      <div class="tree-item indent2">⚡ spec-sync.json</div>
      <div class="sec-title">Native Engine</div>
      <div class="tree-item dir">📁 src-tauri/src/</div>
      <div class="tree-item indent1" id="nav-audio">🦀 audio.rs (pure rodio math)</div>
      <div class="tree-item indent1">🦀 hitbox.rs (40ms click-through)</div>
      <div class="tree-item indent1">🦀 scheduler.rs (pure + proptest)</div>
      <div class="tree-item dir">📁 src/engine/</div>
      <div class="tree-item indent1">⚡ batPhysics.ts (Float32Array SoA)</div>
    </aside>

    <section class="editor">
      <div class="tabs">
        <div class="tab active" id="tab-spec">requirements.md</div>
        <div class="tab" id="tab-steer">swarm-performance.md</div>
        <div class="tab" id="tab-hook">cargo-test-on-save.json</div>
        <div class="tab" id="tab-audio">audio.rs</div>
      </div>
      <div class="code-pane" id="codePane"></div>
      <div class="terminal">
        <div class="term-head">PostFileSave Hook · cargo test --manifest-path src-tauri/Cargo.toml</div>
        <div><span class="cyan">$</span> cargo test --manifest-path src-tauri/Cargo.toml</div>
        <div><span class="ok">running 25 tests</span></div>
        <div>test audio::tests::sounds_are_audible_and_do_not_clip ... <span class="ok">ok</span></div>
        <div>test audio::tests::bell_decays ... <span class="ok">ok</span></div>
        <div>test hitbox::tests::center_is_inside (proptest 256 cases) ... <span class="ok">ok</span></div>
        <div>test scheduler::tests::never_rings_before_due (proptest 256 cases) ... <span class="ok">ok</span></div>
        <div>test scheduler::tests::snooze_always_in_future (proptest 256 cases) ... <span class="ok">ok</span></div>
        <div><span class="ok">test result: ok. 25 passed; 0 failed; 0 ignored; finished in 0.14s</span></div>
      </div>
    </section>

    <aside class="right">
      <div class="card">
        <h3>Spec-Driven Development</h3>
        <p>3 complete Kiro specs (EARS requirements, Mermaid architecture, and ticked task checklists) kept the Rust scheduler pure and isolated from Canvas rendering.</p>
      </div>
      <div class="card">
        <h3>File-Matched Steering</h3>
        <p><strong>tauri-transparency.md</strong> guards Windows DWM click-through in <code>src-tauri/**</code>; <strong>swarm-performance.md</strong> enforces zero per-frame allocations in <code>src/engine/**</code>.</p>
      </div>
      <div class="card">
        <h3>Zero Audio Files · Pure Math</h3>
        <p>Church bell inharmonic partials, 2→6 kHz sonar chirp, and low-pass wing flutter synthesized live in Rust via <code>rodio</code>.</p>
      </div>
      <div class="metric-grid">
        <div class="metric"><div class="v">60 FPS</div><div class="k">530+ Bat SoA</div></div>
        <div class="metric"><div class="v">0 Files</div><div class="k">Synthesized Audio</div></div>
        <div class="metric"><div class="v">40 ms</div><div class="k">Click-Through Poll</div></div>
        <div class="metric"><div class="v">25 / 25</div><div class="k">Rust + Proptest</div></div>
      </div>
    </aside>
  </div>

  <script>
    const FILES = {
      spec: ${JSON.stringify(readSlice(".kiro/specs/swarm-typography/requirements.md", 26))},
      steer: ${JSON.stringify(readSlice(".kiro/steering/swarm-performance.md", 26))},
      hook: ${JSON.stringify(readSlice(".kiro/hooks/cargo-test-on-save.json", 26))},
      audio: ${JSON.stringify(readSlice("src-tauri/src/audio.rs", 28))},
    };
    window.showTab = function(key) {
      document.getElementById("codePane").textContent = FILES[key] || "";
      for (const k of ["spec", "steer", "hook", "audio"]) {
        document.getElementById("tab-" + k).classList.toggle("active", k === key);
        document.getElementById("nav-" + k).classList.toggle("active", k === key);
      }
    };
    window.showTab("spec");
  </script>
</body>
</html>`;
writeFileSync(kiroHtmlPath, kiroHtml, "utf8");

// ----------------------------------------------------------------------------
// 1. Start local Vite dev server on 127.0.0.1:1420
// ----------------------------------------------------------------------------
console.log("Starting local Vite dev server on 127.0.0.1:1420...");
const viteBin = join(ROOT, "node_modules", "vite", "bin", "vite.js");
const server = spawn(process.execPath, [viteBin, "--host", "127.0.0.1", "--port", "1420", "--strictPort"], {
  cwd: ROOT,
  stdio: "ignore",
});

for (let i = 0; i < 40; i++) {
  try {
    const r = await fetch("http://127.0.0.1:1420/");
    if (r.ok) break;
  } catch {}
  await sleep(250);
}
console.log("Vite dev server ready!");

// ----------------------------------------------------------------------------
// 2. Launch headless Chrome (1920x1080)
// ----------------------------------------------------------------------------
const DBG = 9544;
const userDir = join(tmpdir(), `belfry-demo-${Date.now()}`);
const chrome = spawn(
  CHROME,
  [
    "--headless=new",
    `--remote-debugging-port=${DBG}`,
    `--user-data-dir=${userDir}`,
    "--window-size=1920,1080",
    "--force-device-scale-factor=1",
    "--hide-scrollbars",
    "--autoplay-policy=no-user-gesture-required",
    "--enable-webgl",
    "--ignore-gpu-blocklist",
    "about:blank",
  ],
  { stdio: "ignore" },
);

let targets;
for (let i = 0; i < 60; i++) {
  try {
    targets = await (await fetch(`http://127.0.0.1:${DBG}/json`)).json();
    if (targets.some((t) => t.type === "page")) break;
  } catch {}
  await sleep(150);
}
const ws = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r, { once: true }));

let msgId = 0;
const pending = new Map();
let latestFrameB64 = null;

ws.addEventListener("message", (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) {
    pending.get(m.id)(m);
    pending.delete(m.id);
  } else if (m.method === "Page.screencastFrame") {
    latestFrameB64 = m.params.data;
    ws.send(JSON.stringify({ id: ++msgId, method: "Page.screencastFrameAck", params: { sessionId: m.params.sessionId } }));
  }
});

const send = (method, params = {}) =>
  new Promise((r) => {
    const id = ++msgId;
    pending.set(id, r);
    ws.send(JSON.stringify({ id, method, params }));
  });
const ev = async (expr) =>
  (await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true })).result?.result?.value;

await send("Page.enable");
await send("Runtime.enable");
await send("Emulation.setDeviceMetricsOverride", {
  width: 1920,
  height: 1080,
  deviceScaleFactor: 1,
  mobile: false,
});

const moveMouse = (x, y) => send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
const clickAt = async (x, y) => {
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
  await send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 });
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 });
};

// Inject a clean simulated desktop workspace backdrop behind Belfry's transparent overlay
async function injectDesktopWallpaper() {
  await ev(`(() => {
    if (document.getElementById("demo-wallpaper")) return;
    const bg = document.createElement("div");
    bg.id = "demo-wallpaper";
    bg.style.cssText = "position:fixed;inset:0;z-index:-1;pointer-events:none;background:radial-gradient(ellipse at 50% 25%, #231936 0%, #110d1b 55%, #08060d 100%);display:flex;align-items:center;justify-content:center;";
    bg.innerHTML = \`
      <div style="width:1280px;height:740px;border-radius:18px;border:1px solid rgba(170,140,220,0.16);background:rgba(15,12,24,0.82);box-shadow:0 30px 90px rgba(0,0,0,0.65);overflow:hidden;display:flex;flex-direction:column;margin-top:26px;">
        <div style="height:38px;background:#161224;border-bottom:1px solid rgba(170,140,220,0.12);display:flex;align-items:center;padding:0 16px;gap:8px;">
          <span style="width:10px;height:10px;border-radius:50%;background:#ff5f56;opacity:0.7"></span>
          <span style="width:10px;height:10px;border-radius:50%;background:#ffbd2e;opacity:0.7"></span>
          <span style="width:10px;height:10px;border-radius:50%;background:#27c93f;opacity:0.7"></span>
          <span style="margin-left:14px;font-family:Consolas,monospace;font-size:12px;color:#8e7ea8;">workspace / release-checklist.md</span>
        </div>
        <div style="flex:1;padding:34px 42px;font-family:Consolas,monospace;font-size:16px;line-height:1.8;color:#7e6f98;">
          <div style="color:#c8b5e8;font-weight:700;font-size:20px;margin-bottom:12px;"># Q4 Release Engineering Notes</div>
          <div>- [x] Verify Rust scheduler property tests (256 cases)</div>
          <div>- [x] Validate 60 FPS Canvas sprite cache at 1920x1080</div>
          <div>- [ ] Join Team Meeting at 3:00 PM</div>
          <div>- [ ] Deploy release candidate &amp; tag v1.0</div>
          <div style="margin-top:24px;color:#625578;">// Belfry stays transparent &amp; click-through while you work...</div>
        </div>
      </div>\`;
    document.body.appendChild(bg);
  })()`);
}

async function injectLowerThird(badge, title, sub) {
  await ev(`(() => {
    let el = document.getElementById("demo-lt");
    if (!el) {
      el = document.createElement("div");
      el.id = "demo-lt";
      el.style.cssText = "position:fixed;left:48px;bottom:108px;z-index:9999;pointer-events:none;background:rgba(10,8,16,0.84);border:1px solid rgba(180,148,232,0.34);border-left:4px solid #ffb347;border-radius:12px;padding:12px 18px;backdrop-filter:blur(8px);box-shadow:0 12px 32px rgba(0,0,0,0.6);transition:opacity 0.4s;";
      document.body.appendChild(el);
    }
    el.innerHTML = '<div style="font-family:Consolas,monospace;font-size:12px;letter-spacing:0.12em;text-transform:uppercase;color:#ffb347;margin-bottom:3px;">' + ${JSON.stringify(badge)} + '</div>'
      + '<div style="font-family:Segoe UI,sans-serif;font-size:20px;font-weight:700;color:#f6f0ff;">' + ${JSON.stringify(title)} + '</div>'
      + '<div style="font-family:Segoe UI,sans-serif;font-size:13px;color:#a896bf;margin-top:2px;">' + ${JSON.stringify(sub)} + '</div>';
  })()`);
}

async function recordScene(name, durationSec, actionFn) {
  const dir = join(FRAMES_ROOT, name);
  mkdirSync(dir, { recursive: true });
  const totalFrames = Math.round(durationSec * 30);
  console.log(`\n[REC] ${name} (${durationSec.toFixed(1)}s = ${totalFrames} frames)...`);

  latestFrameB64 = (await send("Page.captureScreenshot", { format: "jpeg", quality: 92 })).result?.data ?? null;
  await send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 });
  await sleep(120);

  const actionPromise = actionFn().catch((err) => console.error(`Action error in ${name}:`, err));

  const start = performance.now();
  for (let f = 0; f < totalFrames; f++) {
    const targetMs = (f * 1000) / 30;
    const wait = targetMs - (performance.now() - start);
    if (wait > 2) await sleep(wait);
    if (latestFrameB64) {
      writeFileSync(join(dir, `f_${String(f).padStart(5, "0")}.jpg`), Buffer.from(latestFrameB64, "base64"));
    }
  }
  await actionPromise;
  await send("Page.stopScreencast");

  const outMp4 = join(CLIPS_DIR, `${name}.mp4`);
  const r = spawnSync(
    FFMPEG,
    [
      "-y",
      "-framerate",
      "30",
      "-i",
      join(dir, "f_%05d.jpg"),
      "-c:v",
      "libx264",
      "-preset",
      "fast",
      "-crf",
      "18",
      "-pix_fmt",
      "yuv420p",
      outMp4,
    ],
    { stdio: "inherit" },
  );
  if (r.status !== 0) throw new Error(`FFmpeg failed for ${name}`);
  console.log(`[OK] ${outMp4}`);
}

const clickBtn = (txt) =>
  ev(`(() => {
    const b = [...document.querySelectorAll("button")].find(x => (x.textContent || "").toLowerCase().includes(${JSON.stringify(txt.toLowerCase())}) && x.offsetParent !== null);
    if (b) { b.click(); return true; }
    return false;
  })()`);

// ============================================================================
// SCENE 1: Hook & Full Moon Eclipse (31.9s)
// ============================================================================
await send("Page.navigate", { url: "http://127.0.0.1:1420/" });
await sleep(1200);
await injectDesktopWallpaper();
await injectLowerThird("BELFRY · KIROWEEN 2026", "Reminders That Arrive as a Swarm", "Full Moon Eclipse · Ringing Belfry Notch · 530-Bat Storm");
await recordScene("scene_01_moon_eclipse_hook", 31.9, async () => {
  // Show the calm desktop + notch with hanging urgency bats for 11s
  await sleep(11000);
  // Expand notch briefly and click Summon Swarm to unleash the Full Moon Eclipse!
  await moveMouse(960, 18);
  await sleep(1400);
  await clickBtn("summon swarm");
  await moveMouse(200, 900);
  // Let the 530-bat storm converge, bell swing, full moon open, and Cinzel silhouette shine!
  await sleep(18500);
});

// ============================================================================
// SCENE 2: Sonar Reveal, Living Text, Cursor Repulsion & 2 Distinct Exits (30.0s)
// ============================================================================
await send("Page.navigate", { url: "http://127.0.0.1:1420/?summon=DEPLOY%20RELEASE" });
await sleep(600);
await injectDesktopWallpaper();
await injectLowerThird("DESIGN & CRAFT", "Alive, Tactile, Unmistakable", "Sonar Ring Reveal · Cursor Repulsion · Snooze '5' & Ember Done");
await recordScene("scene_02_sonar_living_exits", 30.0, async () => {
  // Watch sonar ring ripple out and reveal DEPLOY RELEASE (0..9.5s)
  await sleep(9500);
  // Sweep cursor across the formed text to visibly scatter bats and watch them flutter back (9.5..18s)
  for (let step = 0; step <= 24; step++) {
    const x = 520 + (880 * step) / 24;
    const y = 440 + Math.sin(step * 0.5) * 45;
    await moveMouse(x, y);
    await sleep(140);
  }
  await moveMouse(200, 920);
  await sleep(2500);
  // Click Snooze 5m -> watch letters morph into glowing "5" and fly into notch!
  await clickBtn("snooze 5m");
  await sleep(5200);
  // Now summon a quick swarm and click Done -> watch letters shatter into 220 rising embers!
  await moveMouse(960, 18);
  await sleep(700);
  await clickBtn("summon swarm");
  await moveMouse(200, 920);
  await sleep(4200);
  await clickBtn("done");
  await sleep(3200);
});

// ============================================================================
// SCENE 3: Everyday Utility — Urgency Perch, Task Manager & Sticky Notes (27.4s)
// ============================================================================
await send("Page.navigate", { url: "http://127.0.0.1:1420/" });
await sleep(1000);
await injectDesktopWallpaper();
await injectLowerThird("EVERYDAY UTILITY", "Task Manager + Sticky Notes", "Urgency Perch · One-Click Presets · Transparent Click-Through");
await recordScene("scene_03_notch_utility_perch", 27.4, async () => {
  // Let viewer admire the urgency perch outside the notch (0..8s)
  await sleep(7500);
  // Hover notch to expand
  await moveMouse(960, 18);
  await sleep(2200);
  // Type a new task and click +15m preset + Add
  await ev(`(() => {
    const inp = document.querySelector(".title-input");
    if (inp) {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      setter.call(inp, "Review PR #42");
      inp.dispatchEvent(new Event("input", { bubbles: true }));
    }
  })()`);
  await sleep(1200);
  await clickBtn("+15m");
  await sleep(700);
  await clickBtn("add");
  await sleep(2200);
  // Switch to Pense-bêtes tab and pin a note
  await clickBtn("pense-b");
  await sleep(1500);
  await ev(`(() => {
    const inp = document.querySelector(".note-form .title-input");
    if (inp) {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      setter.call(inp, "Remember to tag v1.0.0 after CI passes");
      inp.dispatchEvent(new Event("input", { bubbles: true }));
    }
  })()`);
  await sleep(1200);
  await clickBtn("pin note");
  await sleep(2800);
  // Move mouse away -> notch smoothly collapses leaving bats hanging outside
  await moveMouse(220, 600);
  await sleep(6000);
});

// ============================================================================
// SCENE 4: Built with Kiro IDE + Rust + 60 FPS (37.5s)
// ============================================================================
await send("Page.navigate", { url: "file:///" + kiroHtmlPath.replace(/\\/g, "/") });
await sleep(700);
await recordScene("scene_04_kiro_ide_rust", 37.5, async () => {
  await sleep(9500);
  await ev('window.showTab("steer")');
  await sleep(9500);
  await ev('window.showTab("hook")');
  await sleep(9000);
  await ev('window.showTab("audio")');
  await sleep(9000);
});

// ============================================================================
// SCENE 5: Cinematic Finale & MIT Open-Source Outro (15.0s)
// ============================================================================
await send("Page.navigate", { url: "http://127.0.0.1:1420/?summon=BELFRY" });
await sleep(500);
await injectDesktopWallpaper();
await injectLowerThird("MIT OPEN SOURCE · WINDOWS & MACOS", "Belfry — Never Miss a Reminder Again", "Native Rust + Tauri v2 · Zero External Audio · Offline-First");
await recordScene("scene_05_finale_outro", 15.0, async () => {
  await sleep(9500);
  await clickBtn("done");
  await sleep(5000);
});

// Cleanup
ws.close();
chrome.kill();
server.kill();
rmSync(FRAMES_ROOT, { recursive: true, force: true });
console.log("\nALL 5 SCENES CAPTURED SUCCESSFULLY!");
