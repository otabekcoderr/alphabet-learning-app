import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DYNAMIC_WORD_POOL,
  WORLD_ALLOWED_GRAPHEMES,
  tokenizeGraphemes,
  type WordPoolItem,
} from '../../data/curriculum';
import { formatReadingText } from '../../utils/uzbekScript';
import { KNOWN_WORD_LEXICON } from '../sttValidator';
import {
  MISTAKE_FORBIDDEN_CARD_LABELS,
  MISTAKE_FORBIDDEN_WORDS,
  ZUKKO_MISTAKE_SPRINT_ROUNDS,
  applyMistakeTap,
  buildZukkoMistakeRound,
  buildZukkoMistakeSprintWords,
  canRenderInZukkoMistake,
  createInitialMistakeTapState,
  resolveZukkoMistakeMode,
} from '../zukkoMistakeEngine';

const ROOT = path.resolve(__dirname, '../../..');
const PUBLIC_DIR = path.join(ROOT, 'public');

const ALL_WORDS = DYNAMIC_WORD_POOL.filter((item) => item.kind === 'word');
const ALL_SENTENCES = DYNAMIC_WORD_POOL.filter((item) => item.kind === 'sentence');
const ONE_SYLLABLE_WORDS = ALL_WORDS.filter((item) => item.syllables.length === 1);

function reconstructWordCanonical(
  item: WordPoolItem,
  mode: 'syllable_fix' | 'sound_swap',
  mistakeSlotIndex: number,
  replacementLegacy: string,
): string {
  if (mode === 'sound_swap') {
    const tokens = tokenizeGraphemes(item.text);
    const repTokens = tokenizeGraphemes(replacementLegacy);
    const mutated = [...tokens];
    mutated[mistakeSlotIndex] = repTokens.join('');
    return mutated.join('');
  }
  return item.syllables
    .map((syl, idx) =>
      idx === mistakeSlotIndex
        ? tokenizeGraphemes(replacementLegacy).join('')
        : tokenizeGraphemes(syl).join(''),
    )
    .join('');
}

describe('zukkoMistakeEngine (138 DYNAMIC_WORD_POOL items)', () => {
  it('excludes all 26 World 5 sentences and accepts all 112 words', () => {
    expect(DYNAMIC_WORD_POOL).toHaveLength(138);
    expect(ALL_WORDS).toHaveLength(112);
    expect(ALL_SENTENCES).toHaveLength(26);

    for (const sentence of ALL_SENTENCES) {
      expect(canRenderInZukkoMistake(sentence)).toBe(false);
      expect(() =>
        buildZukkoMistakeRound(sentence, { roundIndex: 0, seed: 'test-sentence' }),
      ).toThrow();
    }
    for (const word of ALL_WORDS) {
      expect(canRenderInZukkoMistake(word)).toBe(true);
    }
  });

  it('generates 3-4 unique, collision-free, world-safe, audio-backed options for all 112 words across seeds & rounds', () => {
    const seeds = ['seed-a', 'seed-b', 'seed-c'];
    const rounds = [0, 1, 2, 3];

    for (const word of ALL_WORDS) {
      const allowed = WORLD_ALLOWED_GRAPHEMES[word.worldId];

      for (const seed of seeds) {
        for (const roundIndex of rounds) {
          const round = buildZukkoMistakeRound(word, { roundIndex, seed });

          // 3-4 options, never 2-choice 50% guessing
          expect(round.options.length).toBeGreaterThanOrEqual(3);
          expect(round.options.length).toBeLessThanOrEqual(4);

          const correctOpts = round.options.filter((o) => o.isCorrect);
          expect(correctOpts).toHaveLength(1);
          expect(round.options[round.correctIndex]?.isCorrect).toBe(true);

          // Zukko's displayed mistake is NOT among the clickable options (Mode A: "Tuzat")
          expect(round.options.some((o) => o.legacyText === round.zukkoWrongLegacy)).toBe(false);

          // Zukko's wrong word does not collide with real/forbidden words and stays in world graphemes
          for (const g of tokenizeGraphemes(round.zukkoWrongLegacy)) {
            expect(allowed.has(g)).toBe(true);
          }
          const zukkoWordCanonical = reconstructWordCanonical(
            word,
            round.mode,
            round.mistakeSlotIndex,
            round.zukkoWrongLegacy,
          );
          expect(KNOWN_WORD_LEXICON.has(zukkoWordCanonical)).toBe(false);
          expect(MISTAKE_FORBIDDEN_WORDS.has(zukkoWordCanonical)).toBe(false);
          expect(
            MISTAKE_FORBIDDEN_CARD_LABELS.has(tokenizeGraphemes(round.zukkoWrongLegacy).join('')),
          ).toBe(false);

          // Static audio exists on disk for Zukko's wrong slot and never touches /api/
          expect(round.zukkoWrongAudioCandidates.length).toBeGreaterThan(0);
          expect(round.zukkoWrongAudioCandidates.every((u) => u.startsWith('/audio/'))).toBe(true);
          expect(
            round.zukkoWrongAudioCandidates.some((u) =>
              fs.existsSync(path.join(PUBLIC_DIR, u.replace(/^\//, ''))),
            ),
          ).toBe(true);

          // Options uniqueness in both legacy_1995 and new_2027, world safety, lexicon safety, audio existence
          const canonicals = new Set<string>();
          const legacyDisplays = new Set<string>();
          const new2027Displays = new Set<string>();

          for (const opt of round.options) {
            expect(canonicals.has(opt.canonical)).toBe(false);
            canonicals.add(opt.canonical);

            const leg = formatReadingText(opt.legacyText, 'legacy_1995');
            const neo = formatReadingText(opt.legacyText, 'new_2027');
            expect(leg).toBe(opt.legacyText);
            expect(formatReadingText(neo, 'new_2027')).toBe(neo); // idempotent
            expect(legacyDisplays.has(leg.toUpperCase())).toBe(false);
            expect(new2027Displays.has(neo.toUpperCase())).toBe(false);
            legacyDisplays.add(leg.toUpperCase());
            new2027Displays.add(neo.toUpperCase());

            for (const g of tokenizeGraphemes(opt.legacyText)) {
              expect(allowed.has(g)).toBe(true);
            }

            if (!opt.isCorrect) {
              const distractorWord = reconstructWordCanonical(
                word,
                round.mode,
                round.mistakeSlotIndex,
                opt.legacyText,
              );
              expect(KNOWN_WORD_LEXICON.has(distractorWord)).toBe(false);
              expect(MISTAKE_FORBIDDEN_WORDS.has(distractorWord)).toBe(false);
              expect(MISTAKE_FORBIDDEN_CARD_LABELS.has(opt.canonical)).toBe(false);
            }

            expect(opt.audioCandidates.length).toBeGreaterThan(0);
            expect(opt.audioCandidates.every((u) => u.startsWith('/audio/'))).toBe(true);
            expect(
              opt.audioCandidates.some((u) =>
                fs.existsSync(path.join(PUBLIC_DIR, u.replace(/^\//, ''))),
              ),
            ).toBe(true);

            // In syllable_fix, every wrong distractor comes from audio-backed syllable inventory
            if (round.mode === 'syllable_fix' && !opt.isCorrect) {
              const firstUrl = opt.audioCandidates[0]!;
              expect(
                fs.existsSync(path.join(PUBLIC_DIR, firstUrl.replace(/^\//, ''))),
              ).toBe(true);
            }
          }
        }
      }
    }
  });

  it('routes all 13 1-syllable words to sound_swap and preserves standalone tutuq in A’LO', () => {
    expect(ONE_SYLLABLE_WORDS).toHaveLength(13);
    for (const word of ONE_SYLLABLE_WORDS) {
      expect(resolveZukkoMistakeMode(word, 0)).toBe('sound_swap');
      expect(resolveZukkoMistakeMode(word, 1)).toBe('sound_swap');
      const round = buildZukkoMistakeRound(word, { roundIndex: 0, seed: 'one-syl' });
      expect(round.mode).toBe('sound_swap');
      expect(round.options.length).toBeGreaterThanOrEqual(3);
    }

    const alo = ALL_WORDS.find((w) => w.id === 'alo');
    expect(alo).toBeDefined();
    for (let r = 0; r < 4; r++) {
      const round = buildZukkoMistakeRound(alo!, { roundIndex: r, seed: 'alo-check' });
      expect(round.mode).toBe('syllable_fix');
      expect(round.mistakeSlotIndex).toBe(1); // never mutates `A’` slot 0
      expect(round.slots[0]?.legacyText).toBe('A’');
    }
  });

  it('is strictly deterministic and respects anti-streak across 50 consecutive rounds', () => {
    const sample = ALL_WORDS[0]!;
    const a = buildZukkoMistakeRound(sample, { roundIndex: 2, seed: 'det-42', prevCorrectIndex: 1 });
    const b = buildZukkoMistakeRound(sample, { roundIndex: 2, seed: 'det-42', prevCorrectIndex: 1 });
    expect(a).toEqual(b);

    let prevIdx: number | null = null;
    for (let i = 0; i < 50; i++) {
      const word = ALL_WORDS[i % ALL_WORDS.length]!;
      const round = buildZukkoMistakeRound(word, {
        roundIndex: i,
        seed: 'anti-streak-run',
        prevCorrectIndex: prevIdx,
      });
      if (prevIdx !== null) {
        expect(round.correctIndex).not.toBe(prevIdx);
      }
      prevIdx = round.correctIndex;
    }
  });

  it('escalates soft hints (1 -> 2 -> 3) on wrong taps without punishment and solves on correct tap', () => {
    const round = buildZukkoMistakeRound(ALL_WORDS[5]!, { roundIndex: 0, seed: 'tap-test' });
    const wrongOpts = round.options.filter((o) => !o.isCorrect);
    const correctOpt = round.options.find((o) => o.isCorrect)!;

    let state = createInitialMistakeTapState();
    expect(state.hintLevel).toBe(0);
    expect(state.solved).toBe(false);

    state = applyMistakeTap(state, round, wrongOpts[0]!.id);
    expect(state.solved).toBe(false);
    expect(state.hintLevel).toBe(1);
    expect(state.wrongOptionIds).toEqual([wrongOpts[0]!.id]);

    // Tapping same wrong option again does not duplicate id
    state = applyMistakeTap(state, round, wrongOpts[0]!.id);
    expect(state.wrongOptionIds).toEqual([wrongOpts[0]!.id]);

    state = applyMistakeTap(state, round, wrongOpts[1]!.id);
    expect(state.solved).toBe(false);
    expect(state.hintLevel).toBe(2);

    if (wrongOpts[2]) {
      state = applyMistakeTap(state, round, wrongOpts[2].id);
      expect(state.hintLevel).toBe(3);
    }

    // Unknown id is ignored cleanly
    const beforeUnknown = state;
    state = applyMistakeTap(state, round, 'unknown-id');
    expect(state).toBe(beforeUnknown);

    // Correct tap solves
    state = applyMistakeTap(state, round, correctOpt.id);
    expect(state.solved).toBe(true);

    // Further taps after solve are no-ops
    const solvedState = state;
    expect(applyMistakeTap(state, round, wrongOpts[0]!.id)).toBe(solvedState);
  });

  it('builds deterministic 5-word sprint lists within worldId prioritizing seen words', () => {
    const progress = {
      kitob: {
        wordId: 'kitob',
        status: 'assisted' as const,
        reviewIntervalDays: 1,
        nextReviewDate: '2026-12-28',
        attemptCount: 2,
        assistedCount: 1,
      },
      uzum: {
        wordId: 'uzum',
        status: 'syllable' as const,
        reviewIntervalDays: 1,
        nextReviewDate: '2026-12-28',
        attemptCount: 1,
        assistedCount: 0,
      },
    };

    const run1 = buildZukkoMistakeSprintWords({
      worldId: 2,
      pool: DYNAMIC_WORD_POOL,
      wordProgressMap: progress,
      seed: '2026-12-28-s1',
    });
    const run2 = buildZukkoMistakeSprintWords({
      worldId: 2,
      pool: DYNAMIC_WORD_POOL,
      wordProgressMap: progress,
      seed: '2026-12-28-s1',
    });

    expect(run1).toEqual(run2);
    expect(run1).toHaveLength(ZUKKO_MISTAKE_SPRINT_ROUNDS);
    expect(run1.every((w) => w.kind === 'word' && w.worldId <= 2)).toBe(true);
    const firstTwoIds = new Set(run1.slice(0, 2).map((w) => w.id));
    expect(firstTwoIds.has('kitob')).toBe(true);
    expect(firstTwoIds.has('uzum')).toBe(true);
  });

  it('never selects unfamiliar excluded words (maral) in World 1–4 sprints even when seen', () => {
    const progressWithMaral = {
      maral: {
        wordId: 'maral',
        status: 'assisted' as const,
        reviewIntervalDays: 1,
        nextReviewDate: '2026-12-29',
        attemptCount: 5,
        assistedCount: 2,
      },
    };
    const world1Full = buildZukkoMistakeSprintWords({
      worldId: 1,
      pool: DYNAMIC_WORD_POOL,
      wordProgressMap: progressWithMaral,
      seed: 'exclude-maral-test',
      count: 30,
    });
    expect(world1Full.length).toBeGreaterThanOrEqual(20);
    expect(world1Full.some((w) => w.id === 'maral')).toBe(false);
  });

  it('produces a deterministic native-speaker review snapshot of generated mistakes across all 112 words', () => {
    const reviewTable = ALL_WORDS.map((word, idx) => {
      const round = buildZukkoMistakeRound(word, { roundIndex: idx % 2, seed: 'review-v1' });
      const shownWord = round.slots.map((s) => s.legacyText).join(round.mode === 'syllable_fix' ? '-' : '');
      const distractors = round.options.filter((o) => !o.isCorrect).map((o) => o.legacyText);
      return `${word.worldId}|${word.id}|${round.mode}|${word.text}->${shownWord}|ok:${round.correctLegacy}|dist:${distractors.join(',')}`;
    });
    expect(reviewTable).toHaveLength(112);
    expect(reviewTable).toMatchSnapshot();
  });
});
