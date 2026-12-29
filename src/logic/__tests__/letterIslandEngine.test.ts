import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ALIFBE_LETTERS_29 } from '../../data/curriculum';
import {
  BEGINNER_TRACE_SPECS,
  LETTER_ISLAND_ASSETS,
  TRACE_CENTERLINE_HIT_RADIUS_NORM,
  TRACE_COMPLETION_DELAY_MS,
  TRACE_STROKE_COVERAGE_THRESHOLD,
  TWIN_HINT_WRONG_THRESHOLD,
  TWIN_SOUND_PAIRS,
  TWIN_TAP_COOLDOWN_MS,
  applyCenterlineBrushStroke,
  buildBridgePairTasks,
  buildTraceRoundLetters,
  buildTwinSoundRounds,
  createInitialTwinGameState,
  createTraceCenterlineState,
  evaluateTwinAnswerTap,
  findNextUncoveredCenterlineHint,
  mapCenterlineStrokesToInkBox,
  resolveTraceGuideStrokes,
} from '../letterIslandEngine';

const ROOT = path.resolve(__dirname, '../../..');
const PUBLIC_DIR = path.join(ROOT, 'public');

function publicAssetExists(publicUrl: string): boolean {
  const rel = publicUrl.replace(/^\//, '');
  return fs.existsSync(path.join(PUBLIC_DIR, rel));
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

describe('letterIslandEngine — Mode 1: Duolingo-ABC Centerline Checkpoints & Smooth Curves', () => {
  const INK_BOX = { left: 0.12, top: 0.12, right: 0.88, bottom: 0.88 };

  it('completes a single-pass natural trace of O without requiring coloring in the thick outline', () => {
    const mapped = mapCenterlineStrokesToInkBox(resolveTraceGuideStrokes('O'), INK_BOX);
    let state = createTraceCenterlineState(mapped, TRACE_STROKE_COVERAGE_THRESHOLD);

    expect(state.strokes).toHaveLength(1);
    expect(state.isComplete).toBe(false);

    // Scribble in far corner — must NOT advance checkpoints
    state = applyCenterlineBrushStroke(
      state,
      { x: 0.02, y: 0.02 },
      { x: 0.06, y: 0.06 },
      TRACE_CENTERLINE_HIT_RADIUS_NORM,
    );
    expect(state.hitCheckpoints).toBe(0);

    // Single smooth finger pass along the centerline of O completes it cleanly!
    const ring = mapped[0]!;
    for (let i = 1; i < ring.length; i++) {
      state = applyCenterlineBrushStroke(
        state,
        ring[i - 1]!,
        ring[i]!,
        TRACE_CENTERLINE_HIT_RADIUS_NORM,
      );
    }

    expect(TRACE_COMPLETION_DELAY_MS).toBe(1500);
    expect(state.allStrokesComplete).toBe(true);
    expect(state.isComplete).toBe(true);
    expect(findNextUncoveredCenterlineHint(state)).toBeNull();
  });

  it('requires BOTH the main O ring AND both top dots on Ö (1-tap per dot, never completes without dots)', () => {
    const mapped = mapCenterlineStrokesToInkBox(resolveTraceGuideStrokes('Ö'), INK_BOX);
    let state = createTraceCenterlineState(mapped, TRACE_STROKE_COVERAGE_THRESHOLD);

    // 3 strokes: O ring + left dot + right dot
    expect(state.strokes).toHaveLength(3);
    expect(state.strokes[0]!.isDot).toBe(false);
    expect(state.strokes[1]!.isDot).toBe(true);
    expect(state.strokes[2]!.isDot).toBe(true);

    // Trace 100% of the main O ring ONLY (leaving both top dots untouched)
    const ring = mapped[0]!;
    for (let i = 1; i < ring.length; i++) {
      state = applyCenterlineBrushStroke(
        state,
        ring[i - 1]!,
        ring[i]!,
        TRACE_CENTERLINE_HIT_RADIUS_NORM,
      );
    }

    expect(state.strokes[0]!.isComplete).toBe(true);
    expect(state.strokes[1]!.isComplete).toBe(false);
    expect(state.strokes[2]!.isComplete).toBe(false);
    expect(state.isComplete).toBe(false);

    // Next hint must point directly to the left umlaut dot!
    const hint1 = findNextUncoveredCenterlineHint(state);
    expect(hint1).not.toBeNull();
    expect(hint1!.y).toBeLessThan(0.28);
    expect(hint1!.x).toBeLessThan(0.5);

    // Single gentle tap on the left dot completes stroke 1, still missing right dot
    const leftDot = mapped[1]![0]!;
    state = applyCenterlineBrushStroke(
      state,
      leftDot,
      leftDot,
      TRACE_CENTERLINE_HIT_RADIUS_NORM,
    );
    expect(state.strokes[1]!.isComplete).toBe(true);
    expect(state.isComplete).toBe(false);

    // Next hint points directly to the right umlaut dot!
    const hint2 = findNextUncoveredCenterlineHint(state);
    expect(hint2).not.toBeNull();
    expect(hint2!.y).toBeLessThan(0.28);
    expect(hint2!.x).toBeGreaterThan(0.5);

    // Single gentle tap on the right dot completes Ö!
    const rightDot = mapped[2]![0]!;
    state = applyCenterlineBrushStroke(
      state,
      rightDot,
      rightDot,
      TRACE_CENTERLINE_HIT_RADIUS_NORM,
    );
    expect(TRACE_COMPLETION_DELAY_MS).toBe(1500);
    expect(state.allStrokesComplete).toBe(true);
    expect(state.isComplete).toBe(true);
    expect(findNextUncoveredCenterlineHint(state)).toBeNull();
  });

  it('produces uniform-spacing, smooth, in-bounds mathematical centerlines for all 18 traceable letters (including Ö, Ğ, Ş, Ç)', () => {
    const traceableGlyphs = [
      ...BEGINNER_TRACE_SPECS.map((s) => s.letterKey),
      'Ö',
      'Ğ',
      'Ş',
      'Ç',
    ];

    for (const glyph of traceableGlyphs) {
      const fine = mapCenterlineStrokesToInkBox(resolveTraceGuideStrokes(glyph), INK_BOX, 0.014);
      expect(fine.length, `Missing centerlines for ${glyph}`).toBeGreaterThan(0);

      for (const stroke of fine) {
        for (const pt of stroke) {
          expect(pt.x).toBeGreaterThanOrEqual(INK_BOX.left - 0.001);
          expect(pt.x).toBeLessThanOrEqual(INK_BOX.right + 0.001);
          expect(pt.y).toBeGreaterThanOrEqual(INK_BOX.top - 0.001);
          expect(pt.y).toBeLessThanOrEqual(INK_BOX.bottom + 0.001);
        }

        // Verify constant-speed uniform spacing (no sudden jumps along any curve)
        if (stroke.length >= 3) {
          const segLens: number[] = [];
          for (let i = 1; i < stroke.length; i++) {
            segLens.push(
              Math.hypot(stroke[i]!.x - stroke[i - 1]!.x, stroke[i]!.y - stroke[i - 1]!.y),
            );
          }
          const maxLen = Math.max(...segLens);
          const minLen = Math.min(...segLens);
          expect(maxLen, `Jump detected in ${glyph}`).toBeLessThan(0.03);
          expect(maxLen - minLen, `Uneven speed in ${glyph}`).toBeLessThan(0.012);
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
