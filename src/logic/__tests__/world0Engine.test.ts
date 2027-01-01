import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  WORLD0_LESSONS,
  WORLD0_MEMORY_PAIRS_01,
  collectWorld0AssetPaths,
  validateWorld0CurriculumInvariants,
} from '../../data/world0Curriculum';
import { PARENT_GATE_AUDIO_URLS } from '../../utils/audioRecorder';
import { shouldStartInWorld0FromStage } from '../onboarding';
import {
  WORLD0_MEMORY_HINT_MISMATCH_THRESHOLD,
  WORLD0_TAP_COOLDOWN_MS,
  clearWorld0ActiveStep,
  createInitialWorld0Progress,
  createWorld0MasteryGateState,
  createWorld0MemoryState,
  createWorld0StepAdvanceGuard,
  evaluateWorld0MasteryTap,
  isWorld0LessonUnlocked,
  loadWorld0ActiveStep,
  mergeWorld0Progress,
  normalizeWorld0Progress,
  recordWorld0LessonCompleted,
  resolveNextWorld0LessonId,
  resolveWorld0MemoryMismatch,
  saveWorld0ActiveStep,
  shouldCountWorld0LessonTowardFreeRoundCap,
  tapWorld0MemoryCard,
} from '../world0Engine';
import {
  createInitialState,
  exportProgressJson,
  importProgressJson,
  mergeAlifboStates,
} from '../../storage/progressStorage';

const ROOT = path.resolve(__dirname, '../../..');
const PUBLIC_DIR = path.join(ROOT, 'public');

describe('0-olam: «Harflar o‘rmoni» (0.1: O, A, N, M, I) Curriculum & Engine', () => {
  it('enforces strict decodability, zero Ö/Ğ/Ş/Ç glyphs, and zero OI across all 6 micro-lessons', () => {
    expect(WORLD0_LESSONS).toHaveLength(6);
    const check = validateWorld0CurriculumInvariants();
    expect(check.violations).toEqual([]);
    expect(check.valid).toBe(true);

    // Ensure Lesson 5 includes NINA & NIMA and excludes OI, and bobo & syl_no are never used
    const serializedAll = JSON.stringify(WORLD0_LESSONS);
    expect(serializedAll).not.toContain('bobo');
    expect(serializedAll).not.toContain('syl_no.mp3');
    expect(serializedAll).toContain('/audio/w0_phoneme_o.mp3');
    expect(serializedAll).toContain('/audio/sound_no.mp3');

    const lesson5 = WORLD0_LESSONS[4]!;
    const serializedL5 = JSON.stringify(lesson5);
    expect(serializedL5).toContain('NINA');
    expect(serializedL5).toContain('NIMA');
    expect(serializedL5).not.toContain('"OI"');
  });

  it('verifies every referenced static .mp3 and .webp asset exists on disk in public/', () => {
    const { audioUrls, imageUrls } = collectWorld0AssetPaths();
    expect(audioUrls.length).toBeGreaterThan(15);
    expect(imageUrls.length).toBeGreaterThan(10);

    for (const url of audioUrls) {
      expect(url.startsWith('/audio/')).toBe(true);
      const diskPath = path.join(PUBLIC_DIR, url.replace(/^\//, ''));
      expect(fs.existsSync(diskPath), `Missing World 0 audio: ${url}`).toBe(true);
    }

    for (const url of imageUrls) {
      expect(url.startsWith('/images/')).toBe(true);
      expect(url.endsWith('.webp')).toBe(true);
      const diskPath = path.join(PUBLIC_DIR, url.replace(/^\//, ''));
      expect(fs.existsSync(diskPath), `Missing World 0 image: ${url}`).toBe(true);
    }
  });

  it('unlocks lessons 1..6 sequentially and counts only Lessons 3 and 6 toward the free daily round cap', () => {
    let prog = createInitialWorld0Progress();
    expect(resolveNextWorld0LessonId(prog)).toBe(1);
    expect(isWorld0LessonUnlocked(prog, 1)).toBe(true);
    expect(isWorld0LessonUnlocked(prog, 2)).toBe(false);

    prog = recordWorld0LessonCompleted(prog, { lessonId: 1 });
    expect(prog.completedLessonIds).toEqual([1]);
    expect(prog.unlockedLessonId).toBe(2);
    expect(resolveNextWorld0LessonId(prog)).toBe(2);
    expect(isWorld0LessonUnlocked(prog, 2)).toBe(true);
    expect(isWorld0LessonUnlocked(prog, 3)).toBe(false);

    prog = recordWorld0LessonCompleted(prog, {
      lessonId: 6,
      masteryFirstTryScore: 5,
      nowIso: '2027-01-01T10:00:00.000Z',
    });
    expect(prog.bestMasteryFirstTryScore).toBe(5);
    expect(prog.graduatedAt).toBe('2027-01-01T10:00:00.000Z');

    expect(shouldCountWorld0LessonTowardFreeRoundCap(1)).toBe(false);
    expect(shouldCountWorld0LessonTowardFreeRoundCap(2)).toBe(false);
    expect(shouldCountWorld0LessonTowardFreeRoundCap(3)).toBe(true);
    expect(shouldCountWorld0LessonTowardFreeRoundCap(4)).toBe(false);
    expect(shouldCountWorld0LessonTowardFreeRoundCap(5)).toBe(false);
    expect(shouldCountWorld0LessonTowardFreeRoundCap(6)).toBe(true);
  });

  it('runs Lesson 6 mini-memory (3 pairs = 6 cards) with gentle hint after 4 consecutive mismatches', () => {
    let mem = createWorld0MemoryState(WORLD0_MEMORY_PAIRS_01, 'seed-mem-1');
    expect(mem.cards).toHaveLength(6);

    // Force 4 consecutive mismatches using different pairIds
    const onaWord = mem.cards.find((c) => c.pairId === 'ona' && c.kind === 'word')!;
    const nonPic = mem.cards.find((c) => c.pairId === 'non' && c.kind === 'picture')!;
    for (let i = 0; i < WORLD0_MEMORY_HINT_MISMATCH_THRESHOLD; i++) {
      mem = tapWorld0MemoryCard(mem, onaWord.id).state;
      const mis = tapWorld0MemoryCard(mem, nonPic.id);
      expect(mis.action).toBe('mismatched');
      mem = resolveWorld0MemoryMismatch(mis.state);
    }
    expect(mem.hintPairId).not.toBeNull();

    // Match all 3 pairs cleanly
    for (const pair of WORLD0_MEMORY_PAIRS_01) {
      const w = mem.cards.find((c) => c.pairId === pair.id && c.kind === 'word')!;
      const p = mem.cards.find((c) => c.pairId === pair.id && c.kind === 'picture')!;
      mem = tapWorld0MemoryCard(mem, w.id).state;
      const res = tapWorld0MemoryCard(mem, p.id);
      expect(res.action === 'matched' || res.action === 'completed').toBe(true);
      mem = res.state;
    }
    expect(mem.isComplete).toBe(true);
  });

  it('blocks guessing on Lesson 6 mastery gate (requires >= 4/5 first-try correct + 250ms tap throttle)', () => {
    const lesson6 = WORLD0_LESSONS[5]!;
    const gateStep = lesson6.steps[1]!;
    expect(gateStep.kind).toBe('mastery_gate');
    if (gateStep.kind !== 'mastery_gate') return;

    // 1. Guessing wrong on 2 questions -> only 3/5 first-try -> needs_retry!
    let gs = createWorld0MasteryGateState(gateStep.questions.length, gateStep.minFirstTryCorrect);
    let now = 1000;

    // Spam-tap cooldown test
    const q0 = gateStep.questions[0]!;
    const wrong0 = q0.options.find((o) => !o.isTarget)!;
    const right0 = q0.options.find((o) => o.isTarget)!;
    const firstWrong = evaluateWorld0MasteryTap(gs, q0.options, wrong0.id, now);
    expect(firstWrong.action).toBe('wrong');
    const throttled = evaluateWorld0MasteryTap(
      firstWrong.state,
      q0.options,
      right0.id,
      now + WORLD0_TAP_COOLDOWN_MS - 10,
    );
    expect(throttled.action).toBe('throttled');

    gs = firstWrong.state;
    now += WORLD0_TAP_COOLDOWN_MS + 50;
    const secondTryRight0 = evaluateWorld0MasteryTap(gs, q0.options, right0.id, now);
    expect(secondTryRight0.action).toBe('correct');
    expect(secondTryRight0.wasFirstTry).toBe(false);
    gs = secondTryRight0.state;

    // Question 1: wrong then right (second miss -> max possible first-try is 3/5)
    const q1 = gateStep.questions[1]!;
    now += 400;
    gs = evaluateWorld0MasteryTap(gs, q1.options, q1.options.find((o) => !o.isTarget)!.id, now).state;
    now += 400;
    gs = evaluateWorld0MasteryTap(gs, q1.options, q1.options.find((o) => o.isTarget)!.id, now).state;

    // Questions 2, 3, 4: right on first try -> total 3/5 < 4 -> needs_retry
    for (let i = 2; i < gateStep.questions.length; i++) {
      const qi = gateStep.questions[i]!;
      now += 400;
      const res = evaluateWorld0MasteryTap(gs, qi.options, qi.options.find((o) => o.isTarget)!.id, now);
      gs = res.state;
      if (i === gateStep.questions.length - 1) {
        expect(res.action).toBe('needs_retry');
      }
    }
    expect(gs.status).toBe('needs_retry');
    expect(gs.firstTryCorrectCount).toBe(3);

    // 2. Passing run: 4/5 first-try correct -> passed!
    let passState = createWorld0MasteryGateState(
      gateStep.questions.length,
      gateStep.minFirstTryCorrect,
    );
    now = 5000;
    for (let i = 0; i < gateStep.questions.length; i++) {
      const qi = gateStep.questions[i]!;
      if (i === 0) {
        // 1 mistake allowed
        now += 400;
        passState = evaluateWorld0MasteryTap(
          passState,
          qi.options,
          qi.options.find((o) => !o.isTarget)!.id,
          now,
        ).state;
      }
      now += 400;
      const res = evaluateWorld0MasteryTap(
        passState,
        qi.options,
        qi.options.find((o) => o.isTarget)!.id,
        now,
      );
      passState = res.state;
      if (i === gateStep.questions.length - 1) {
        expect(res.action).toBe('passed');
      }
    }
    expect(passState.status).toBe('passed');
    expect(passState.firstTryCorrectCount).toBe(4);
  });

  it('persists World 0 progress backward-compatibly through JSON export/import and Guest->Account CRDT merge', () => {
    const base = createInitialState();
    const withW0 = {
      ...base,
      world0Active: true,
      world0Progress: recordWorld0LessonCompleted(
        recordWorld0LessonCompleted(base.world0Progress, { lessonId: 1 }),
        { lessonId: 2 },
      ),
    };

    const json = exportProgressJson(withW0, '2027-01-01T12:00:00.000Z');
    const imported = importProgressJson(json, '2027-01-01');
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      expect(imported.state.world0Active).toBe(true);
      expect(imported.state.world0Progress?.completedLessonIds).toEqual([1, 2]);
      expect(imported.state.world0Progress?.unlockedLessonId).toBe(3);
    }

    // CRDT merge between remote (lesson 1) and guest (lessons 2, 3) keeps union [1, 2, 3]
    const mergedW0 = mergeWorld0Progress(
      normalizeWorld0Progress({ completedLessonIds: [1], unlockedLessonId: 2 }),
      normalizeWorld0Progress({ completedLessonIds: [2, 3], unlockedLessonId: 4 }),
    );
    expect(mergedW0.completedLessonIds).toEqual([1, 2, 3]);
    expect(mergedW0.unlockedLessonId).toBe(4);

    const mergedState = mergeAlifboStates({
      remoteState: {
        ...createInitialState(),
        world0Progress: recordWorld0LessonCompleted(undefined, { lessonId: 1 }),
      },
      guestState: {
        ...createInitialState(),
        world0Progress: recordWorld0LessonCompleted(undefined, { lessonId: 2 }),
      },
      session: {
        id: 'acc_w0_test',
        isGuest: false,
        publicId: '48291034',
        contact: '@parent',
        createdAt: '2027-01-01T00:00:00.000Z',
        signedInAt: '2027-01-01T00:00:00.000Z',
      },
    });
    expect(mergedState.didMergeGuest).toBe(true);
    expect(mergedState.state.world0Progress?.completedLessonIds).toEqual([1, 2]);
    expect(mergedState.state.world0Progress?.unlockedLessonId).toBe(3);
  });

  it('routes onboarding no_letters_yet directly to World 0 and enforces child-safe World0Player contracts', () => {
    expect(shouldStartInWorld0FromStage('no_letters_yet')).toBe(true);
    expect(shouldStartInWorld0FromStage('knows_letters_not_words')).toBe(false);
    expect(shouldStartInWorld0FromStage('reads_syllables_wants_speed')).toBe(false);

    const playerSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/games/World0Player.tsx'),
      'utf8',
    );
    expect(playerSrc).not.toMatch(/<svg\b/i);
    expect(playerSrc).not.toMatch(/speechSynthesis/i);
    expect(playerSrc).not.toContain('/api/stt');
    expect(playerSrc).toContain('stopActiveAudio');
    expect(playerSrc).toContain('audioOpIdRef');
    expect(playerSrc).toContain('advanceGuardRef');
  });

  it('prevents advance deadlock when picture/replay is tapped 50ms after a correct answer and persists mid-lesson step in sessionStorage', () => {
    vi.useFakeTimers();
    try {
      const guard = createWorld0StepAdvanceGuard(2200);
      let stepIndex = 2;

      // 1. Correct option tapped -> schedule uninterruptible step advance
      expect(guard.isAdvancing()).toBe(false);
      const scheduled = guard.schedule(() => {
        stepIndex += 1;
      }, 650);
      expect(scheduled).toBe(true);
      expect(guard.isAdvancing()).toBe(true);

      // 2. 50ms later, child taps picture / replay button -> ignored by guard, cannot cancel advance!
      vi.advanceTimersByTime(50);
      expect(guard.isAdvancing()).toBe(true);
      expect(guard.schedule(() => { stepIndex = 999; }, 100)).toBe(false);

      // 3. Remaining 600ms passes -> step advances cleanly with 0% deadlock
      vi.advanceTimersByTime(600);
      expect(stepIndex).toBe(3);
      expect(guard.isAdvancing()).toBe(false);
    } finally {
      vi.useRealTimers();
    }

    // Mid-lesson sessionStorage resume
    const store = new Map<string, string>();
    const mockSs = {
      get length() { return store.size; },
      clear: () => store.clear(),
      getItem: (k: string) => store.get(k) ?? null,
      key: (i: number) => Array.from(store.keys())[i] ?? null,
      removeItem: (k: string) => { store.delete(k); },
      setItem: (k: string, v: string) => { store.set(k, v); },
    } as Storage;

    saveWorld0ActiveStep(3, 4, mockSs);
    expect(loadWorld0ActiveStep(mockSs)).toEqual({ lessonId: 3, stepIndex: 4 });
    clearWorld0ActiveStep(mockSs);
    expect(loadWorld0ActiveStep(mockSs)).toBeNull();
  });

  it('ships genuine MP3 audio for ParentGateModal (daily_limit & locked_world) and wires stopActiveAudio without speechSynthesis', () => {
    for (const url of Object.values(PARENT_GATE_AUDIO_URLS)) {
      const diskPath = path.join(PUBLIC_DIR, url.replace(/^\//, ''));
      expect(fs.existsSync(diskPath), `Missing ParentGate audio: ${url}`).toBe(true);
      const buf = fs.readFileSync(diskPath);
      expect(buf.length).toBeGreaterThan(20_000);
      // Must be genuine MP3, never RIFF WAV disguised as .mp3
      expect(buf.subarray(0, 4).toString('ascii')).not.toBe('RIFF');
    }

    const modalSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/ParentGateModal.tsx'),
      'utf8',
    );
    expect(modalSrc).toContain('PARENT_GATE_AUDIO_URLS');
    expect(modalSrc).toContain('stopActiveAudio');
    expect(modalSrc).not.toMatch(/speechSynthesis/i);
  });
});
