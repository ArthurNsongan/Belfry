# Plan Vidéo Officiel & Scripts Gemini / Google TTS — Belfry (Kiroween 2026 · Costume Contest)

Ce plan vidéo et les scripts Gemini / Google TTS ci-dessous reprennent exactement le standard de production de `USSD-Reborn/demo-video-neon`, adaptés à **Belfry** (Rust + Tauri v2 + Canvas2D) et alignés sur le règlement officiel **Kiroween 2026** (Section 4 *Project & Submission Requirements*, Section 6 *Judging Criteria 5×20 %*, Section 7 *IP & Trademarks*, et Section 8 *Best Demo Bonus Prize $1,000*).

---

## 1. Conformité Juridique & Réglementaire de la Vidéo (Checklist Anti-Disqualification)

| Règle officielle Kiroween 2026 (Section 4 & 7) | Comment la vidéo Belfry la respecte à 100 % |
| :--- | :--- |
| **Durée < 3 minutes** (*"Judges are not required to watch beyond three minutes"*) | Durée totale calibrée à **`2 min 16 s`** (`~325 mots` à `145 mots/min`). Rythme cinématique, zéro temps mort, aucune coupure à 3:00. |
| **Zéro marque déposée tierce (`Trademarks`)** (*"must not include third party trademarks"*) | Aucune marque commerciale tierce prononcée (pas de *MacBook*, *Dynamic Island*, *Batman*, *Castlevania*, *Slack*, *Spotify*). On dit *"a gothic top-of-screen notch"*, *"native desktop overlay"*, *"ordinary toast notifications"*. |
| **Zéro musique sous copyright** (*"must not include copyrighted music"*) | 100 % de l'audio de l'app (cloche de beffroi à partiels inharmoniques, sonar d'écholocation 2→6 kHz, bruissement d'ailes) est **synthétisé mathématiquement en Rust** (`src-tauri/src/audio.rs` via `rodio`) : **0 sample tiers, 0 copyright**. |
| **Montrer l'app sur l'appareil cible** (*"functioning on the device for which it was built"*) | Les **Clips 1, 2, 3 et 5** filment **Belfry en natif** (`npx tauri dev` / binaire Windows) en surimpression transparente cliquable au-dessus d'un vrai bureau de travail. |
| **Exigence `/.kiro` visible & détaillé** (*"Spec-driven vs vibe coding, Steering, Agent Hooks, Property-based testing"*) | Le **Clip 4** ouvre **Kiro IDE** sur `/.kiro` : 3 specs EARS (`alarm-scheduler`, `swarm-typography`, `bat-notch-ui`), steering `always` + `fileMatch` (`tauri-transparency`, `swarm-performance`), hooks `PostFileSave` (`cargo-test-on-save`, `spec-sync`) et tests de propriétés Rust `proptest`. |
| **Langue anglaise obligatoire** (*"All Submission materials must be in English"*) | 100 % de l'UI de la démo, des titres d'alarmes, des sous-titres `.srt` et de la voix off Gemini TTS sont en **anglais**. |

> ⚠️ **Astuce avant capture (`demo-video-neon/`) :**
> Filme sur un fond de bureau propre (éditeur de code ou papier peint neutre sans icônes/logos tiers visibles dans la barre des tâches ou les favoris). Seul **Kiro IDE** (Sponsor AWS/Kiro) est autorisé à l'écran.

---

## 2. Découpage en 5 Clips Optimisé pour les 5 Critères Jury (5 × 20 % + *Costume Contest* + *Best Demo $1,000*)

| Clip & Critère Jury (20 %) | Chrono | Action à l'écran (Souris fluide, zéro pause morte) | Texte surimprimé (Lower-Third) |
| :--- | :--- | :--- | :--- |
| **Clip 1 — Hook & Costume Contest / Potential Impact (20 %)**<br>*L'Éclipse de Lune, la Cloche du Beffroi & les 530 Chauves-Souris* | `0:00 – 0:28`<br>*(28 sec)* | 1. Plan sur un bureau actif (éditeur ouvert) : en haut, la **Bat-Notch** en obsidienne avec 3 chauves-souris suspendues **hors de la notch**, à des hauteurs différentes selon l'urgence.<br>2. L'alarme **High Priority** (`TEAM MEETING 3PM`) se déclenche : **la notch se balance comme une cloche de beffroi** (cloche dorée + son de cloche Rust).<br>3. En 3 vagues, **530 chauves-souris noires aux yeux rouges** envahissent l'écran sur 3 plans de profondeur ; la courtine s'ouvre sur une **pleine lune pâle texturée**, et les lettres en **Cinzel 900** apparaissent en ombres chinoises rétroéclairées ultra lisibles. | **`BELFRY · Reminders That Arrive as a Swarm`**<br>`Full Moon Eclipse · Ringing Belfry Notch · 530-Bat Storm` |
| **Clip 2 — Design & Interactive Living Swarm (20 %)**<br>*Sonar d'Écholocation, Texte Vivant, Répulsion Curseur & 2 Sorties* | `0:28 – 0:58`<br>*(30 sec)* | 1. Montre l'**anneau de sonar** qui part de la notch et allume chaque chauve-souris des lettres au rythme du *chirp* Rust.<br>2. Plan sur le **texte vivant** : une chauve-souris se détache, fait une boucle autour de la lune et revient ; puis passe le **curseur** à travers les lettres → les chauves-souris s'écartent effrayées puis reforment le mot.<br>3. Clique **`Snooze 5m`** : les lettres se transforment en un **« 5 » lumineux** devant la lune et filent ensemble dans la notch.<br>4. Déclenche un second essaim court (`DEPLOY RELEASE`) et clique **`Done`** : les lettres **éclatent en 220 braises lumineuses** qui montent et s'éteignent pendant que la lune s'éclipse. | **`DESIGN & CRAFT · Alive, Tactile, Unmistakable`**<br>`Sonar Reveal · Cursor Repulsion · Distinct Snooze "5" & Ember Done` |
| **Clip 3 — Daily Utility & Urgency Perch (20 %)**<br>*Task Manager, Pense-bêtes & Perchoir d'Urgence* | `0:58 – 1:26`<br>*(28 sec)* | 1. Zoome sur le **perchoir extérieur** sous la notch : montre que plus une échéance approche, plus sa chauve-souris **pend bas au bout de son fil** et oscille fort (graphique d'urgence vivant).<br>2. Survole la notch → ouverture fluide façon obsidienne : montre l'onglet **Tasks** (filtres *Active / Done / All*, barre de progression, badges de priorité *Low / Normal / High*, ajout rapide en 1 clic `+5m / +15m / +30m / +1h`).<br>3. Bascule sur l'onglet **Pense-bêtes (Notes)** : épingle une note colorée, coche une case, clique **Copier** (`⧉`), puis clique à côté → la notch se referme et tout le bureau reste 100 % cliquable (*click-through*). | **`EVERYDAY UTILITY · Task Manager + Sticky Notes`**<br>`Urgency Perch · Quick Presets · Always-on-Top Click-Through` |
| **Clip 4 — Technological Implementation & Built with Kiro (20 %)**<br>*Architecture Rust/Tauri, 60 FPS SoA & Workflow `.kiro/`* | `1:26 – 1:58`<br>*(32 sec)* | 1. Dans **Kiro IDE**, montre `/.kiro/` : ouvre `.kiro/specs/swarm-typography/requirements.md` (règles EARS), `.kiro/steering/tauri-transparency.md` & `swarm-performance.md` (`fileMatch`), et `.kiro/hooks/cargo-test-on-save.json`.<br>2. Ouvre brièvement `src-tauri/src/hitbox.rs` (polling 40 ms sans scintillement DWM), `src-tauri/src/audio.rs` (synthèse pure `rodio`, zéro fichier audio) et `src/engine/batPhysics.ts` (`Float32Array` SoA sans allocation, **60 FPS** à 530+ chauves-souris).<br>3. Montre le terminal avec `cargo test` vert (tests unitaires + `proptest` sur le scheduler pur et la hitbox). | **`BUILT WITH KIRO · Rust + Tauri v2 + 60 FPS Canvas`**<br>`EARS Specs · File-Match Steering · Auto-Test Hooks · Proptest` |
| **Clip 5 — Presentation & Open-Source Outro (20 %)**<br>*Plan Final Cinématique & Appel à l'Action MIT* | `1:58 – 2:16`<br>*(18 sec)* | 1. Retour sur le bureau plein écran : dernier **Summon Swarm** sur `BELFRY` en mode *Spectral* devant la pleine lune avec la cloche qui balance.<br>2. Clique `Done` → pluie de braises montantes qui s'éteignent sur la notch calme au sommet de l'écran.<br>3. Cartouche final : **`BELFRY · MIT Open Source · Windows & macOS · Offline-First`**. | **`BELFRY · Never Miss a Reminder Again`**<br>`MIT Open Source · Native Rust + Tauri v2 · Zero External Audio` |

---

## 3. Textes Gemini TTS & Google TTS (100 % Conformes · Anglais · Zéro Marque Tierce)

### Prompt de Direction Artistique pour **Gemini TTS** (Google AI Studio / Gemini 2.5 Flash/Pro TTS)

> **Instructions de style à coller dans le champ *Style / System Prompt* de Gemini TTS :**
> ```text
> Speak in a warm, confident, crisp American English product-demo voice with a subtle gothic midnight intrigue — cinematic and engaging, never cheesy or overly theatrical. Pace: ~145 words per minute. Pause cleanly for 400ms between sections, emphasize key visual moments ("five hundred and thirty bats", "full moon eclipse", "living sonar ring", "sixty frames per second"), and keep technical terms ("Tauri v2", "Rust", "EARS specs", "proptest") crystal clear.
> ```
> - **Voix Gemini TTS recommandées :** `Charon` (grave, posée, cinématique), `Fenrir` (énergique et nette), ou `Orus` (claire et moderne).
> - **Vitesse cible :** `1.0` à `1.03`.

---

### Option A — Script Découpé Clip par Clip (5 pistes audio synchronisables dans FFmpeg)

#### 🎙️ Audio Clip 1 — Hook & Full Moon Eclipse (`0:00 – 0:28` · ~68 mots)
```text
Ordinary desktop notifications vanish in two seconds—and you miss the meeting anyway. Meet Belfry: an always-on-top gothic notch that turns your reminders into an impossible-to-ignore desktop spectacle. Pending tasks sleep upside down beneath the notch rim. When time is up, the notch swings like a belfry bell, and five hundred and thirty bats sweep across your screen—parting around a glowing full moon to spell your reminder in razor-sharp silhouette.
```

#### 🎙️ Audio Clip 2 — Sonar Reveal, Living Text & Distinct Exits (`0:28 – 0:58` · ~74 mots)
```text
Notice how the text comes alive: an echolocation sonar ring ripples outward from the notch, lighting each bat right as the synthesized chirp hits it. Even once formed, the swarm never freezes. Scout bats loop around the moon, and moving your cursor startles nearby bats out of the way before they flutter back. Click Snooze, and the letters morph into a glowing five that carries your task back to the notch. Click Done, and they shatter into rising embers.
```

#### 🎙️ Audio Clip 3 — Everyday Utility & Urgency Perch (`0:58 – 1:26` · ~66 mots)
```text
Belfry is not just eye candy—it is a real daily command center. The perch underneath acts as a live urgency graph: the closer a deadline gets, the lower its bat hangs and the harder it sways. Hover the notch to manage tasks with one-click time presets, priority temperaments, and progress tracking, or switch to pinned sticky notes with instant copy—all inside a transparent click-through overlay that never interrupts your work.
```

#### 🎙️ Audio Clip 4 — Technological Implementation with Kiro (`1:26 – 1:58` · ~78 mots)
```text
We built Belfry spec-first with Kiro inside our committed dot-kiro directory. Three E A R S specs defined the pure Rust scheduler, the swarm typography, and the notch U I before implementation. File-matched steering docs guard transparent overlay pitfalls in Rust and zero-allocation Canvas rules in TypeScript. Post-save agent hooks automatically run our Rust unit and proptest suites. Zero sound files exist in this repository: every bell toll, sonar chirp, and wing flutter is pure Rust math, running alongside a sixty-frames-per-second swarm engine.
```

#### 🎙️ Audio Clip 5 — Presentation & Open-Source Outro (`1:58 – 2:16` · ~38 mots)
```text
Offline-first, native on Windows and macOS, and released under the M I T license. With Belfry, your reminders do not quietly slide off the corner of your screen—they take flight.
```

---

### Option B — Script Continu en Un Seul Bloc (Prêt à coller dans Gemini TTS / AI Studio)

```text
Ordinary desktop notifications vanish in two seconds—and you miss the meeting anyway. Meet Belfry: an always-on-top gothic notch that turns your reminders into an impossible-to-ignore desktop spectacle. Pending tasks sleep upside down beneath the notch rim. When time is up, the notch swings like a belfry bell, and five hundred and thirty bats sweep across your screen—parting around a glowing full moon to spell your reminder in razor-sharp silhouette.

Notice how the text comes alive: an echolocation sonar ring ripples outward from the notch, lighting each bat right as the synthesized chirp hits it. Even once formed, the swarm never freezes. Scout bats loop around the moon, and moving your cursor startles nearby bats out of the way before they flutter back. Click Snooze, and the letters morph into a glowing five that carries your task back to the notch. Click Done, and they shatter into rising embers.

Belfry is not just eye candy—it is a real daily command center. The perch underneath acts as a live urgency graph: the closer a deadline gets, the lower its bat hangs and the harder it sways. Hover the notch to manage tasks with one-click time presets, priority temperaments, and progress tracking, or switch to pinned sticky notes with instant copy—all inside a transparent click-through overlay that never interrupts your work.

We built Belfry spec-first with Kiro inside our committed dot-kiro directory. Three E A R S specs defined the pure Rust scheduler, the swarm typography, and the notch U I before implementation. File-matched steering docs guard transparent overlay pitfalls in Rust and zero-allocation Canvas rules in TypeScript. Post-save agent hooks automatically run our Rust unit and proptest suites. Zero sound files exist in this repository: every bell toll, sonar chirp, and wing flutter is pure Rust math, running alongside a sixty-frames-per-second swarm engine.

Offline-first, native on Windows and macOS, and released under the M I T license. With Belfry, your reminders do not quietly slide off the corner of your screen—they take flight.
```

---

### Option C — Version SSML Officielle (Pour Google Cloud Text-to-Speech en mode SSML)

```xml
<speak>
  <prosody rate="102%">
    Ordinary desktop notifications vanish in two seconds—and you miss the meeting anyway.
    <break time="250ms"/>
    Meet Belfry: an always-on-top gothic notch that turns your reminders into an impossible-to-ignore desktop spectacle.
    <break time="250ms"/>
    Pending tasks sleep upside down beneath the notch rim. When time is up, the notch swings like a belfry bell, and 530 bats sweep across your screen—parting around a glowing full moon to spell your reminder in razor-sharp silhouette.
    <break time="550ms"/>

    Notice how the text comes alive: an echolocation sonar ring ripples outward from the notch, lighting each bat right as the synthesized chirp hits it.
    <break time="250ms"/>
    Even once formed, the swarm never freezes. Scout bats loop around the moon, and moving your cursor startles nearby bats out of the way before they flutter back.
    <break time="250ms"/>
    Click Snooze, and the letters morph into a glowing 5 that carries your task back to the notch. Click Done, and they shatter into rising embers.
    <break time="550ms"/>

    Belfry is not just eye candy—it is a real daily command center.
    <break time="200ms"/>
    The perch underneath acts as a live urgency graph: the closer a deadline gets, the lower its bat hangs and the harder it sways.
    <break time="250ms"/>
    Hover the notch to manage tasks with one-click time presets, priority temperaments, and progress tracking, or switch to pinned sticky notes with instant copy—all inside a transparent click-through overlay that never interrupts your work.
    <break time="550ms"/>

    We built Belfry spec-first with Kiro inside our committed <sub alias="dot kiro">.kiro</sub> directory.
    <break time="250ms"/>
    Three <sub alias="E A R S">EARS</sub> specs defined the pure Rust scheduler, the swarm typography, and the notch <say-as interpret-as="characters">UI</say-as> before implementation.
    File-matched steering docs guard transparent overlay pitfalls in Rust and zero-allocation Canvas rules in TypeScript.
    <break time="250ms"/>
    Post-save agent hooks automatically run our Rust unit and proptest suites.
    Zero sound files exist in this repository: every bell toll, sonar chirp, and wing flutter is pure Rust math, running alongside a 60-frames-per-second swarm engine.
    <break time="550ms"/>

    Offline-first, native on Windows and <sub alias="mac O S">macOS</sub>, and released under the <say-as interpret-as="characters">MIT</say-as> license.
    <break time="300ms"/>
    With Belfry, your reminders do not quietly slide off the corner of your screen—they take flight.
  </prosody>
</speak>
```

---

## 4. Pipeline Vidéo `demo-video-neon/` (Même architecture que `USSD-Reborn`)

Pour monter la vidéo finale en `1920×1080 @ 30 FPS` avec sous-titres synchronisés + planche contact QA (comme `USSD-Reborn/demo-video-neon/render_master_synced.mjs`) :

1. **Générer l'audio** avec Gemini TTS (`Option B` ci-dessus) → enregistrer en `demo-video-neon/voiceover_raw.wav` (puis normaliser en `voiceover_1x_final.wav`).
2. **Capturer les 5 clips** dans `demo-video-neon/clips_smooth/` :
   - `scene_01_moon_eclipse_hook.mp4` (`~28s`) — Bureau natif + cloche + 530 chauves-souris + Pleine Lune.
   - `scene_02_sonar_living_exits.mp4` (`~30s`) — Sonar + répulsion curseur + Snooze « 5 » + Done braises.
   - `scene_03_notch_utility_perch.mp4` (`~28s`) — Perchoir d'urgence + Task Manager + Pense-bêtes.
   - `scene_04_kiro_ide_rust.mp4` (`~32s`) — Kiro IDE (`.kiro/specs`, `steering`, `hooks`) + `cargo test`.
   - `scene_05_finale_outro.mp4` (`~18s`) — Dernier essaim `BELFRY` + pluie de braises + carton MIT.
3. **Assembler + incruster les sous-titres** (`demo-video-neon/Belfry_Kiroween2026_Demo.en.srt`) avec FFmpeg :
   - `Belfry_Kiroween2026_Demo.mp4` (master propre 1080p)
   - `Belfry_Kiroween2026_Demo_Subtitled.mp4` (version sous-titrée prête pour Devpost / YouTube)
   - `contact_sheet.jpg` (planche QA 3×2 de contrôle visuel)

---

## 5. Réponse Prête à Copier-Coller pour Devpost (« How Kiro Was Used »)

```markdown
### How Kiro Was Used to Build Belfry

1. **Spec-Driven Development (`.kiro/specs/`):**
   Before writing code, we authored three complete Kiro specs (`alarm-scheduler`, `swarm-typography`, and `bat-notch-ui`), each with EARS requirements, architectural designs, and dependency-ordered task lists. This kept the Rust state machine pure and separated overlay click-through geometry from Canvas rendering.

2. **Context-Targeted Steering Docs (`.kiro/steering/`):**
   - `always` (`product.md`, `tech.md`, `structure.md`): enforces Belfry's offline-first architecture, gothic aesthetic, and zero-focus-stealing rules.
   - `fileMatch` (`tauri-transparency.md` on `src-tauri/**` and `swarm-performance.md` on `src/engine/**`): prevents Windows DWM transparency flicker and guarantees zero per-frame allocations or `shadowBlur` calls inside the 60 FPS Canvas loop.

3. **Event-Driven Agent Hooks (`.kiro/hooks/`):**
   - `cargo-test-on-save.json`: runs `cargo test` automatically whenever any `.rs` file is saved, keeping the pure scheduler, atomic JSON store, hitbox geometry, and synthesized audio verified at all times.
   - `spec-sync.json`: prompts Kiro to keep the `swarm-typography` design and task checklist synchronized whenever engine files change.

4. **Property-Based Testing (`proptest` in Rust):**
   We verified critical invariants with randomized property tests: tasks never ring before due, repeated ticks at the same timestamp are idempotent, overdue tasks ring once, snooze always lands after `now + mins`, completed tasks never re-fire, and logical cursor hit-testing matches arbitrary screen rectangles.
```
