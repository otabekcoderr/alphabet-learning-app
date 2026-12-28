import type { WordPoolItem } from '../data/curriculum';
import type { WordProgress } from './pedagogy';

export type ZukkoMistakeMode = 'syllable_fix' | 'sound_swap';

export interface MistakeSlot {
  /** Legacy canonical Uzbek text (used for audio/logic; UI formats via formatReadingText). */
  legacyText: string;
  isMistake: boolean;
}

export interface MistakeOption {
  id: string;
  /** Legacy Uzbek display source (UI renders through formatReadingText(..., scriptMode)). */
  legacyText: string;
  /** Canonical normalized form for uniqueness & verification. */
  canonical: string;
  isCorrect: boolean;
  /** Ordered static-only `/audio/*.mp3` URLs (never `/api/tts`). */
  audioCandidates: readonly string[];
}

export interface ZukkoMistakeRound {
  item: WordPoolItem;
  mode: ZukkoMistakeMode;
  slots: readonly MistakeSlot[];
  mistakeSlotIndex: number;
  zukkoWrongLegacy: string;
  zukkoWrongAudioCandidates: readonly string[];
  correctLegacy: string;
  correctAudioCandidates: readonly string[];
  /** Always 3..4 unique options (never 2-choice 50% guessing). */
  options: readonly MistakeOption[];
  correctIndex: number;
}

/**
 * Soft elaborative scaffolding levels (zero punishment, no failed state):
 * - 0: initial state
 * - 1: gentle wobble + wrong option audio played
 * - 2: wrong option audio + correct syllable/sound audio hint
 * - 3: soft glow highlight on the correct option card
 */
export type MistakeHintLevel = 0 | 1 | 2 | 3;

export interface ZukkoMistakeTapState {
  wrongOptionIds: readonly string[];
  hintLevel: MistakeHintLevel;
  solved: boolean;
}

export const ZUKKO_MISTAKE_ASSETS = {
  confused: '/images/games/zukko-confused.webp',
  celebrate: '/images/games/zukko-celebrate.webp',
} as const;

export const ZUKKO_MISTAKE_SPRINT_ROUNDS = 5;

export function createInitialMistakeTapState(): ZukkoMistakeTapState {
  return { wrongOptionIds: [], hintLevel: 0, solved: false };
}

export function canRenderInZukkoMistake(item: WordPoolItem): boolean {
  return item.kind === 'word';
}

export function resolveZukkoMistakeMode(
  _item: WordPoolItem,
  _roundIndex: number,
): ZukkoMistakeMode {
  return 'syllable_fix';
}

export function buildZukkoMistakeRound(
  _item: WordPoolItem,
  _opts: {
    roundIndex: number;
    seed: string;
    prevCorrectIndex?: number | null;
  },
): ZukkoMistakeRound {
  throw new Error('Phase 0 stub: implemented by @engine');
}

export function applyMistakeTap(
  state: ZukkoMistakeTapState,
  _round: ZukkoMistakeRound,
  _optionId: string,
): ZukkoMistakeTapState {
  return state;
}

export function buildZukkoMistakeSprintWords(_params: {
  worldId: 1 | 2 | 3 | 4;
  pool: readonly WordPoolItem[];
  wordProgressMap: Record<string, WordProgress>;
  seed: string;
  count?: number;
}): WordPoolItem[] {
  return [];
}
