import {
  WORLD0_LESSONS,
  WORLD0_MASTERY_GATE_MIN_FIRST_TRY,
  WORLD0_MASTERY_GATE_TOTAL,
  getWorld0Lesson,
  type World0LessonId,
  type World0MemoryPairSpec,
  type World0PickOption,
} from '../data/world0Curriculum';

export const WORLD0_TAP_COOLDOWN_MS = 250;
export const WORLD0_HINT_WRONG_THRESHOLD = 2;
export const WORLD0_MEMORY_HINT_MISMATCH_THRESHOLD = 4;
export const WORLD0_MEMORY_MISMATCH_DELAY_MS = 700;

/** Persisted per-user progress for 0-olam: «Harflar o‘rmoni» (0.1: O, A, N, M, I). */
export interface World0ProgressState {
  readonly completedLessonIds: readonly World0LessonId[];
  /** Highest unlocked lesson (1..6). Completing lesson N unlocks N+1. */
  readonly unlockedLessonId: World0LessonId;
  /** Best 1st-try score achieved on Lesson 6 independent mastery gate (0..5). */
  readonly bestMasteryFirstTryScore: number;
  /** ISO timestamp when Lesson 6 mastery gate was first passed, or null. */
  readonly graduatedAt: string | null;
}

export function createInitialWorld0Progress(): World0ProgressState {
  return {
    completedLessonIds: [],
    unlockedLessonId: 1,
    bestMasteryFirstTryScore: 0,
    graduatedAt: null,
  };
}

function isWorld0LessonId(value: unknown): value is World0LessonId {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= 6
  );
}

/** Safely normalize raw JSON/storage data into a valid World0ProgressState. */
export function normalizeWorld0Progress(raw: unknown): World0ProgressState {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return createInitialWorld0Progress();
  }
  const obj = raw as Record<string, unknown>;
  const completedSet = new Set<World0LessonId>();
  if (Array.isArray(obj.completedLessonIds)) {
    for (const item of obj.completedLessonIds) {
      if (isWorld0LessonId(item)) {
        completedSet.add(item);
      }
    }
  }
  const completedLessonIds = Array.from(completedSet).sort(
    (a, b) => a - b,
  ) as World0LessonId[];

  const maxCompleted = completedLessonIds[completedLessonIds.length - 1] ?? 0;
  const derivedUnlock = Math.min(6, maxCompleted + 1) as World0LessonId;
  const rawUnlocked = isWorld0LessonId(obj.unlockedLessonId)
    ? obj.unlockedLessonId
    : 1;
  const unlockedLessonId = Math.max(derivedUnlock, rawUnlocked) as World0LessonId;

  const bestMasteryFirstTryScore =
    typeof obj.bestMasteryFirstTryScore === 'number' &&
    Number.isFinite(obj.bestMasteryFirstTryScore)
      ? Math.max(0, Math.min(WORLD0_MASTERY_GATE_TOTAL, Math.trunc(obj.bestMasteryFirstTryScore)))
      : 0;

  const graduatedAt =
    typeof obj.graduatedAt === 'string' && obj.graduatedAt.trim().length > 0
      ? obj.graduatedAt.trim()
      : null;

  return {
    completedLessonIds,
    unlockedLessonId,
    bestMasteryFirstTryScore,
    graduatedAt,
  };
}

/** Validate raw World0ProgressState shape (used by progressStorage.isValidState). */
export function isValidWorld0ProgressShape(raw: unknown): boolean {
  if (raw === undefined) return true;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const obj = raw as Record<string, unknown>;
  if (
    obj.completedLessonIds !== undefined &&
    (!Array.isArray(obj.completedLessonIds) ||
      !obj.completedLessonIds.every((id) => isWorld0LessonId(id)))
  ) {
    return false;
  }
  if (obj.unlockedLessonId !== undefined && !isWorld0LessonId(obj.unlockedLessonId)) {
    return false;
  }
  if (
    obj.bestMasteryFirstTryScore !== undefined &&
    (typeof obj.bestMasteryFirstTryScore !== 'number' ||
      !Number.isFinite(obj.bestMasteryFirstTryScore) ||
      obj.bestMasteryFirstTryScore < 0)
  ) {
    return false;
  }
  if (
    obj.graduatedAt !== undefined &&
    obj.graduatedAt !== null &&
    typeof obj.graduatedAt !== 'string'
  ) {
    return false;
  }
  return true;
}

/** Lossless CRDT union of remote & guest World 0 progress. */
export function mergeWorld0Progress(
  remoteRaw: World0ProgressState | undefined,
  guestRaw: World0ProgressState | undefined,
): World0ProgressState {
  const remote = normalizeWorld0Progress(remoteRaw);
  const guest = normalizeWorld0Progress(guestRaw);
  const completedSet = new Set<World0LessonId>([
    ...remote.completedLessonIds,
    ...guest.completedLessonIds,
  ]);
  const completedLessonIds = Array.from(completedSet).sort(
    (a, b) => a - b,
  ) as World0LessonId[];
  const maxCompleted = completedLessonIds[completedLessonIds.length - 1] ?? 0;
  const unlockedLessonId = Math.max(
    remote.unlockedLessonId,
    guest.unlockedLessonId,
    Math.min(6, maxCompleted + 1),
  ) as World0LessonId;
  const bestMasteryFirstTryScore = Math.max(
    remote.bestMasteryFirstTryScore,
    guest.bestMasteryFirstTryScore,
  );
  const graduatedAt = remote.graduatedAt ?? guest.graduatedAt ?? null;

  return {
    completedLessonIds,
    unlockedLessonId,
    bestMasteryFirstTryScore,
    graduatedAt,
  };
}

/** Record completion of a World 0 micro-lesson and unlock the next lesson. */
export function recordWorld0LessonCompleted(
  prev: World0ProgressState | undefined,
  params: {
    lessonId: World0LessonId;
    masteryFirstTryScore?: number;
    nowIso?: string;
  },
): World0ProgressState {
  const current = normalizeWorld0Progress(prev);
  const completedSet = new Set<World0LessonId>(current.completedLessonIds);
  completedSet.add(params.lessonId);
  const completedLessonIds = Array.from(completedSet).sort(
    (a, b) => a - b,
  ) as World0LessonId[];
  const unlockedLessonId = Math.max(
    current.unlockedLessonId,
    Math.min(6, params.lessonId + 1),
  ) as World0LessonId;

  const nextScore =
    typeof params.masteryFirstTryScore === 'number'
      ? Math.max(
          current.bestMasteryFirstTryScore,
          Math.min(WORLD0_MASTERY_GATE_TOTAL, Math.max(0, Math.trunc(params.masteryFirstTryScore))),
        )
      : current.bestMasteryFirstTryScore;

  const graduatedAt =
    params.lessonId === 6
      ? (current.graduatedAt ?? params.nowIso ?? new Date().toISOString())
      : current.graduatedAt;

  return {
    completedLessonIds,
    unlockedLessonId,
    bestMasteryFirstTryScore: nextScore,
    graduatedAt,
  };
}

/**
 * Only Lessons 3 and 6 count as +1 towards the free-tier daily round cap
 * so 5-year-old beginners reach their first real word reading (ONA, NON)
 * without hitting a paywall after two 60-second letter drills.
 */
export function shouldCountWorld0LessonTowardFreeRoundCap(
  lessonId: World0LessonId,
): boolean {
  return lessonId === 3 || lessonId === 6;
}

/** Pick the next lesson a child should play when entering World 0. */
export function resolveNextWorld0LessonId(
  progress: World0ProgressState | undefined,
): World0LessonId {
  const norm = normalizeWorld0Progress(progress);
  for (const lesson of WORLD0_LESSONS) {
    if (!norm.completedLessonIds.includes(lesson.id)) {
      return lesson.id;
    }
  }
  return 6;
}

export function isWorld0LessonUnlocked(
  progress: World0ProgressState | undefined,
  lessonId: World0LessonId,
): boolean {
  const norm = normalizeWorld0Progress(progress);
  return lessonId <= norm.unlockedLessonId || norm.completedLessonIds.includes(lessonId);
}

// ============================================================================
// Deterministic PRNG for shuffling options & mini-memory cards
// ============================================================================

function fnv1a32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function deterministicShuffleWorld0<T>(
  items: readonly T[],
  seed: string,
): T[] {
  const rng = mulberry32(fnv1a32(seed));
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = tmp;
  }
  return arr;
}

// ============================================================================
// Pure Mini-Memory Board (Lesson 6, 3 pairs = 6 cards)
// ============================================================================

export interface World0MemoryCard {
  readonly id: string;
  readonly pairId: string;
  readonly kind: 'word' | 'picture';
  readonly pair: World0MemoryPairSpec;
}

export interface World0MemoryState {
  readonly cards: readonly World0MemoryCard[];
  readonly flippedIds: readonly string[];
  readonly matchedPairIds: readonly string[];
  readonly isLocked: boolean;
  readonly consecutiveMismatches: number;
  readonly hintPairId: string | null;
  readonly isComplete: boolean;
}

export function createWorld0MemoryState(
  pairs: readonly World0MemoryPairSpec[],
  seed: string,
): World0MemoryState {
  const raw: World0MemoryCard[] = [];
  for (const pair of pairs) {
    raw.push(
      { id: `${pair.id}:word`, pairId: pair.id, kind: 'word', pair },
      { id: `${pair.id}:picture`, pairId: pair.id, kind: 'picture', pair },
    );
  }
  const shuffled = deterministicShuffleWorld0(raw, `w0-mem:${seed}`);
  // Soften adjacent matching pairs once for better gameplay
  for (let i = 0; i < shuffled.length - 1; i++) {
    if (shuffled[i]!.pairId === shuffled[i + 1]!.pairId) {
      for (let j = i + 2; j < shuffled.length; j++) {
        if (shuffled[j]!.pairId !== shuffled[i]!.pairId) {
          const tmp = shuffled[i + 1]!;
          shuffled[i + 1] = shuffled[j]!;
          shuffled[j] = tmp;
          break;
        }
      }
    }
  }
  return {
    cards: shuffled,
    flippedIds: [],
    matchedPairIds: [],
    isLocked: false,
    consecutiveMismatches: 0,
    hintPairId: null,
    isComplete: false,
  };
}

export function tapWorld0MemoryCard(
  state: World0MemoryState,
  cardId: string,
): {
  state: World0MemoryState;
  action: 'ignored' | 'flipped_first' | 'matched' | 'mismatched' | 'completed';
  card?: World0MemoryCard;
} {
  if (state.isLocked || state.isComplete) {
    return { state, action: 'ignored' };
  }
  const card = state.cards.find((c) => c.id === cardId);
  if (!card) return { state, action: 'ignored' };
  if (
    state.matchedPairIds.includes(card.pairId) ||
    state.flippedIds.includes(card.id)
  ) {
    return { state, action: 'ignored' };
  }

  if (state.flippedIds.length === 0) {
    return {
      state: { ...state, flippedIds: [card.id] },
      action: 'flipped_first',
      card,
    };
  }

  const firstId = state.flippedIds[0]!;
  const firstCard = state.cards.find((c) => c.id === firstId);
  if (!firstCard) {
    return { state: { ...state, flippedIds: [card.id] }, action: 'flipped_first', card };
  }

  if (firstCard.pairId === card.pairId && firstCard.kind !== card.kind) {
    const nextMatched = [...state.matchedPairIds, card.pairId];
    const totalPairs = Math.floor(state.cards.length / 2);
    const isComplete = nextMatched.length >= totalPairs;
    return {
      state: {
        ...state,
        flippedIds: [],
        matchedPairIds: nextMatched,
        isLocked: false,
        consecutiveMismatches: 0,
        hintPairId: null,
        isComplete,
      },
      action: isComplete ? 'completed' : 'matched',
      card,
    };
  }

  return {
    state: {
      ...state,
      flippedIds: [firstId, card.id],
      isLocked: true,
    },
    action: 'mismatched',
    card,
  };
}

export function resolveWorld0MemoryMismatch(
  state: World0MemoryState,
): World0MemoryState {
  if (!state.isLocked || state.isComplete) return state;
  const nextMismatches = state.consecutiveMismatches + 1;
  let nextHintPairId = state.hintPairId;
  if (nextMismatches >= WORLD0_MEMORY_HINT_MISMATCH_THRESHOLD) {
    const unmatched = state.cards.find(
      (c) => !state.matchedPairIds.includes(c.pairId),
    );
    nextHintPairId = unmatched?.pairId ?? null;
  }
  return {
    ...state,
    flippedIds: [],
    isLocked: false,
    consecutiveMismatches: nextMismatches,
    hintPairId: nextHintPairId,
  };
}

// ============================================================================
// Pure Mastery Gate State (Lesson 6 — Anti-Guess First-Try Evaluation)
// ============================================================================

export interface World0MasteryGateState {
  readonly questionIndex: number;
  readonly totalQuestions: number;
  readonly minFirstTryCorrect: number;
  readonly hadWrongOnCurrent: boolean;
  readonly wrongCountOnCurrent: number;
  readonly firstTryCorrectCount: number;
  readonly lastTapAtMs: number | null;
  readonly status: 'active' | 'passed' | 'needs_retry';
}

export function createWorld0MasteryGateState(
  totalQuestions: number = WORLD0_MASTERY_GATE_TOTAL,
  minFirstTryCorrect: number = WORLD0_MASTERY_GATE_MIN_FIRST_TRY,
): World0MasteryGateState {
  return {
    questionIndex: 0,
    totalQuestions,
    minFirstTryCorrect,
    hadWrongOnCurrent: false,
    wrongCountOnCurrent: 0,
    firstTryCorrectCount: 0,
    lastTapAtMs: null,
    status: 'active',
  };
}

export interface World0MasteryTapResult {
  readonly state: World0MasteryGateState;
  readonly action: 'ignored' | 'throttled' | 'wrong' | 'correct' | 'passed' | 'needs_retry';
  readonly chosenOption?: World0PickOption;
  readonly wasFirstTry: boolean;
}

/**
 * Evaluate a tap in Lesson 6's independent mastery check:
 * - Blocks spam-tapping via `WORLD0_TAP_COOLDOWN_MS`.
 * - A wrong tap marks `hadWrongOnCurrent = true` so guessing cannot earn a first-try point.
 * - Completing all questions with `firstTryCorrectCount >= minFirstTryCorrect` (4/5) passes;
 *   otherwise returns `needs_retry` (warm gentle re-practice, never "Game Over").
 */
export function evaluateWorld0MasteryTap(
  state: World0MasteryGateState,
  options: readonly World0PickOption[],
  optionId: string,
  nowMs: number,
): World0MasteryTapResult {
  if (state.status !== 'active') {
    return { state, action: 'ignored', wasFirstTry: false };
  }
  if (
    state.lastTapAtMs !== null &&
    nowMs - state.lastTapAtMs < WORLD0_TAP_COOLDOWN_MS
  ) {
    return { state, action: 'throttled', wasFirstTry: false };
  }

  const chosen = options.find((o) => o.id === optionId);
  if (!chosen) {
    return { state, action: 'ignored', wasFirstTry: false };
  }

  if (!chosen.isTarget) {
    return {
      state: {
        ...state,
        hadWrongOnCurrent: true,
        wrongCountOnCurrent: state.wrongCountOnCurrent + 1,
        lastTapAtMs: nowMs,
      },
      action: 'wrong',
      chosenOption: chosen,
      wasFirstTry: false,
    };
  }

  const wasFirstTry = !state.hadWrongOnCurrent;
  const nextFirstTryCount = state.firstTryCorrectCount + (wasFirstTry ? 1 : 0);
  const nextIndex = state.questionIndex + 1;

  if (nextIndex >= state.totalQuestions) {
    const passed = nextFirstTryCount >= state.minFirstTryCorrect;
    return {
      state: {
        ...state,
        questionIndex: state.totalQuestions - 1,
        hadWrongOnCurrent: false,
        wrongCountOnCurrent: 0,
        firstTryCorrectCount: nextFirstTryCount,
        lastTapAtMs: nowMs,
        status: passed ? 'passed' : 'needs_retry',
      },
      action: passed ? 'passed' : 'needs_retry',
      chosenOption: chosen,
      wasFirstTry,
    };
  }

  return {
    state: {
      ...state,
      questionIndex: nextIndex,
      hadWrongOnCurrent: false,
      wrongCountOnCurrent: 0,
      firstTryCorrectCount: nextFirstTryCount,
      lastTapAtMs: nowMs,
      status: 'active',
    },
    action: 'correct',
    chosenOption: chosen,
    wasFirstTry,
  };
}

/** Helper to compute total interactive steps for the HUD progress bar. */
export function getWorld0LessonTotalSteps(lessonId: World0LessonId): number {
  const lesson = getWorld0Lesson(lessonId);
  let total = 0;
  for (const step of lesson.steps) {
    if (step.kind === 'mastery_gate') {
      total += step.questions.length;
    } else {
      total += 1;
    }
  }
  return Math.max(1, total);
}

// ============================================================================
// Mid-Lesson Resume (sessionStorage) & Uninterruptible Step-Advance Guard
// ============================================================================

export const WORLD0_ACTIVE_STEP_STORAGE_KEY = 'alifbo_world0_active_step_v1';
export const WORLD0_ADVANCE_MAX_WAIT_MS = 2200;

function resolveSessionStorageSafe(storage?: Storage | null): Storage | null {
  if (storage !== undefined) return storage;
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function saveWorld0ActiveStep(
  lessonId: World0LessonId,
  stepIndex: number,
  storage?: Storage | null,
): void {
  const ss = resolveSessionStorageSafe(storage);
  if (!ss) return;
  try {
    const lesson = getWorld0Lesson(lessonId);
    const safeIdx = Math.max(0, Math.min(lesson.steps.length - 1, Math.trunc(stepIndex)));
    ss.setItem(
      WORLD0_ACTIVE_STEP_STORAGE_KEY,
      JSON.stringify({ lessonId, stepIndex: safeIdx }),
    );
  } catch {
    // Ignore storage quota or security errors
  }
}

export function loadWorld0ActiveStep(
  storage?: Storage | null,
): { lessonId: World0LessonId; stepIndex: number } | null {
  const ss = resolveSessionStorageSafe(storage);
  if (!ss) return null;
  try {
    const raw = ss.getItem(WORLD0_ACTIVE_STEP_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { lessonId?: unknown; stepIndex?: unknown };
    if (!isWorld0LessonId(parsed?.lessonId)) return null;
    if (
      typeof parsed.stepIndex !== 'number' ||
      !Number.isInteger(parsed.stepIndex) ||
      parsed.stepIndex < 0
    ) {
      return null;
    }
    const lesson = getWorld0Lesson(parsed.lessonId);
    const safeIdx = Math.min(lesson.steps.length - 1, parsed.stepIndex);
    return { lessonId: parsed.lessonId, stepIndex: safeIdx };
  } catch {
    return null;
  }
}

export function clearWorld0ActiveStep(storage?: Storage | null): void {
  const ss = resolveSessionStorageSafe(storage);
  if (!ss) return;
  try {
    ss.removeItem(WORLD0_ACTIVE_STEP_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export interface World0StepAdvanceGuard {
  /** True while transitioning to the next question/step — extra taps must be ignored. */
  isAdvancing(): boolean;
  /**
   * Schedule an uninterruptible step advance that CANNOT be cancelled by subsequent
   * audio playback, picture clicks, or audio errors, and is capped by `maxWaitMs`.
   */
  schedule(onAdvance: () => void, delayMs: number): boolean;
  /** Cancel only on explicit unmount, exit, or lesson switch. */
  cancelAll(): void;
}

export function createWorld0StepAdvanceGuard(
  maxWaitMs: number = WORLD0_ADVANCE_MAX_WAIT_MS,
): World0StepAdvanceGuard {
  let advancing = false;
  let primaryTimer: ReturnType<typeof setTimeout> | null = null;
  let fallbackTimer: ReturnType<typeof setTimeout> | null = null;

  const clearTimersOnly = () => {
    if (primaryTimer !== null) {
      clearTimeout(primaryTimer);
      primaryTimer = null;
    }
    if (fallbackTimer !== null) {
      clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }
  };

  return {
    isAdvancing: () => advancing,
    schedule: (onAdvance: () => void, delayMs: number) => {
      if (advancing) return false;
      advancing = true;
      let fired = false;
      const fireOnce = () => {
        if (fired) return;
        fired = true;
        clearTimersOnly();
        try {
          onAdvance();
        } finally {
          advancing = false;
        }
      };
      const clampedDelay = Math.max(0, Math.min(delayMs, maxWaitMs));
      primaryTimer = setTimeout(fireOnce, clampedDelay);
      fallbackTimer = setTimeout(fireOnce, maxWaitMs);
      return true;
    },
    cancelAll: () => {
      clearTimersOnly();
      advancing = false;
    },
  };
}
