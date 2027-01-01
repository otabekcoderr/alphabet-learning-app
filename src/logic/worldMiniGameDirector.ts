import { tokenizeGraphemes, type WordPoolItem } from '../data/curriculum';
import type { UzbekScriptMode } from '../utils/uzbekScript';
import type { LetterIslandMode } from './letterIslandEngine';
import { canRenderInMemoryMatch } from './memoryMatchEngine';
import { canRenderInTrainRace } from './trainRaceEngine';
import type { AdaptiveSessionWord, InterleavedSessionStep } from './wordPoolEngine';
import { MISTAKE_EXCLUDED_WORD_IDS, canRenderInZukkoMistake } from './zukkoMistakeEngine';

export type PostLessonBonusKind = 'memory_mini' | 'train_race' | 'letter_island' | 'stories';

export interface PostLessonBonusPlan {
  kind: PostLessonBonusKind;
  labelUz: string;
  /** Words from the completed lesson round (strictly `kind === 'word'`). */
  seedWords: WordPoolItem[];
  /** Target mode when `kind === 'letter_island'`. */
  islandMode?: LetterIslandMode;
}

const WORLD3_PRIORITY_GRAPHEMES: ReadonlySet<string> = new Set([
  'oʻ',
  'gʻ',
  'sh',
  'ch',
  'ng',
]);

const WORLD3_TWIN_HINT_KEYS: readonly string[] = ["O'", "G'", 'SH', 'CH'];

/**
 * Pure Stage-1 director layered above untouched `src/logic/wordPoolEngine.ts`.
 *
 * Picks at most ONE `stage1OrderIndex` per lesson session to render `ZukkoMistakeGame`
 * (`variant="lesson"`):
 * - World 5 sentences (`kind === 'sentence'`) always return `null`.
 * - Never picks `stage1OrderIndex === 0` or `sourceBucket === 'new'`.
 * - Excludes `MISTAKE_EXCLUDED_WORD_IDS` (`maral`).
 * - In World 3, prioritizes words containing Uzbek digraphs (`oʻ, gʻ, sh, ch, ng`)
 *   so «Tovush sehrgari» (`sound_swap`) engages naturally.
 * - Deterministically rotates across eligible candidates via `sessionNonce`.
 */
export function pickWorldStage1MistakeIndex(
  queue: readonly InterleavedSessionStep[],
  opts?: { worldId?: number; sessionNonce?: number },
): number | null {
  if (opts?.worldId === 5) return null;

  const eligible: InterleavedSessionStep[] = [];
  for (const step of queue) {
    if (step.phase !== 'stage1_build') continue;
    if (step.stage1OrderIndex === null || step.stage1OrderIndex < 1) continue;
    if (step.entry.sourceBucket === 'new') continue;
    if (MISTAKE_EXCLUDED_WORD_IDS.has(step.entry.item.id)) continue;
    if (!canRenderInZukkoMistake(step.entry.item)) continue;
    eligible.push(step);
  }

  if (eligible.length === 0) return null;

  const world3Priority =
    opts?.worldId === 3
      ? eligible.filter((step) =>
          tokenizeGraphemes(step.entry.item.text).some((g) => WORLD3_PRIORITY_GRAPHEMES.has(g)),
        )
      : [];

  const pool = world3Priority.length > 0 ? world3Priority : eligible;
  const nonce = Number.isFinite(opts?.sessionNonce) ? Math.abs(Math.floor(opts!.sessionNonce!)) : 0;
  const chosen = pool[nonce % pool.length];
  return chosen?.stage1OrderIndex ?? null;
}

/**
 * Resolve the ideal `LetterIslandGame` mode for a World 3 post-lesson bonus:
 * - If `scriptMode === 'new_2027'`, prioritize `'bridge'` (`Ö Ğ Ş Ç`).
 * - If the child tapped >= 2 letter recall hints on `O'`, `G'`, `SH`, `CH`,
 *   prioritize `'twins'` (audio-visual discrimination).
 * - Otherwise default to `'bridge'` (`Oʻ↔Ö`, `Gʻ↔Ğ`, `Sh↔Ş`, `Ch↔Ç`).
 */
export function resolveWorld3IslandBonusMode(params: {
  letterHintCounts?: Record<string, number>;
  scriptMode?: UzbekScriptMode;
}): LetterIslandMode {
  if (params.scriptMode === 'new_2027') {
    return 'bridge';
  }
  const counts = params.letterHintCounts ?? {};
  let digraphHintTaps = 0;
  for (const key of WORLD3_TWIN_HINT_KEYS) {
    digraphHintTaps += counts[key] ?? 0;
  }
  return digraphHintTaps >= 2 ? 'twins' : 'bridge';
}

/**
 * Deterministic post-lesson single dynamic bonus selector for Victory screen
 * across Worlds 1–5 (zero extra lesson steps, zero 100dvh overflow):
 *
 * - Worlds 1–2: alternates `MemoryMatch (3-pair mini)` <-> `TrainRace`
 * - World 3: rotates `LetterIsland (bridge/twins)` -> `MemoryMatch (3-pair mini)` -> `TrainRace`
 * - World 4: alternates `MemoryMatch (3-pair mini)` <-> `TrainRace`
 * - World 5 (`kind === 'sentence'`): `Stories` («Ertaklar o‘qiymiz!») — never forces sentences
 *   into word-only games.
 */
export function pickPostLessonBonusGame(params: {
  worldId: 1 | 2 | 3 | 4 | 5;
  completedSessionsCount: number;
  sessionItems: readonly AdaptiveSessionWord[];
  letterHintCounts?: Record<string, number>;
  scriptMode?: UzbekScriptMode;
}): PostLessonBonusPlan {
  const safeCount = Number.isFinite(params.completedSessionsCount)
    ? Math.max(0, Math.floor(params.completedSessionsCount))
    : 0;

  if (params.worldId === 5) {
    return {
      kind: 'stories',
      labelUz: 'Ertaklar o‘qiymiz!',
      seedWords: [],
    };
  }

  const wordItems = params.sessionItems
    .map((entry) => entry.item)
    .filter((item) => canRenderInTrainRace(item));

  const memorySeeds = wordItems.filter(canRenderInMemoryMatch);

  if (params.worldId === 3) {
    const slot = safeCount % 3;
    if (slot === 0) {
      const islandMode = resolveWorld3IslandBonusMode({
        letterHintCounts: params.letterHintCounts,
        scriptMode: params.scriptMode,
      });
      return {
        kind: 'letter_island',
        labelUz:
          islandMode === 'twins'
            ? 'Harf orolchasi · Tovushlar'
            : 'Harf orolchasi · Ö Ğ Ş Ç',
        seedWords: [],
        islandMode,
      };
    }
    if (slot === 1) {
      return {
        kind: 'memory_mini',
        labelUz: 'Xotira juftligi!',
        seedWords: memorySeeds,
      };
    }
    return {
      kind: 'train_race',
      labelUz: 'Poyezd poygasi!',
      seedWords: wordItems,
    };
  }

  // Worlds 1, 2, 4: alternate MemoryMatch (3-pair mini) <-> TrainRace
  if (safeCount % 2 === 0) {
    return {
      kind: 'memory_mini',
      labelUz: 'Xotira juftligi!',
      seedWords: memorySeeds,
    };
  }

  return {
    kind: 'train_race',
    labelUz: 'Poyezd poygasi!',
    seedWords: wordItems,
  };
}
