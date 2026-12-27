import type { WordPoolItem } from '../data/curriculum';
import {
  DEFAULT_UZBEK_SCRIPT_MODE,
  formatReadingText,
  type UzbekScriptMode,
} from '../utils/uzbekScript';

export type TrainWagonVariant = 'orange' | 'emerald' | 'gold';
export type ZukkoTrainMood = 'conductor' | 'listening' | 'celebrate';
export type TrainTextSizeTier = 'lg' | 'md' | 'sm';

export interface TrainLocomotiveTheme {
  accent: TrainWagonVariant;
  accentHex: string;
  glowRgba: string;
  cssClass: string;
}

const LOCOMOTIVE_THEMES: Record<TrainWagonVariant, TrainLocomotiveTheme> = {
  orange: {
    accent: 'orange',
    accentHex: '#F97316',
    glowRgba: 'rgba(249, 115, 22, 0.42)',
    cssClass: 'letter-train-loco-accent-orange',
  },
  emerald: {
    accent: 'emerald',
    accentHex: '#059669',
    glowRgba: 'rgba(5, 150, 105, 0.42)',
    cssClass: 'letter-train-loco-accent-emerald',
  },
  gold: {
    accent: 'gold',
    accentHex: '#FBBF24',
    glowRgba: 'rgba(251, 191, 36, 0.52)',
    cssClass: 'letter-train-loco-accent-gold',
  },
};

export const TRAIN_WAGON_ASSETS: Record<TrainWagonVariant, string> = {
  orange: '/images/games/train-wagon-orange.webp',
  emerald: '/images/games/train-wagon-emerald.webp',
  gold: '/images/games/train-wagon-gold.webp',
};

export const ZUKKO_TRAIN_ASSETS: Record<ZukkoTrainMood, string> = {
  conductor: '/images/games/zukko-conductor.webp',
  listening: '/images/games/zukko-listening.webp',
  celebrate: '/images/games/zukko-celebrate.webp',
};

/**
 * Pixel-verified alignment constants derived directly from the 11 .webp files
 * in `public/images/games/`:
 * - `train-track-bg.webp`: 1280×480, rail top line at y=398px (17.1% from bottom)
 * - `train-locomotive.webp`: 512×320, 20px transparent bottom pad (6.25%) -> 44% * 6.25% = 2.75% -> bottom: 14.35%
 * - `train-wagon-*.webp`: 384×256, 20px transparent bottom pad (7.81%) -> 35.2% * 7.81% = 2.75% -> bottom: 14.35%
 * - `train-station.webp`: 640×420, 29px transparent bottom pad (6.90%) -> 62% * 6.90% = 4.28% -> bottom: 14.0%
 */
export const TRAIN_SCENE_ALIGNMENT = {
  trackBg: {
    src: '/images/games/train-track-bg.webp',
    width: 1280,
    height: 480,
    railTopY: 398,
    railBottomPct: 17.1,
  },
  locomotive: {
    src: '/images/games/train-locomotive.webp',
    width: 512,
    height: 320,
    bottomPadPx: 20,
    heightPct: 44,
    bottomPct: 14.35,
  },
  wagon: {
    width: 384,
    height: 256,
    bottomPadPx: 20,
    heightPct: 35.2,
    bottomPct: 14.35,
    signboardInsetPct: {
      top: 22,
      right: 17,
      bottom: 38,
      left: 17,
    },
    textColorHex: '#134E4A' as const,
  },
  station: {
    src: '/images/games/train-station.webp',
    width: 640,
    height: 420,
    bottomPadPx: 29,
    heightPct: 62,
    bottomPct: 14.0,
    leftPct: 3,
  },
} as const;

export const LETTER_TRAIN_STT_DEBOUNCE_MS = 1200;
export const LETTER_TRAIN_MAX_STT_ATTEMPTS = 3;
export const LETTER_TRAIN_FAILURE_THRESHOLD = 2;

const WAGON_VARIANT_CYCLE: readonly TrainWagonVariant[] = ['orange', 'emerald', 'gold'];

export interface TrainWagonDescriptor {
  index: number;
  /** Canonical legacy Uzbek Latin value — safe for audio/STT/pedagogy. */
  rawText: string;
  /** Formatted reading text for child UI display (PR #12 `scriptMode`). */
  displayText: string;
  variant: TrainWagonVariant;
  assetSrc: string;
  textColorHex: '#134E4A';
}

/**
 * Guarantees NO World 5 sentences (`kind === 'sentence'`) ever enter LetterTrainGame.
 */
export function canRenderInLetterTrain(item: WordPoolItem): boolean {
  return item.kind === 'word';
}

/**
 * Zukko's voice instruction ("Endi bu so'zni o'zing o'qi...") auto-plays ONLY ONCE
 * on the 1st exam word of a lesson; subsequent words remain quiet unless the child
 * taps the HUD speaker button.
 */
export function shouldAutoPlayTrainInstruction(
  wordIndex: number,
  alreadyPlayedInLesson: boolean,
): boolean {
  const safeIndex = Number.isFinite(wordIndex) ? Math.max(0, Math.floor(wordIndex)) : 0;
  return safeIndex === 0 && !alreadyPlayedInLesson;
}

/**
 * Rotate the locomotive visual accent (`orange` -> `emerald` -> `gold`) per word index
 * so consecutive train consists never repeat the exact same appearance.
 */
export function resolveLocomotiveTheme(wordIndex = 0): TrainLocomotiveTheme {
  const safeWordIndex = Number.isFinite(wordIndex) ? Math.max(0, Math.floor(wordIndex)) : 0;
  const variant = WAGON_VARIANT_CYCLE[safeWordIndex % WAGON_VARIANT_CYCLE.length] ?? 'orange';
  return LOCOMOTIVE_THEMES[variant];
}

/**
 * Pick warm brand wagon color variant rotated by `wordIndex`:
 * - wordIndex 0: orange / emerald / gold (final wagon highlighted in gold for 3+ wagons)
 * - wordIndex 1: emerald / gold / orange
 * - wordIndex 2: gold / orange / emerald
 */
export function resolveWagonVariant(
  index: number,
  totalWagons: number,
  wordIndex = 0,
): TrainWagonVariant {
  const safeWordIndex = Number.isFinite(wordIndex) ? Math.max(0, Math.floor(wordIndex)) : 0;
  const offset = safeWordIndex % WAGON_VARIANT_CYCLE.length;
  if (totalWagons <= 1) {
    return WAGON_VARIANT_CYCLE[offset] ?? 'orange';
  }
  if (totalWagons === 2) {
    return WAGON_VARIANT_CYCLE[(offset + (index === 0 ? 0 : 1)) % WAGON_VARIANT_CYCLE.length] ?? 'orange';
  }
  if (index === totalWagons - 1) {
    return WAGON_VARIANT_CYCLE[(offset + 2) % WAGON_VARIANT_CYCLE.length] ?? 'gold';
  }
  return WAGON_VARIANT_CYCLE[(offset + index) % WAGON_VARIANT_CYCLE.length] ?? 'orange';
}

/**
 * Build deterministic train wagons for a `WordPoolItem`.
 * - Single-syllable words (e.g. NON, SUT, FIL, KRAN, G‘OZ, TOSH, etc.) ALWAYS render as
 *   1 intact wagon with `rawText: item.text` (never split into `item.parts` or letters).
 * - Multi-syllable words (2–4 syllables) render 1 wagon per syllable in `item.syllables`.
 * - `displayText` uses `formatReadingText(..., scriptMode)` while `rawText` stays legacy canonical.
 * - `wordIndex` rotates wagon color order so consecutive words have varied palettes.
 */
export function buildTrainWagons(
  item: WordPoolItem,
  scriptMode: UzbekScriptMode = DEFAULT_UZBEK_SCRIPT_MODE,
  wordIndex = 0,
): TrainWagonDescriptor[] {
  const isSingleSyllable = item.syllables.length <= 1;
  const rawSegments = isSingleSyllable ? [item.text] : item.syllables;

  return rawSegments.map((rawText, index) => {
    const variant = resolveWagonVariant(index, rawSegments.length, wordIndex);
    return {
      index,
      rawText,
      displayText: formatReadingText(rawText, scriptMode),
      variant,
      assetSrc: TRAIN_WAGON_ASSETS[variant],
      textColorHex: TRAIN_SCENE_ALIGNMENT.wagon.textColorHex,
    };
  });
}

export interface TrainSceneMetrics {
  wagonCount: number;
  locomotiveWidthPct: number;
  wagonWidthPct: number;
  totalTrainWidthPct: number;
  needsCameraPan: boolean;
  /** Horizontal shift percentage (<= 0) applied inside the `overflow: hidden` camera viewport. */
  activePanOffsetPct: number;
  textSizeTier: TrainTextSizeTier;
}

/**
 * Compute responsive train dimensions & camera pan offset inside the `overflow: hidden`
 * track viewport so 1–4 syllable words never cause horizontal page overflow on 360px mobile.
 */
export function computeTrainSceneMetrics(
  wagonCount: number,
  viewportWidthPx: number,
  activeWagonIndex = 0,
): TrainSceneMetrics {
  const safeCount = Math.max(1, Math.floor(wagonCount));
  const safeViewport = Number.isFinite(viewportWidthPx) && viewportWidthPx > 0 ? viewportWidthPx : 360;
  const isCompactMobile = safeViewport <= 420;

  let locomotiveWidthPct: number;
  let wagonWidthPct: number;
  let textSizeTier: TrainTextSizeTier;

  if (isCompactMobile) {
    if (safeCount === 1) {
      locomotiveWidthPct = 34;
      wagonWidthPct = 32;
      textSizeTier = 'lg';
    } else if (safeCount === 2) {
      locomotiveWidthPct = 28;
      wagonWidthPct = 28;
      textSizeTier = 'lg';
    } else if (safeCount === 3) {
      locomotiveWidthPct = 24;
      wagonWidthPct = 25;
      textSizeTier = 'md';
    } else {
      // 4-syllable words (VELOSIPED, QO‘ZIQORIN, ASALARI): readable wagons with gentle camera pan
      locomotiveWidthPct = 22;
      wagonWidthPct = 24;
      textSizeTier = 'sm';
    }
  } else {
    if (safeCount === 1) {
      locomotiveWidthPct = 30;
      wagonWidthPct = 26;
      textSizeTier = 'lg';
    } else if (safeCount === 2) {
      locomotiveWidthPct = 26;
      wagonWidthPct = 24;
      textSizeTier = 'lg';
    } else if (safeCount === 3) {
      locomotiveWidthPct = 22;
      wagonWidthPct = 22;
      textSizeTier = 'md';
    } else {
      locomotiveWidthPct = 18;
      wagonWidthPct = 18.5;
      textSizeTier = 'sm';
    }
  }

  const totalTrainWidthPct = Number((locomotiveWidthPct + safeCount * wagonWidthPct).toFixed(2));
  const needsCameraPan = totalTrainWidthPct > 96;

  let activePanOffsetPct = 0;
  if (needsCameraPan) {
    const maxPanRightPct = totalTrainWidthPct - 96;
    const clampedIdx = Math.max(0, Math.min(activeWagonIndex, safeCount - 1));
    const wagonCenterPct = locomotiveWidthPct + (clampedIdx + 0.5) * wagonWidthPct;
    const desiredShift = wagonCenterPct - 50;
    const clampedShift = Math.max(0, Math.min(desiredShift, maxPanRightPct));
    activePanOffsetPct = Number((-clampedShift).toFixed(2));
  }

  return {
    wagonCount: safeCount,
    locomotiveWidthPct,
    wagonWidthPct,
    totalTrainWidthPct,
    needsCameraPan,
    activePanOffsetPct,
    textSizeTier,
  };
}

export function resolveZukkoTrainMood(params: {
  isCelebrating: boolean;
  isRecording: boolean;
  isChecking: boolean;
}): ZukkoTrainMood {
  if (params.isCelebrating) return 'celebrate';
  if (params.isRecording || params.isChecking) return 'listening';
  return 'conductor';
}

export function isMicTapDebounced(
  lastTapMs: number,
  nowMs: number,
  debounceMs = LETTER_TRAIN_STT_DEBOUNCE_MS,
): boolean {
  return lastTapMs > 0 && nowMs - lastTapMs < debounceMs;
}

export function shouldActivateTrainTouchFallback(params: {
  aiOnline: boolean;
  browserOnline: boolean;
  micPermissionBlocked: boolean;
  consecutiveSttFailures: number;
  sttAttemptsOnStation: number;
  failureThreshold?: number;
  maxAttempts?: number;
}): boolean {
  const failureThreshold = params.failureThreshold ?? LETTER_TRAIN_FAILURE_THRESHOLD;
  const maxAttempts = params.maxAttempts ?? LETTER_TRAIN_MAX_STT_ATTEMPTS;
  return (
    !params.aiOnline ||
    !params.browserOnline ||
    params.micPermissionBlocked ||
    params.consecutiveSttFailures >= failureThreshold ||
    params.sttAttemptsOnStation >= maxAttempts
  );
}

/**
 * Enforce "no split-attention" while the child is reading/recording, and always
 * respect `prefers-reduced-motion`.
 */
export function shouldPauseAmbientMotion(params: {
  isRecording: boolean;
  isChecking: boolean;
  prefersReducedMotion: boolean;
}): boolean {
  return params.isRecording || params.isChecking || params.prefersReducedMotion;
}
