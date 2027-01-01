import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DYNAMIC_WORD_POOL } from '../../data/curriculum';
import { evaluateReadingAttempt, type WordProgress } from '../pedagogy';
import {
  applyRaceFrustrationShield,
  buildRaceSprintWords,
  buildRaceWordDisplay,
  canRenderInTrainRace,
  computeAdaptiveZukkoPace,
  computeChildBoostStation,
  computeFinishArchRightPct,
  computeFinishCatchUpProgress,
  computeRaceTrackLeftPct,
  computeZukkoWaitCap,
  guardRaceWordCompletion,
  isMicTapDebounced,
  LETTER_TRAIN_FAILURE_THRESHOLD,
  LETTER_TRAIN_MAX_STT_ATTEMPTS,
  LETTER_TRAIN_STT_DEBOUNCE_MS,
  RACE_ASSET_VERSION,
  RACE_FINISH_CATCHUP_DURATION_MS,
  RACE_FINISH_GATE_CATCHUP_PCT_PER_SEC,
  RACE_FINISH_GATE_OFFSCREEN_RIGHT_PCT,
  RACE_FINISH_GATE_TARGET_RIGHT_PCT,
  RACE_MAX_BOT_LEAD_STATIONS,
  RACE_SCENE_ALIGNMENT,
  RACE_SPRINT_WORD_COUNT,
  resolveRaceWorldId,
  shouldActivateTrainTouchFallback,
  shouldShowFinishMarker,
  stepChildCruiseStation,
  stepFinishGateRightPct,
  stepZukkoRaceBot,
  withRaceAssetVersion,
} from '../trainRaceEngine';
import { GAME_SHELL_VOICE_SLOTS, resolveGameShellVoiceSlot } from '../../utils/audioRecorder';
import { formatReadingText } from '../../utils/uzbekScript';

const ROOT = path.resolve(__dirname, '../../..');
const REFORMED_GLYPHS = /[ÖöĞğŞşÇç]/;

describe('TrainRaceGame — all 138 DYNAMIC_WORD_POOL items & scriptMode', () => {
  it('allows exactly 112 words and excludes all 26 World 5 sentences', () => {
    expect(DYNAMIC_WORD_POOL).toHaveLength(138);
    const allowed = DYNAMIC_WORD_POOL.filter(canRenderInTrainRace);
    const excluded = DYNAMIC_WORD_POOL.filter((item) => !canRenderInTrainRace(item));

    expect(allowed).toHaveLength(112);
    expect(excluded).toHaveLength(26);
    expect(excluded.every((item) => item.worldId === 5 && item.kind === 'sentence')).toBe(true);
    expect(resolveRaceWorldId(5)).toBe(4);
    expect(resolveRaceWorldId(2)).toBe(2);
  });

  it('keeps all 13 single-syllable words intact and preserves canonical legacy rawText', () => {
    const singleSyllables = DYNAMIC_WORD_POOL.filter(
      (item) => canRenderInTrainRace(item) && item.syllables.length === 1,
    );
    expect(singleSyllables).toHaveLength(13);

    for (const item of singleSyllables) {
      const dispNew = buildRaceWordDisplay(item, 'new_2027');
      const dispLegacy = buildRaceWordDisplay(item, 'legacy_1995');

      expect(dispNew.isSingleSyllable).toBe(true);
      expect(dispNew.rawSyllables).toEqual([item.text]);
      expect(dispNew.rawText).toBe(item.text);
      expect(dispNew.rawText).not.toMatch(REFORMED_GLYPHS);
      expect(dispNew.displayText).toBe(formatReadingText(item.text, 'new_2027'));
      expect(dispLegacy.displayText).toBe(item.text);
      expect(dispNew.textColorHex).toBe('#134E4A');
    }

    const qoziqorin = DYNAMIC_WORD_POOL.find((w) => w.id === 'qoziqorin')!;
    const qNew = buildRaceWordDisplay(qoziqorin, 'new_2027');
    expect(qNew.isSingleSyllable).toBe(false);
    expect(qNew.displaySyllables).toEqual(['QÖ', 'ZI', 'QO', 'RIN']);
    expect(qNew.rawSyllables).toEqual(['QO‘', 'ZI', 'QO', 'RIN']);
  });

  it('builds a 5-word sprint strictly excluding sentences even when seeded with World 5 items', () => {
    const sentences = DYNAMIC_WORD_POOL.filter((w) => w.kind === 'sentence').slice(0, 3);
    const words = buildRaceSprintWords({
      seedItems: sentences,
      worldId: 5,
      pool: DYNAMIC_WORD_POOL,
      wordProgressMap: {},
      todayStr: '2026-12-27',
    });
    expect(words).toHaveLength(RACE_SPRINT_WORD_COUNT);
    expect(words.every((w) => w.kind === 'word')).toBe(true);
  });
});

describe('TrainRaceGame — stress-free adaptive Zukko Bot & No Split-Attention', () => {
  it('adapts Zukko pace to 0.85x–0.95x of child speed and uses safe 4.5s default', () => {
    const def = computeAdaptiveZukkoPace([]);
    expect(def.childAvgSec).toBe(4.5);
    expect(def.zukkoSecondsPerStation).toBeGreaterThan(def.childAvgSec);

    const fast = computeAdaptiveZukkoPace([3000, 3200, 2800]);
    expect(fast.zukkoSecondsPerStation).toBeGreaterThanOrEqual(3.8);

    const slow = computeAdaptiveZukkoPace([9000, 9500]);
    expect(slow.zukkoSecondsPerStation).toBeLessThanOrEqual(9.5);
  });

  it('never lets Zukko exceed 1.2 stations ahead and smoothly slows into ~88–90% before finish arch', () => {
    const waitCap = computeZukkoWaitCap(5);
    expect(waitCap).toBeGreaterThanOrEqual(4.4);
    expect(waitCap).toBeLessThanOrEqual(4.5);

    let bot = 0;
    for (let i = 0; i < 400; i++) {
      bot = stepZukkoRaceBot({
        currentBotStation: bot,
        childCompletedStations: 0,
        totalStations: 5,
        deltaMs: 250,
        zukkoSecondsPerStation: 4,
        isRecording: false,
        isChecking: false,
        prefersReducedMotion: false,
        raceFinished: false,
      });
    }
    expect(bot).toBeLessThanOrEqual(RACE_MAX_BOT_LEAD_STATIONS);

    // Even at station 4, Zukko smoothly slows and waits at waitCap (89% = 4.45) until raceFinished
    let nearFinish = 4.0;
    for (let i = 0; i < 200; i++) {
      nearFinish = stepZukkoRaceBot({
        currentBotStation: nearFinish,
        childCompletedStations: 4,
        totalStations: 5,
        deltaMs: 250,
        zukkoSecondsPerStation: 4,
        isRecording: false,
        isChecking: false,
        prefersReducedMotion: false,
        raceFinished: false,
      });
    }
    expect(nearFinish).toBe(waitCap);

    // Child continuous cruise moves gently while thinking AND while waiting for voice answer (isRecording),
    // freezing only during intro or prefersReducedMotion
    const cruised = stepChildCruiseStation({
      currentChildVisual: 0,
      childCompletedStations: 0,
      totalStations: 5,
      deltaMs: 1000,
      isRecording: false,
      isChecking: false,
      prefersReducedMotion: false,
      raceFinished: false,
      introPending: false,
    });
    expect(cruised).toBeGreaterThan(0);
    expect(
      stepChildCruiseStation({
        currentChildVisual: cruised,
        childCompletedStations: 0,
        totalStations: 5,
        deltaMs: 1000,
        isRecording: true,
        isChecking: false,
        prefersReducedMotion: false,
        raceFinished: false,
        introPending: false,
      }),
    ).toBeGreaterThan(cruised);
    expect(
      stepChildCruiseStation({
        currentChildVisual: 0,
        childCompletedStations: 0,
        totalStations: 5,
        deltaMs: 1000,
        isRecording: false,
        isChecking: false,
        prefersReducedMotion: false,
        raceFinished: false,
        introPending: true,
      }),
    ).toBe(0);

    // Correct answer boosts child ahead of nearby Zukko Bot
    const boosted = computeChildBoostStation({
      nextCompletedStations: 2,
      zukkoBotStation: 2.1,
      totalStations: 5,
    });
    expect(boosted).toBeGreaterThan(2.1);

    // Cooperative finish moves Zukko right to finish line with the child
    expect(
      stepZukkoRaceBot({
        currentBotStation: nearFinish,
        childCompletedStations: 5,
        totalStations: 5,
        deltaMs: 250,
        zukkoSecondsPerStation: 4,
        isRecording: false,
        isChecking: false,
        prefersReducedMotion: false,
        raceFinished: true,
      }),
    ).toBe(5);

    expect(computeRaceTrackLeftPct(0, 5)).toBe(RACE_SCENE_ALIGNMENT.trackRange.startLeftPct);
    expect(computeRaceTrackLeftPct(5, 5)).toBe(RACE_SCENE_ALIGNMENT.trackRange.finishLeftPct);
  });

  it('keeps Zukko Bot cruising smoothly during voice waiting (isRecording & isChecking) and freezes on reduced-motion/intro', () => {
    expect(
      stepZukkoRaceBot({
        currentBotStation: 1.5,
        childCompletedStations: 2,
        totalStations: 5,
        deltaMs: 500,
        zukkoSecondsPerStation: 4,
        isRecording: true,
        isChecking: false,
        prefersReducedMotion: false,
        raceFinished: false,
      }),
    ).toBeGreaterThan(1.5);

    expect(
      stepZukkoRaceBot({
        currentBotStation: 1.5,
        childCompletedStations: 2,
        totalStations: 5,
        deltaMs: 500,
        zukkoSecondsPerStation: 4,
        isRecording: false,
        isChecking: true,
        prefersReducedMotion: false,
        raceFinished: false,
      }),
    ).toBeGreaterThan(1.5);

    expect(
      stepZukkoRaceBot({
        currentBotStation: 1.5,
        childCompletedStations: 2,
        totalStations: 5,
        deltaMs: 500,
        zukkoSecondsPerStation: 4,
        isRecording: false,
        isChecking: false,
        prefersReducedMotion: true,
        raceFinished: false,
      }),
    ).toBe(1.5);

    // Finish gate stays hidden until the child clears the FINAL word, then rolls in
    // synchronized with Zukko's ~850ms ease-out catch-up.
    expect(
      stepFinishGateRightPct({
        currentRightPct: RACE_FINISH_GATE_OFFSCREEN_RIGHT_PCT,
        childFinished: false,
        deltaMs: 1000,
        raceFinished: false,
        introActive: false,
        prefersReducedMotion: false,
      }),
    ).toBe(RACE_FINISH_GATE_OFFSCREEN_RIGHT_PCT);

    const after150ms = stepFinishGateRightPct({
      currentRightPct: RACE_FINISH_GATE_OFFSCREEN_RIGHT_PCT,
      childFinished: true,
      deltaMs: 150,
      raceFinished: false,
      introActive: false,
      prefersReducedMotion: false,
    });
    expect(after150ms).toBeCloseTo(
      RACE_FINISH_GATE_OFFSCREEN_RIGHT_PCT + 0.15 * RACE_FINISH_GATE_CATCHUP_PCT_PER_SEC,
      3,
    );

    const afterCatchUp = stepFinishGateRightPct({
      currentRightPct: RACE_FINISH_GATE_OFFSCREEN_RIGHT_PCT,
      childFinished: true,
      deltaMs: RACE_FINISH_CATCHUP_DURATION_MS,
      raceFinished: false,
      introActive: false,
      prefersReducedMotion: false,
    });
    expect(afterCatchUp).toBe(RACE_FINISH_GATE_TARGET_RIGHT_PCT);

    // Synchronized ease-out catch-up helper: Zukko Bot & finish gate both complete in ~850ms
    expect(RACE_FINISH_CATCHUP_DURATION_MS).toBeGreaterThanOrEqual(750);
    expect(RACE_FINISH_CATCHUP_DURATION_MS).toBeLessThanOrEqual(1000);

    const mid = computeFinishCatchUpProgress({
      startBotStation: 2.0,
      startGateRightPct: RACE_FINISH_GATE_OFFSCREEN_RIGHT_PCT,
      totalStations: 5,
      elapsedMs: 425,
      prefersReducedMotion: false,
    });
    expect(mid.isComplete).toBe(false);
    // Ease-out cubic at t=0.5 reaches 0.875 of the distance (> linear 0.5)
    expect(mid.zukkoBotStation).toBeGreaterThan(3.5);
    expect(mid.zukkoBotStation).toBeLessThan(5);
    expect(mid.finishGateRightPct).toBeGreaterThan(-10);

    const done = computeFinishCatchUpProgress({
      startBotStation: 2.0,
      startGateRightPct: RACE_FINISH_GATE_OFFSCREEN_RIGHT_PCT,
      totalStations: 5,
      elapsedMs: RACE_FINISH_CATCHUP_DURATION_MS,
      prefersReducedMotion: false,
    });
    expect(done.isComplete).toBe(true);
    expect(done.zukkoBotStation).toBe(5);
    expect(done.finishGateRightPct).toBe(RACE_FINISH_GATE_TARGET_RIGHT_PCT);

    const reducedInstant = computeFinishCatchUpProgress({
      startBotStation: 1.5,
      startGateRightPct: RACE_FINISH_GATE_OFFSCREEN_RIGHT_PCT,
      totalStations: 5,
      elapsedMs: 0,
      prefersReducedMotion: true,
    });
    expect(reducedInstant.isComplete).toBe(true);
    expect(reducedInstant.zukkoBotStation).toBe(5);
    expect(reducedInstant.finishGateRightPct).toBe(RACE_FINISH_GATE_TARGET_RIGHT_PCT);

    // After finish the gate holds position (no extra slide)
    expect(
      stepFinishGateRightPct({
        currentRightPct: 2,
        childFinished: true,
        deltaMs: 1000,
        raceFinished: true,
        introActive: false,
        prefersReducedMotion: false,
      }),
    ).toBe(2);

    // Child crosses first; Zukko catches up smoothly to 5 within ~850ms even from far behind
    let zukkoAfterChild = 2.0;
    for (let i = 0; i < 6; i++) {
      zukkoAfterChild = stepZukkoRaceBot({
        currentBotStation: zukkoAfterChild,
        childCompletedStations: 5,
        totalStations: 5,
        deltaMs: 150,
        zukkoSecondsPerStation: 8,
        isRecording: false,
        isChecking: false,
        prefersReducedMotion: false,
        raceFinished: false,
      });
    }
    expect(zukkoAfterChild).toBe(5);

    // Finish marker stays off-screen until the final station
    expect(
      computeFinishArchRightPct({
        stationIdx: 0,
        totalStations: 5,
        raceFinished: false,
        introActive: true,
      }),
    ).toBe(-45);
    expect(
      computeFinishArchRightPct({
        stationIdx: 2,
        totalStations: 5,
        raceFinished: false,
        introActive: false,
      }),
    ).toBe(-45);
    expect(
      computeFinishArchRightPct({
        stationIdx: 4,
        totalStations: 5,
        raceFinished: false,
        introActive: false,
      }),
    ).toBe(2);
    expect(
      computeFinishArchRightPct({
        stationIdx: 4,
        totalStations: 5,
        raceFinished: true,
        introActive: false,
      }),
    ).toBe(4);

    // Finish marker is NOT rendered during intro or stations 1..4
    expect(
      shouldShowFinishMarker({
        stationIdx: 0,
        totalStations: 5,
        raceFinished: false,
        introActive: true,
      }),
    ).toBe(false);
    expect(
      shouldShowFinishMarker({
        stationIdx: 3,
        totalStations: 5,
        raceFinished: false,
        introActive: false,
      }),
    ).toBe(false);
    expect(
      shouldShowFinishMarker({
        stationIdx: 4,
        totalStations: 5,
        raceFinished: false,
        introActive: false,
      }),
    ).toBe(true);
    expect(
      shouldShowFinishMarker({
        stationIdx: 4,
        totalStations: 5,
        raceFinished: true,
        introActive: false,
      }),
    ).toBe(true);

    // Cache-busting version query string bypasses stale 24h /images/* cache
    expect(withRaceAssetVersion('/images/games/race-track-bg.webp')).toBe(
      `/images/games/race-track-bg.webp?v=${RACE_ASSET_VERSION}`,
    );
  });
});

describe('TrainRaceGame — Frustration Shield, SR daily guard & fallback', () => {
  it('swaps an easier/mastered word into stationIdx + 1 after 2 consecutive misses', () => {
    const longWords = DYNAMIC_WORD_POOL.filter((w) => w.kind === 'word' && w.syllables.length >= 3);
    const shortMastered = DYNAMIC_WORD_POOL.find((w) => w.kind === 'word' && w.syllables.length <= 2)!;
    const queue = [longWords[0]!, longWords[1]!, longWords[2]!, longWords[3]!, shortMastered];
    const progress: Record<string, WordProgress> = {
      [shortMastered.id]: {
        wordId: shortMastered.id,
        status: 'mastered',
        reviewIntervalDays: 3,
        nextReviewDate: '2026-12-30',
        attemptCount: 2,
        assistedCount: 0,
      },
    };

    const unchanged = applyRaceFrustrationShield({
      queue,
      currentStationIdx: 0,
      consecutiveMisses: 1,
      wordProgressMap: progress,
      pool: DYNAMIC_WORD_POOL,
      worldId: 4,
    });
    expect(unchanged[1]?.id).toBe(longWords[1]!.id);

    const shielded = applyRaceFrustrationShield({
      queue,
      currentStationIdx: 0,
      consecutiveMisses: 2,
      wordProgressMap: progress,
      pool: DYNAMIC_WORD_POOL,
      worldId: 4,
    });
    expect(shielded[1]?.id).toBe(shortMastered.id);
  });

  it('advances Spaced Repetition reviewIntervalDays at most once per word per day', () => {
    const item = DYNAMIC_WORD_POOL.find((w) => w.kind === 'word' && w.syllables.length === 2)!;
    const evalMastered = evaluateReadingAttempt({
      syllableCount: 2,
      reactionMs: 900,
      articulationMs: 1100,
      usedVisualSplit: false,
      usedAudioHint: false,
      isCorrect: true,
      previousStatus: 'mastered',
      previousIntervalDays: 3,
      previousFluentStreak: 1,
    });
    expect(evalMastered.nextIntervalDays).toBe(8);

    // First due race today: allowed to advance
    const dueExisting: WordProgress = {
      wordId: item.id,
      status: 'mastered',
      reviewIntervalDays: 3,
      nextReviewDate: '2026-12-27',
      attemptCount: 1,
      assistedCount: 0,
    };
    const first = guardRaceWordCompletion({
      report: { item, evaluation: evalMastered, reactionMs: 900, articulationMs: 1100 },
      existingProgress: dueExisting,
      todayStr: '2026-12-27',
      racedWordIdsToday: [],
    });
    expect(first.shouldAdvanceSpacedRepetition).toBe(true);
    expect(first.nextWordProgress.reviewIntervalDays).toBe(8);
    expect(first.nextRacedWordIdsToday).toEqual([item.id]);

    // Second race same day: interval MUST stay locked at 8 (no 2.5x jump to 20!)
    const evalSecond = evaluateReadingAttempt({
      syllableCount: 2,
      reactionMs: 800,
      articulationMs: 900,
      usedVisualSplit: false,
      usedAudioHint: false,
      isCorrect: true,
      previousStatus: 'mastered',
      previousIntervalDays: 8,
      previousFluentStreak: 2,
    });
    const second = guardRaceWordCompletion({
      report: { item, evaluation: evalSecond, reactionMs: 800, articulationMs: 900 },
      existingProgress: first.nextWordProgress,
      todayStr: '2026-12-27',
      racedWordIdsToday: first.nextRacedWordIdsToday,
    });
    expect(second.shouldAdvanceSpacedRepetition).toBe(false);
    expect(second.nextWordProgress.reviewIntervalDays).toBe(8);
    expect(second.nextWordProgress.attemptCount).toBe(3);

    // Non-due mastered word raced even for the first time today stays locked
    const notDueExisting: WordProgress = {
      wordId: item.id,
      status: 'mastered',
      reviewIntervalDays: 3,
      nextReviewDate: '2026-12-30',
      attemptCount: 2,
      assistedCount: 0,
    };
    const lockedNotDue = guardRaceWordCompletion({
      report: { item, evaluation: evalMastered, reactionMs: 850, articulationMs: 950 },
      existingProgress: notDueExisting,
      todayStr: '2026-12-27',
      racedWordIdsToday: [],
    });
    expect(lockedNotDue.shouldAdvanceSpacedRepetition).toBe(false);
    expect(lockedNotDue.nextWordProgress.reviewIntervalDays).toBe(3);
  });

  it('enforces >= 1200ms mic debounce and full touch fallback matrix', () => {
    expect(LETTER_TRAIN_STT_DEBOUNCE_MS).toBeGreaterThanOrEqual(1200);
    expect(isMicTapDebounced(500, 1600)).toBe(true);
    expect(isMicTapDebounced(500, 1750)).toBe(false);

    const base = {
      aiOnline: true,
      browserOnline: true,
      micPermissionBlocked: false,
      consecutiveSttFailures: 0,
      sttAttemptsOnStation: 0,
    };
    expect(shouldActivateTrainTouchFallback(base)).toBe(false);
    expect(shouldActivateTrainTouchFallback({ ...base, browserOnline: false })).toBe(true);
    expect(shouldActivateTrainTouchFallback({ ...base, micPermissionBlocked: true })).toBe(true);
    expect(
      shouldActivateTrainTouchFallback({
        ...base,
        consecutiveSttFailures: LETTER_TRAIN_FAILURE_THRESHOLD,
      }),
    ).toBe(true);
    expect(
      shouldActivateTrainTouchFallback({
        ...base,
        sttAttemptsOnStation: LETTER_TRAIN_MAX_STT_ATTEMPTS,
      }),
    ).toBe(true);
  });
});

describe('TrainRaceGame — source-level invariants', () => {
  it('has zero inline <svg> tags, reuses GameShellHud, plays intro once, and formats scriptMode', () => {
    const src = fs.readFileSync(path.join(ROOT, 'src/components/games/TrainRaceGame.tsx'), 'utf8');
    expect(src).not.toMatch(/<svg[\s>]/i);
    expect(src).toContain('GameShellHud');
    expect(src).toContain('formatReadingText');
    expect(src).toContain('shouldAutoPlayTrainInstruction');
    expect(src).toContain('RACE_SCENE_ALIGNMENT');
    expect(src).toContain('playGameShellVoiceSlot');
    expect(src).toContain('Boshladik!');
    expect(src).toContain('train-race-bg-strip');
    expect(src).toContain('train-race-sun-cloud');
    expect(src).not.toContain('"train-race-sun"');
    expect(src).toContain('finishArchBack');
    expect(src).toContain('finishArchFront');
    expect(src).toContain('MARRA');
    expect(src).toContain('shouldShowFinishMarker');
    expect(src).toContain('withRaceAssetVersion');
    expect(src).toContain('[0.22, 1, 0.36, 1]');
    expect(src).toContain('Barakalla! Poyezding marraga birinchi yetdi!');
    expect(src).not.toContain('Marraga birga yetdik');
  });

  it('defines VoiceLab audio slots with valid existing static Malika MP3 fallbacks and no temp files', () => {
    for (const slot of ['race_intro', 'race_victory', 'softcap_sleepy'] as const) {
      const entry = resolveGameShellVoiceSlot(slot);
      expect(entry).toEqual(GAME_SHELL_VOICE_SLOTS[slot]);
      expect(entry.futureStaticUrl).toMatch(/^\/audio\/instr_.*\.mp3$/);
      expect(entry.scriptTextUz.length).toBeGreaterThan(20);
      expect(entry.fallbackStaticUrl).not.toBeNull();
      const fallbackDiskPath = path.join(
        ROOT,
        'public',
        (entry.fallbackStaticUrl ?? '').replace(/^\//, ''),
      );
      expect(fs.existsSync(fallbackDiskPath), `Missing fallback MP3: ${fallbackDiskPath}`).toBe(true);
      // Recorded VoiceLab clips must match disk presence and `recorded: true`
      const futureDiskPath = path.join(ROOT, 'public', entry.futureStaticUrl.replace(/^\//, ''));
      expect(entry.recorded).toBe(true);
      expect(fs.existsSync(futureDiskPath), `Missing recorded VoiceLab MP3: ${futureDiskPath}`).toBe(
        true,
      );
    }
  });

  it('defines 100dvh overflow-hidden viewport, parallax pause rule, scaleX(-1) child locomotive, and #134E4A Baloo 2 in CSS', () => {
    const css = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');
    const viewportRule = css.match(/\.train-race-viewport\s*\{([^}]*)\}/)?.[1] ?? '';
    const childLocoRules = [...css.matchAll(/\.train-race-child-loco-img\s*\{([^}]*)\}/g)].map(
      (m) => m[1] ?? '',
    );

    expect(viewportRule).toContain('overflow: hidden');
    expect(viewportRule).toContain('1280 / 540');
    expect(css).toContain('@keyframes trainRaceParallax');
    expect(css).toContain('.train-race-sun-cloud');
    expect(css).toContain('.train-race-finish-back');
    expect(css).toContain('.train-race-finish-front-wrap');
    expect(css).toContain('.train-race-marra-label');
    expect(css).not.toMatch(/\.train-race-sun\s*\{/);
    expect(css).toMatch(/\.train-race-bg-strip\.is-paused\s*\{[^}]*animation-play-state:\s*paused/s);
    expect(childLocoRules.some((r) => r.includes('scaleX(-1)'))).toBe(true);
    expect(css).toMatch(/\.train-race-prompt\s*\{[^}]*#134E4A/s);
    expect(css).toContain('.train-race-word-badge');
    expect(css).toContain('.train-race-loco-boosting');
    expect(css).toContain('.soft-cap-modal');
  });
});
