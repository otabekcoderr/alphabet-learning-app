---
name: zukko-game-shell
description: >-
  Guides creating or improving a ZukkoKids mini-game component in
  src/components/games/ (React + DOM + 2D .webp, 100dvh zero-scroll, 56px touch
  targets, soft 3-step scaffolding, Uzbek-only UI) with a mandatory typecheck
  and test loop after every edit. Use when building or polishing
  LetterTrainGame, TrainRaceGame, ZukkoMistakeGame, or a new mini-game shell.
  Don't use for editing pedagogy core files or writing backend api/ endpoints.
---

# ZukkoKids Mini-Game Shell Protocol

Use this protocol whenever creating a new mini-game in `src/components/games/` or improving an existing one.

## 1. Read Before Editing

Inspect these files first so new code matches existing contracts and never duplicates logic:

1. `docs/SPEC_2.5A.md` — authoritative design, fallback matrix, and acceptance rules.
2. `docs/ASSET_MANIFEST_2.5A.json` — approved `.webp` game art dimensions and paths.
3. `src/components/games/GameShellHud.tsx` — shared top HUD contract.
4. Closest reference implementation:
   - `src/components/games/LetterTrainGame.tsx` + `src/logic/letterTrainLayout.ts`
   - `src/components/games/TrainRaceGame.tsx` + `src/logic/trainRaceEngine.ts`

## 2. Architecture Boundaries

- **Pure engine + thin UI:** Put deterministic state, scoring, pacing, and layout math in `src/logic/<game>Engine.ts` with Vitest tests in `src/logic/__tests__/<game>Engine.test.ts`. Keep `src/components/games/<Game>.tsx` focused on rendering, animations, and audio triggers.
- **Keep `LessonPlayer.tsx` clean:** Never embed heavy game loops or scene logic inside `src/components/LessonPlayer.tsx`; delegate to a standalone component in `src/components/games/`.
- **Tech stack only:** Use React + DOM + 2D `.webp` + CSS / `framer-motion` / `howler` / `canvas-confetti`. Never install Phaser, PixiJS, Three.js, or WebGL renderers.
- **Protected core:** Never modify `src/logic/pedagogy.ts`, `scaffoldingTimer.ts`, `wordPoolEngine.ts`, `sttValidator.ts`, `optionShuffle.ts`, or `src/data/curriculum.ts`. Consume their public exports only.

## 3. Layout, Visuals, and Accessibility

- **Viewport fit:** Fit the entire playable screen inside `100dvh` with **zero vertical scroll** and **zero horizontal overflow** (`overflow-x: 0`) at `360×740` (mobile) and `1366×768` (desktop).
- **Safe margins:** Keep HUD elements, badges, and buttons comfortably inset from screen edges using `--safe-top`, `--safe-bottom`, and `--shell-pad-x`.
- **Touch targets:** Every interactive child control must be at least `56×56px` with generous spacing so 5–7 y/o fingers do not mis-tap.
- **Design tokens (`src/index.css`):** Use CSS variables (`--bg-cream`, `--orange`, `--emerald`, `--gold`, `--text-teal` and `-dark` variants) and typography tokens (`var(--font-display)` = Baloo 2, `var(--font-body)` = Nunito). Do not introduce off-brand dark arcade palettes.
- **2D `.webp` art only:** Never draw game characters, trains, tracks, or backgrounds with inline `<svg>`. Render pre-exported `public/images/games/*.webp` assets (prepare new art via `zukko-asset-pipeline`). Small standard icons from `lucide-react` are allowed for controls (mic, speaker, back).

## 4. Child-First Pedagogy & Focus Rules

- **No Split-Attention:** Freeze ambient parallax, clouds, decorative loops, and bot movement whenever the child is actively recording speech or while STT is evaluating.
- **Reduced motion:** Honor `@media (prefers-reduced-motion: reduce)` by disabling parallax, bouncy loops, and confetti bursts.
- **3-step gentle scaffolding:** Drive reading hints through `src/logic/scaffoldingTimer.ts` (`0–4.5s` whole word -> `4.5s` syllable split -> `8.0s` audio hint; pause timer as soon as speech starts).
- **Zero punishment:** Never show a red "X", buzzer sound, countdown pressure timer, screen shake, "lose condition", or "Game Over" screen. Wrong taps or missed reads get a warm wobble, gentle audio guidance, and encouragement.
- **Visual-first Touch Fallback:** After at most **3 STT attempts** on a word — or immediately when mic permission is denied, STT fails, or the device is offline — offer a complete touch-based fallback so the child can always finish the round.
- **Audio & Language:** Play only pre-generated `/audio/*.mp3` (VoiceLab Malika) or `/api/tts`. Never call `window.speechSynthesis`. All visible UI strings must be in Uzbek with normalized apostrophe `ʻ` (`U+02BB`).
- **Child-safe surface:** No ads, no paywalls, and no un-PIN-gated parent settings or delete actions on child screens.

## 5. Mandatory Validation Loop

After **every** meaningful code edit, run:

```bash
npm run typecheck && npm test
```

Do not move to the next sub-feature while typecheck or tests fail. Once the feature is complete, run the full `zukko-qa-verify` skill (including `npm run build`, `npm run check:release`, and `/browser` mobile+desktop inspection).

## 6. Verification Checklist

- [ ] Pure game logic lives in `src/logic/` with unit tests covering edge cases and fallbacks.
- [ ] Zero inline `<svg>` illustrations; all game art loaded from `public/images/games/*.webp`.
- [ ] `100dvh` zero-scroll and `overflow-x: 0` verified at `360×740` and `1366×768`.
- [ ] All child buttons `>= 56×56px`; safe-area margins respected.
- [ ] Ambient motion freezes during speech/STT and under `prefers-reduced-motion`.
- [ ] Complete touch fallback works without microphone or network.
- [ ] Zero red "X", countdown pressure, screen shake, or game-over states.
- [ ] Zero `window.speechSynthesis` usage; Uzbek-only UI copy.
- [ ] `npm run typecheck && npm test` passed cleanly after the final edit.
