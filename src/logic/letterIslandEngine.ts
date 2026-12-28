import {
  ALIFBE_LETTERS_29,
  DYNAMIC_WORD_POOL,
  type AlifbeLetterInfo,
} from '../data/curriculum';
import {
  formatReadingText,
  type UzbekScriptMode,
} from '../utils/uzbekScript';

export type LetterIslandMode = 'trace' | 'twins' | 'bridge';

export const LETTER_ISLAND_ASSETS = {
  listening: '/images/games/zukko-listening.webp',
  celebrate: '/images/games/zukko-celebrate.webp',
  hubIslandArt: '/images/worlds/world-3-digraphs.webp',
} as const;

export const TRACE_GRID_SIZE = 28;
export const TRACE_SINGLE_COVERAGE_THRESHOLD = 0.65;
export const TRACE_DIGRAPH_COVERAGE_THRESHOLD = 0.62;
export const TRACE_DEFAULT_BRUSH_RADIUS_NORM = 0.095;

export const TWIN_TAP_COOLDOWN_MS = 250;
export const TWIN_HINT_WRONG_THRESHOLD = 2;

export interface NormPoint {
  readonly x: number;
  readonly y: number;
}

export type TraceGuideStroke = readonly NormPoint[];

export interface TraceLetterTask {
  readonly letterKey: string;
  readonly glyph: string;
  readonly pairDisplay: string;
  readonly exampleWord: string;
  readonly audioSound: string;
  readonly isDigraph: boolean;
  readonly coverageThreshold: number;
  readonly guideStrokes: readonly TraceGuideStroke[];
}

export interface TraceCoverageState {
  readonly gridSize: number;
  readonly targetIndices: readonly number[];
  readonly coveredSet: ReadonlySet<number>;
  readonly coverage: number;
  readonly threshold: number;
  readonly isComplete: boolean;
}

export interface TwinSoundChoice {
  readonly letterKey: string;
  readonly displayLabel: string;
  readonly audioSound: string;
  readonly isTarget: boolean;
}

export interface TwinSoundQuestion {
  readonly id: string;
  readonly pairLabelUz: string;
  readonly target: TwinSoundChoice;
  readonly twinLetterKey: string;
  readonly choices: readonly TwinSoundChoice[];
}

export interface TwinGameState {
  readonly currentIndex: number;
  readonly wrongCountOnCurrent: number;
  readonly hintActive: boolean;
  readonly starsEarned: number;
  readonly lastTapAtMs: number | null;
  readonly isComplete: boolean;
}

export interface TwinTapOutcome {
  readonly state: TwinGameState;
  readonly action: 'ignored' | 'throttled' | 'wrong' | 'correct' | 'completed';
  readonly chosenChoice?: TwinSoundChoice;
}

export interface BridgePairTask {
  readonly id: string;
  readonly letterKey: string;
  readonly legacyGlyph: string;
  readonly newGlyph: string;
  readonly legacyWord: string;
  readonly newWord: string;
  readonly wordImageUrl: string;
  readonly audioSound: string;
  readonly wordAudioUrl: string;
  readonly coverageThreshold: number;
  readonly guideStrokes: readonly TraceGuideStroke[];
}

/** Deterministic FNV-1a 32-bit hash. */
function fnv1a32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Deterministic Mulberry32 PRNG returning values in [0, 1). */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function deterministicShuffle<T>(items: readonly T[], rng: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i]!;
    arr[i] = arr[j]!;
    arr[j] = tmp;
  }
  return arr;
}

const LETTER_MAP: ReadonlyMap<string, AlifbeLetterInfo> = new Map(
  ALIFBE_LETTERS_29.map((entry) => [entry.letter, entry]),
);

const WORD_MAP = new Map(DYNAMIC_WORD_POOL.map((item) => [item.id, item]));

export function getAlifbeLetterOrThrow(letterKey: string): AlifbeLetterInfo {
  const found = LETTER_MAP.get(letterKey);
  if (!found) {
    throw new Error(`Unknown ALIFBE_LETTERS_29 key: ${letterKey}`);
  }
  return found;
}

/**
 * Curated normalized [0..1] guide strokes for animated tracing hints on the
 * HTML5 Canvas. Coordinates match centered `Baloo 2` 800-weight uppercase glyphs.
 */
const TRACE_GUIDE_STROKES_BY_GLYPH: Readonly<Record<string, readonly TraceGuideStroke[]>> = {
  O: [
    [
      { x: 0.5, y: 0.2 },
      { x: 0.3, y: 0.3 },
      { x: 0.25, y: 0.5 },
      { x: 0.3, y: 0.7 },
      { x: 0.5, y: 0.8 },
      { x: 0.7, y: 0.7 },
      { x: 0.75, y: 0.5 },
      { x: 0.7, y: 0.3 },
      { x: 0.5, y: 0.2 },
    ],
  ],
  A: [
    [
      { x: 0.5, y: 0.2 },
      { x: 0.26, y: 0.8 },
    ],
    [
      { x: 0.5, y: 0.2 },
      { x: 0.74, y: 0.8 },
    ],
    [
      { x: 0.35, y: 0.58 },
      { x: 0.65, y: 0.58 },
    ],
  ],
  M: [
    [
      { x: 0.22, y: 0.8 },
      { x: 0.22, y: 0.22 },
      { x: 0.5, y: 0.58 },
      { x: 0.78, y: 0.22 },
      { x: 0.78, y: 0.8 },
    ],
  ],
  N: [
    [
      { x: 0.28, y: 0.8 },
      { x: 0.28, y: 0.22 },
      { x: 0.72, y: 0.8 },
      { x: 0.72, y: 0.22 },
    ],
  ],
  L: [
    [
      { x: 0.32, y: 0.22 },
      { x: 0.32, y: 0.8 },
      { x: 0.7, y: 0.8 },
    ],
  ],
  I: [
    [
      { x: 0.5, y: 0.22 },
      { x: 0.5, y: 0.8 },
    ],
  ],
  T: [
    [
      { x: 0.24, y: 0.24 },
      { x: 0.76, y: 0.24 },
    ],
    [
      { x: 0.5, y: 0.24 },
      { x: 0.5, y: 0.8 },
    ],
  ],
  B: [
    [
      { x: 0.3, y: 0.22 },
      { x: 0.3, y: 0.8 },
    ],
    [
      { x: 0.3, y: 0.22 },
      { x: 0.65, y: 0.28 },
      { x: 0.62, y: 0.48 },
      { x: 0.3, y: 0.5 },
      { x: 0.68, y: 0.58 },
      { x: 0.66, y: 0.76 },
      { x: 0.3, y: 0.8 },
    ],
  ],
  S: [
    [
      { x: 0.68, y: 0.28 },
      { x: 0.5, y: 0.2 },
      { x: 0.32, y: 0.3 },
      { x: 0.36, y: 0.46 },
      { x: 0.64, y: 0.56 },
      { x: 0.68, y: 0.72 },
      { x: 0.5, y: 0.8 },
      { x: 0.3, y: 0.72 },
    ],
  ],
  D: [
    [
      { x: 0.3, y: 0.22 },
      { x: 0.3, y: 0.8 },
    ],
    [
      { x: 0.3, y: 0.22 },
      { x: 0.64, y: 0.3 },
      { x: 0.72, y: 0.51 },
      { x: 0.64, y: 0.72 },
      { x: 0.3, y: 0.8 },
    ],
  ],
  K: [
    [
      { x: 0.3, y: 0.22 },
      { x: 0.3, y: 0.8 },
    ],
    [
      { x: 0.7, y: 0.24 },
      { x: 0.32, y: 0.52 },
      { x: 0.72, y: 0.8 },
    ],
  ],
  R: [
    [
      { x: 0.3, y: 0.22 },
      { x: 0.3, y: 0.8 },
    ],
    [
      { x: 0.3, y: 0.22 },
      { x: 0.66, y: 0.28 },
      { x: 0.64, y: 0.48 },
      { x: 0.3, y: 0.52 },
      { x: 0.7, y: 0.8 },
    ],
  ],
  U: [
    [
      { x: 0.28, y: 0.22 },
      { x: 0.28, y: 0.64 },
      { x: 0.5, y: 0.8 },
      { x: 0.72, y: 0.64 },
      { x: 0.72, y: 0.22 },
    ],
  ],
  E: [
    [
      { x: 0.32, y: 0.22 },
      { x: 0.32, y: 0.8 },
    ],
    [
      { x: 0.32, y: 0.24 },
      { x: 0.7, y: 0.24 },
    ],
    [
      { x: 0.32, y: 0.5 },
      { x: 0.64, y: 0.5 },
    ],
    [
      { x: 0.32, y: 0.78 },
      { x: 0.7, y: 0.78 },
    ],
  ],
  Ö: [
    [
      { x: 0.5, y: 0.3 },
      { x: 0.32, y: 0.38 },
      { x: 0.28, y: 0.56 },
      { x: 0.32, y: 0.74 },
      { x: 0.5, y: 0.82 },
      { x: 0.68, y: 0.74 },
      { x: 0.72, y: 0.56 },
      { x: 0.68, y: 0.38 },
      { x: 0.5, y: 0.3 },
    ],
    [
      { x: 0.4, y: 0.18 },
      { x: 0.6, y: 0.18 },
    ],
  ],
  Ğ: [
    [
      { x: 0.68, y: 0.38 },
      { x: 0.5, y: 0.3 },
      { x: 0.3, y: 0.42 },
      { x: 0.3, y: 0.68 },
      { x: 0.52, y: 0.82 },
      { x: 0.7, y: 0.72 },
      { x: 0.7, y: 0.58 },
      { x: 0.54, y: 0.58 },
    ],
    [
      { x: 0.38, y: 0.17 },
      { x: 0.5, y: 0.22 },
      { x: 0.62, y: 0.17 },
    ],
  ],
  Ş: [
    [
      { x: 0.66, y: 0.28 },
      { x: 0.5, y: 0.2 },
      { x: 0.34, y: 0.3 },
      { x: 0.38, y: 0.44 },
      { x: 0.64, y: 0.54 },
      { x: 0.66, y: 0.68 },
      { x: 0.5, y: 0.74 },
      { x: 0.32, y: 0.68 },
    ],
    [
      { x: 0.5, y: 0.76 },
      { x: 0.5, y: 0.88 },
    ],
  ],
  Ç: [
    [
      { x: 0.68, y: 0.3 },
      { x: 0.5, y: 0.2 },
      { x: 0.32, y: 0.34 },
      { x: 0.3, y: 0.52 },
      { x: 0.36, y: 0.68 },
      { x: 0.52, y: 0.74 },
      { x: 0.68, y: 0.66 },
    ],
    [
      { x: 0.5, y: 0.76 },
      { x: 0.5, y: 0.88 },
    ],
  ],
};

const FALLBACK_GUIDE_STROKES: readonly TraceGuideStroke[] = [
  [
    { x: 0.3, y: 0.25 },
    { x: 0.3, y: 0.75 },
    { x: 0.7, y: 0.75 },
  ],
];

export function resolveTraceGuideStrokes(glyph: string): readonly TraceGuideStroke[] {
  const upper = glyph.trim().toUpperCase();
  return TRACE_GUIDE_STROKES_BY_GLYPH[upper] ?? FALLBACK_GUIDE_STROKES;
}

/** Beginner-friendly starter pool for 5 y/o kids (vowels + clear early consonants). */
const BEGINNER_TRACE_POOL_KEYS: readonly string[] = [
  'O',
  'A',
  'M',
  'N',
  'L',
  'I',
  'T',
  'B',
  'S',
  'D',
  'K',
  'R',
  'U',
  'E',
];

/** Build a deterministic 5-letter tracing round for Mode 1 («Harfni chiz»). */
export function buildTraceRoundLetters(
  seed: string,
  scriptMode: UzbekScriptMode,
  count = 5,
): TraceLetterTask[] {
  const rng = mulberry32(fnv1a32(`island-trace:${seed}:${scriptMode}`));
  const shuffled = deterministicShuffle(BEGINNER_TRACE_POOL_KEYS, rng);
  const pickedKeys = shuffled.slice(0, Math.max(1, Math.min(count, shuffled.length)));

  return pickedKeys.map((key) => {
    const info = getAlifbeLetterOrThrow(key);
    const rawUpper = info.display.split(' ')[0] ?? info.letter;
    const glyph = formatReadingText(rawUpper, scriptMode);
    const isDigraph = glyph.length > 1;
    return {
      letterKey: info.letter,
      glyph,
      pairDisplay: formatReadingText(info.display, scriptMode),
      exampleWord: formatReadingText(info.exampleWord, scriptMode),
      audioSound: info.audioSound,
      isDigraph,
      coverageThreshold: isDigraph
        ? TRACE_DIGRAPH_COVERAGE_THRESHOLD
        : TRACE_SINGLE_COVERAGE_THRESHOLD,
      guideStrokes: resolveTraceGuideStrokes(glyph),
    };
  });
}

/** Build an initial pure coverage state from a boolean grid (`gridSize * gridSize`). */
export function createTraceCoverageState(
  targetMask: readonly boolean[],
  gridSize: number = TRACE_GRID_SIZE,
  threshold: number = TRACE_SINGLE_COVERAGE_THRESHOLD,
): TraceCoverageState {
  const targetIndices: number[] = [];
  const maxLen = Math.min(targetMask.length, gridSize * gridSize);
  for (let i = 0; i < maxLen; i++) {
    if (targetMask[i]) {
      targetIndices.push(i);
    }
  }
  return {
    gridSize,
    targetIndices,
    coveredSet: new Set<number>(),
    coverage: 0,
    threshold,
    isComplete: false,
  };
}

/**
 * Apply a brush stroke segment (normalized `[0..1]` coordinates) against the
 * target letter mask. Only target letter cells inside `brushRadiusNorm` are
 * counted — scribbling in empty margins never inflates coverage.
 */
export function applyTraceBrushStroke(
  state: TraceCoverageState,
  from: NormPoint,
  to: NormPoint,
  brushRadiusNorm: number = TRACE_DEFAULT_BRUSH_RADIUS_NORM,
): TraceCoverageState {
  if (state.targetIndices.length === 0) {
    return state;
  }

  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dist = Math.hypot(dx, dy);
  const stepSize = Math.max(0.015, brushRadiusNorm * 0.4);
  const steps = Math.max(1, Math.ceil(dist / stepSize));
  const radiusSq = brushRadiusNorm * brushRadiusNorm;

  const nextCovered = new Set<number>(state.coveredSet);
  const g = state.gridSize;
  let added = false;

  for (const idx of state.targetIndices) {
    if (nextCovered.has(idx)) continue;
    const cellX = ((idx % g) + 0.5) / g;
    const cellY = (Math.floor(idx / g) + 0.5) / g;

    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const px = from.x + dx * t;
      const py = from.y + dy * t;
      const ddx = cellX - px;
      const ddy = cellY - py;
      if (ddx * ddx + ddy * ddy <= radiusSq) {
        nextCovered.add(idx);
        added = true;
        break;
      }
    }
  }

  if (!added) {
    return state;
  }

  const coverage = nextCovered.size / state.targetIndices.length;
  return {
    ...state,
    coveredSet: nextCovered,
    coverage,
    isComplete: coverage >= state.threshold,
  };
}

/**
 * Find the next uncovered region of the letter (top-to-bottom, left-to-right)
 * so the UI can gently pulse a guide dot if the child stops partway.
 */
export function findNextUncoveredHintPoint(state: TraceCoverageState): NormPoint | null {
  if (state.isComplete || state.targetIndices.length === 0) {
    return null;
  }
  const g = state.gridSize;
  for (const idx of state.targetIndices) {
    if (!state.coveredSet.has(idx)) {
      return {
        x: ((idx % g) + 0.5) / g,
        y: (Math.floor(idx / g) + 0.5) / g,
      };
    }
  }
  return null;
}

/**
 * 6 canonical Uzbek phonetically confusable twin pairs for Mode 2 («Egizak tovushlar»).
 * Every key maps directly to `ALIFBE_LETTERS_29` (`audioSound` verified on disk).
 */
export const TWIN_SOUND_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['O', "O'"],
  ['G', "G'"],
  ['S', 'SH'],
  ['CH', 'J'],
  ['B', 'P'],
  ['D', 'T'],
];

const ALL_TWIN_POOL_KEYS: readonly string[] = TWIN_SOUND_PAIRS.flatMap(([a, b]) => [a, b]);

/**
 * Build 6 deterministic audio-visual discrimination questions for «Egizak tovushlar».
 * Each question presents 4 large cards (2×2 grid): the target sound, its confusable
 * twin (guaranteed), and 2 distinct distractors, with anti-streak slot placement.
 */
export function buildTwinSoundRounds(
  seed: string,
  scriptMode: UzbekScriptMode,
): TwinSoundQuestion[] {
  const rng = mulberry32(fnv1a32(`island-twins:${seed}:${scriptMode}`));
  const orderedPairs = deterministicShuffle(TWIN_SOUND_PAIRS, rng);

  let prevCorrectSlot = -1;
  let sameSlotStreak = 0;

  return orderedPairs.map(([aKey, bKey], idx) => {
    const pickFirst = rng() < 0.5;
    const targetKey = pickFirst ? aKey : bKey;
    const twinKey = pickFirst ? bKey : aKey;

    const targetInfo = getAlifbeLetterOrThrow(targetKey);
    const twinInfo = getAlifbeLetterOrThrow(twinKey);

    const otherCandidates = deterministicShuffle(
      ALL_TWIN_POOL_KEYS.filter((k) => k !== targetKey && k !== twinKey),
      rng,
    );
    const distractors = otherCandidates.slice(0, 2).map((k) => getAlifbeLetterOrThrow(k));

    const toChoice = (info: AlifbeLetterInfo, isTarget: boolean): TwinSoundChoice => {
      const rawUpper = info.display.split(' ')[0] ?? info.letter;
      return {
        letterKey: info.letter,
        displayLabel: formatReadingText(rawUpper, scriptMode),
        audioSound: info.audioSound,
        isTarget,
      };
    };

    const targetChoice = toChoice(targetInfo, true);
    const rawChoices: TwinSoundChoice[] = [
      targetChoice,
      toChoice(twinInfo, false),
      ...distractors.map((d) => toChoice(d, false)),
    ];

    let shuffled = deterministicShuffle(rawChoices, rng);
    let targetSlot = shuffled.findIndex((c) => c.isTarget);

    // Anti-streak: never let the correct answer sit in the same slot 3 times in a row
    if (targetSlot === prevCorrectSlot && sameSlotStreak >= 1) {
      const altSlot = (targetSlot + 1 + Math.floor(rng() * 3)) % shuffled.length;
      const tmp = shuffled[altSlot]!;
      shuffled[altSlot] = shuffled[targetSlot]!;
      shuffled[targetSlot] = tmp;
      targetSlot = altSlot;
    }

    if (targetSlot === prevCorrectSlot) {
      sameSlotStreak += 1;
    } else {
      sameSlotStreak = 0;
      prevCorrectSlot = targetSlot;
    }

    const pairA = formatReadingText(
      getAlifbeLetterOrThrow(aKey).display.split(' ')[0] ?? aKey,
      scriptMode,
    );
    const pairB = formatReadingText(
      getAlifbeLetterOrThrow(bKey).display.split(' ')[0] ?? bKey,
      scriptMode,
    );

    return {
      id: `twin-${idx}-${targetKey}`,
      pairLabelUz: `${pairA} / ${pairB}`,
      target: targetChoice,
      twinLetterKey: twinKey,
      choices: shuffled,
    };
  });
}

export function createInitialTwinGameState(): TwinGameState {
  return {
    currentIndex: 0,
    wrongCountOnCurrent: 0,
    hintActive: false,
    starsEarned: 0,
    lastTapAtMs: null,
    isComplete: false,
  };
}

/**
 * Evaluate a child's card tap in «Egizak tovushlar» with strict 250ms anti-spam
 * protection and non-punitive 2-wrong gentle hint escalation.
 */
export function evaluateTwinAnswerTap(
  state: TwinGameState,
  questions: readonly TwinSoundQuestion[],
  chosenLetterKey: string,
  nowMs: number,
): TwinTapOutcome {
  if (state.isComplete) {
    return { state, action: 'ignored' };
  }

  const question = questions[state.currentIndex];
  if (!question) {
    return { state, action: 'ignored' };
  }

  if (state.lastTapAtMs !== null && nowMs - state.lastTapAtMs < TWIN_TAP_COOLDOWN_MS) {
    return { state, action: 'throttled' };
  }

  const chosenChoice = question.choices.find((c) => c.letterKey === chosenLetterKey);
  if (!chosenChoice) {
    return { state, action: 'ignored' };
  }

  if (chosenChoice.isTarget) {
    const nextIndex = state.currentIndex + 1;
    const isComplete = nextIndex >= questions.length;
    return {
      state: {
        currentIndex: isComplete ? state.currentIndex : nextIndex,
        wrongCountOnCurrent: 0,
        hintActive: false,
        starsEarned: state.starsEarned + 1,
        lastTapAtMs: nowMs,
        isComplete,
      },
      action: isComplete ? 'completed' : 'correct',
      chosenChoice,
    };
  }

  const nextWrong = state.wrongCountOnCurrent + 1;
  return {
    state: {
      ...state,
      wrongCountOnCurrent: nextWrong,
      hintActive: nextWrong >= TWIN_HINT_WRONG_THRESHOLD,
      lastTapAtMs: nowMs,
    },
    action: 'wrong',
    chosenChoice,
  };
}

interface BridgeSeedSpec {
  readonly id: string;
  readonly letterKey: string;
  readonly legacyGlyph: string;
  readonly newGlyph: string;
  readonly wordId: string;
  readonly wordImageUrl: string;
}

const BRIDGE_SEED_SPECS: readonly BridgeSeedSpec[] = [
  {
    id: 'bridge-o',
    letterKey: "O'",
    legacyGlyph: 'Oʻ',
    newGlyph: 'Ö',
    wordId: 'ordak',
    wordImageUrl: '/images/words/ordak.webp',
  },
  {
    id: 'bridge-g',
    letterKey: "G'",
    legacyGlyph: 'Gʻ',
    newGlyph: 'Ğ',
    wordId: 'goz',
    wordImageUrl: '/images/words/goz.webp',
  },
  {
    id: 'bridge-sh',
    letterKey: 'SH',
    legacyGlyph: 'Sh',
    newGlyph: 'Ş',
    wordId: 'shar',
    wordImageUrl: '/images/words/shar.webp',
  },
  {
    id: 'bridge-ch',
    letterKey: 'CH',
    legacyGlyph: 'Ch',
    newGlyph: 'Ç',
    wordId: 'choynak',
    wordImageUrl: '/images/words/choynak.webp',
  },
];

/**
 * Build the 4 canonical Old ↔ New Uzbek Latin bridge tasks
 * (`Oʻ↔Ö`, `Gʻ↔Ğ`, `Sh↔Ş`, `Ch↔Ç`) without mutating global `scriptMode`.
 */
export function buildBridgePairTasks(): BridgePairTask[] {
  return BRIDGE_SEED_SPECS.map((spec) => {
    const letterInfo = getAlifbeLetterOrThrow(spec.letterKey);
    const wordItem = WORD_MAP.get(spec.wordId);
    const rawWord = wordItem?.text ?? letterInfo.exampleWord;
    const legacyWord = rawWord.replace(/['’‘ʻʼ`´]/g, 'ʻ');
    const newWord = formatReadingText(rawWord, 'new_2027');
    const wordAudioUrl = wordItem?.audioSound ?? letterInfo.audioSound;

    return {
      id: spec.id,
      letterKey: spec.letterKey,
      legacyGlyph: spec.legacyGlyph,
      newGlyph: spec.newGlyph,
      legacyWord,
      newWord,
      wordImageUrl: spec.wordImageUrl,
      audioSound: letterInfo.audioSound,
      wordAudioUrl,
      coverageThreshold: TRACE_SINGLE_COVERAGE_THRESHOLD,
      guideStrokes: resolveTraceGuideStrokes(spec.newGlyph),
    };
  });
}
