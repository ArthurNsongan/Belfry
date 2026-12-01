# Belfry: plan du MVP complet (Kiroween 2026, Costume Contest)

## Contexte
Le dossier `Belfry` est vide. La soumission est due le **4 déc. 2026 à 14h PT** (dans 5 jours). Objectif : une app de bureau Rust + Tauri v2 qui marche de bout en bout dès cette session. Une encoche « Bat-Notch » en haut de l'écran garde les rappels. À l'heure d'une alarme, des centaines de chauves-souris surgissent des 4 bords et forment le titre de la tâche par bioluminescence. Un clic sur Done ou Snooze les renvoie dans l'encoche.
Choix validés : **MVP complet** (socle + frontend), **UI/README/specs en anglais**, **sons synthétisés en Rust (rodio)**, **je rédige le dossier `.kiro`**.

Toolchain présente : cargo/rustc 1.97.1, node 24.18, npm 11.16, git 2.55. Pas de pnpm, donc npm.

## Architecture (une seule fenêtre overlay)
- Une fenêtre Tauri transparente, sans décorations, toujours au premier plan, hors barre des tâches, sans ombre. Elle est dimensionnée à la taille logique de `primary_monitor()` au démarrage, sans vrai mode plein écran (sur macOS, il créerait un Space).
- La Bat-Notch est un composant HTML en `top:0`, centré. Le `<canvas>` de l'essaim occupe 100vw × 100vh derrière elle.
- **Click-through piloté par Rust.** Le frontend envoie ses zones cliquables (rectangle de la notch repliée ou dépliée ; pendant une alarme, la boîte du texte et les boutons) via `set_hit_regions`. Un thread `hitbox.rs` lit `window.cursor_position()` toutes les 40 ms, retire `outer_position`, divise par `scale_factor` puis teste les rectangles. Il appelle `set_ignore_cursor_events` **uniquement quand l'état change**, ce qui évite le scintillement DWM.
- Le scheduler Rust (tokio, 1 Hz) est la source de vérité. Il émet des événements vers le front et commande l'audio.

## Fichiers à créer

### Racine
- `package.json` : Vite + React 19 + TS, `@tauri-apps/api`, `@tauri-apps/cli`, plugins JS. CSS simple, sans Tailwind, pour garder la main sur le style gothique.
- `vite.config.ts`, `tsconfig.json`, `index.html` (fond transparent).
- `LICENSE` (MIT), `README.md` (EN : concept, captures, install, workflow Kiro).
- `.gitignore` : `target/`, `node_modules/`, `dist/`. **Ne pas ignorer `.kiro/`.**
- `.github/workflows/build.yml` : `tauri-apps/tauri-action` sur `windows-latest` et `macos-latest`, qui produit le `.msi`/`.exe` et le `.dmg`. Je ne peux pas tester sur Mac en local, d'où ce workflow.

### `.kiro/`
- `steering/product.md`, `tech.md`, `structure.md` (inclusion `always`).
- `steering/tauri-transparency.md` (`fileMatch` sur `src-tauri/**`) : macOSPrivateApi, toggle d'état seulement, coordonnées logiques.
- `steering/swarm-performance.md` (`fileMatch` sur `src/engine/**`) : sprites pré-rendus, Float32Array, aucun `shadowBlur` par frame, rAF coupé à l'arrêt.
- `specs/alarm-scheduler/`, `specs/swarm-typography/`, `specs/bat-notch-ui/`, chacun avec `requirements.md` (EARS), `design.md` et `tasks.md` (cochés au fil de l'implémentation).
- `hooks/cargo-test-on-save.kiro.hook` (déclenché sur `src-tauri/**/*.rs`, lance `cargo test`) et `hooks/spec-sync.kiro.hook` (met à jour `tasks.md` quand un fichier `src/engine` change).

### `src-tauri/` (Rust)
- `Cargo.toml` : `tauri` 2 (features `macos-private-api`, `tray-icon`), `tauri-plugin-global-shortcut`, `tauri-plugin-notification`, `tokio`, `chrono` (serde), `serde`/`serde_json`, `uuid`, `rodio` (version exacte épinglée), `proptest` en dev.
- `tauri.conf.json` : fenêtre `main` (`transparent`, `decorations:false`, `alwaysOnTop`, `skipTaskbar`, `shadow:false`, `resizable:false`, `visible:false` jusqu'au positionnement), `app.macOSPrivateApi: true`, bundle `msi`/`nsis`/`dmg`. Icônes générées avec `npx tauri icon` depuis un `app-icon.svg` (chauve-souris) que je dessine.
- `capabilities/default.json` : permissions core, event, window, global-shortcut, notification.
- `src/main.rs` : appelle `belfry_lib::run()`.
- `src/lib.rs` : setup. Positionne et dimensionne la fenêtre sur le moniteur principal, crée le tray (New task, Summon test swarm, Quit), enregistre le raccourci global `CmdOrCtrl+Shift+B` (déplie la notch et donne le focus), puis lance le scheduler, le thread hitbox et le thread audio. Expose les commandes IPC `list_tasks`, `add_task`, `complete_task`, `snooze_task`, `delete_task`, `trigger_test_swarm`, `set_hit_regions` et `swarm_finished`.
- `src/model.rs` : `Task { id, title, due_at (ms UTC), color: Amber|Spectral|Blood, priority: Low|Normal|High, status: Pending|Warning|Ringing|Done, snooze_count, created_at }`.
- `src/scheduler.rs` : **logique pure** `tick(&mut [Task], now) -> Vec<Transition>` (Pending→Warning à T−5 min, puis →Ringing à T), `snooze(task, now, mins)` et `complete(task)`. La boucle tokio émet `task-warning`, `alarm-fired`, `alarm-cleared` et `tasks-changed`. Les tâches déjà dépassées au lancement sonnent tout de suite. S'il y a plusieurs alarmes, une file les présente une par une.
- `src/store.rs` : JSON dans `app_data_dir()/tasks.json`, écriture atomique (fichier temporaire puis `rename`).
- `src/hitbox.rs` : thread de polling décrit plus haut. Le test point-dans-rectangle est une fonction pure, testée.
- `src/audio.rs` : thread dédié (l'`OutputStream` n'est pas `Send`), piloté par un canal `SoundKind`. Trois sons synthétisés en `SamplesBuffer` f32 : **sonar chirp** (balayage sinus 2 → 6 kHz, enveloppe courte), **wing flutter** (bursts de bruit filtré passe-bas), **bell toll** (partiels inharmoniques à décroissance exponentielle). Pendant une alarme, le son se répète toutes les ~4 s jusqu'à Done ou Snooze.
- Tests : unitaires et **proptest** dans `scheduler.rs`. Propriétés vérifiées : rien ne sonne avant `due_at` ; un `tick` répété au même `now` ne produit aucune nouvelle transition ; toute tâche en retard sonne exactement une fois ; `snooze` donne `due_at ≥ now + mins` ; une tâche `Done` ne sonne jamais.

### `src/` (frontend)
- `types/task.ts` : miroir du modèle Rust.
- `ipc.ts` : wrapper `invoke`/`listen` avec un **mock navigateur** quand `__TAURI_INTERNALS__` est absent. Le moteur se teste ainsi dans un simple navigateur, ce qui facilite les captures et la démo.
- `App.tsx` : machine d'état `idle | expanded | swarming | dispersing`. Calcule les hit regions (ResizeObserver) et les envoie à Rust.
- `components/BatNotch.tsx` (+ `BatNotch.css`) :
  - Pilule noire aux contours gothiques, `border-radius: 0 0 18px 18px`.
  - 1 chauve-souris SVG suspendue par tâche (5 au maximum, taille selon la priorité), qui respire et cligne en animations CSS, sans canvas au repos.
  - Mini compteur `3 tasks • 14:30`.
  - Survol : dépliage en ressort avec la liste et les comptes à rebours, un formulaire rapide (titre, « in N min » ou heure, couleur) et le bouton « Summon swarm ».
  - État Warning : la chauve-souris s'agite et des ondes sonar débordent du cadre.
- `components/SwarmCanvas.tsx` : canvas DPR-aware. La boucle rAF ne tourne que pendant un essaim. Boutons spectraux Done / Snooze 5m et touche Esc pour snoozer.
- `engine/spriteCache.ts` : silhouette de chauve-souris en `Path2D`, 4 frames d'ailes. Pré-rendu d'une variante sombre et d'une variante lumineuse par couleur, avec le halo cuit dans la texture.
- `engine/textSampler.ts` : rendu du titre dans un canvas hors écran, retour à la ligne sur 2 lignes si le titre est long. `getImageData` avec un pas adaptatif pour viser 220 à 400 points, puis mise à l'échelle au centre de l'écran.
- `engine/batPhysics.ts` : structure de tableaux (`Float32Array`).
  - Phases : **spawn** (hors champ sur les 4 bords, plus les chauves-souris de la notch, qui partent de leurs vraies coordonnées), **converge** (Arrive steering : vitesse proportionnelle à `min(1, d/slowRadius)`, force bornée, petit tourbillon), **formed** (bruit sinus léger, ailes ralenties pour les chauves-souris-lettres), **disperse** (aspiration vers la notch puis rétrécissement et fondu, puis `swarm_finished`).
  - Environ 75 % de chauves-souris-lettres et 25 % de nuée en orbite elliptique autour de la boîte englobante.
  - Allumage en vague gauche → droite (délai proportionnel à x).
- `styles.css` : `html, body, #root { background: transparent }`, police gothique (Google Fonts « UnifrakturMaguntia » pour les titres, « Cinzel » pour l'UI, embarquées localement pour fonctionner hors ligne).

## Ordre d'exécution
1. `git init`, `LICENSE`, `.gitignore`, puis l'ensemble de `.kiro/` (specs avant le code, dans l'esprit spec-driven).
2. Scaffold Vite/React à la main, `npm install`, puis `src-tauri` (Cargo, conf, capabilities, icônes).
3. Rust : model, scheduler et ses tests, store, audio, hitbox, lib. `cargo test` doit passer.
4. Frontend : engine (sampler, sprites, physique), SwarmCanvas, BatNotch, App, mock IPC.
5. Vérification du swarm dans le navigateur intégré (`npm run dev`), puis `npx tauri dev` sous Windows.
6. README, workflow CI, cases `tasks.md` cochées. Pas de commit ni de push sans ton accord.

## Vérification
- `cargo test` dans `src-tauri` : tests unitaires et proptest du scheduler et du hit-test.
- `npm run build` : typecheck et build Vite.
- Navigateur intégré sur `npm run dev` (mock IPC) : « Summon swarm » avec « TEAM MEETING 3PM ». Je vérifie par capture que le texte est lisible, que la vague lumineuse passe, que la dispersion rentre vers la notch, et je mesure les FPS (cible ≥ 55 avec 400 chauves-souris).
- `npx tauri dev` sur Windows 11 :
  1. Le bureau et les apps restent cliquables partout sauf sur la notch.
  2. Le survol déplie la notch.
  3. Une tâche « in 1 min » passe en Warning puis sonne : essaim et son.
  4. Snooze, puis retour dans la notch et nouvelle sonnerie 5 min plus tard.
  5. Done : la tâche disparaît.
  6. Après redémarrage, les tâches sont toujours là.
  7. Le raccourci `Ctrl+Shift+B` et le tray fonctionnent.
  8. Aucun scintillement noir.
- macOS : **pas testable ici.** Le workflow GitHub Actions produit le `.dmg`. Il faudra le valider sur un Mac (fond transparent, encoche).

## Hors périmètre de cette session
Vidéo démo YouTube, page Devpost, publication du repo GitHub, signature et notarisation macOS, multi-écrans, récurrence des tâches.
