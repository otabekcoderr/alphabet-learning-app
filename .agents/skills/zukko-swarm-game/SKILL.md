---
name: zukko-swarm-game
description: >-
  Provides a conflict-free /swarm architecture and brief template for building
  a new ZukkoKids mini-game (such as ZukkoMistakeGame, LetterIslandGame, or
  MemoryMatchGame) across four parallel streams: engine, ui, integration, and
  verifier. Use when coordinating a multi-file mini-game build in a swarm.
  Don't use for 1-2 file bug fixes, copy tweaks, or single-component edits.
---

# ZukkoKids Swarm Mini-Game Playbook

Use this template to build a new ZukkoKids mini-game cleanly across four non-overlapping `/swarm` streams without file collisions.

> **Swarm rule:** Never start a swarm unprompted. If the user has not invoked `/swarm`, recommend `/swarm` first and wait for them to start it; if a swarm is already active, apply this template directly.

## 1. Phase 0 — Coordinator Contract Stub (Before Spawning)

Before adding `@engine` and `@ui`, the coordinator commits a tiny contract stub so both workers compile against the exact same types in parallel:

1. Create `src/logic/<game>Engine.ts` containing only exported TypeScript interfaces, state types, and pure function signatures (with minimal placeholder returns).
2. Confirm all required `.webp` assets already exist in `public/images/games/` (or run `zukko-asset-pipeline` first).
3. Verify the target spec (e.g. `docs/SPEC_2.5A.md`) is up to date.

## 2. File Ownership Matrix (Strict: One File = One Owner)

| Worker | Workspace | Owned Files | Forbidden Files | Starts |
| :--- | :--- | :--- | :--- | :--- |
| `@engine` | `share` | `src/logic/<game>Engine.ts`, `src/logic/__tests__/<game>Engine.test.ts` | `src/components/**`, `src/index.css`, pedagogy core | Immediately |
| `@ui` | `share` | `src/components/games/<Game>.tsx`, dedicated CSS block in `src/components/games/<Game>.css` (or scoped section) | `src/logic/**`, `LessonPlayer.tsx`, `ChildHome.tsx` | Immediately |
| `@integration` | `share` | `src/components/LessonPlayer.tsx`, `src/components/ChildHome.tsx`, audio slot wiring | `<game>Engine.ts`, `<Game>.tsx` internals, pedagogy core | After `@engine` + `@ui` land |
| `@verifier` | `inherit` | None (read-only verification) | All source edits | After `@integration` lands |

**Global forbidden list for all workers:** `src/logic/pedagogy.ts`, `scaffoldingTimer.ts`, `wordPoolEngine.ts`, `sttValidator.ts`, `optionShuffle.ts`, `src/data/curriculum.ts`, and adding new `api/` files (keep `8/12`).

## 3. Ready-to-Use Worker Briefs

### `@engine` (`workspace: "share"`)
- **Owns:** `src/logic/<game>Engine.ts` and `src/logic/__tests__/<game>Engine.test.ts`.
- **Requirements:** Pure TypeScript (no `any`, no DOM/React imports), deterministic state transitions, full coverage of `DYNAMIC_WORD_POOL` edge cases (1-syllable words, 5th-world sentences, `WORLD_ALLOWED_GRAPHEMES`), zero collisions with `KNOWN_WORD_LEXICON` where applicable, complete touch-fallback state support.
- **Done when:** `npm run typecheck && npm test` passes in the worker's share and exported contract matches Phase 0.

### `@ui` (`workspace: "share"`)
- **Owns:** `src/components/games/<Game>.tsx` and its scoped styles.
- **Requirements:** Follow `zukko-game-shell` skill strictly (`100dvh` zero-scroll, `360×740` `overflow-x: 0`, `>= 56×56px` targets, `.webp` art only, zero inline `<svg>` illustrations, `No Split-Attention`, `prefers-reduced-motion`, Uzbek-only copy, no `window.speechSynthesis`, no red "X" / game-over).
- **Done when:** Component compiles against Phase 0 engine contract and passes `npm run typecheck`.

### `@integration` (`workspace: "share"`)
- **Starts after:** Coordinator merges `@engine` and `@ui` shares into the working branch.
- **Owns:** Wiring `<Game>` into `LessonPlayer.tsx` / `ChildHome.tsx`, connecting `GameShellHud`, `SoftCapModal`, and static `/audio/*.mp3` slots.
- **Done when:** End-to-end game mode routes cleanly, `LessonPlayer.tsx` diff stays minimal, and `npm run typecheck && npm test && npm run build` passes.

### `@verifier` (`workspace: "inherit"`)
- **Starts after:** Coordinator merges `@integration`.
- **Owns:** Verification report only.
- **Requirements:** Execute `zukko-qa-verify` completely (`qa_gate.mjs`, 4 mandatory npm commands, and `/browser` check at `360×740` and `1366×768` with 0 console errors and 0 overflow).
- **Done when:** Reports pass/fail with concrete evidence and screenshots; coordinator never runs `git push` without user approval.
