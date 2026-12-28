import { describe, expect, it } from 'vitest';
import { DYNAMIC_WORD_POOL } from '../../data/curriculum';
import { pickZukkoMistakeStage1Index } from '../gameModeRouter';
import type { AdaptiveSessionWord, InterleavedSessionStep } from '../wordPoolEngine';

const WORDS = DYNAMIC_WORD_POOL.filter((i) => i.kind === 'word');
const SENTENCES = DYNAMIC_WORD_POOL.filter((i) => i.kind === 'sentence');

function makeStep(
  itemIndex: number,
  sourceBucket: AdaptiveSessionWord['sourceBucket'],
  stage1OrderIndex: number | null,
  phase: InterleavedSessionStep['phase'] = 'stage1_build',
  useSentence = false,
): InterleavedSessionStep {
  const item = useSentence ? SENTENCES[itemIndex]! : WORDS[itemIndex]!;
  return {
    stage: phase === 'stage1_build' ? 1 : phase === 'stage2_spotlight' ? 2 : 3,
    phase,
    stage1OrderIndex,
    entry: {
      item,
      expressExamOnly: false,
      sourceBucket,
    },
  };
}

describe('gameModeRouter — pickZukkoMistakeStage1Index', () => {
  it('never picks stage1OrderIndex 0 or new words', () => {
    const queue: InterleavedSessionStep[] = [
      makeStep(0, 'assisted_or_syllable', 0),
      makeStep(1, 'new', 1),
      makeStep(2, 'new', 2),
    ];
    expect(pickZukkoMistakeStage1Index(queue)).toBeNull();
  });

  it('never picks World 5 sentences', () => {
    const queue: InterleavedSessionStep[] = [
      makeStep(0, 'assisted_or_syllable', 0, 'stage1_build', true),
      makeStep(1, 'assisted_or_syllable', 1, 'stage1_build', true),
      makeStep(2, 'fallback_review', 2, 'stage1_build', true),
    ];
    expect(pickZukkoMistakeStage1Index(queue)).toBeNull();
  });

  it('picks at most one eligible non-new word at stage1OrderIndex >= 1', () => {
    const queue: InterleavedSessionStep[] = [
      makeStep(0, 'assisted_or_syllable', 0),
      makeStep(1, 'new', 1),
      makeStep(2, 'assisted_or_syllable', 2),
      makeStep(3, 'fallback_review', 3),
      makeStep(0, 'assisted_or_syllable', null, 'stage2_spotlight'),
    ];
    expect(pickZukkoMistakeStage1Index(queue)).toBe(2);
  });

  it('returns null when queue has no stage1_build steps', () => {
    const queue: InterleavedSessionStep[] = [
      makeStep(0, 'mastered_review', null, 'exam'),
      makeStep(1, 'mastered_review', null, 'exam'),
    ];
    expect(pickZukkoMistakeStage1Index(queue)).toBeNull();
  });
});
