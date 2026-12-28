import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ALIFBE_LETTERS_29 } from '../../data/curriculum';
import {
  LETTER_ISLAND_ASSETS,
  TRACE_GRID_SIZE,
  TWIN_HINT_WRONG_THRESHOLD,
  TWIN_SOUND_PAIRS,
  TWIN_TAP_COOLDOWN_MS,
  applyTraceBrushStroke,
  buildBridgePairTasks,
  buildTraceRoundLetters,
  buildTwinSoundRounds,
  createInitialTwinGameState,
  createTraceCoverageState,
  evaluateTwinAnswerTap,
  findNextUncoveredHintPoint,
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

describe('letterIslandEngine — Mode 1: TraceCoverageGrid', () => {
  function buildVerticalBarMask(gridSize: number): boolean[] {
    const mask = new Array<boolean>(gridSize * gridSize).fill(false);
    const midCol = Math.floor(gridSize / 2);
    for (let r = 6; r <= 20; r++) {
      mask[r * gridSize + midCol] = true;
    }
    return mask;
  }

  it('ignores scribbling in empty margins and completes smoothly when tracing over the glyph', () => {
    const mask = buildVerticalBarMask(TRACE_GRID_SIZE);
    let state = createTraceCoverageState(mask, TRACE_GRID_SIZE, 0.65);

    expect(state.targetIndices.length).toBe(15);
    expect(state.coverage).toBe(0);
    expect(state.isComplete).toBe(false);

    // Scribble far away in top-left corner — must NOT inflate coverage
    state = applyTraceBrushStroke(state, { x: 0.05, y: 0.05 }, { x: 0.12, y: 0.12 }, 0.08);
    expect(state.coverage).toBe(0);
    expect(state.isComplete).toBe(false);

    // Trace halfway down the vertical bar
    state = applyTraceBrushStroke(state, { x: 0.5, y: 0.22 }, { x: 0.5, y: 0.45 }, 0.08);
    expect(state.coverage).toBeGreaterThan(0.2);
    expect(state.isComplete).toBe(false);

    // Hint point should point to an uncovered cell further down
    const hint = findNextUncoveredHintPoint(state);
    expect(hint).not.toBeNull();
    expect(hint!.y).toBeGreaterThan(0.4);

    // Trace the remainder of the vertical bar
    state = applyTraceBrushStroke(state, { x: 0.5, y: 0.45 }, { x: 0.5, y: 0.78 }, 0.08);
    expect(state.coverage).toBeGreaterThanOrEqual(0.65);
    expect(state.isComplete).toBe(true);
    expect(findNextUncoveredHintPoint(state)).toBeNull();
  });

  it('builds deterministic 5-letter beginner trace rounds', () => {
    const a = buildTraceRoundLetters('2026-12-28-s1', 'new_2027');
    const b = buildTraceRoundLetters('2026-12-28-s1', 'new_2027');
    expect(a).toHaveLength(5);
    expect(a.map((t) => t.letterKey)).toEqual(b.map((t) => t.letterKey));
    for (const item of a) {
      expect(publicAssetExists(item.audioSound)).toBe(true);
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
