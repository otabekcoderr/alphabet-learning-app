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
export const TRACE_SINGLE_COVERAGE_THRESHOLD = 0.82;
export const TRACE_DIGRAPH_COVERAGE_THRESHOLD = 0.78;
export const TRACE_COMPONENT_COVERAGE_THRESHOLD = 0.6;
/** Logical brush radius (~17.4px on a 280px logical canvas) — proportional to glyph stroke width. */
export const TRACE_DEFAULT_BRUSH_RADIUS_NORM = 0.062;

export const TWIN_TAP_COOLDOWN_MS = 250;
export const TWIN_HINT_WRONG_THRESHOLD = 2;

export interface NormPoint {
  readonly x: number;
  readonly y: number;
}

export interface NormInkBox {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export type TraceGuideStroke = readonly NormPoint[];

export interface TraceMaskComponent {
  readonly id: number;
  readonly indices: readonly number[];
  readonly centroid: NormPoint;
}

export interface TraceLetterTask {
  readonly letterKey: string;
  readonly glyph: string;
  readonly pairDisplay: string;
  readonly exampleWord: string;
  readonly audioSound: string;
  readonly wordAudioUrl: string;
  readonly wordImageUrl: string;
  readonly isDigraph: boolean;
  readonly coverageThreshold: number;
  readonly guideStrokes: readonly TraceGuideStroke[];
}

export interface TraceCoverageState {
  readonly gridSize: number;
  readonly targetIndices: readonly number[];
  readonly targetSet: ReadonlySet<number>;
  readonly components: readonly TraceMaskComponent[];
  readonly coveredSet: ReadonlySet<number>;
  readonly coverage: number;
  readonly threshold: number;
  readonly componentThreshold: number;
  readonly allComponentsCovered: boolean;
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
 * Curated glyph-local `[0..1]` guide strokes (relative to each glyph's real
 * non-transparent ink bounding box). Multi-part diacritic glyphs (`Ö`, `Ğ`, `Ş`, `Ç`)
 * define separate strokes in pedagogical writing order (main body first, then accents).
 */
const TRACE_GUIDE_STROKES_BY_GLYPH: Readonly<Record<string, readonly TraceGuideStroke[]>> = {
  O: [
    [
      { x: 0.5, y: 0.08 },
      { x: 0.16, y: 0.24 },
      { x: 0.1, y: 0.5 },
      { x: 0.16, y: 0.76 },
      { x: 0.5, y: 0.92 },
      { x: 0.84, y: 0.76 },
      { x: 0.9, y: 0.5 },
      { x: 0.84, y: 0.24 },
      { x: 0.5, y: 0.08 },
    ],
  ],
  A: [
    [
      { x: 0.5, y: 0.08 },
      { x: 0.14, y: 0.92 },
    ],
    [
      { x: 0.5, y: 0.08 },
      { x: 0.86, y: 0.92 },
    ],
    [
      { x: 0.28, y: 0.66 },
      { x: 0.72, y: 0.66 },
    ],
  ],
  M: [
    [
      { x: 0.1, y: 0.92 },
      { x: 0.12, y: 0.1 },
      { x: 0.5, y: 0.66 },
      { x: 0.88, y: 0.1 },
      { x: 0.9, y: 0.92 },
    ],
  ],
  N: [
    [
      { x: 0.14, y: 0.92 },
      { x: 0.14, y: 0.08 },
      { x: 0.86, y: 0.92 },
      { x: 0.86, y: 0.08 },
    ],
  ],
  L: [
    [
      { x: 0.16, y: 0.08 },
      { x: 0.16, y: 0.9 },
      { x: 0.88, y: 0.9 },
    ],
  ],
  I: [
    [
      { x: 0.5, y: 0.08 },
      { x: 0.5, y: 0.92 },
    ],
  ],
  T: [
    [
      { x: 0.08, y: 0.1 },
      { x: 0.92, y: 0.1 },
    ],
    [
      { x: 0.5, y: 0.1 },
      { x: 0.5, y: 0.92 },
    ],
  ],
  B: [
    [
      { x: 0.14, y: 0.08 },
      { x: 0.14, y: 0.92 },
    ],
    [
      { x: 0.14, y: 0.1 },
      { x: 0.78, y: 0.18 },
      { x: 0.76, y: 0.44 },
      { x: 0.14, y: 0.48 },
      { x: 0.84, y: 0.58 },
      { x: 0.82, y: 0.84 },
      { x: 0.14, y: 0.9 },
    ],
  ],
  S: [
    [
      { x: 0.82, y: 0.18 },
      { x: 0.5, y: 0.08 },
      { x: 0.18, y: 0.22 },
      { x: 0.24, y: 0.44 },
      { x: 0.76, y: 0.58 },
      { x: 0.82, y: 0.8 },
      { x: 0.5, y: 0.92 },
      { x: 0.14, y: 0.82 },
    ],
  ],
  D: [
    [
      { x: 0.14, y: 0.08 },
      { x: 0.14, y: 0.92 },
    ],
    [
      { x: 0.14, y: 0.1 },
      { x: 0.72, y: 0.2 },
      { x: 0.88, y: 0.5 },
      { x: 0.72, y: 0.8 },
      { x: 0.14, y: 0.9 },
    ],
  ],
  K: [
    [
      { x: 0.14, y: 0.08 },
      { x: 0.14, y: 0.92 },
    ],
    [
      { x: 0.84, y: 0.1 },
      { x: 0.2, y: 0.52 },
      { x: 0.86, y: 0.92 },
    ],
  ],
  R: [
    [
      { x: 0.14, y: 0.08 },
      { x: 0.14, y: 0.92 },
    ],
    [
      { x: 0.14, y: 0.1 },
      { x: 0.78, y: 0.18 },
      { x: 0.78, y: 0.46 },
      { x: 0.14, y: 0.52 },
      { x: 0.84, y: 0.92 },
    ],
  ],
  U: [
    [
      { x: 0.14, y: 0.08 },
      { x: 0.14, y: 0.72 },
      { x: 0.5, y: 0.92 },
      { x: 0.86, y: 0.72 },
      { x: 0.86, y: 0.08 },
    ],
  ],
  E: [
    [
      { x: 0.16, y: 0.08 },
      { x: 0.16, y: 0.92 },
    ],
    [
      { x: 0.16, y: 0.1 },
      { x: 0.86, y: 0.1 },
    ],
    [
      { x: 0.16, y: 0.5 },
      { x: 0.78, y: 0.5 },
    ],
    [
      { x: 0.16, y: 0.9 },
      { x: 0.88, y: 0.9 },
    ],
  ],
  Ö: [
    // Stroke 1: Main O ring
    [
      { x: 0.5, y: 0.26 },
      { x: 0.16, y: 0.4 },
      { x: 0.1, y: 0.62 },
      { x: 0.16, y: 0.84 },
      { x: 0.5, y: 0.94 },
      { x: 0.84, y: 0.84 },
      { x: 0.9, y: 0.62 },
      { x: 0.84, y: 0.4 },
      { x: 0.5, y: 0.26 },
    ],
    // Stroke 2: Left umlaut dot
    [
      { x: 0.34, y: 0.07 },
      { x: 0.34, y: 0.13 },
    ],
    // Stroke 3: Right umlaut dot
    [
      { x: 0.66, y: 0.07 },
      { x: 0.66, y: 0.13 },
    ],
  ],
  Ğ: [
    // Stroke 1: Main G curve
    [
      { x: 0.84, y: 0.34 },
      { x: 0.52, y: 0.25 },
      { x: 0.16, y: 0.4 },
      { x: 0.12, y: 0.64 },
      { x: 0.22, y: 0.86 },
      { x: 0.54, y: 0.94 },
      { x: 0.86, y: 0.84 },
      { x: 0.86, y: 0.62 },
      { x: 0.56, y: 0.62 },
    ],
    // Stroke 2: Top breve arc
    [
      { x: 0.28, y: 0.06 },
      { x: 0.5, y: 0.14 },
      { x: 0.72, y: 0.06 },
    ],
  ],
  Ş: [
    // Stroke 1: Main S curve
    [
      { x: 0.82, y: 0.14 },
      { x: 0.5, y: 0.06 },
      { x: 0.18, y: 0.18 },
      { x: 0.24, y: 0.38 },
      { x: 0.76, y: 0.5 },
      { x: 0.82, y: 0.68 },
      { x: 0.5, y: 0.78 },
      { x: 0.16, y: 0.7 },
    ],
    // Stroke 2: Bottom cedilla
    [
      { x: 0.52, y: 0.82 },
      { x: 0.56, y: 0.92 },
      { x: 0.44, y: 0.95 },
    ],
  ],
  Ç: [
    // Stroke 1: Main C curve
    [
      { x: 0.86, y: 0.18 },
      { x: 0.54, y: 0.06 },
      { x: 0.18, y: 0.22 },
      { x: 0.12, y: 0.44 },
      { x: 0.2, y: 0.68 },
      { x: 0.54, y: 0.78 },
      { x: 0.86, y: 0.68 },
    ],
    // Stroke 2: Bottom cedilla
    [
      { x: 0.52, y: 0.82 },
      { x: 0.56, y: 0.92 },
      { x: 0.44, y: 0.95 },
    ],
  ],
};

const FALLBACK_GUIDE_STROKES: readonly TraceGuideStroke[] = [
  [
    { x: 0.2, y: 0.15 },
    { x: 0.2, y: 0.85 },
    { x: 0.8, y: 0.85 },
  ],
];

export function resolveTraceGuideStrokes(glyph: string): readonly TraceGuideStroke[] {
  const upper = glyph.trim().toUpperCase();
  return TRACE_GUIDE_STROKES_BY_GLYPH[upper] ?? FALLBACK_GUIDE_STROKES;
}

/** All 14 beginner trace letters mapped to verified `DYNAMIC_WORD_POOL` example words (never defective `letter_l`/`letter_r`). */
export const BEGINNER_TRACE_SPECS: ReadonlyArray<{
  readonly letterKey: string;
  readonly wordId: string;
}> = [
  { letterKey: 'O', wordId: 'olma' },
  { letterKey: 'A', wordId: 'anor' },
  { letterKey: 'M', wordId: 'mushuk' },
  { letterKey: 'N', wordId: 'non' },
  { letterKey: 'L', wordId: 'lola' },
  { letterKey: 'I', wordId: 'ilon' },
  { letterKey: 'T', wordId: 'tulki' },
  { letterKey: 'B', wordId: 'bola' },
  { letterKey: 'S', wordId: 'sabzi' },
  { letterKey: 'D', wordId: 'dada' },
  { letterKey: 'K', wordId: 'kitob' },
  { letterKey: 'R', wordId: 'robot' },
  { letterKey: 'U', wordId: 'uzum' },
  { letterKey: 'E', wordId: 'eshik' },
];

/** Build a deterministic 5-letter tracing round for Mode 1 («Harfni chiz»). */
export function buildTraceRoundLetters(
  seed: string,
  scriptMode: UzbekScriptMode,
  count = 5,
): TraceLetterTask[] {
  const rng = mulberry32(fnv1a32(`island-trace:${seed}:${scriptMode}`));
  const shuffled = deterministicShuffle(BEGINNER_TRACE_SPECS, rng);
  const pickedSpecs = shuffled.slice(0, Math.max(1, Math.min(count, shuffled.length)));

  return pickedSpecs.map(({ letterKey, wordId }) => {
    const info = getAlifbeLetterOrThrow(letterKey);
    const wordItem = WORD_MAP.get(wordId);
    const rawUpper = info.display.split(' ')[0] ?? info.letter;
    const glyph = formatReadingText(rawUpper, scriptMode);
    const isDigraph = glyph.length > 1;
    const wordAudioUrl = wordItem?.audioSound ?? info.audioSound;
    const wordText = wordItem?.text ?? info.exampleWord;

    return {
      letterKey: info.letter,
      glyph,
      pairDisplay: formatReadingText(info.display, scriptMode),
      exampleWord: formatReadingText(wordText, scriptMode),
      audioSound: info.audioSound,
      wordAudioUrl,
      wordImageUrl: `/images/words/${wordId}.webp`,
      isDigraph,
      coverageThreshold: isDigraph
        ? TRACE_DIGRAPH_COVERAGE_THRESHOLD
        : TRACE_SINGLE_COVERAGE_THRESHOLD,
      guideStrokes: resolveTraceGuideStrokes(glyph),
    };
  });
}

/**
 * Extract 8-connected components from a `gridSize × gridSize` boolean glyph mask.
 * Used to guarantee multi-part glyphs (`Ö` ring + 2 dots, `Ğ` + breve, `Ş/Ç` + cedilla)
 * require EVERY component to be traced before completion.
 */
export function extractConnectedComponents(
  targetMask: readonly boolean[],
  gridSize: number = TRACE_GRID_SIZE,
): TraceMaskComponent[] {
  const maxLen = Math.min(targetMask.length, gridSize * gridSize);
  const visited = new Uint8Array(maxLen);
  const rawComponents: number[][] = [];

  for (let start = 0; start < maxLen; start++) {
    if (!targetMask[start] || visited[start]) continue;

    const queue: number[] = [start];
    visited[start] = 1;
    const indices: number[] = [];

    let head = 0;
    while (head < queue.length) {
      const idx = queue[head++]!;
      indices.push(idx);
      const row = Math.floor(idx / gridSize);
      const col = idx % gridSize;

      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          const nr = row + dr;
          const nc = col + dc;
          if (nr < 0 || nr >= gridSize || nc < 0 || nc >= gridSize) continue;
          const nIdx = nr * gridSize + nc;
          if (nIdx < maxLen && targetMask[nIdx] && !visited[nIdx]) {
            visited[nIdx] = 1;
            queue.push(nIdx);
          }
        }
      }
    }

    rawComponents.push(indices);
  }

  // Drop isolated 1-cell anti-aliasing specks only when real >=2-cell components exist
  const hasRealComponent = rawComponents.some((c) => c.length >= 2);
  const filtered = hasRealComponent
    ? rawComponents.filter((c) => c.length >= 2)
    : rawComponents;

  return filtered.map((indices, id) => {
    let sumX = 0;
    let sumY = 0;
    for (const idx of indices) {
      sumX += ((idx % gridSize) + 0.5) / gridSize;
      sumY += (Math.floor(idx / gridSize) + 0.5) / gridSize;
    }
    return {
      id,
      indices,
      centroid: {
        x: sumX / indices.length,
        y: sumY / indices.length,
      },
    };
  });
}

/** Check whether a normalized `[0..1]` point lies inside a masked glyph cell. */
export function isPointInTraceMask(
  pt: NormPoint,
  targetSet: ReadonlySet<number>,
  gridSize: number = TRACE_GRID_SIZE,
): boolean {
  const col = Math.max(0, Math.min(gridSize - 1, Math.floor(pt.x * gridSize)));
  const row = Math.max(0, Math.min(gridSize - 1, Math.floor(pt.y * gridSize)));
  return targetSet.has(row * gridSize + col);
}

/**
 * Snap any normalized `[0..1]` point onto the nearest true cell in `targetIndices`
 * (preferring interior cells when equidistant) so guide indicators NEVER drift
 * even 1px outside the rendered letter stroke.
 */
export function snapPointToMask(
  pt: NormPoint,
  targetIndices: readonly number[],
  gridSize: number = TRACE_GRID_SIZE,
): NormPoint {
  if (targetIndices.length === 0) {
    return pt;
  }

  let bestIdx = targetIndices[0]!;
  let bestDistSq = Number.POSITIVE_INFINITY;

  for (const idx of targetIndices) {
    const cx = ((idx % gridSize) + 0.5) / gridSize;
    const cy = (Math.floor(idx / gridSize) + 0.5) / gridSize;
    const dx = cx - pt.x;
    const dy = cy - pt.y;
    const dSq = dx * dx + dy * dy;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestIdx = idx;
    }
  }

  return {
    x: ((bestIdx % gridSize) + 0.5) / gridSize,
    y: (Math.floor(bestIdx / gridSize) + 0.5) / gridSize,
  };
}

/**
 * Map glyph-local `[0..1]` guide strokes into the canvas's measured `inkBox`
 * and densely snap every sampled point onto real glyph mask cells (`alpha > 128`).
 */
export function buildSnappedGuideStrokes(
  localStrokes: readonly TraceGuideStroke[],
  inkBox: NormInkBox,
  targetIndices: readonly number[],
  gridSize: number = TRACE_GRID_SIZE,
): TraceGuideStroke[] {
  const boxW = Math.max(0.05, inkBox.right - inkBox.left);
  const boxH = Math.max(0.05, inkBox.bottom - inkBox.top);

  return localStrokes.map((stroke) => {
    const mapped = stroke.map((pt) => ({
      x: inkBox.left + pt.x * boxW,
      y: inkBox.top + pt.y * boxH,
    }));

    if (targetIndices.length === 0) {
      return mapped;
    }

    const snappedPoints: NormPoint[] = [];
    for (let i = 0; i < mapped.length; i++) {
      const curr = mapped[i]!;
      if (i === 0) {
        snappedPoints.push(snapPointToMask(curr, targetIndices, gridSize));
        continue;
      }
      const prev = mapped[i - 1]!;
      const dist = Math.hypot(curr.x - prev.x, curr.y - prev.y);
      const subSteps = Math.max(1, Math.ceil(dist / (0.85 / gridSize)));
      for (let s = 1; s <= subSteps; s++) {
        const t = s / subSteps;
        const interp: NormPoint = {
          x: prev.x + (curr.x - prev.x) * t,
          y: prev.y + (curr.y - prev.y) * t,
        };
        const snapped = snapPointToMask(interp, targetIndices, gridSize);
        const last = snappedPoints[snappedPoints.length - 1];
        if (!last || Math.hypot(snapped.x - last.x, snapped.y - last.y) > 0.001) {
          snappedPoints.push(snapped);
        }
      }
    }

    // Ensure at least 2 points for single-dot strokes so demo trail renders visibly
    if (snappedPoints.length === 1) {
      snappedPoints.push(snappedPoints[0]!);
    }
    return snappedPoints;
  });
}

/** Build an initial pure coverage state from a boolean grid (`gridSize * gridSize`). */
export function createTraceCoverageState(
  targetMask: readonly boolean[],
  gridSize: number = TRACE_GRID_SIZE,
  threshold: number = TRACE_SINGLE_COVERAGE_THRESHOLD,
  componentThreshold: number = TRACE_COMPONENT_COVERAGE_THRESHOLD,
): TraceCoverageState {
  const components = extractConnectedComponents(targetMask, gridSize);
  const targetIndices: number[] = [];
  for (const comp of components) {
    for (const idx of comp.indices) {
      targetIndices.push(idx);
    }
  }
  return {
    gridSize,
    targetIndices,
    targetSet: new Set<number>(targetIndices),
    components,
    coveredSet: new Set<number>(),
    coverage: 0,
    threshold,
    componentThreshold,
    allComponentsCovered: false,
    isComplete: false,
  };
}

/**
 * Apply a brush stroke segment (normalized `[0..1]` coordinates) against the
 * target letter mask. Completion requires BOTH:
 * 1) overall coverage `>= state.threshold` (`82%` / `78%`), AND
 * 2) EVERY connected component covered `>= state.componentThreshold` (`60%`).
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
  const stepSize = Math.max(0.012, brushRadiusNorm * 0.35);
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
  const allComponentsCovered =
    state.components.length > 0 &&
    state.components.every((comp) => {
      let hit = 0;
      for (const idx of comp.indices) {
        if (nextCovered.has(idx)) hit += 1;
      }
      return hit / comp.indices.length >= state.componentThreshold;
    });

  return {
    ...state,
    coveredSet: nextCovered,
    coverage,
    allComponentsCovered,
    isComplete: coverage >= state.threshold && allComponentsCovered,
  };
}

/**
 * Find the next uncovered hint point inside the glyph mask.
 * Prioritizes any incomplete connected component (e.g., missed umlaut dots on `Ö`
 * or breve on `Ğ`), snapping strictly onto an uncovered cell of that component.
 */
export function findNextUncoveredHintPoint(state: TraceCoverageState): NormPoint | null {
  if (state.isComplete || state.targetIndices.length === 0) {
    return null;
  }
  const g = state.gridSize;

  // Prefer the least-covered incomplete component (so missed dots/accents get immediate guidance)
  let worstComp: TraceMaskComponent | null = null;
  let worstRatio = Number.POSITIVE_INFINITY;

  for (const comp of state.components) {
    let hit = 0;
    for (const idx of comp.indices) {
      if (state.coveredSet.has(idx)) hit += 1;
    }
    const ratio = hit / comp.indices.length;
    if (ratio < state.componentThreshold && ratio < worstRatio) {
      worstRatio = ratio;
      worstComp = comp;
    }
  }

  if (worstComp) {
    const uncoveredInComp = worstComp.indices.filter((idx) => !state.coveredSet.has(idx));
    if (uncoveredInComp.length > 0) {
      return snapPointToMask(worstComp.centroid, uncoveredInComp, g);
    }
  }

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
