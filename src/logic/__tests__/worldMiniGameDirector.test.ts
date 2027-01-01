import { describe, expect, it } from 'vitest';
import { DYNAMIC_WORD_POOL } from '../../data/curriculum';
import { buildMemoryMatchBoard } from '../memoryMatchEngine';
import type { AdaptiveSessionWord, InterleavedSessionStep } from '../wordPoolEngine';
import {
  pickPostLessonBonusGame,
  pickWorldStage1MistakeIndex,
  resolveWorld3IslandBonusMode,
} from '../worldMiniGameDirector';

const W1_WORDS = DYNAMIC_WORD_POOL.filter((w) => w.worldId === 1 && w.kind === 'word');
const W3_WORDS = DYNAMIC_WORD_POOL.filter((w) => w.worldId === 3 && w.kind === 'word');
const W5_SENTENCES = DYNAMIC_WORD_POOL.filter((w) => w.worldId === 5 && w.kind === 'sentence');

function makeSessionEntries(
  items: typeof W1_WORDS,
  sourceBucket: AdaptiveSessionWord['sourceBucket'] = 'assisted_or_syllable',
): AdaptiveSessionWord[] {
  return items.map((item) => ({
    item,
    expressExamOnly: false,
    sourceBucket,
  }));
}

function makeStage1Queue(entries: AdaptiveSessionWord[]): InterleavedSessionStep[] {
  return entries.map((entry, idx) => ({
    stage: 1,
    phase: 'stage1_build',
    entry,
    stage1OrderIndex: idx,
  }));
}

describe('worldMiniGameDirector — Stage 1 ZukkoMistake selection', () => {
  it('never picks World 5 sentences or stage1OrderIndex 0 or new words', () => {
    const w5Queue = makeStage1Queue(makeSessionEntries(W5_SENTENCES.slice(0, 3)));
    expect(pickWorldStage1MistakeIndex(w5Queue, { worldId: 5 })).toBeNull();

    const allNewQueue = makeStage1Queue(makeSessionEntries(W1_WORDS.slice(0, 3), 'new'));
    expect(pickWorldStage1MistakeIndex(allNewQueue, { worldId: 1 })).toBeNull();
  });

  it('prioritizes World 3 digraph words (sh, ch, oʻ, gʻ, ng) for sound_swap variety', () => {
    const nonDigraph = W3_WORDS.find((w) => w.id === 'paxta')!;
    const digraph = W3_WORDS.find((w) => w.id === 'choynak')!;
    const queue = makeStage1Queue(
      makeSessionEntries([W3_WORDS[0]!, nonDigraph, digraph], 'assisted_or_syllable'),
    );
    expect(pickWorldStage1MistakeIndex(queue, { worldId: 3, sessionNonce: 0 })).toBe(2);
  });

  it('rotates deterministically across multiple eligible candidates via sessionNonce', () => {
    const queue = makeStage1Queue(makeSessionEntries(W1_WORDS.slice(0, 4)));
    const a = pickWorldStage1MistakeIndex(queue, { worldId: 1, sessionNonce: 0 });
    const b = pickWorldStage1MistakeIndex(queue, { worldId: 1, sessionNonce: 1 });
    expect(a).toBe(1);
    expect(b).toBe(2);
  });
});

describe('worldMiniGameDirector — Post-lesson dynamic bonus rotation', () => {
  it('alternates MemoryMatch (3-pair mini) <-> TrainRace in Worlds 1, 2, 4', () => {
    const entries = makeSessionEntries(W1_WORDS.slice(0, 4));
    const evenPlan = pickPostLessonBonusGame({
      worldId: 1,
      completedSessionsCount: 0,
      sessionItems: entries,
    });
    expect(evenPlan.kind).toBe('memory_mini');
    expect(evenPlan.seedWords.length).toBeGreaterThanOrEqual(3);

    const oddPlan = pickPostLessonBonusGame({
      worldId: 2,
      completedSessionsCount: 1,
      sessionItems: entries,
    });
    expect(oddPlan.kind).toBe('train_race');
    expect(oddPlan.seedWords.length).toBe(4);

    const w4Even = pickPostLessonBonusGame({
      worldId: 4,
      completedSessionsCount: 2,
      sessionItems: entries,
    });
    expect(w4Even.kind).toBe('memory_mini');
  });

  it('rotates LetterIsland (bridge/twins) -> MemoryMatch -> TrainRace in World 3', () => {
    const entries = makeSessionEntries(W3_WORDS.slice(0, 4));

    const slot0Bridge = pickPostLessonBonusGame({
      worldId: 3,
      completedSessionsCount: 0,
      sessionItems: entries,
      scriptMode: 'legacy_1995',
    });
    expect(slot0Bridge.kind).toBe('letter_island');
    expect(slot0Bridge.islandMode).toBe('bridge');

    const slot0Twins = pickPostLessonBonusGame({
      worldId: 3,
      completedSessionsCount: 3,
      sessionItems: entries,
      letterHintCounts: { SH: 2 },
      scriptMode: 'legacy_1995',
    });
    expect(slot0Twins.kind).toBe('letter_island');
    expect(slot0Twins.islandMode).toBe('twins');

    // new_2027 always favors bridge (Ö Ğ Ş Ç)
    expect(
      resolveWorld3IslandBonusMode({ letterHintCounts: { SH: 5 }, scriptMode: 'new_2027' }),
    ).toBe('bridge');

    const slot1 = pickPostLessonBonusGame({
      worldId: 3,
      completedSessionsCount: 1,
      sessionItems: entries,
    });
    expect(slot1.kind).toBe('memory_mini');

    const slot2 = pickPostLessonBonusGame({
      worldId: 3,
      completedSessionsCount: 2,
      sessionItems: entries,
    });
    expect(slot2.kind).toBe('train_race');
  });

  it('routes World 5 sentences to Stories and never forces sentences into word games', () => {
    const w5Entries = makeSessionEntries(W5_SENTENCES.slice(0, 4));
    for (let c = 0; c < 4; c++) {
      const plan = pickPostLessonBonusGame({
        worldId: 5,
        completedSessionsCount: c,
        sessionItems: w5Entries,
      });
      expect(plan.kind).toBe('stories');
      expect(plan.labelUz).toBe('Ertaklar o‘qiymiz!');
      expect(plan.seedWords).toEqual([]);
    }
  });
});

describe('MemoryMatch mini (3 pairs = 6 cards) & safe seed backfill', () => {
  it('guarantees 3 pairs = 6 cards using lesson seedItems and safely backfills if < 3 valid seeds', () => {
    const ota = DYNAMIC_WORD_POOL.find((w) => w.id === 'ota')!;
    const dada = DYNAMIC_WORD_POOL.find((w) => w.id === 'dada')!;
    // ota & dada conflict visually, so only 1 of them can be kept -> must backfill 2 more from world 2!
    const board = buildMemoryMatchBoard({
      worldId: 2,
      difficulty: 'mini',
      pool: DYNAMIC_WORD_POOL,
      seedItems: [ota, dada],
      seed: 'bonus-test',
    });

    expect(board.pairCount).toBe(3);
    expect(board.pairs).toHaveLength(3);
    expect(board.cards).toHaveLength(6);
    expect(board.pairs.some((p) => p.id === 'ota' || p.id === 'dada')).toBe(true);
    expect(
      board.pairs.some((p) => p.id === 'ota') && board.pairs.some((p) => p.id === 'dada'),
    ).toBe(false);
  });

  it('uses all 3 seeded lesson words when 3 distinct valid words are provided', () => {
    const seeds = W1_WORDS.slice(0, 3);
    const board = buildMemoryMatchBoard({
      worldId: 1,
      difficulty: 'mini',
      pool: DYNAMIC_WORD_POOL,
      seedItems: seeds,
      seed: 'exact-3',
    });
    expect(board.pairs).toHaveLength(3);
    expect(board.cards).toHaveLength(6);
    const pairIds = new Set(board.pairs.map((p) => p.id));
    for (const s of seeds) {
      expect(pairIds.has(s.id)).toBe(true);
    }
  });
});
