import type { WordPoolItem } from '../data/curriculum';
import {
  isMicTapDebounced,
  LETTER_TRAIN_FAILURE_THRESHOLD,
  LETTER_TRAIN_MAX_STT_ATTEMPTS,
  LETTER_TRAIN_STT_DEBOUNCE_MS,
  resolveZukkoTrainMood,
  shouldActivateTrainTouchFallback,
  shouldAutoPlayTrainInstruction,
  shouldPauseAmbientMotion,
  ZUKKO_TRAIN_ASSETS,
} from './letterTrainLayout';
import {
  applyWordReadingAttempt,
  computeAverageReadingSpeedSec,
  type ReadingAttemptEvaluation,
  type WordProgress,
} from './pedagogy';
import { selectAdaptiveSessionWords } from './wordPoolEngine';
import {
  DEFAULT_UZBEK_SCRIPT_MODE,
  formatReadingText,
  type UzbekScriptMode,
} from '../utils/uzbekScript';

export {
  isMicTapDebounced,
  LETTER_TRAIN_FAILURE_THRESHOLD,
  LETTER_TRAIN_MAX_STT_ATTEMPTS,
  LETTER_TRAIN_STT_DEBOUNCE_MS,
  resolveZukkoTrainMood,
  shouldActivateTrainTouchFallback,
  shouldAutoPlayTrainInstruction,
  shouldPauseAmbientMotion,
  ZUKKO_TRAIN_ASSETS,
};

export const RACE_SPRINT_WORD_COUNT = 5;
export const RACE_MAX_BOT_LEAD_STATIONS = 1.2;
export const RACE_DEFAULT_CHILD_AVG_SEC = 4.5;
export const RACE_CHILD_CRUISE_SPEED_PER_SEC = 0.045;
export const RACE_CHILD_CRUISE_LEAD_CAP = 0.45;
export const RACE_BOT_WAIT_RATIO = 0.89;
export const RACE_PARALLAX_DURATION_SEC = 22;
export const RACE_TRACK_SCROLL_PCT_PER_SEC = Number(
  (100 / RACE_PARALLAX_DURATION_SEC).toFixed(4),
);
export const RACE_FINISH_GATE_OFFSCREEN_RIGHT_PCT = -25;
export const RACE_FINISH_GATE_TARGET_RIGHT_PCT = 2;
export const RACE_FINISH_CATCHUP_DURATION_MS = 850;
export const RACE_FINISH_GATE_CATCHUP_PCT_PER_SEC = Number(
  (
    (RACE_FINISH_GATE_TARGET_RIGHT_PCT - RACE_FINISH_GATE_OFFSCREEN_RIGHT_PCT) /
    (RACE_FINISH_CATCHUP_DURATION_MS / 1000)
  ).toFixed(4),
);
export const RACE_ASSET_VERSION = '25a6';

/** Append cache-busting version query string so browsers drop stale 24h `/images/*` cache. */
export function withRaceAssetVersion(url: string): string {
  if (!url || url.includes('?')) return url;
  return `${url}?v=${RACE_ASSET_VERSION}`;
}

/**
 * Pixel-verified alignment constants for the 2-lane «Poyezd poygasi» track.
 * Updated with measured coordinates from `public/images/games/race-*.webp`.
 */
export const RACE_SCENE_ALIGNMENT = {
  trackBg: {
    src: '/images/games/race-track-bg.webp',
    width: 1280,
    height: 540,
    upperRailTopY: 297,
    upperRailBottomPct: 45.0,
    lowerRailTopY: 454,
    lowerRailBottomPct: 15.93,
  },
  zukkoLoco: {
    src: '/images/games/race-locomotive-zukko.webp',
    width: 512,
    height: 320,
    bottomPadPx: 20,
    heightPct: 30,
    bottomPct: 43.13,
  },
  childLoco: {
    src: '/images/games/train-locomotive.webp',
    width: 512,
    height: 320,
    bottomPadPx: 20,
    heightPct: 34,
    bottomPct: 13.8,
    flipHorizontal: true as const,
  },
  sunCloud: {
    src: '/images/games/race-sun-cloud.webp',
    width: 256,
    height: 180,
    topPct: -11,
    rightPct: -7.5,
    heightPct: 36,
  },
  finishArchBack: {
    src: '/images/games/race-finish-arch-back.webp',
    width: 512,
    height: 420,
    bottomPadPx: 16,
    heightPct: 88,
    bottomPct: 2.5,
    rightPct: 2.0,
  },
  finishArchFront: {
    src: '/images/games/race-finish-arch-front.webp',
    width: 512,
    height: 420,
    bottomPadPx: 16,
    heightPct: 88,
    bottomPct: 2.5,
    rightPct: 2.0,
    marraBannerPct: {
      top: 9.8,
      left: 55.5,
      width: 21.8,
      height: 8.5,
    },
  },
  trackRange: {
    startLeftPct: 3,
    finishLeftPct: 68,
  },
} as const;

/** Strictly exclude all 26 World 5 sentences (`kind === 'sentence'`) from the race sprint. */
export function canRenderInTrainRace(item: WordPoolItem): boolean {
  return item.kind === 'word';
}

/** Clamp race world selection to Worlds 1–4 (`kind === 'word'` worlds). */
export function resolveRaceWorldId(worldId: number): 1 | 2 | 3 | 4 {
  if (worldId <= 1) return 1;
  if (worldId === 2) return 2;
  if (worldId === 3) return 3;
  return 4;
}

export interface RaceWordDisplay {
  isSingleSyllable: boolean;
  /** Canonical legacy text — safe for STT, audio playback, and callbacks. */
  rawText: string;
  /** Formatted display text matching parent's chosen `scriptMode`. */
  displayText: string;
  /** Canonical legacy syllables (1 intact entry for 1-syllable words). */
  rawSyllables: string[];
  /** Formatted display syllables for scaffolding split rendering. */
  displaySyllables: string[];
  textColorHex: '#134E4A';
}

/**
 * Prepare word display data while guaranteeing that all 13 single-syllable words
 * (`NON`, `SUT`, `FIL`, `G‘OZ`, `TOSH`, etc.) stay intact and are never split into letters.
 */
export function buildRaceWordDisplay(
  item: WordPoolItem,
  scriptMode: UzbekScriptMode = DEFAULT_UZBEK_SCRIPT_MODE,
): RaceWordDisplay {
  const isSingleSyllable = item.syllables.length <= 1;
  const rawSyllables = isSingleSyllable ? [item.text] : [...item.syllables];
  return {
    isSingleSyllable,
    rawText: item.text,
    displayText: formatReadingText(item.text, scriptMode),
    rawSyllables,
    displaySyllables: rawSyllables.map((syl) => formatReadingText(syl, scriptMode)),
    textColorHex: '#134E4A',
  };
}

/**
 * Build a deterministic 5-word sprint queue containing strictly `kind === 'word'` items.
 * Uses any valid `seedItems` first (e.g., from a finished Worlds 1–4 lesson) and backfills
 * remaining slots via `selectAdaptiveSessionWords` (`2:2:1` spaced repetition ratio).
 */
export function buildRaceSprintWords(params: {
  seedItems?: readonly WordPoolItem[];
  worldId: number;
  pool: readonly WordPoolItem[];
  wordProgressMap: Record<string, WordProgress>;
  todayStr: string;
  letterHintCounts?: Record<string, number>;
  recentSessionWordIds?: readonly string[];
  count?: number;
}): WordPoolItem[] {
  const targetCount = Math.max(1, Math.floor(params.count ?? RACE_SPRINT_WORD_COUNT));
  const raceWorldId = resolveRaceWorldId(params.worldId);
  const wordsOnlyPool = params.pool.filter(canRenderInTrainRace);

  const picked: WordPoolItem[] = [];
  const pickedIds = new Set<string>();

  for (const seed of params.seedItems ?? []) {
    if (!canRenderInTrainRace(seed) || pickedIds.has(seed.id)) continue;
    picked.push(seed);
    pickedIds.add(seed.id);
    if (picked.length >= targetCount) return picked;
  }

  const adaptive = selectAdaptiveSessionWords({
    worldId: raceWorldId,
    pool: wordsOnlyPool,
    wordProgressMap: params.wordProgressMap,
    todayStr: params.todayStr,
    letterHintCounts: params.letterHintCounts,
    sessionSize: targetCount,
    recentSessionWordIds: params.recentSessionWordIds,
  });

  for (const entry of adaptive) {
    if (!canRenderInTrainRace(entry.item) || pickedIds.has(entry.item.id)) continue;
    picked.push(entry.item);
    pickedIds.add(entry.item.id);
    if (picked.length >= targetCount) return picked;
  }

  // Final deterministic backfill from current world or earlier worlds if needed
  const fallbackPool = wordsOnlyPool.filter((w) => w.worldId <= raceWorldId && !pickedIds.has(w.id));
  for (const word of fallbackPool) {
    picked.push(word);
    pickedIds.add(word.id);
    if (picked.length >= targetCount) break;
  }

  return picked;
}

/**
 * Compute Zukko Bot's gentle adaptive pace from the child's last 20 reading times
 * (`0.85x–0.95x` speed — specifically `0.9x` of the child's average reading pace).
 */
export function computeAdaptiveZukkoPace(recentReadingTimesMs: readonly number[]): {
  childAvgSec: number;
  zukkoSecondsPerStation: number;
} {
  const rawAvg = computeAverageReadingSpeedSec([...recentReadingTimesMs]) ?? RACE_DEFAULT_CHILD_AVG_SEC;
  const childAvgSec = Number(Math.min(8.5, Math.max(2.5, rawAvg)).toFixed(1));
  const zukkoSecondsPerStation = Number(Math.min(9.5, Math.max(3.8, childAvgSec / 0.9)).toFixed(2));
  return { childAvgSec, zukkoSecondsPerStation };
}

/** Zukko Bot smoothly slows down and waits around 88–90% (4.45 of 5) before the finish arch. */
export function computeZukkoWaitCap(totalStations: number): number {
  const safeTotal = Math.max(1, totalStations);
  return Number(Math.max(0.65, safeTotal * RACE_BOT_WAIT_RATIO).toFixed(2));
}

/**
 * Finish marker is not rendered at all during intro or stations 1..N-1.
 * It enters only on the final station and during the cooperative finish screen.
 */
export function shouldShowFinishMarker(params: {
  stationIdx: number;
  totalStations: number;
  raceFinished: boolean;
  introActive: boolean;
}): boolean {
  const safeTotal = Math.max(1, params.totalStations);
  return !params.introActive && (params.raceFinished || params.stationIdx >= safeTotal - 1);
}

/**
 * Determine horizontal `right%` position of the 2D side-profile finish post:
 * stays hidden off-screen right (`-45%`) during intro & stations 1..N-1,
 * then glides smoothly into view (`2%` -> `4%`) on the final station & finish.
 */
export function computeFinishArchRightPct(params: {
  stationIdx: number;
  totalStations: number;
  raceFinished: boolean;
  introActive: boolean;
}): number {
  const safeTotal = Math.max(1, params.totalStations);
  if (params.introActive) return -45;
  if (params.raceFinished) return 4;
  if (params.stationIdx >= safeTotal - 1) return 2;
  return -45;
}

/**
 * Cubic ease-out curve for the synchronized ~850ms cooperative finish catch-up.
 */
function easeOutCubic(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - clamped, 3);
}

/**
 * Compute synchronized smooth `ease-out` catch-up positions for both Zukko Bot
 * and the 2-layer finish gate once the child crosses station 5/5:
 * - Completes smoothly in `~850ms` (`750–1000ms` window) regardless of how far back Zukko was.
 * - Snaps immediately (`0ms`) when `prefersReducedMotion` is true.
 */
export function computeFinishCatchUpProgress(params: {
  startBotStation: number;
  startGateRightPct: number;
  totalStations: number;
  elapsedMs: number;
  durationMs?: number;
  prefersReducedMotion: boolean;
}): {
  zukkoBotStation: number;
  finishGateRightPct: number;
  isComplete: boolean;
} {
  const safeTotal = Math.max(1, params.totalStations);
  const safeDuration = Math.max(1, params.durationMs ?? RACE_FINISH_CATCHUP_DURATION_MS);
  if (params.prefersReducedMotion || params.elapsedMs >= safeDuration) {
    return {
      zukkoBotStation: safeTotal,
      finishGateRightPct: RACE_FINISH_GATE_TARGET_RIGHT_PCT,
      isComplete: true,
    };
  }
  const eased = easeOutCubic(Math.max(0, params.elapsedMs) / safeDuration);
  const zukkoBotStation = Number(
    (params.startBotStation + (safeTotal - params.startBotStation) * eased).toFixed(4),
  );
  const finishGateRightPct = Number(
    (
      params.startGateRightPct +
      (RACE_FINISH_GATE_TARGET_RIGHT_PCT - params.startGateRightPct) * eased
    ).toFixed(4),
  );
  return {
    zukkoBotStation,
    finishGateRightPct,
    isComplete: false,
  };
}

/**
 * Step the 2-layer finish gate smoothly into view synchronized with Zukko Bot's
 * ~850ms cooperative catch-up once the child clears the FINAL word (`childFinished`).
 * Stays hidden off-screen right during stations 1..N-1, snaps immediately under
 * `prefersReducedMotion`, and holds position once `raceFinished`.
 */
export function stepFinishGateRightPct(params: {
  currentRightPct: number;
  childFinished: boolean;
  deltaMs: number;
  raceFinished: boolean;
  introActive: boolean;
  prefersReducedMotion: boolean;
}): number {
  if (params.introActive || (!params.childFinished && !params.raceFinished)) {
    return RACE_FINISH_GATE_OFFSCREEN_RIGHT_PCT;
  }
  if (params.prefersReducedMotion) {
    return RACE_FINISH_GATE_TARGET_RIGHT_PCT;
  }
  if (params.raceFinished || params.deltaMs <= 0) {
    return params.currentRightPct;
  }
  const step = (params.deltaMs / 1000) * RACE_FINISH_GATE_CATCHUP_PCT_PER_SEC;
  return Number(
    Math.min(RACE_FINISH_GATE_TARGET_RIGHT_PCT, params.currentRightPct + step).toFixed(4),
  );
}

/**
 * Advance Zukko Bot deterministically:
 * - Stays parked during the 1-time race intro (`introPending`) or `prefersReducedMotion`
 *   (snaps to finish when child finishes under `prefersReducedMotion`).
 * - Keeps cruising smoothly during both `isRecording` and `isChecking` so trains never stall
 *   while waiting for the child's voice answer!
 * - Smoothly decelerates into the ~88–90% wait zone before the finish marker.
 * - Once the child finishes (`childCompletedStations >= safeTotal`), catches up smoothly
 *   within `RACE_FINISH_CATCHUP_DURATION_MS` (~850ms) so the child never waits on a slow bot.
 */
export function stepZukkoRaceBot(params: {
  currentBotStation: number;
  childCompletedStations: number;
  totalStations: number;
  deltaMs: number;
  zukkoSecondsPerStation: number;
  isRecording: boolean;
  isChecking: boolean;
  prefersReducedMotion: boolean;
  raceFinished: boolean;
  introPending?: boolean;
}): number {
  const safeTotal = Math.max(1, params.totalStations);
  if (params.raceFinished) {
    return safeTotal;
  }
  const childFinished = params.childCompletedStations >= safeTotal;
  if (childFinished && params.prefersReducedMotion) {
    return safeTotal;
  }
  if (params.introPending || params.prefersReducedMotion || params.deltaMs <= 0) {
    return params.currentBotStation;
  }

  if (childFinished) {
    const catchUpRatePerSec = safeTotal / (RACE_FINISH_CATCHUP_DURATION_MS / 1000);
    const step = (params.deltaMs / 1000) * catchUpRatePerSec;
    return Number(Math.min(safeTotal, params.currentBotStation + step).toFixed(4));
  }

  const waitCap = computeZukkoWaitCap(safeTotal);
  const rubberBandCap = Math.min(waitCap, params.childCompletedStations + RACE_MAX_BOT_LEAD_STATIONS);
  const slowZoneStart = safeTotal * 0.78;
  const decelFactor =
    params.currentBotStation >= slowZoneStart && waitCap > slowZoneStart
      ? Math.max(0.22, (waitCap - params.currentBotStation) / (waitCap - slowZoneStart))
      : 1;
  const step = (params.deltaMs / 1000 / Math.max(1, params.zukkoSecondsPerStation)) * decelFactor;

  return Number(
    Math.min(rubberBandCap, Math.max(params.currentBotStation, params.currentBotStation + step)).toFixed(
      4,
    ),
  );
}

/**
 * Gentle continuous forward cruise for the child's train while thinking,
 * speaking (`isRecording`), checking, or tapping choices so neither train ever stalls.
 * Freezes only during intro, finish, or `prefersReducedMotion`.
 */
export function stepChildCruiseStation(params: {
  currentChildVisual: number;
  childCompletedStations: number;
  totalStations: number;
  deltaMs: number;
  isRecording: boolean;
  isChecking: boolean;
  prefersReducedMotion: boolean;
  raceFinished: boolean;
  introPending: boolean;
}): number {
  const safeTotal = Math.max(1, params.totalStations);
  if (params.raceFinished) {
    return safeTotal;
  }
  if (params.introPending || params.prefersReducedMotion || params.deltaMs <= 0) {
    return params.currentChildVisual;
  }

  const cruiseCap = Math.min(safeTotal - 0.1, params.childCompletedStations + RACE_CHILD_CRUISE_LEAD_CAP);
  if (params.currentChildVisual >= cruiseCap) {
    return params.currentChildVisual;
  }
  const step = (params.deltaMs / 1000) * RACE_CHILD_CRUISE_SPEED_PER_SEC;
  return Number(Math.min(cruiseCap, params.currentChildVisual + step).toFixed(4));
}

/**
 * Lively overtake boost applied whenever the child clears a station word:
 * surges past Zukko Bot when close so the child experiences exciting race momentum.
 */
export function computeChildBoostStation(params: {
  nextCompletedStations: number;
  zukkoBotStation: number;
  totalStations: number;
}): number {
  const safeTotal = Math.max(1, params.totalStations);
  if (params.nextCompletedStations >= safeTotal) {
    return safeTotal;
  }
  const base = params.nextCompletedStations;
  const overtakeTarget = Math.min(base + 0.35, params.zukkoBotStation + 0.25);
  return Number(Math.min(safeTotal - 0.15, Math.max(base, overtakeTarget)).toFixed(4));
}

/** Map station progress (`0..totalStations`) to horizontal left% (`3%..78%`) inside track viewport. */
export function computeRaceTrackLeftPct(stationProgress: number, totalStations: number): number {
  const safeTotal = Math.max(1, totalStations);
  const ratio = Math.max(0, Math.min(1, stationProgress / safeTotal));
  const { startLeftPct, finishLeftPct } = RACE_SCENE_ALIGNMENT.trackRange;
  return Number((startLeftPct + ratio * (finishLeftPct - startLeftPct)).toFixed(2));
}

/**
 * 2-miss Frustration Shield: after 2 consecutive mismatches/word collisions,
 * swap the upcoming station (`currentStationIdx + 1`) to a familiar mastered or
 * <= 2-syllable word so the child regains confidence without punitive pressure.
 */
export function applyRaceFrustrationShield(params: {
  queue: readonly WordPoolItem[];
  currentStationIdx: number;
  consecutiveMisses: number;
  wordProgressMap: Record<string, WordProgress>;
  pool: readonly WordPoolItem[];
  worldId: number;
}): WordPoolItem[] {
  const nextQueue = [...params.queue];
  const nextIdx = params.currentStationIdx + 1;
  if (params.consecutiveMisses < 2 || nextIdx >= nextQueue.length) {
    return nextQueue;
  }

  const easeScore = (word: WordPoolItem): number => {
    const isMastered = params.wordProgressMap[word.id]?.status === 'mastered' ? 2 : 0;
    const isShort = word.syllables.length <= 2 ? 1 : 0;
    return isMastered + isShort;
  };

  const upcoming = nextQueue[nextIdx]!;
  const upcomingScore = easeScore(upcoming);
  if (upcomingScore >= 2) {
    return nextQueue;
  }

  // Prefer swapping an easier word from later in the current queue
  let bestSwapIdx = -1;
  let bestSwapScore = upcomingScore;
  for (let i = nextIdx + 1; i < nextQueue.length; i++) {
    const candidate = nextQueue[i]!;
    const score = easeScore(candidate);
    if (score > bestSwapScore && score >= 1) {
      bestSwapScore = score;
      bestSwapIdx = i;
    }
  }

  if (bestSwapIdx !== -1) {
    const temp = nextQueue[nextIdx]!;
    nextQueue[nextIdx] = nextQueue[bestSwapIdx]!;
    nextQueue[bestSwapIdx] = temp;
    return nextQueue;
  }

  // Otherwise pick a mastered or <= 2-syllable word from the same/earlier worlds
  const raceWorldId = resolveRaceWorldId(params.worldId);
  const existingIds = new Set(nextQueue.map((w) => w.id));
  const poolCandidates = params.pool.filter(
    (w) => canRenderInTrainRace(w) && w.worldId <= raceWorldId && !existingIds.has(w.id),
  );

  let bestReplacement: WordPoolItem | null = null;
  let bestReplacementScore = upcomingScore;
  for (const candidate of poolCandidates) {
    const score = easeScore(candidate);
    if (score > bestReplacementScore && score >= 1) {
      bestReplacementScore = score;
      bestReplacement = candidate;
    }
  }

  if (bestReplacement) {
    nextQueue[nextIdx] = bestReplacement;
  }

  return nextQueue;
}

export interface RaceCompletionReportLike {
  item: WordPoolItem;
  evaluation: ReadingAttemptEvaluation;
  reactionMs: number;
  articulationMs: number;
}

/**
 * Spaced Repetition protection for repeatable TrainRace sprints:
 * a word's `reviewIntervalDays` and `nextReviewDate` advance AT MOST ONCE per calendar day.
 * Re-racing a word today or racing a non-due mastered word updates only attempt count & timings
 * (plus stars in App state) without inflating the `2.5x` review interval.
 */
export function guardRaceWordCompletion(params: {
  report: RaceCompletionReportLike;
  existingProgress: WordProgress | undefined;
  todayStr: string;
  racedWordIdsToday: readonly string[];
}): {
  shouldAdvanceSpacedRepetition: boolean;
  nextWordProgress: WordProgress;
  nextRacedWordIdsToday: string[];
} {
  const wordId = params.report.item.id;
  const alreadyRacedToday = params.racedWordIdsToday.includes(wordId);
  const nextRacedWordIdsToday = alreadyRacedToday
    ? [...params.racedWordIdsToday]
    : [...params.racedWordIdsToday, wordId];

  const isNotDueMastered = Boolean(
    params.existingProgress &&
      params.existingProgress.status === 'mastered' &&
      params.existingProgress.nextReviewDate > params.todayStr,
  );

  if ((alreadyRacedToday || isNotDueMastered) && params.existingProgress) {
    return {
      shouldAdvanceSpacedRepetition: false,
      nextWordProgress: {
        ...params.existingProgress,
        attemptCount: params.existingProgress.attemptCount + 1,
        lastReactionMs: params.report.reactionMs,
        lastArticulationMs: params.report.articulationMs,
      },
      nextRacedWordIdsToday,
    };
  }

  return {
    shouldAdvanceSpacedRepetition: true,
    nextWordProgress: applyWordReadingAttempt(
      params.existingProgress,
      wordId,
      params.report.evaluation,
      {
        todayStr: params.todayStr,
        reactionMs: params.report.reactionMs,
        articulationMs: params.report.articulationMs,
      },
    ),
    nextRacedWordIdsToday,
  };
}
