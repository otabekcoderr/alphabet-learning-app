---
name: zukko-qa-verify
description: >-
  Runs the mandatory ZukkoKids pre-PR quality gate: secret and raw-asset leak
  checks, untouched pedagogy-core diff, api/ serverless function cap (<= 12),
  .agents customization lint, npm typecheck/test/build/check:release, and a
  /browser mobile+desktop verification checklist. Use when finishing a branch
  or preparing a PR handoff report. Don't use when initially designing a
  feature or while still actively writing implementation code.
---

# ZukkoKids Pre-PR Quality Gate

Execute every step in order before claiming a task or branch is ready for review.

## 1. Run Automated Repo Guards

Run the bundled black-box QA script (use `--help` if you need custom flags):

```bash
node .agents/skills/zukko-qa-verify/scripts/qa_gate.mjs --base main
```

This checks:
- **Secret & raw-asset hygiene:** No `.env*` (except `.env.example`), `api.txt`, or `assets-src/` files are tracked, staged, or untracked in `git status -s`.
- **Pedagogy-core integrity:** `git diff main -- src/logic/pedagogy.ts src/logic/scaffoldingTimer.ts src/logic/wordPoolEngine.ts src/logic/sttValidator.ts src/logic/optionShuffle.ts src/data/curriculum.ts` (and working-tree diff) is empty unless the user explicitly authorized a core edit.
- **Vercel Hobby cap:** Non-`_lib` serverless files under `api/` are `<= 12` (baseline: `8/12`).
- **Customization lint:** Valid YAML frontmatter, size caps, and flat 1-level `.agents/skills/*/SKILL.md` layout.

If any guard fails, fix the issue before continuing.

## 2. Run the 4 Mandatory Verification Commands

Execute all four commands and paste their **real** output summary into the final report:

```bash
npm run typecheck
npm test
npm run build
npm run check:release
```

Do not skip or paraphrase failed output.

## 3. UI & Browser Checklist (When UI Changed)

If the branch touches `src/` or `public/`, verify the live app using `/browser` (start dev server, inspect both viewports):

- [ ] **Mobile `360×740`:** `document.documentElement.scrollWidth <= window.innerWidth` (0 horizontal overflow), playable screen fits `100dvh` with no excess vertical scroll.
- [ ] **Desktop `1366×768`:** Layout centered, HUD margins clear, assets crisp.
- [ ] **Layout geometry (`zukko-layout-polish`):** For any UI/layout change, run the `zukko-layout-polish` DOM geometry checklist (`mascot.top >= 0`, `lastCard.bottom <= stickyBar.top`, sibling button symmetry, `>= 56px` labeled child targets).
- [ ] **Console & Network:** `0` uncaught console errors and `0` broken image/audio 404s.
- [ ] **Child safety:** No ads, no paywalls, and no un-PIN-gated parent settings or account-delete controls visible on child screens.
- [ ] **Touch & audio fallback:** Game remains playable via touch when mic is unavailable; no `window.speechSynthesis` fallback.

## 4. Git Commit & Push Discipline

- Verify `git status -sb` contains only intended files.
- Commit locally with a clear summary of what changed and how it was verified.
- **Never run `git push`** until the user explicitly confirms.
