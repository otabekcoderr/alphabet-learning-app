import {
  normalizeText,
  type WordPoolItem,
} from '../data/curriculum';
import { resolveVisualSrc } from '../data/wordVisuals';
import {
  formatReadingParts,
  formatReadingText,
  type UzbekScriptMode,
} from '../utils/uzbekScript';
import type { WordProgress } from './pedagogy';

export type MemoryMatchDifficulty = 'mini' | 'easy' | 'medium';
export type MemoryCardKind = 'word' | 'picture';

export const MEMORY_PAIR_COUNT: Record<MemoryMatchDifficulty, 3 | 4 | 6> = {
  mini: 3,
  easy: 4,
  medium: 6,
};

/** Consecutive mismatched attempts before gently highlighting 1 unmatched pair. */
export const MEMORY_HINT_MISMATCH_THRESHOLD = 4;

/** Brief inspection window (ms) while 2 mismatched cards stay face-up before flipping back. */
export const MEMORY_MISMATCH_FLIP_DELAY_MS = 750;

export const MEMORY_MATCH_ASSETS = {
  celebrate: '/images/games/zukko-celebrate.webp',
  hubPreviewImage: '/images/words/olma.webp',
} as const;

/**
 * Semantically/visually overlapping word pairs that should not appear together
 * on the same memory board so 5–7 y/o kids never confuse two pictures.
 */
const CONFLICTING_WORD_GROUPS: ReadonlyArray<readonly string[]> = [
  ['ota', 'dada'],
];

export interface MemoryCard {
  id: string;
  pairId: string;
  kind: MemoryCardKind;
  item: WordPoolItem;
}

export interface MemoryMatchBoard {
  worldId: 1 | 2 | 3 | 4;
  difficulty: MemoryMatchDifficulty;
  pairCount: 3 | 4 | 6;
  showSyllableHyphens: boolean;
  pairs: readonly WordPoolItem[];
  cards: readonly MemoryCard[];
}

export interface MemoryMatchGameState {
  flippedCardIds: readonly string[];
  matchedPairIds: readonly string[];
  isLocked: boolean;
  consecutiveMismatches: number;
  totalMoves: number;
  hintPairId: string | null;
  isComplete: boolean;
}

export interface MemoryTapOutcome {
  state: MemoryMatchGameState;
  action: 'ignored' | 'flipped_first' | 'matched' | 'mismatched' | 'completed';
  card?: MemoryCard;
  matchedItem?: WordPoolItem;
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

/** Clamp any active world (including World 5 sentences) into Worlds 1–4. */
export function resolveMemoryWorldId(worldId: number): 1 | 2 | 3 | 4 {
  if (worldId <= 1) return 1;
  if (worldId === 2) return 2;
  if (worldId === 3) return 3;
  return 4;
}

/** Default gentle difficulty: Worlds 1–2 start with Easy (4 pairs), Worlds 3–4 with Medium (6 pairs). */
export function resolveDefaultMemoryDifficulty(worldId: number): MemoryMatchDifficulty {
  return worldId <= 2 ? 'easy' : 'medium';
}

/** Worlds 1–2 display syllable hyphens (`OL-MA`); Worlds 3–4 display whole words (`CHOYNAK`). */
export function shouldShowSyllableHyphens(worldId: number): boolean {
  return worldId <= 2;
}

/** Only concrete single words with static audio enter MemoryMatchGame (World 5 sentences excluded). */
export function canRenderInMemoryMatch(item: WordPoolItem): boolean {
  return item.kind === 'word' && Boolean(item.audioSound && item.audioSound.trim().length > 0);
}

/**
 * Format a word card into 1 or 2 crisp UPPERCASE lines for `Baloo 2` display.
 * - Worlds 1–2 (`showSyllableHyphens = true`): hyphenated syllables (`OL-MA`, `KI-TOB`).
 * - Worlds 3–4 (`showSyllableHyphens = false`): whole word (`CHOYNAK`, `OʻRDAK`);
 *   words of 8+ formatted characters split cleanly into 2 lines at a syllable boundary
 *   with a trailing hyphen on line 1 (`QALDIR-` / `G‘OCH` or `QALDIR-` / `ĞOÇ`) so
 *   3-column `360×740` mobile cards never clip or break mid-syllable.
 */
export function buildMemoryWordDisplayLines(
  item: WordPoolItem,
  scriptMode: UzbekScriptMode,
  showSyllableHyphens: boolean,
): string[] {
  const formattedWord = formatReadingText(item.text, scriptMode).toUpperCase();
  const formattedSyllables = formatReadingParts(item.syllables, scriptMode).map((s) =>
    s.toUpperCase(),
  );

  if (formattedSyllables.length <= 1) {
    return [formattedWord];
  }

  if (showSyllableHyphens) {
    const joined = formattedSyllables.join('-');
    if (joined.length <= 8) {
      return [joined];
    }
    const splitIdx = findBalancedSyllableSplit(formattedSyllables, true);
    const line1 = `${formattedSyllables.slice(0, splitIdx).join('-')}-`;
    const line2 = formattedSyllables.slice(splitIdx).join('-');
    return [line1, line2];
  }

  if (formattedWord.length < 8) {
    return [formattedWord];
  }

  const splitIdx = findBalancedSyllableSplit(formattedSyllables, false);
  const line1 = `${formattedSyllables.slice(0, splitIdx).join('')}-`;
  const line2 = formattedSyllables.slice(splitIdx).join('');
  return [line1, line2];
}

function findBalancedSyllableSplit(syllables: readonly string[], withHyphens: boolean): number {
  const sep = withHyphens ? '-' : '';
  let bestIdx = 1;
  let bestScore = Number.POSITIVE_INFINITY;

  for (let i = 1; i < syllables.length; i++) {
    const leftLen = syllables.slice(0, i).join(sep).length + 1; // +1 for trailing '-'
    const rightLen = syllables.slice(i).join(sep).length;
    const maxLen = Math.max(leftLen, rightLen);
    const diff = Math.abs(leftLen - rightLen);
    const score = maxLen * 10 + diff;
    if (score < bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }

  return bestIdx;
}

function getConflictGroupKey(wordId: string): string | null {
  for (let i = 0; i < CONFLICTING_WORD_GROUPS.length; i++) {
    if (CONFLICTING_WORD_GROUPS[i]!.includes(wordId)) {
      return `group-${i}`;
    }
  }
  return null;
}

/**
 * Reduce accidental side-by-side placement of a matching pair right next to each other
 * in the shuffled linear order (1 deterministic pass).
 */
function softenAdjacentPairs(cards: MemoryCard[]): MemoryCard[] {
  const arr = [...cards];
  for (let i = 0; i < arr.length - 1; i++) {
    if (arr[i]!.pairId === arr[i + 1]!.pairId) {
      for (let j = i + 2; j < arr.length; j++) {
        const candidate = arr[j]!;
        const prevPair = arr[i]!.pairId;
        const leftOfJ = arr[j - 1]?.pairId;
        const rightOfJ = arr[j + 1]?.pairId;
        if (
          candidate.pairId !== prevPair &&
          leftOfJ !== prevPair &&
          rightOfJ !== prevPair
        ) {
          const tmp = arr[i + 1]!;
          arr[i + 1] = candidate;
          arr[j] = tmp;
          break;
        }
      }
    }
  }
  return arr;
}

export function buildMemoryMatchBoard(params: {
  worldId: number;
  difficulty: MemoryMatchDifficulty;
  pool: readonly WordPoolItem[];
  seedItems?: readonly WordPoolItem[];
  wordProgressMap?: Record<string, WordProgress>;
  seenWordIds?: readonly string[];
  seed: string;
}): MemoryMatchBoard {
  const safeWorldId = resolveMemoryWorldId(params.worldId);
  const pairCount = MEMORY_PAIR_COUNT[params.difficulty];
  const showHyphens = shouldShowSyllableHyphens(safeWorldId);
  const seenSet = new Set(params.seenWordIds ?? []);
  const progressMap = params.wordProgressMap ?? {};

  const eligible = params.pool.filter(
    (item) => canRenderInMemoryMatch(item) && item.worldId <= safeWorldId,
  );

  const rng = mulberry32(fnv1a32(`memory:${safeWorldId}:${params.difficulty}:${params.seed}`));

  const seededWords = (params.seedItems ?? []).filter((item) => canRenderInMemoryMatch(item));
  const seededIds = new Set(seededWords.map((item) => item.id));

  const seenSameWorld: WordPoolItem[] = [];
  const unseenSameWorld: WordPoolItem[] = [];
  const seenEarlier: WordPoolItem[] = [];
  const unseenEarlier: WordPoolItem[] = [];

  for (const item of eligible) {
    if (seededIds.has(item.id)) continue;
    const progress = progressMap[item.id];
    const isSeen = seenSet.has(item.id) || Boolean(progress && progress.attemptCount > 0);
    if (item.worldId === safeWorldId) {
      if (isSeen) seenSameWorld.push(item);
      else unseenSameWorld.push(item);
    } else if (isSeen) {
      seenEarlier.push(item);
    } else {
      unseenEarlier.push(item);
    }
  }

  const orderedCandidates = [
    ...deterministicShuffle(seededWords, rng),
    ...deterministicShuffle(seenSameWorld, rng),
    ...deterministicShuffle(unseenSameWorld, rng),
    ...deterministicShuffle(seenEarlier, rng),
    ...deterministicShuffle(unseenEarlier, rng),
  ];

  const picked: WordPoolItem[] = [];
  const usedIds = new Set<string>();
  const usedNormTexts = new Set<string>();
  const usedVisuals = new Set<string>();
  const usedConflictGroups = new Set<string>();

  for (const item of orderedCandidates) {
    if (picked.length >= pairCount) break;
    if (usedIds.has(item.id)) continue;

    const normText = normalizeText(item.text);
    if (usedNormTexts.has(normText)) continue;

    const visualSrc = resolveVisualSrc({
      emoji: item.emoji,
      image: item.image,
      wordId: item.id,
    });
    if (usedVisuals.has(visualSrc)) continue;

    const conflictKey = getConflictGroupKey(item.id);
    if (conflictKey && usedConflictGroups.has(conflictKey)) continue;

    usedIds.add(item.id);
    usedNormTexts.add(normText);
    usedVisuals.add(visualSrc);
    if (conflictKey) usedConflictGroups.add(conflictKey);
    picked.push(item);
  }

  const rawCards: MemoryCard[] = [];
  for (const item of picked) {
    rawCards.push(
      {
        id: `${item.id}:word`,
        pairId: item.id,
        kind: 'word',
        item,
      },
      {
        id: `${item.id}:picture`,
        pairId: item.id,
        kind: 'picture',
        item,
      },
    );
  }

  const cards = softenAdjacentPairs(deterministicShuffle(rawCards, rng));

  return {
    worldId: safeWorldId,
    difficulty: params.difficulty,
    pairCount,
    showSyllableHyphens: showHyphens,
    pairs: picked,
    cards,
  };
}

export function createInitialMemoryMatchState(): MemoryMatchGameState {
  return {
    flippedCardIds: [],
    matchedPairIds: [],
    isLocked: false,
    consecutiveMismatches: 0,
    totalMoves: 0,
    hintPairId: null,
    isComplete: false,
  };
}

export function applyMemoryCardTap(
  state: MemoryMatchGameState,
  board: MemoryMatchBoard,
  cardId: string,
): MemoryTapOutcome {
  if (state.isLocked || state.isComplete) {
    return { state, action: 'ignored' };
  }

  const card = board.cards.find((c) => c.id === cardId);
  if (!card) {
    return { state, action: 'ignored' };
  }

  if (
    state.matchedPairIds.includes(card.pairId) ||
    state.flippedCardIds.includes(card.id)
  ) {
    return { state, action: 'ignored' };
  }

  if (state.flippedCardIds.length === 0) {
    return {
      state: {
        ...state,
        flippedCardIds: [card.id],
      },
      action: 'flipped_first',
      card,
    };
  }

  if (state.flippedCardIds.length === 1) {
    const firstId = state.flippedCardIds[0]!;
    const firstCard = board.cards.find((c) => c.id === firstId);
    if (!firstCard) {
      return {
        state: { ...state, flippedCardIds: [card.id] },
        action: 'flipped_first',
        card,
      };
    }

    const nextMoves = state.totalMoves + 1;

    if (firstCard.pairId === card.pairId && firstCard.kind !== card.kind) {
      const nextMatched = [...state.matchedPairIds, card.pairId];
      const isComplete = nextMatched.length >= board.pairs.length;
      return {
        state: {
          flippedCardIds: [],
          matchedPairIds: nextMatched,
          isLocked: false,
          consecutiveMismatches: 0,
          totalMoves: nextMoves,
          hintPairId: null,
          isComplete,
        },
        action: isComplete ? 'completed' : 'matched',
        card,
        matchedItem: card.item,
      };
    }

    return {
      state: {
        ...state,
        flippedCardIds: [firstId, card.id],
        isLocked: true,
        totalMoves: nextMoves,
      },
      action: 'mismatched',
      card,
    };
  }

  return { state, action: 'ignored' };
}

/**
 * Called after `MEMORY_MISMATCH_FLIP_DELAY_MS` to flip mismatched cards back face-down,
 * unlock input, and activate a gentle hint on 1 unmatched pair after 4 consecutive mismatches.
 */
export function resolveMemoryMismatch(
  state: MemoryMatchGameState,
  board: MemoryMatchBoard,
): MemoryMatchGameState {
  if (!state.isLocked || state.isComplete) {
    return state;
  }

  const nextMismatches = state.consecutiveMismatches + 1;
  let nextHintPairId = state.hintPairId;

  if (nextMismatches >= MEMORY_HINT_MISMATCH_THRESHOLD) {
    const unmatchedStillValid =
      nextHintPairId !== null && !state.matchedPairIds.includes(nextHintPairId);
    if (!unmatchedStillValid) {
      const firstUnmatched = board.pairs.find((p) => !state.matchedPairIds.includes(p.id));
      nextHintPairId = firstUnmatched?.id ?? null;
    }
  }

  return {
    ...state,
    flippedCardIds: [],
    isLocked: false,
    consecutiveMismatches: nextMismatches,
    hintPairId: nextHintPairId,
  };
}
