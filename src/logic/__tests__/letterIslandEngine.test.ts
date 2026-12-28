import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ALIFBE_LETTERS_29 } from '../../data/curriculum';
import {
  BEGINNER_TRACE_SPECS,
  LETTER_ISLAND_ASSETS,
  TRACE_COMPONENT_COVERAGE_THRESHOLD,
  TRACE_GRID_SIZE,
  TRACE_SINGLE_COVERAGE_THRESHOLD,
  TWIN_HINT_WRONG_THRESHOLD,
  TWIN_SOUND_PAIRS,
  TWIN_TAP_COOLDOWN_MS,
  applyTraceBrushStroke,
  buildBridgePairTasks,
  buildSnappedGuideStrokes,
  buildTraceRoundLetters,
  buildTwinSoundRounds,
  createInitialTwinGameState,
  createTraceCoverageState,
  evaluateTwinAnswerTap,
  findNextUncoveredHintPoint,
  isPointInTraceMask,
  resolveTraceGuideStrokes,
} from '../letterIslandEngine';

const ROOT = path.resolve(__dirname, '../../..');
const PUBLIC_DIR = path.join(ROOT, 'public');

function publicAssetExists(publicUrl: string): boolean {
  const rel = publicUrl.replace(/^\//, '');
  return fs.existsSync(path.join(PUBLIC_DIR, rel));
}

/** Build a synthetic 3-component `Ö` mask: main `O` ring + left umlaut dot + right umlaut dot. */
function buildSyntheticOmlautMask(gridSize: number): boolean[] {
  const mask = new Array<boolean>(gridSize * gridSize).fill(false);
  const cx = gridSize / 2;
  const cy = gridSize * 0.62;
  const outerR = gridSize * 0.34;
  const innerR = gridSize * 0.21;

  for (let r = 0; r < gridSize; r++) {
    for (let c = 0; c < gridSize; c++) {
      const dist = Math.hypot(c + 0.5 - cx, r + 0.5 - cy);
      if (dist <= outerR && dist >= innerR) {
        mask[r * gridSize + c] = true;
      }
    }
  }

  // Left dot (2x2 cells near top-left)
  for (let r = 3; r <= 4; r++) {
    for (let c = 9; c <= 10; c++) {
      mask[r * gridSize + c] = true;
    }
  }
  // Right dot (2x2 cells near top-right)
  for (let r = 3; r <= 4; r++) {
    for (let c = 17; c <= 18; c++) {
      mask[r * gridSize + c] = true;
    }
  }

  return mask;
}

describe('letterIslandEngine — Audio & Visual Assets Verification', () => {
  it('verifies all 30 ALIFBE_LETTERS_29 sound_*.mp3 files and island WebP assets exist on disk', () => {
    expect(ALIFBE_LETTERS_29).toHaveLength(30);
    for (const entry of ALIFBE_LETTERS_29) {
      expect(
        publicAssetExists(entry.audioSound),
        `Missing sound file for ${entry.letter}: ${entry.audioSound}`,
      ).toBe(true);
    }

    for (const imgPath of Object.values(LETTER_ISLAND_ASSETS)) {
      expect(publicAssetExists(imgPath), `Missing island asset: ${imgPath}`).toBe(true);
    }
  });

  it('verifies all 14 beginner trace letters have valid sound, word audio, and word WebP (never letter_l/letter_r)', () => {
    const allTasks = buildTraceRoundLetters('seed-all-14', 'new_2027', BEGINNER_TRACE_SPECS.length);
    expect(allTasks).toHaveLength(BEGINNER_TRACE_SPECS.length);

    for (const task of allTasks) {
      expect(publicAssetExists(task.audioSound), `Missing sound: ${task.audioSound}`).toBe(true);
      expect(publicAssetExists(task.wordAudioUrl), `Missing word audio: ${task.wordAudioUrl}`).toBe(
        true,
      );
      expect(publicAssetExists(task.wordImageUrl), `Missing word image: ${task.wordImageUrl}`).toBe(
        true,
      );
      expect(task.wordAudioUrl).not.toContain('letter_l.mp3');
      expect(task.wordAudioUrl).not.toContain('letter_r.mp3');
    }
  });

  it('verifies all 4 New Alphabet Bridge pairs (Oʻ↔Ö, Gʻ↔Ğ, Sh↔Ş, Ch↔Ç) have valid audio and WebP visuals', () => {
    const tasks = buildBridgePairTasks();
    expect(tasks).toHaveLength(4);
    expect(tasks.map((t) => `${t.legacyGlyph}↔${t.newGlyph}`)).toEqual([
      'Oʻ↔Ö',
      'Gʻ↔Ğ',
      'Sh↔Ş',
      'Ch↔Ç',
    ]);

    for (const task of tasks) {
      expect(publicAssetExists(task.audioSound), `Missing sound: ${task.audioSound}`).toBe(true);
      expect(publicAssetExists(task.wordAudioUrl), `Missing word audio: ${task.wordAudioUrl}`).toBe(
        true,
      );
      expect(publicAssetExists(task.wordImageUrl), `Missing word image: ${task.wordImageUrl}`).toBe(
        true,
      );
      expect(task.guideStrokes.length).toBeGreaterThan(0);
    }
  });
});

describe('letterIslandEngine — Mode 1: Connected Components, Strict Coverage & Guide Snapping', () => {
  it('requires BOTH >= 82% overall coverage AND >= 60% of every connected component (Ö dots test)', () => {
    const mask = buildSyntheticOmlautMask(TRACE_GRID_SIZE);
    let state = createTraceCoverageState(
      mask,
      TRACE_GRID_SIZE,
      TRACE_SINGLE_COVERAGE_THRESHOLD,
      TRACE_COMPONENT_COVERAGE_THRESHOLD,
    );

    // Must detect 3 distinct connected components: main O ring + 2 top umlaut dots
    expect(state.components).toHaveLength(3);
    expect(state.isComplete).toBe(false);

    // Scribble in empty corner — must NOT inflate coverage
    state = applyTraceBrushStroke(state, { x: 0.04, y: 0.04 }, { x: 0.08, y: 0.08 }, 0.05);
    expect(state.coverage).toBe(0);

    // Trace 100% of the main O ring ONLY (leaving both top dots completely untouched)
    const ringSteps = 24;
    const cx = 0.5;
    const cy = 0.62;
    const r = 0.275;
    for (let i = 0; i < ringSteps; i++) {
      const a0 = (i / ringSteps) * Math.PI * 2;
      const a1 = ((i + 1) / ringSteps) * Math.PI * 2;
      state = applyTraceBrushStroke(
        state,
        { x: cx + Math.cos(a0) * r, y: cy + Math.sin(a0) * r },
        { x: cx + Math.cos(a1) * r, y: cy + Math.sin(a1) * r },
        0.09,
      );
    }

    // Overall coverage is > 85%, yet BOTH dots are missing -> MUST NOT complete!
    expect(state.coverage).toBeGreaterThanOrEqual(0.82);
    expect(state.allComponentsCovered).toBe(false);
    expect(state.isComplete).toBe(false);

    // Hint must point directly into one of the uncovered top dots (y < 0.25)
    const hint1 = findNextUncoveredHintPoint(state);
    expect(hint1).not.toBeNull();
    expect(hint1!.y).toBeLessThan(0.25);
    expect(isPointInTraceMask(hint1!, state.targetSet, TRACE_GRID_SIZE)).toBe(true);

    // Trace ONLY the left dot -> still missing right dot -> MUST NOT complete!
    state = applyTraceBrushStroke(state, { x: 9.8 / 28, y: 3.8 / 28 }, { x: 10.2 / 28, y: 4.2 / 28 }, 0.06);
    expect(state.allComponentsCovered).toBe(false);
    expect(state.isComplete).toBe(false);

    // Hint now points directly into the right dot (x > 0.55, y < 0.25)
    const hint2 = findNextUncoveredHintPoint(state);
    expect(hint2).not.toBeNull();
    expect(hint2!.x).toBeGreaterThan(0.55);
    expect(hint2!.y).toBeLessThan(0.25);

    // Trace the right dot -> ALL 3 components covered + overall >= 82% -> COMPLETE!
    state = applyTraceBrushStroke(state, { x: 17.8 / 28, y: 3.8 / 28 }, { x: 18.2 / 28, y: 4.2 / 28 }, 0.06);
    expect(state.allComponentsCovered).toBe(true);
    expect(state.isComplete).toBe(true);
    expect(findNextUncoveredHintPoint(state)).toBeNull();
  });

  it('guarantees 100% of snapped guide points stay strictly inside the glyph mask for all 18 traceable letters (including Ö, Ğ, Ş, Ç)', () => {
    const traceableGlyphs = [
      ...BEGINNER_TRACE_SPECS.map((s) => s.letterKey),
      'Ö',
      'Ğ',
      'Ş',
      'Ç',
    ];
    const inkBox = { left: 0.12, top: 0.12, right: 0.88, bottom: 0.88 };
    const sampleMask = buildSyntheticOmlautMask(TRACE_GRID_SIZE);
    const cov = createTraceCoverageState(sampleMask, TRACE_GRID_SIZE);

    for (const glyph of traceableGlyphs) {
      const localStrokes = resolveTraceGuideStrokes(glyph);
      expect(localStrokes.length, `Missing guide strokes for ${glyph}`).toBeGreaterThan(0);

      const snapped = buildSnappedGuideStrokes(
        localStrokes,
        inkBox,
        cov.targetIndices,
        TRACE_GRID_SIZE,
      );
      expect(snapped.length).toBe(localStrokes.length);

      for (const stroke of snapped) {
        expect(stroke.length).toBeGreaterThan(0);
        for (const pt of stroke) {
          expect(
            isPointInTraceMask(pt, cov.targetSet, TRACE_GRID_SIZE),
            `Guide point (${pt.x.toFixed(3)}, ${pt.y.toFixed(3)}) for "${glyph}" fell outside mask`,
          ).toBe(true);
        }
      }
    }
  });

  it('builds deterministic 5-letter beginner trace rounds', () => {
    const a = buildTraceRoundLetters('2026-12-28-s1', 'new_2027');
    const b = buildTraceRoundLetters('2026-12-28-s1', 'new_2027');
    expect(a).toHaveLength(5);
    expect(a.map((t) => t.letterKey)).toEqual(b.map((t) => t.letterKey));
    for (const item of a) {
      expect(publicAssetExists(item.audioSound)).toBe(true);
      expect(publicAssetExists(item.wordAudioUrl)).toBe(true);
      expect(publicAssetExists(item.wordImageUrl)).toBe(true);
      expect(item.guideStrokes.length).toBeGreaterThan(0);
    }
  });
});

describe('letterIslandEngine — Mode 2: Twin Sounds & 250ms Anti-Spam', () => {
  it('generates 6 questions covering all 6 twin pairs with guaranteed twin distractor and 4 unique choices', () => {
    const rounds = buildTwinSoundRounds('seed-twins-1', 'new_2027');
    expect(rounds).toHaveLength(TWIN_SOUND_PAIRS.length);

    for (const q of rounds) {
      expect(q.choices).toHaveLength(4);
      const keys = q.choices.map((c) => c.letterKey);
      expect(new Set(keys).size).toBe(4);
      expect(keys).toContain(q.target.letterKey);
      expect(keys).toContain(q.twinLetterKey);
      expect(q.choices.filter((c) => c.isTarget)).toHaveLength(1);
      for (const c of q.choices) {
        expect(publicAssetExists(c.audioSound), `Missing twin audio: ${c.audioSound}`).toBe(true);
      }
    }
  });

  it('enforces 250ms anti-spam cooldown, non-punitive 2-wrong gentle hint, and completion', () => {
    const rounds = buildTwinSoundRounds('seed-twins-2', 'legacy_1995');
    let state = createInitialTwinGameState();
    const firstQ = rounds[0]!;
    const wrongChoice = firstQ.choices.find((c) => !c.isTarget)!;

    // 1st wrong tap at t=1000ms
    const r1 = evaluateTwinAnswerTap(state, rounds, wrongChoice.letterKey, 1000);
    expect(r1.action).toBe('wrong');
    expect(r1.chosenChoice?.audioSound).toBe(wrongChoice.audioSound);
    expect(r1.state.hintActive).toBe(false);
    state = r1.state;

    // Rapid blind tap 120ms later (< 250ms) — must be throttled!
    const rSpam = evaluateTwinAnswerTap(state, rounds, firstQ.target.letterKey, 1120);
    expect(rSpam.action).toBe('throttled');
    expect(rSpam.state).toBe(state);

    // 2nd wrong tap after cooldown (t = 1000 + 250) — activates gentle golden hint
    const r2 = evaluateTwinAnswerTap(
      state,
      rounds,
      wrongChoice.letterKey,
      1000 + TWIN_TAP_COOLDOWN_MS,
    );
    expect(r2.action).toBe('wrong');
    expect(r2.state.wrongCountOnCurrent).toBe(TWIN_HINT_WRONG_THRESHOLD);
    expect(r2.state.hintActive).toBe(true);
    state = r2.state;

    // Correct tap after cooldown advances to next question and resets hint
    let now = 2000;
    for (let i = 0; i < rounds.length; i++) {
      const q = rounds[i]!;
      const res = evaluateTwinAnswerTap(state, rounds, q.target.letterKey, now);
      expect(res.action).toBe(i === rounds.length - 1 ? 'completed' : 'correct');
      state = res.state;
      now += TWIN_TAP_COOLDOWN_MS + 50;
    }

    expect(state.isComplete).toBe(true);
    expect(state.starsEarned).toBe(rounds.length);
  });
});

describe('LetterIslandGame & TraceCanvas — Static Safety Guards', () => {
  it('uses zero inline <svg>, zero window.speechSynthesis, zero /api/stt, and zero /api/tts', () => {
    const traceSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/games/TraceCanvas.tsx'),
      'utf8',
    );
    const gameSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/games/LetterIslandGame.tsx'),
      'utf8',
    );

    for (const [label, src] of [
      ['TraceCanvas.tsx', traceSrc],
      ['LetterIslandGame.tsx', gameSrc],
    ] as const) {
      expect(src, `${label} must not contain inline <svg>`).not.toMatch(/<svg\b/i);
      expect(src, `${label} must not use speechSynthesis`).not.toMatch(/speechSynthesis/i);
      expect(src, `${label} must not call /api/stt`).not.toContain('/api/stt');
      expect(src, `${label} must not call /api/tts`).not.toContain('/api/tts');
      expect(src, `${label} must not use speakUzbekText`).not.toContain('speakUzbekText');
    }
  });
});
