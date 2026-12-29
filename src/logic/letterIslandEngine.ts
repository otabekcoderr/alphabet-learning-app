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
/** Checkpoint spacing along centerline (~9px on a 280px logical canvas). */
export const TRACE_CHECKPOINT_SPACING_NORM = 0.032;
/** Forgiving natural finger radius (~28px on a 280px logical canvas — 1 smooth pass fills a stroke). */
export const TRACE_CENTERLINE_HIT_RADIUS_NORM = 0.1;
/** Each regular stroke completes when >= 85% of its centerline checkpoints are crossed. */
export const TRACE_STROKE_COVERAGE_THRESHOLD = 0.85;
/** Calm pause (ms) after the child lifts their finger before showing the completion celebration. */
export const TRACE_COMPLETION_DELAY_MS = 1500;
/** Dot strokes (e.g. Ö umlaut dots) complete on a single tap/touch within radius. */
export const TRACE_DOT_ARC_LENGTH_MAX = 0.08;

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

export interface TraceCenterlineStroke {
  readonly id: number;
  readonly checkpoints: readonly NormPoint[];
  readonly isDot: boolean;
  readonly arcLength: number;
  readonly hitSet: ReadonlySet<number>;
  readonly ratio: number;
  readonly isComplete: boolean;
}

export interface TraceCenterlineState {
  readonly strokes: readonly TraceCenterlineStroke[];
  readonly totalCheckpoints: number;
  readonly hitCheckpoints: number;
  readonly coverage: number;
  readonly strokeThreshold: number;
  readonly allStrokesComplete: boolean;
  readonly isComplete: boolean;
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

// ============================================================================
// Mathematical Curve Generators (Smooth Centerlines for Baloo 2 800-weight)
// ============================================================================

/** Sample an elliptical arc smoothly from `startDeg` to `endDeg` (0° = right, 90° = down). */
function sampleArc(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  startDeg: number,
  endDeg: number,
  steps = 36,
): NormPoint[] {
  const pts: NormPoint[] = [];
  for (let i = 0; i <= steps; i++) {
    const deg = startDeg + ((endDeg - startDeg) * i) / steps;
    const rad = (deg * Math.PI) / 180;
    pts.push({
      x: cx + Math.cos(rad) * rx,
      y: cy + Math.sin(rad) * ry,
    });
  }
  return pts;
}

/** Sample a cubic Bézier curve smoothly. */
function sampleCubicBezier(
  p0: NormPoint,
  p1: NormPoint,
  p2: NormPoint,
  p3: NormPoint,
  steps = 28,
): NormPoint[] {
  const pts: NormPoint[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    pts.push({
      x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
      y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
    });
  }
  return pts;
}

/** Sample a quadratic Bézier curve smoothly. */
function sampleQuadBezier(
  p0: NormPoint,
  p1: NormPoint,
  p2: NormPoint,
  steps = 20,
): NormPoint[] {
  const pts: NormPoint[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    pts.push({
      x: u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x,
      y: u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y,
    });
  }
  return pts;
}

/** Concatenate multiple curve segments cleanly without duplicate join points. */
function joinSegments(...segments: readonly (readonly NormPoint[])[]): NormPoint[] {
  const out: NormPoint[] = [];
  for (const seg of segments) {
    for (const pt of seg) {
      const prev = out[out.length - 1];
      if (!prev || Math.hypot(pt.x - prev.x, pt.y - prev.y) > 0.0005) {
        out.push(pt);
      }
    }
  }
  return out;
}

/** Compute total Euclidean arc length of a polyline. */
export function measurePolylineLength(pts: readonly NormPoint[]): number {
  let len = 0;
  for (let i = 1; i < pts.length; i++) {
    len += Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.y - pts[i - 1]!.y);
  }
  return len;
}

/**
 * Resample any polyline to **strictly uniform arc-length intervals** so:
 * 1) demo playback moves at 100% constant velocity (zero speeding up or jumping), and
 * 2) checkpoints are spaced evenly along every curve and straight segment.
 */
export function resamplePolylineUniform(
  pts: readonly NormPoint[],
  spacing: number,
): NormPoint[] {
  if (pts.length <= 1) {
    return [...pts];
  }
  const totalLen = measurePolylineLength(pts);
  if (totalLen <= 0.001) {
    return [pts[0]!];
  }

  const count = Math.max(2, Math.round(totalLen / Math.max(0.004, spacing)));
  const stepLen = totalLen / count;
  const out: NormPoint[] = [pts[0]!];

  let segIdx = 0;
  let segStartDist = 0;
  let segLen = Math.hypot(pts[1]!.x - pts[0]!.x, pts[1]!.y - pts[0]!.y);

  for (let k = 1; k < count; k++) {
    const targetDist = k * stepLen;
    while (segIdx < pts.length - 2 && segStartDist + segLen < targetDist) {
      segStartDist += segLen;
      segIdx += 1;
      segLen = Math.hypot(
        pts[segIdx + 1]!.x - pts[segIdx]!.x,
        pts[segIdx + 1]!.y - pts[segIdx]!.y,
      );
    }
    const a = pts[segIdx]!;
    const b = pts[segIdx + 1]!;
    const localT = segLen > 0 ? Math.max(0, Math.min(1, (targetDist - segStartDist) / segLen)) : 0;
    out.push({
      x: a.x + (b.x - a.x) * localT,
      y: a.y + (b.y - a.y) * localT,
    });
  }

  out.push(pts[pts.length - 1]!);
  return out;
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
 * Smooth mathematical centerline paths in glyph-local `[0..1]` space (mapped directly
 * into each glyph's measured `inkBox`). Curves use true arcs and cubic/quadratic Béziers
 * so both tracing checkpoints and «Ko‘rsat» demo are 100% smooth and constant-speed.
 */
const TRACE_GUIDE_STROKES_BY_GLYPH: Readonly<Record<string, readonly TraceGuideStroke[]>> = {
  // Smooth counter-clockwise oval starting from top center (standard handwriting)
  O: [sampleArc(0.5, 0.5, 0.38, 0.4, -90, -450, 48)],

  A: [
    [
      { x: 0.5, y: 0.1 },
      { x: 0.14, y: 0.9 },
    ],
    [
      { x: 0.5, y: 0.1 },
      { x: 0.86, y: 0.9 },
    ],
    [
      { x: 0.27, y: 0.66 },
      { x: 0.73, y: 0.66 },
    ],
  ],

  M: [
    [
      { x: 0.11, y: 0.9 },
      { x: 0.13, y: 0.12 },
      { x: 0.5, y: 0.66 },
      { x: 0.87, y: 0.12 },
      { x: 0.89, y: 0.9 },
    ],
  ],

  N: [
    [
      { x: 0.16, y: 0.9 },
      { x: 0.16, y: 0.1 },
      { x: 0.84, y: 0.9 },
      { x: 0.84, y: 0.1 },
    ],
  ],

  L: [
    [
      { x: 0.18, y: 0.1 },
      { x: 0.18, y: 0.88 },
      { x: 0.86, y: 0.88 },
    ],
  ],

  I: [
    [
      { x: 0.5, y: 0.1 },
      { x: 0.5, y: 0.9 },
    ],
  ],

  T: [
    [
      { x: 0.1, y: 0.12 },
      { x: 0.9, y: 0.12 },
    ],
    [
      { x: 0.5, y: 0.12 },
      { x: 0.5, y: 0.9 },
    ],
  ],

  B: [
    [
      { x: 0.16, y: 0.1 },
      { x: 0.16, y: 0.9 },
    ],
    joinSegments(
      [{ x: 0.16, y: 0.12 }],
      sampleCubicBezier(
        { x: 0.16, y: 0.12 },
        { x: 0.9, y: 0.08 },
        { x: 0.9, y: 0.48 },
        { x: 0.18, y: 0.48 },
        24,
      ),
      sampleCubicBezier(
        { x: 0.18, y: 0.48 },
        { x: 0.94, y: 0.48 },
        { x: 0.94, y: 0.92 },
        { x: 0.16, y: 0.88 },
        24,
      ),
    ),
  ],

  S: [
    joinSegments(
      sampleCubicBezier(
        { x: 0.82, y: 0.18 },
        { x: 0.62, y: 0.04 },
        { x: 0.14, y: 0.12 },
        { x: 0.2, y: 0.34 },
        24,
      ),
      sampleCubicBezier(
        { x: 0.2, y: 0.34 },
        { x: 0.26, y: 0.52 },
        { x: 0.84, y: 0.5 },
        { x: 0.82, y: 0.72 },
        24,
      ),
      sampleCubicBezier(
        { x: 0.82, y: 0.72 },
        { x: 0.8, y: 0.94 },
        { x: 0.32, y: 0.94 },
        { x: 0.14, y: 0.8 },
        20,
      ),
    ),
  ],

  D: [
    [
      { x: 0.16, y: 0.1 },
      { x: 0.16, y: 0.9 },
    ],
    sampleCubicBezier(
      { x: 0.16, y: 0.12 },
      { x: 0.96, y: 0.12 },
      { x: 0.96, y: 0.88 },
      { x: 0.16, y: 0.88 },
      36,
    ),
  ],

  K: [
    [
      { x: 0.16, y: 0.1 },
      { x: 0.16, y: 0.9 },
    ],
    [
      { x: 0.84, y: 0.1 },
      { x: 0.22, y: 0.5 },
      { x: 0.86, y: 0.9 },
    ],
  ],

  R: [
    [
      { x: 0.16, y: 0.1 },
      { x: 0.16, y: 0.9 },
    ],
    joinSegments(
      sampleCubicBezier(
        { x: 0.16, y: 0.12 },
        { x: 0.92, y: 0.08 },
        { x: 0.92, y: 0.54 },
        { x: 0.2, y: 0.52 },
        28,
      ),
      [
        { x: 0.44, y: 0.52 },
        { x: 0.84, y: 0.9 },
      ],
    ),
  ],

  U: [
    joinSegments(
      [
        { x: 0.16, y: 0.1 },
        { x: 0.16, y: 0.58 },
      ],
      sampleArc(0.5, 0.58, 0.34, 0.32, 180, 0, 28),
      [
        { x: 0.84, y: 0.58 },
        { x: 0.84, y: 0.1 },
      ],
    ),
  ],

  E: [
    [
      { x: 0.18, y: 0.1 },
      { x: 0.18, y: 0.9 },
    ],
    [
      { x: 0.18, y: 0.12 },
      { x: 0.84, y: 0.12 },
    ],
    [
      { x: 0.18, y: 0.5 },
      { x: 0.76, y: 0.5 },
    ],
    [
      { x: 0.18, y: 0.88 },
      { x: 0.86, y: 0.88 },
    ],
  ],

  // Ö: smooth counter-clockwise O ring + left umlaut dot + right umlaut dot
  Ö: [
    sampleArc(0.5, 0.62, 0.38, 0.32, -90, -450, 48),
    [{ x: 0.33, y: 0.1 }],
    [{ x: 0.67, y: 0.1 }],
  ],

  // Ğ: smooth C/G arc + inward crossbar + smooth top breve smile
  Ğ: [
    joinSegments(
      sampleArc(0.52, 0.62, 0.38, 0.32, -32, -356, 44),
      [
        { x: 0.88, y: 0.62 },
        { x: 0.54, y: 0.62 },
      ],
    ),
    sampleQuadBezier(
      { x: 0.28, y: 0.08 },
      { x: 0.5, y: 0.2 },
      { x: 0.72, y: 0.08 },
      18,
    ),
  ],

  // Ş: smooth S curve + smooth bottom cedilla hook
  Ş: [
    joinSegments(
      sampleCubicBezier(
        { x: 0.82, y: 0.15 },
        { x: 0.62, y: 0.04 },
        { x: 0.16, y: 0.1 },
        { x: 0.2, y: 0.28 },
        24,
      ),
      sampleCubicBezier(
        { x: 0.2, y: 0.28 },
        { x: 0.26, y: 0.44 },
        { x: 0.84, y: 0.42 },
        { x: 0.82, y: 0.6 },
        24,
      ),
      sampleCubicBezier(
        { x: 0.82, y: 0.6 },
        { x: 0.8, y: 0.78 },
        { x: 0.32, y: 0.78 },
        { x: 0.16, y: 0.67 },
        20,
      ),
    ),
    sampleQuadBezier(
      { x: 0.52, y: 0.8 },
      { x: 0.6, y: 0.92 },
      { x: 0.42, y: 0.94 },
      14,
    ),
  ],

  // Ç: smooth C arc + smooth bottom cedilla hook
  Ç: [
    sampleArc(0.54, 0.42, 0.4, 0.34, -40, -320, 42),
    sampleQuadBezier(
      { x: 0.52, y: 0.8 },
      { x: 0.6, y: 0.92 },
      { x: 0.42, y: 0.94 },
      14,
    ),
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
      coverageThreshold: TRACE_STROKE_COVERAGE_THRESHOLD,
      guideStrokes: resolveTraceGuideStrokes(glyph),
    };
  });
}

/**
 * Map smooth glyph-local `[0..1]` mathematical centerline paths into the canvas's
 * measured `inkBox`, and resample every stroke at uniform arc-length intervals.
 * No coarse pixel-grid snapping — curves remain 100% smooth and constant-velocity!
 */
export function mapCenterlineStrokesToInkBox(
  localStrokes: readonly TraceGuideStroke[],
  inkBox: NormInkBox,
  spacing: number = TRACE_CHECKPOINT_SPACING_NORM,
): TraceGuideStroke[] {
  const boxW = Math.max(0.05, inkBox.right - inkBox.left);
  const boxH = Math.max(0.05, inkBox.bottom - inkBox.top);

  return localStrokes.map((stroke) => {
    const mapped = stroke.map((pt) => ({
      x: inkBox.left + pt.x * boxW,
      y: inkBox.top + pt.y * boxH,
    }));
    if (mapped.length <= 1) {
      return mapped;
    }
    return resamplePolylineUniform(mapped, spacing);
  });
}

/**
 * Build an initial Duolingo-ABC-style centerline checkpoint state.
 * Each stroke tracks its own uniformly-spaced checkpoints independently so:
 * - 1 natural finger pass along the centerline completes a stroke (`>= 80%`),
 * - every stroke & diacritic dot (`Ö` dots, `Ğ` breve, `Ş/Ç` cedilla) must be traced!
 */
export function createTraceCenterlineState(
  centerlineStrokes: readonly TraceGuideStroke[],
  strokeThreshold: number = TRACE_STROKE_COVERAGE_THRESHOLD,
): TraceCenterlineState {
  const strokes: TraceCenterlineStroke[] = centerlineStrokes.map((pts, id) => {
    const arcLength = measurePolylineLength(pts);
    const isDot = pts.length <= 2 && arcLength <= TRACE_DOT_ARC_LENGTH_MAX;
    const checkpoints =
      isDot || pts.length <= 1
        ? [pts[0] ?? { x: 0.5, y: 0.5 }]
        : resamplePolylineUniform(pts, TRACE_CHECKPOINT_SPACING_NORM);

    return {
      id,
      checkpoints,
      isDot,
      arcLength,
      hitSet: new Set<number>(),
      ratio: 0,
      isComplete: false,
    };
  });

  const totalCheckpoints = strokes.reduce((acc, s) => acc + s.checkpoints.length, 0);

  return {
    strokes,
    totalCheckpoints,
    hitCheckpoints: 0,
    coverage: 0,
    strokeThreshold,
    allStrokesComplete: false,
    isComplete: false,
  };
}

/**
 * Apply a finger stroke segment (`from -> to` in normalized `[0..1]` space) against
 * all centerline checkpoints using a generous natural radius (`~28px` on `280px` canvas).
 * Regular strokes complete at `>= 80%`; dot strokes complete on a single tap (`>= 1` hit).
 */
export function applyCenterlineBrushStroke(
  state: TraceCenterlineState,
  from: NormPoint,
  to: NormPoint,
  hitRadiusNorm: number = TRACE_CENTERLINE_HIT_RADIUS_NORM,
): TraceCenterlineState {
  if (state.strokes.length === 0) {
    return state;
  }

  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dist = Math.hypot(dx, dy);
  const stepSize = Math.max(0.012, hitRadiusNorm * 0.25);
  const steps = Math.max(1, Math.ceil(dist / stepSize));
  const radiusSq = hitRadiusNorm * hitRadiusNorm;

  let anyChanged = false;
  const nextStrokes = state.strokes.map((stroke) => {
    if (stroke.isComplete) return stroke;

    const nextHit = new Set<number>(stroke.hitSet);
    let strokeChanged = false;

    for (let idx = 0; idx < stroke.checkpoints.length; idx++) {
      if (nextHit.has(idx)) continue;
      const cp = stroke.checkpoints[idx]!;

      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const px = from.x + dx * t;
        const py = from.y + dy * t;
        const ddx = cp.x - px;
        const ddy = cp.y - py;
        if (ddx * ddx + ddy * ddy <= radiusSq) {
          nextHit.add(idx);
          strokeChanged = true;
          anyChanged = true;
          break;
        }
      }
    }

    if (!strokeChanged) return stroke;

    const ratio = nextHit.size / Math.max(1, stroke.checkpoints.length);
    const isComplete = stroke.isDot
      ? nextHit.size >= 1
      : ratio >= state.strokeThreshold;

    return {
      ...stroke,
      hitSet: nextHit,
      ratio: isComplete ? 1 : ratio,
      isComplete,
    };
  });

  if (!anyChanged) {
    return state;
  }

  const hitCheckpoints = nextStrokes.reduce(
    (acc, s) => acc + (s.isComplete ? s.checkpoints.length : s.hitSet.size),
    0,
  );
  const allStrokesComplete = nextStrokes.every((s) => s.isComplete);
  const coverage =
    state.totalCheckpoints > 0 ? hitCheckpoints / state.totalCheckpoints : 0;

  return {
    ...state,
    strokes: nextStrokes,
    hitCheckpoints,
    coverage: allStrokesComplete ? 1 : Math.min(0.99, coverage),
    allStrokesComplete,
    isComplete: allStrokesComplete,
  };
}

/**
 * Find the first uncovered checkpoint of the first incomplete stroke in natural
 * writing order — so if a child pauses or forgets `Ö`'s dots, the pulsing guide
 * dot immediately appears right where their finger should go next.
 */
export function findNextUncoveredCenterlineHint(
  state: TraceCenterlineState,
): NormPoint | null {
  if (state.isComplete) {
    return null;
  }
  for (const stroke of state.strokes) {
    if (stroke.isComplete) continue;
    for (let i = 0; i < stroke.checkpoints.length; i++) {
      if (!stroke.hitSet.has(i)) {
        return stroke.checkpoints[i]!;
      }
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
      coverageThreshold: TRACE_STROKE_COVERAGE_THRESHOLD,
      guideStrokes: resolveTraceGuideStrokes(spec.newGlyph),
    };
  });
}
