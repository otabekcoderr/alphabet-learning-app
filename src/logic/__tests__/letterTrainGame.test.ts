import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { DYNAMIC_WORD_POOL } from '../../data/curriculum';
import {
  buildTrainWagons,
  canRenderInLetterTrain,
  computeTrainSceneMetrics,
  isMicTapDebounced,
  LETTER_TRAIN_FAILURE_THRESHOLD,
  LETTER_TRAIN_MAX_STT_ATTEMPTS,
  LETTER_TRAIN_STT_DEBOUNCE_MS,
  resolveLocomotiveTheme,
  resolveWagonVariant,
  resolveZukkoTrainMood,
  shouldActivateTrainTouchFallback,
  shouldAutoPlayTrainInstruction,
  shouldPauseAmbientMotion,
  TRAIN_SCENE_ALIGNMENT,
  TRAIN_WAGON_ASSETS,
  ZUKKO_TRAIN_ASSETS,
} from '../letterTrainLayout';
import { READING_THRESHOLDS } from '../pedagogy';
import {
  createScaffoldingState,
  pauseScaffoldingForSpeech,
  resumeScaffoldingAfterFalseStart,
  tickScaffolding,
} from '../scaffoldingTimer';
import { formatReadingText } from '../../utils/uzbekScript';
import { shouldRunExamScaffoldingTimer } from '../../components/LessonPlayer';

const ROOT = path.resolve(__dirname, '../../..');
const REFORMED_GLYPHS = /[ÖöĞğŞşÇç]/;

describe('LetterTrainGame — all 138 DYNAMIC_WORD_POOL items', () => {
  it('covers exactly 138 items: 112 words allowed, 26 sentences excluded', () => {
    expect(DYNAMIC_WORD_POOL).toHaveLength(138);

    const allowed = DYNAMIC_WORD_POOL.filter((item) => canRenderInLetterTrain(item));
    const excluded = DYNAMIC_WORD_POOL.filter((item) => !canRenderInLetterTrain(item));

    expect(allowed).toHaveLength(112);
    expect(excluded).toHaveLength(26);
    expect(allowed.every((item) => item.kind === 'word')).toBe(true);
    expect(excluded.every((item) => item.kind === 'sentence')).toBe(true);
    expect(excluded.every((item) => item.worldId === 5)).toBe(true);
  });

  it('keeps all 13 single-syllable words as 1 intact wagon without splitting into letters', () => {
    const singleSyllableWords = DYNAMIC_WORD_POOL.filter(
      (item) => canRenderInLetterTrain(item) && item.syllables.length === 1,
    );

    expect(singleSyllableWords).toHaveLength(13);

    const expectedSingle = [
      'NON',
      'KRAN',
      'SUT',
      'TUZ',
      'STUL',
      'SHAR',
      'G‘OZ',
      'TONG',
      'FIL',
      'XAT',
      'QOR',
      'SUV',
      'TOSH',
    ];
    for (const target of expectedSingle) {
      expect(singleSyllableWords.some((item) => item.text === target)).toBe(true);
    }

    for (const item of singleSyllableWords) {
      const wagonsNew = buildTrainWagons(item, 'new_2027');
      const wagonsLegacy = buildTrainWagons(item, 'legacy_1995');

      expect(wagonsNew).toHaveLength(1);
      expect(wagonsLegacy).toHaveLength(1);
      expect(wagonsNew[0]?.rawText).toBe(item.text);
      expect(wagonsNew[0]?.displayText).toBe(formatReadingText(item.text, 'new_2027'));
      expect(wagonsLegacy[0]?.displayText).toBe(item.text);
      expect(wagonsNew[0]?.textColorHex).toBe('#134E4A');
    }
  });

  it('maps all 99 multi-syllable words to 1 wagon per syllable and never mutates rawText', () => {
    const multiSyllableWords = DYNAMIC_WORD_POOL.filter(
      (item) => canRenderInLetterTrain(item) && item.syllables.length >= 2,
    );
    expect(multiSyllableWords).toHaveLength(99);

    for (const item of multiSyllableWords) {
      const wagonsNew = buildTrainWagons(item, 'new_2027');
      const wagonsLegacy = buildTrainWagons(item, 'legacy_1995');

      expect(wagonsNew).toHaveLength(item.syllables.length);
      expect(wagonsLegacy).toHaveLength(item.syllables.length);
      expect(wagonsNew.map((w) => w.rawText).join('')).toBe(item.text);

      for (let i = 0; i < wagonsNew.length; i++) {
        const wNew = wagonsNew[i]!;
        const wLegacy = wagonsLegacy[i]!;
        expect(wNew.rawText).not.toMatch(REFORMED_GLYPHS);
        expect(wNew.displayText).toBe(formatReadingText(wNew.rawText, 'new_2027'));
        expect(wLegacy.displayText).toBe(wLegacy.rawText);
        expect(wNew.textColorHex).toBe('#134E4A');
      }
    }
  });

  it('handles 4-syllable words (VELOSIPED, QO‘ZIQORIN, ASALARI) in both scripts and 360px layout', () => {
    const targets = ['velosiped', 'qoziqorin', 'asalari'];
    for (const id of targets) {
      const item = DYNAMIC_WORD_POOL.find((w) => w.id === id);
      expect(item).toBeDefined();
      const wagonsNew = buildTrainWagons(item!, 'new_2027');
      const wagonsLegacy = buildTrainWagons(item!, 'legacy_1995');
      expect(wagonsNew).toHaveLength(4);
      expect(wagonsNew[3]?.variant).toBe('gold');

      if (id === 'qoziqorin') {
        expect(wagonsNew.map((w) => w.displayText)).toEqual(['QÖ', 'ZI', 'QO', 'RIN']);
        expect(wagonsLegacy.map((w) => w.displayText)).toEqual(['QO‘', 'ZI', 'QO', 'RIN']);
        expect(wagonsNew.map((w) => w.rawText)).toEqual(['QO‘', 'ZI', 'QO', 'RIN']);
      }

      const metrics360First = computeTrainSceneMetrics(4, 360, 0);
      const metrics360Last = computeTrainSceneMetrics(4, 360, 3);
      expect(metrics360First.needsCameraPan).toBe(true);
      expect(metrics360First.locomotiveWidthPct).toBeGreaterThan(0);
      expect(metrics360First.wagonWidthPct).toBeGreaterThan(0);
      expect(Number.isFinite(metrics360First.activePanOffsetPct)).toBe(true);
      expect(metrics360First.activePanOffsetPct).toBeLessThanOrEqual(0);
      expect(metrics360Last.activePanOffsetPct).toBeLessThanOrEqual(
        metrics360First.activePanOffsetPct,
      );

      const metricsDesktop = computeTrainSceneMetrics(4, 960, 0);
      expect(metricsDesktop.needsCameraPan).toBe(false);
      expect(metricsDesktop.totalTrainWidthPct).toBeLessThanOrEqual(96);
    }
  });
});

describe('LetterTrainGame — visual alignment & asset integrity', () => {
  it('aligns locomotive, wagons, and station accurately to train-track-bg rails with #134E4A text', () => {
    expect(TRAIN_SCENE_ALIGNMENT.trackBg.width).toBe(1280);
    expect(TRAIN_SCENE_ALIGNMENT.trackBg.height).toBe(480);
    expect(TRAIN_SCENE_ALIGNMENT.locomotive.bottomPct).toBe(14.35);
    expect(TRAIN_SCENE_ALIGNMENT.wagon.bottomPct).toBe(14.35);
    expect(TRAIN_SCENE_ALIGNMENT.locomotive.bottomPadPx).toBe(20);
    expect(TRAIN_SCENE_ALIGNMENT.wagon.bottomPadPx).toBe(20);
    expect(TRAIN_SCENE_ALIGNMENT.station.bottomPadPx).toBe(29);
    expect(TRAIN_SCENE_ALIGNMENT.station.bottomPct).toBe(14.0);
    expect(TRAIN_SCENE_ALIGNMENT.wagon.textColorHex).toBe('#134E4A');
  });

  it('references only real .webp files existing under public/images/games/', () => {
    const assetPaths = [
      TRAIN_SCENE_ALIGNMENT.trackBg.src,
      TRAIN_SCENE_ALIGNMENT.locomotive.src,
      TRAIN_SCENE_ALIGNMENT.station.src,
      ...Object.values(TRAIN_WAGON_ASSETS),
      ...Object.values(ZUKKO_TRAIN_ASSETS),
    ];

    for (const relUrl of assetPaths) {
      expect(relUrl.startsWith('/images/games/')).toBe(true);
      expect(relUrl.endsWith('.webp')).toBe(true);
      const diskPath = path.join(ROOT, 'public', relUrl.replace(/^\//, ''));
      expect(fs.existsSync(diskPath), `Missing asset on disk: ${diskPath}`).toBe(true);
    }
  });
});

describe('LetterTrainGame — scaffolding, STT debounce/fallback, Zukko moods, no split-attention', () => {
  it('drives 3-step scaffolding (0s -> 4.5s split -> 8.0s audio hint) and pauses during speech', () => {
    let state = createScaffoldingState(0);
    expect(state.usedVisualSplit).toBe(false);
    expect(state.usedAudioHint).toBe(false);

    state = tickScaffolding(state, 4499, READING_THRESHOLDS);
    expect(state.usedVisualSplit).toBe(false);

    state = pauseScaffoldingForSpeech(state, 4499);
    state = tickScaffolding(state, 10000, READING_THRESHOLDS);
    expect(state.usedVisualSplit).toBe(false);
    expect(state.usedAudioHint).toBe(false);

    state = resumeScaffoldingAfterFalseStart(state, 10000, READING_THRESHOLDS);
    state = tickScaffolding(state, 10001, READING_THRESHOLDS);
    expect(state.usedVisualSplit).toBe(true);
    expect(state.usedAudioHint).toBe(false);

    state = tickScaffolding(state, 13600, READING_THRESHOLDS);
    expect(state.usedAudioHint).toBe(true);
  });

  it('enforces >= 1200ms mic debounce and 3-attempt/failure/offline fallback rules', () => {
    expect(LETTER_TRAIN_STT_DEBOUNCE_MS).toBeGreaterThanOrEqual(1200);
    expect(isMicTapDebounced(1000, 1500)).toBe(true);
    expect(isMicTapDebounced(1000, 2199)).toBe(true);
    expect(isMicTapDebounced(1000, 2200)).toBe(false);
    expect(isMicTapDebounced(0, 50)).toBe(false);

    const base = {
      aiOnline: true,
      browserOnline: true,
      micPermissionBlocked: false,
      consecutiveSttFailures: 0,
      sttAttemptsOnStation: 0,
    };
    expect(shouldActivateTrainTouchFallback(base)).toBe(false);
    expect(shouldActivateTrainTouchFallback({ ...base, aiOnline: false })).toBe(true);
    expect(shouldActivateTrainTouchFallback({ ...base, browserOnline: false })).toBe(true);
    expect(shouldActivateTrainTouchFallback({ ...base, micPermissionBlocked: true })).toBe(true);
    expect(
      shouldActivateTrainTouchFallback({
        ...base,
        consecutiveSttFailures: LETTER_TRAIN_FAILURE_THRESHOLD,
      }),
    ).toBe(true);
    expect(
      shouldActivateTrainTouchFallback({
        ...base,
        sttAttemptsOnStation: LETTER_TRAIN_MAX_STT_ATTEMPTS,
      }),
    ).toBe(true);
  });

  it('switches Zukko mood cleanly and pauses ambient motion while reading/recording', () => {
    expect(
      resolveZukkoTrainMood({ isCelebrating: false, isRecording: false, isChecking: false }),
    ).toBe('conductor');
    expect(
      resolveZukkoTrainMood({ isCelebrating: false, isRecording: true, isChecking: false }),
    ).toBe('listening');
    expect(
      resolveZukkoTrainMood({ isCelebrating: false, isRecording: false, isChecking: true }),
    ).toBe('listening');
    expect(
      resolveZukkoTrainMood({ isCelebrating: true, isRecording: true, isChecking: true }),
    ).toBe('celebrate');

    expect(
      shouldPauseAmbientMotion({ isRecording: false, isChecking: false, prefersReducedMotion: false }),
    ).toBe(false);
    expect(
      shouldPauseAmbientMotion({ isRecording: true, isChecking: false, prefersReducedMotion: false }),
    ).toBe(true);
    expect(
      shouldPauseAmbientMotion({ isRecording: false, isChecking: true, prefersReducedMotion: false }),
    ).toBe(true);
    expect(
      shouldPauseAmbientMotion({ isRecording: false, isChecking: false, prefersReducedMotion: true }),
    ).toBe(true);
  });

  it('delegates exam scaffolding timer cleanly when LetterTrainGame handles a word', () => {
    expect(
      shouldRunExamScaffoldingTimer({
        roundFinished: false,
        wordPhase: 'exam',
        hasCurrentItem: true,
        isOfflineFallbackActive: false,
      }),
    ).toBe(true);
    expect(
      shouldRunExamScaffoldingTimer({
        roundFinished: false,
        wordPhase: 'exam',
        hasCurrentItem: true,
        isOfflineFallbackActive: false,
        isDelegatedToGameShell: true,
      }),
    ).toBe(false);
  });
});

describe('LetterTrainGame — source-level invariants', () => {
  it('contains zero inline <svg> tags and uses formatReadingText in LetterTrainGame.tsx', () => {
    const src = fs.readFileSync(path.join(ROOT, 'src/components/games/LetterTrainGame.tsx'), 'utf8');
    expect(src).not.toMatch(/<svg[\s>]/i);
    expect(src).toContain('formatReadingText');
    expect(src).toContain('ZUKKO_TRAIN_ASSETS');
    expect(src).toContain('TRAIN_SCENE_ALIGNMENT');
  });

  it('protects mobile viewport from overflow-x and renders #134E4A Baloo 2 wagon text in index.css', () => {
    const css = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');
    const viewportRule = css.match(/\.letter-train-viewport\s*\{([^}]*)\}/)?.[1] ?? '';
    const wagonTextRule = css.match(/\.letter-train-wagon-text\s*\{([^}]*)\}/)?.[1] ?? '';
    const fallbackGridRule = css.match(/\.letter-train-fallback-grid\s*\{([^}]*)\}/)?.[1] ?? '';

    expect(viewportRule).toContain('overflow: hidden');
    expect(viewportRule).toContain('max-height: clamp(160px, 28dvh, 240px)');
    expect(wagonTextRule).toContain('#134E4A');
    expect(wagonTextRule).toContain('var(--font-display)');
    expect(fallbackGridRule).toContain('repeat(4, minmax(0, 1fr))');
  });

  it('keeps single-screen 100dvh layout without duplicate replay button or fallback mystery box', () => {
    const src = fs.readFileSync(path.join(ROOT, 'src/components/games/LetterTrainGame.tsx'), 'utf8');
    expect(src).not.toContain('letter-train-replay-btn');
    expect(src).toMatch(/\{!isTouchFallbackActive && \(\s*<div className="exam-mystery-stage/);
  });

  it('auto-plays Zukko train intro instruction only once on the 1st exam word', () => {
    expect(shouldAutoPlayTrainInstruction(0, false)).toBe(true);
    expect(shouldAutoPlayTrainInstruction(0, true)).toBe(false);
    expect(shouldAutoPlayTrainInstruction(1, false)).toBe(false);
    expect(shouldAutoPlayTrainInstruction(1, true)).toBe(false);
    expect(shouldAutoPlayTrainInstruction(2, false)).toBe(false);

    const lessonSrc = fs.readFileSync(path.join(ROOT, 'src/components/LessonPlayer.tsx'), 'utf8');
    expect(lessonSrc).toContain('trainIntroPlayedRef');
    expect(lessonSrc).toContain('shouldAutoPlayTrainInstruction(');
    expect(lessonSrc).toContain('wordIndex={trainWordIndex}');
    expect(lessonSrc).toContain('onReplayAudio={() => {');
  });

  it('rotates wagon colors and locomotive accents by wordIndex and animates consist transitions', () => {
    const twoSylWord = DYNAMIC_WORD_POOL.find((w) => w.kind === 'word' && w.syllables.length === 2)!;
    const threeSylWord = DYNAMIC_WORD_POOL.find((w) => w.kind === 'word' && w.syllables.length === 3)!;

    const w0 = buildTrainWagons(twoSylWord, 'new_2027', 0).map((w) => w.variant);
    const w1 = buildTrainWagons(twoSylWord, 'new_2027', 1).map((w) => w.variant);
    const w2 = buildTrainWagons(twoSylWord, 'new_2027', 2).map((w) => w.variant);
    expect(w0).toEqual(['orange', 'emerald']);
    expect(w1).toEqual(['emerald', 'gold']);
    expect(w2).toEqual(['gold', 'orange']);

    expect(buildTrainWagons(threeSylWord, 'new_2027', 0).map((w) => w.variant)).toEqual([
      'orange',
      'emerald',
      'gold',
    ]);
    expect(buildTrainWagons(threeSylWord, 'new_2027', 1).map((w) => w.variant)).toEqual([
      'emerald',
      'gold',
      'orange',
    ]);
    expect(buildTrainWagons(threeSylWord, 'new_2027', 2).map((w) => w.variant)).toEqual([
      'gold',
      'orange',
      'emerald',
    ]);

    expect(resolveWagonVariant(0, 1, 0)).toBe('orange');
    expect(resolveWagonVariant(0, 1, 1)).toBe('emerald');
    expect(resolveWagonVariant(0, 1, 2)).toBe('gold');

    expect(resolveLocomotiveTheme(0).accent).toBe('orange');
    expect(resolveLocomotiveTheme(1).accent).toBe('emerald');
    expect(resolveLocomotiveTheme(2).accent).toBe('gold');
    expect(resolveLocomotiveTheme(3).accent).toBe('orange');

    const trainSrc = fs.readFileSync(path.join(ROOT, 'src/components/games/LetterTrainGame.tsx'), 'utf8');
    expect(trainSrc).toContain('key={`${item.id}-${wordIndex}`}');
    expect(trainSrc).toContain("x: '115%'");
    expect(trainSrc).toContain("x: '-125%'");
    expect(trainSrc).toContain('resolveLocomotiveTheme(wordIndex)');
  });
});
