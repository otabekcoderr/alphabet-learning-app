import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DYNAMIC_WORD_POOL, normalizeText } from '../../data/curriculum';
import { resolveVisualSrc } from '../../data/wordVisuals';
import {
  MEMORY_HINT_MISMATCH_THRESHOLD,
  MEMORY_MATCH_ASSETS,
  applyMemoryCardTap,
  buildMemoryMatchBoard,
  buildMemoryWordDisplayLines,
  canRenderInMemoryMatch,
  createInitialMemoryMatchState,
  resolveDefaultMemoryDifficulty,
  resolveMemoryMismatch,
  resolveMemoryWorldId,
  shouldShowSyllableHyphens,
} from '../memoryMatchEngine';

const ROOT = path.resolve(__dirname, '../../..');
const PUBLIC_DIR = path.join(ROOT, 'public');

describe('memoryMatchEngine (138 DYNAMIC_WORD_POOL items)', () => {
  it('excludes all World 5 sentences and accepts all 112 concrete words', () => {
    const sentences = DYNAMIC_WORD_POOL.filter((i) => i.kind === 'sentence');
    const words = DYNAMIC_WORD_POOL.filter((i) => i.kind === 'word');

    expect(sentences.length).toBeGreaterThan(0);
    expect(words.length).toBe(112);

    for (const s of sentences) {
      expect(canRenderInMemoryMatch(s)).toBe(false);
    }
    for (const w of words) {
      expect(canRenderInMemoryMatch(w)).toBe(true);
    }
  });

  it('clamps worldId 5 to 4 and picks gentle default difficulty by world', () => {
    expect(resolveMemoryWorldId(1)).toBe(1);
    expect(resolveMemoryWorldId(2)).toBe(2);
    expect(resolveMemoryWorldId(3)).toBe(3);
    expect(resolveMemoryWorldId(4)).toBe(4);
    expect(resolveMemoryWorldId(5)).toBe(4);

    expect(resolveDefaultMemoryDifficulty(1)).toBe('easy');
    expect(resolveDefaultMemoryDifficulty(2)).toBe('easy');
    expect(resolveDefaultMemoryDifficulty(3)).toBe('medium');
    expect(resolveDefaultMemoryDifficulty(4)).toBe('medium');
    expect(resolveDefaultMemoryDifficulty(5)).toBe('medium');

    expect(shouldShowSyllableHyphens(1)).toBe(true);
    expect(shouldShowSyllableHyphens(2)).toBe(true);
    expect(shouldShowSyllableHyphens(3)).toBe(false);
    expect(shouldShowSyllableHyphens(4)).toBe(false);
  });

  it('generates valid deterministic 4-pair and 6-pair boards across Worlds 1–5', () => {
    for (const worldId of [1, 2, 3, 4, 5] as const) {
      for (const difficulty of ['easy', 'medium'] as const) {
        const expectedPairs = difficulty === 'easy' ? 4 : 6;
        const boardA = buildMemoryMatchBoard({
          worldId,
          difficulty,
          pool: DYNAMIC_WORD_POOL,
          seed: `seed-w${worldId}-${difficulty}`,
        });
        const boardB = buildMemoryMatchBoard({
          worldId,
          difficulty,
          pool: DYNAMIC_WORD_POOL,
          seed: `seed-w${worldId}-${difficulty}`,
        });

        expect(boardA.cards.map((c) => c.id)).toEqual(boardB.cards.map((c) => c.id));
        expect(boardA.pairs).toHaveLength(expectedPairs);
        expect(boardA.cards).toHaveLength(expectedPairs * 2);

        const visualSet = new Set<string>();
        const textSet = new Set<string>();
        const pairIds = new Set<string>();

        for (const item of boardA.pairs) {
          expect(item.kind).toBe('word');
          expect(item.worldId).toBeLessThanOrEqual(resolveMemoryWorldId(worldId));
          pairIds.add(item.id);
          textSet.add(normalizeText(item.text));
          visualSet.add(resolveVisualSrc({ emoji: item.emoji, image: item.image, wordId: item.id }));

          const pairCards = boardA.cards.filter((c) => c.pairId === item.id);
          expect(pairCards).toHaveLength(2);
          expect(pairCards.map((c) => c.kind).sort()).toEqual(['picture', 'word']);
        }

        expect(pairIds.size).toBe(expectedPairs);
        expect(textSet.size).toBe(expectedPairs);
        expect(visualSet.size).toBe(expectedPairs);
        // ota & dada never co-occur on the same board
        expect(pairIds.has('ota') && pairIds.has('dada')).toBe(false);
      }
    }
  });

  it('prioritizes words the child has already seen', () => {
    const seenIds = ['ona', 'olma', 'lola', 'bobo'];
    const board = buildMemoryMatchBoard({
      worldId: 1,
      difficulty: 'easy',
      pool: DYNAMIC_WORD_POOL,
      seenWordIds: seenIds,
      seed: 'seen-priority-test',
    });

    const boardPairIds = new Set(board.pairs.map((p) => p.id));
    for (const id of seenIds) {
      expect(boardPairIds.has(id)).toBe(true);
    }
  });

  it('formats word display lines cleanly for new_2027 (Ö, Ğ, Ş, Ç) and legacy_1995 with syllable-safe wrapping', () => {
    const olma = DYNAMIC_WORD_POOL.find((w) => w.id === 'olma')!;
    const ordak = DYNAMIC_WORD_POOL.find((w) => w.id === 'ordak')!;
    const qaldirgoch = DYNAMIC_WORD_POOL.find((w) => w.id === 'qaldirgoch')!;
    const qoziqorin = DYNAMIC_WORD_POOL.find((w) => w.id === 'qoziqorin')!;

    // Worlds 1–2: hyphenated syllables
    expect(buildMemoryWordDisplayLines(olma, 'new_2027', true)).toEqual(['OL-MA']);
    expect(buildMemoryWordDisplayLines(olma, 'legacy_1995', true)).toEqual(['OL-MA']);

    // Worlds 3–4 short word: whole word with real 2027 glyphs Ö / Ğ / Ş / Ç
    expect(buildMemoryWordDisplayLines(ordak, 'new_2027', false)).toEqual(['ÖRDAK']);
    expect(buildMemoryWordDisplayLines(ordak, 'legacy_1995', false)).toEqual(['O‘RDAK']);

    // Worlds 3–4 long word (>= 8 chars): splits cleanly at syllable boundary into 2 lines
    const qalNew = buildMemoryWordDisplayLines(qaldirgoch, 'new_2027', false);
    expect(qalNew).toHaveLength(2);
    expect(qalNew.join('')).toContain('Ğ');
    expect(qalNew.join('')).toContain('Ç');
    expect(qalNew[0]).toMatch(/-$/);

    const qalLegacy = buildMemoryWordDisplayLines(qaldirgoch, 'legacy_1995', false);
    expect(qalLegacy).toHaveLength(2);
    expect(qalLegacy[0]).toMatch(/-$/);

    const qozNew = buildMemoryWordDisplayLines(qoziqorin, 'new_2027', false);
    expect(qozNew).toHaveLength(2);
    expect(qozNew[0]).toContain('Ö');
  });

  it('enforces anti-spam flip lock, gentle hint after 4 mismatches, and full win flow', () => {
    const board = buildMemoryMatchBoard({
      worldId: 1,
      difficulty: 'easy',
      pool: DYNAMIC_WORD_POOL,
      seed: 'state-machine-42',
    });

    const pair0Word = board.cards.find((c) => c.pairId === board.pairs[0]!.id && c.kind === 'word')!;
    const pair0Pic = board.cards.find((c) => c.pairId === board.pairs[0]!.id && c.kind === 'picture')!;
    const pair1Word = board.cards.find((c) => c.pairId === board.pairs[1]!.id && c.kind === 'word')!;
    const pair2Pic = board.cards.find((c) => c.pairId === board.pairs[2]!.id && c.kind === 'picture')!;

    let state = createInitialMemoryMatchState();

    // Flip 1st card
    let res = applyMemoryCardTap(state, board, pair0Word.id);
    expect(res.action).toBe('flipped_first');
    state = res.state;

    // Re-tapping same card is ignored
    res = applyMemoryCardTap(state, board, pair0Word.id);
    expect(res.action).toBe('ignored');

    // Mismatch with another pair -> locks board (anti-spam)
    res = applyMemoryCardTap(state, board, pair1Word.id);
    expect(res.action).toBe('mismatched');
    expect(res.state.isLocked).toBe(true);
    state = res.state;

    // 3rd tap while locked is ignored
    res = applyMemoryCardTap(state, board, pair2Pic.id);
    expect(res.action).toBe('ignored');

    // Resolve mismatch 1..4 to trigger gentle hint
    state = resolveMemoryMismatch(state, board);
    expect(state.isLocked).toBe(false);
    expect(state.consecutiveMismatches).toBe(1);
    expect(state.hintPairId).toBeNull();

    for (let attempt = 2; attempt <= MEMORY_HINT_MISMATCH_THRESHOLD; attempt++) {
      state = applyMemoryCardTap(state, board, pair0Word.id).state;
      state = applyMemoryCardTap(state, board, pair1Word.id).state;
      state = resolveMemoryMismatch(state, board);
    }

    expect(state.consecutiveMismatches).toBe(MEMORY_HINT_MISMATCH_THRESHOLD);
    expect(state.hintPairId).not.toBeNull();

    // Matching pair 0 resets consecutiveMismatches and clears hint
    state = applyMemoryCardTap(state, board, pair0Word.id).state;
    res = applyMemoryCardTap(state, board, pair0Pic.id);
    expect(res.action).toBe('matched');
    expect(res.matchedItem?.id).toBe(board.pairs[0]!.id);
    state = res.state;
    expect(state.consecutiveMismatches).toBe(0);
    expect(state.hintPairId).toBeNull();
    expect(state.matchedPairIds).toContain(board.pairs[0]!.id);

    // Complete remaining 3 pairs
    for (let i = 1; i < board.pairs.length; i++) {
      const pid = board.pairs[i]!.id;
      const wCard = board.cards.find((c) => c.pairId === pid && c.kind === 'word')!;
      const pCard = board.cards.find((c) => c.pairId === pid && c.kind === 'picture')!;
      state = applyMemoryCardTap(state, board, wCard.id).state;
      res = applyMemoryCardTap(state, board, pCard.id);
      state = res.state;
      expect(res.action).toBe(i === board.pairs.length - 1 ? 'completed' : 'matched');
    }

    expect(state.isComplete).toBe(true);
    expect(state.matchedPairIds).toHaveLength(board.pairs.length);
  });

  it('verifies existing WebP assets on disk and zero forbidden patterns in MemoryMatchGame.tsx', () => {
    for (const relPath of Object.values(MEMORY_MATCH_ASSETS)) {
      const diskPath = path.join(PUBLIC_DIR, relPath.replace(/^\//, ''));
      expect(fs.existsSync(diskPath), `Missing asset: ${diskPath}`).toBe(true);
    }

    const componentPath = path.join(ROOT, 'src/components/games/MemoryMatchGame.tsx');
    if (fs.existsSync(componentPath)) {
      const src = fs.readFileSync(componentPath, 'utf8');
      expect(src).not.toMatch(/<svg\b/i);
      expect(src).not.toMatch(/speechSynthesis/i);
      expect(src).not.toContain('/api/stt');
      expect(src).not.toContain('/api/tts');
      expect(src).not.toContain('speakUzbekText');
    }
  });
});
