import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  findStoryBySlug,
  INTERACTIVE_STORIES,
  OLTIN_TARVUZ_STORY,
  TULKI_BILAN_TURNA_STORY,
  type StoryAudioAsset,
  type StoryMediaAsset,
} from '../../data/stories';
import {
  buildStoryPath,
  resolveStoriesRoute,
  STORIES_BASE_PATH,
} from '../stories';
import {
  countStoryWords,
  createInitialStoryChoiceState,
  createInitialSyllableBuildState,
  evaluateStoryChoice,
  isStoryPageReadyToAdvance,
  normalizeStoryToken,
  pageHasTaskStage,
  resolveActiveWordIndex,
  resolveNarrationAudioAction,
  resolveStageAudio,
  resolveStoryNextStep,
  resolveStoryPrevStep,
  resolveWordTapAudioAction,
  STORY_SOFT_REVEAL_ATTEMPT,
  stepSyllableBuild,
  tokenizeStoryParagraphs,
} from '../storyPlayerEngine';
import { formatReadingText } from '../../utils/uzbekScript';

const ROOT = path.resolve(__dirname, '../../..');
const PUBLIC_DIR = path.join(ROOT, 'public');

function collectMediaAssets(story: typeof TULKI_BILAN_TURNA_STORY): StoryMediaAsset[] {
  const list: StoryMediaAsset[] = [story.cover];
  for (const page of story.pages) {
    list.push(page.illustration);
    if (page.question?.hintReferenceImage) {
      list.push(page.question.hintReferenceImage);
    }
    for (const opt of page.question?.options ?? []) {
      list.push(opt.image);
    }
  }
  return list;
}

function collectAudioAssets(story: typeof TULKI_BILAN_TURNA_STORY): StoryAudioAsset[] {
  const list: StoryAudioAsset[] = [];
  for (const page of story.pages) {
    list.push(page.narrationAudio, page.highlightWord.audio);
    if (page.question?.promptAudio) list.push(page.question.promptAudio);
    if (page.question?.hintAudio) list.push(page.question.hintAudio);
    for (const opt of page.question?.options ?? []) {
      if (opt.audio) list.push(opt.audio);
      if (opt.wrongHintAudio) list.push(opt.wrongHintAudio);
    }
    if (page.syllableBuild?.promptAudio) list.push(page.syllableBuild.promptAudio);
    for (const bubble of page.syllableBuild?.bubbles ?? []) {
      list.push(bubble.audio);
    }
    if (page.ending?.audio) list.push(page.ending.audio);
  }
  return list;
}

describe('Stories Routing & Tulki bilan Turna Dataset Integrity', () => {
  it('resolves /ertaklar and /ertaklar/:slug routes accurately', () => {
    expect(resolveStoriesRoute(STORIES_BASE_PATH)).toEqual({ view: 'index' });
    expect(resolveStoriesRoute('/ertaklar/')).toEqual({ view: 'index' });
    expect(resolveStoriesRoute('/ertaklar/tulki-bilan-turna')).toEqual({
      view: 'player',
      slug: 'tulki-bilan-turna',
    });
    expect(resolveStoriesRoute('/ertaklar/tulki-bilan-turna/')).toEqual({
      view: 'player',
      slug: 'tulki-bilan-turna',
    });
    expect(resolveStoriesRoute('/ertaklar/a/b')).toBeNull();
    expect(resolveStoriesRoute('/maqolalar')).toBeNull();
    expect(resolveStoriesRoute('/')).toBeNull();
    expect(buildStoryPath()).toBe('/ertaklar');
    expect(buildStoryPath('tulki-bilan-turna')).toBe('/ertaklar/tulki-bilan-turna');
  });

  it('wires both stories (Tulki bilan Turna + Oltin tarvuz) with verified disk MP3s and WebP art', () => {
    expect(INTERACTIVE_STORIES).toHaveLength(2);
    expect(INTERACTIVE_STORIES.map((s) => s.slug)).toEqual([
      'tulki-bilan-turna',
      'oltin-tarvuz',
    ]);
    expect(findStoryBySlug('tulki-bilan-turna')).toBe(TULKI_BILAN_TURNA_STORY);
    expect(findStoryBySlug('oltin-tarvuz')).toBe(OLTIN_TARVUZ_STORY);
    expect(findStoryBySlug('non-existent')).toBeNull();

    const pages = TULKI_BILAN_TURNA_STORY.pages;
    expect(pages).toHaveLength(5);
    expect(pages.map((p) => p.kind)).toEqual([
      'listen_repeat',
      'choice_image',
      'syllable_build',
      'choice_image',
      'ending_moral',
    ]);
    expect(pages.map((p) => p.highlightWord.word)).toEqual([
      'UY',
      'OSH',
      'KO‘ZA',
      'OCH',
      'DO‘ST',
    ]);

    const oltinPages = OLTIN_TARVUZ_STORY.pages;
    expect(oltinPages).toHaveLength(5);
    expect(oltinPages.map((p) => p.kind)).toEqual([
      'listen_repeat',
      'choice_image',
      'syllable_build',
      'choice_image',
      'ending_moral',
    ]);
    expect(oltinPages.map((p) => p.highlightWord.word)).toEqual([
      'QUSH',
      'DON',
      'TARVUZ',
      'BOY',
      'MEHR',
    ]);
    expect(OLTIN_TARVUZ_STORY.cover.src).toBe('/images/stories/oltin-tarvuz/page-3.webp');

    // Simplified Page 4 question, 1-2 word options, and q-5.mp3 hint audio (Tulki bilan Turna)
    const p4q = pages[3]!.question!;
    expect(p4q.promptUz).toBe('Turna nega osh yeya olmadi?');
    expect(p4q.options.map((o) => o.labelUz)).toEqual([
      'Yassi likopcha',
      'Sovuq osh',
      'Uyqusi keldi',
    ]);
    expect(p4q.options[0]!.image.src).toBe('/images/stories/tulki-bilan-turna/page-2.webp');
    expect(p4q.options[1]!.image.iconKind).toBe('snowflake');
    expect(p4q.options[2]!.image.iconKind).toBe('moon');
    expect(p4q.hintAudio?.src).toBe('/audio/stories/tulki-bilan-turna/question-audio/q-5.mp3');
    expect(p4q.hintAudio?.ready).toBe(true);

    // Oltin tarvuz Page 2, 3, 4 specific assertions
    const oltinP2q = oltinPages[1]!.question!;
    expect(oltinP2q.promptUz).toBe('Dehqon kimga yordam berdi?');
    expect(oltinP2q.options.map((o) => o.labelUz)).toEqual(['Laylak', 'Tulki', 'Ayiq']);
    expect(oltinP2q.hintAudio?.src).toBe('/audio/stories/oltin-tarvuz/question/q_2.mp3');

    const oltinBubbles = oltinPages[2]!.syllableBuild!.bubbles;
    expect(oltinBubbles.map((b) => b.audio.src)).toEqual([
      '/audio/stories/oltin-tarvuz/word/tar.mp3',
      '/audio/stories/oltin-tarvuz/word/vuz.mp3',
      '/audio/stories/tulki-bilan-turna/words/word-la.mp3',
    ]);
    expect(oltinBubbles.every((b) => b.audio.ready === true)).toBe(true);

    const oltinP4q = oltinPages[3]!.question!;
    expect(oltinP4q.promptUz).toBe('Nega dehqonning tarvuzidan oltin chiqdi?');
    expect(oltinP4q.options.map((o) => o.labelUz)).toEqual([
      'Yaxshilik qildi',
      'Ko‘p uxladi',
      'Qushni haydadi',
    ]);
    expect(oltinP4q.hintReferenceImage?.src).toBe('/images/stories/oltin-tarvuz/page-1.webp');
    expect(oltinP4q.hintAudio?.src).toBe('/audio/stories/oltin-tarvuz/question/q_3_yordam.mp3');

    // Every story: every page narration, highlight word, illustration, and ready=true asset MUST exist on disk
    for (const story of INTERACTIVE_STORIES) {
      expect(story.cover.ready).toBe(true);
      for (const page of story.pages) {
        expect(page.narrationAudio.ready).toBe(true);
        expect(page.highlightWord.audio.ready).toBe(true);
        expect(page.illustration.ready).toBe(true);
      }

      for (const asset of collectMediaAssets(story)) {
        if (asset.ready === true) {
          const diskPath = path.join(PUBLIC_DIR, asset.src.replace(/^\//, ''));
          expect(fs.existsSync(diskPath), `[${story.slug}] Ready image missing: ${diskPath}`).toBe(
            true,
          );
        }
        if (asset.fallbackSrc) {
          const fallbackDiskPath = path.join(PUBLIC_DIR, asset.fallbackSrc.replace(/^\//, ''));
          expect(
            fs.existsSync(fallbackDiskPath),
            `[${story.slug}] Fallback image missing: ${fallbackDiskPath}`,
          ).toBe(true);
        }
      }

      for (const audio of collectAudioAssets(story)) {
        if (audio.ready === true) {
          const diskPath = path.join(PUBLIC_DIR, audio.src.replace(/^\//, ''));
          expect(fs.existsSync(diskPath), `[${story.slug}] Ready audio missing: ${diskPath}`).toBe(
            true,
          );
          expect(
            fs.statSync(diskPath).size,
            `[${story.slug}] Audio too small/empty: ${diskPath}`,
          ).toBeGreaterThan(1024);
        }
      }
    }

    // Page 3 bubbles all use consistent story-folder voice files (never legacy /audio/syl_*.mp3)
    const bubbles = pages[2]!.syllableBuild!.bubbles;
    expect(bubbles.map((b) => b.audio.src)).toEqual([
      "/audio/stories/tulki-bilan-turna/words/word-ko'.mp3",
      '/audio/stories/tulki-bilan-turna/words/word-za.mp3',
      '/audio/stories/tulki-bilan-turna/words/word-la.mp3',
    ]);
    expect(bubbles.every((b) => b.audio.ready === true)).toBe(true);
  });
});

describe('StoryPlayer 2-Step (read -> task) Flow & Pure Engine', () => {
  it('transitions read -> task on pages 2-5 and read -> page 2 directly on page 1', () => {
    const pages = TULKI_BILAN_TURNA_STORY.pages;
    expect(pageHasTaskStage(pages[0]!)).toBe(false);
    expect(pageHasTaskStage(pages[1]!)).toBe(true);
    expect(pageHasTaskStage(pages[2]!)).toBe(true);
    expect(pageHasTaskStage(pages[3]!)).toBe(true);
    expect(pageHasTaskStage(pages[4]!)).toBe(true);

    // Page 1 read -> Page 2 read
    expect(resolveStoryNextStep(pages, 0, 'read')).toEqual({
      kind: 'go_page',
      pageIndex: 1,
      stage: 'read',
    });
    // Page 2 read -> Page 2 task -> Page 3 read
    expect(resolveStoryNextStep(pages, 1, 'read')).toEqual({
      kind: 'enter_task',
      pageIndex: 1,
      stage: 'task',
    });
    expect(resolveStoryNextStep(pages, 1, 'task')).toEqual({
      kind: 'go_page',
      pageIndex: 2,
      stage: 'read',
    });
    // Back from task -> read on same page
    expect(resolveStoryPrevStep(pages, 3, 'task')).toEqual({
      kind: 'back_to_read',
      pageIndex: 3,
      stage: 'read',
    });
    // Back from read -> previous page read
    expect(resolveStoryPrevStep(pages, 2, 'read')).toEqual({
      kind: 'go_page',
      pageIndex: 1,
      stage: 'read',
    });
    // Page 1 prev stays
    expect(resolveStoryPrevStep(pages, 0, 'read')).toEqual({
      kind: 'stay',
      pageIndex: 0,
      stage: 'read',
    });

    // Stage audio lookup
    expect(resolveStageAudio(pages[1]!, 'read')?.src).toContain('/page-audio/page-2.mp3');
    expect(resolveStageAudio(pages[1]!, 'task')?.src).toContain('/question-audio/q-2.mp3');
    expect(resolveStageAudio(pages[2]!, 'task')?.src).toContain('/question-audio/q-3.mp3');
    expect(resolveStageAudio(pages[3]!, 'task')?.src).toContain('/question-audio/q-4.mp3');
    expect(resolveStageAudio(pages[4]!, 'task')?.src).toContain('/question-audio/ending-moral.mp3');
  });

  it('never triggers TTS fallback for long narration audio when ready is false', () => {
    expect(
      resolveNarrationAudioAction({
        src: '/audio/stories/tulki-bilan-turna/page-audio/page-1.mp3',
        ready: false,
        spokenTextUz: 'Uzun ertak matni',
      }),
    ).toBe('fallback_timer');
    expect(resolveNarrationAudioAction(undefined)).toBe('fallback_timer');
    expect(
      resolveNarrationAudioAction({
        src: '/audio/stories/tulki-bilan-turna/page-audio/page-1.mp3',
        ready: true,
      }),
    ).toBe('play_static');
  });

  it('routes all 3 story syllable bubbles to static_then_tts', () => {
    const bubbles = TULKI_BILAN_TURNA_STORY.pages[2]!.syllableBuild!.bubbles;
    const koBubble = bubbles.find((b) => b.id === 'bub-ko-ap')!;
    const zaBubble = bubbles.find((b) => b.id === 'bub-za')!;
    const laBubble = bubbles.find((b) => b.id === 'bub-la')!;

    expect(resolveWordTapAudioAction(koBubble.audio, koBubble.text)).toEqual({
      mode: 'static_then_tts',
      staticUrl: "/audio/stories/tulki-bilan-turna/words/word-ko'.mp3",
      ttsText: 'ko‘',
    });
    expect(resolveWordTapAudioAction(zaBubble.audio, zaBubble.text)).toEqual({
      mode: 'static_then_tts',
      staticUrl: '/audio/stories/tulki-bilan-turna/words/word-za.mp3',
      ttsText: 'za',
    });
    expect(resolveWordTapAudioAction(laBubble.audio, laBubble.text)).toEqual({
      mode: 'static_then_tts',
      staticUrl: '/audio/stories/tulki-bilan-turna/words/word-la.mp3',
      ttsText: 'la',
    });
  });

  it('normalizes apostrophe variants for token matching without mutating display', () => {
    expect(normalizeStoryToken('KO‘')).toBe(normalizeStoryToken('KOʻ'));
    expect(normalizeStoryToken('doʼst')).toBe(normalizeStoryToken("DO'ST"));
  });

  it('evaluates choices softly with hints on attempts 1-2 and soft reveal on attempt 3', () => {
    const question = TULKI_BILAN_TURNA_STORY.pages[3]!.question!;
    let state = createInitialStoryChoiceState();

    const r1 = evaluateStoryChoice(state, 'opt-cold', question.options, question.softRevealHintUz);
    expect(r1.outcome).toBe('gentle_hint');
    expect(r1.nextState.solved).toBe(false);
    expect(r1.nextState.showReferenceHint).toBe(true);
    state = r1.nextState;

    const r2 = evaluateStoryChoice(
      state,
      'opt-sleepy',
      question.options,
      question.softRevealHintUz,
    );
    expect(r2.outcome).toBe('gentle_hint');
    expect(r2.nextState.solved).toBe(false);
    state = r2.nextState;

    const r3 = evaluateStoryChoice(state, 'opt-cold', question.options, question.softRevealHintUz);
    expect(STORY_SOFT_REVEAL_ATTEMPT).toBe(3);
    expect(r3.outcome).toBe('soft_reveal');
    expect(r3.nextState.solved).toBe(true);
    expect(r3.nextState.revealedByScaffold).toBe(true);
    expect(r3.nextState.selectedOptionId).toBe('opt-plate');

    const direct = evaluateStoryChoice(
      createInitialStoryChoiceState(),
      'opt-plate',
      question.options,
      question.softRevealHintUz,
    );
    expect(direct.outcome).toBe('correct');
    expect(direct.nextState.solved).toBe(true);
  });

  it('assembles KO‘ + ZA into KO‘ZA and gently guides after wrong taps', () => {
    const build = TULKI_BILAN_TURNA_STORY.pages[2]!.syllableBuild!;
    let state = createInitialSyllableBuildState();

    const w1 = stepSyllableBuild(state, 'bub-la', build);
    expect(w1.outcome).toBe('gentle_hint');
    expect(w1.nextState.guidedBubbleId).toBeNull();
    state = w1.nextState;

    const w2 = stepSyllableBuild(state, 'bub-za', build);
    expect(w2.outcome).toBe('gentle_hint');
    expect(w2.nextState.feedbackUz).toBe(build.wrongOrderHintUz);
    state = w2.nextState;

    const w3 = stepSyllableBuild(state, 'bub-la', build);
    expect(w3.outcome).toBe('gentle_hint');
    expect(w3.nextState.guidedBubbleId).toBe('bub-ko-ap');
    state = w3.nextState;

    const m1 = stepSyllableBuild(state, 'bub-ko-ap', build);
    expect(m1.outcome).toBe('matched_part');
    state = m1.nextState;

    const m2 = stepSyllableBuild(state, 'bub-za', build);
    expect(m2.outcome).toBe('completed');
    expect(m2.nextState.completed).toBe(true);
  });

  it('gates advancement properly per stage and page kind', () => {
    const [p1, p2, p3, , p5] = TULKI_BILAN_TURNA_STORY.pages;
    expect(isStoryPageReadyToAdvance(p1!, { stage: 'read', audioLock: 'playing' })).toBe(true);
    expect(isStoryPageReadyToAdvance(p2!, { stage: 'read', audioLock: 'unlocked' })).toBe(true);
    expect(
      isStoryPageReadyToAdvance(p2!, {
        stage: 'task',
        audioLock: 'unlocked',
        choiceState: createInitialStoryChoiceState(),
      }),
    ).toBe(false);
    expect(
      isStoryPageReadyToAdvance(p3!, {
        stage: 'task',
        audioLock: 'unlocked',
        syllableState: createInitialSyllableBuildState(),
      }),
    ).toBe(false);
    expect(isStoryPageReadyToAdvance(p5!, { stage: 'task', audioLock: 'unlocked' })).toBe(true);
  });

  it('tokenizes story paragraphs identically across legacy_1995 and new_2027 and validates all pages wordTimings for every story', () => {
    for (const story of INTERACTIVE_STORIES) {
      for (const page of story.pages) {
        const tokenized = tokenizeStoryParagraphs(page.paragraphsUz);
        const flatTokens = tokenized.flat();
        const wordCount = countStoryWords(page.paragraphsUz);
        expect(flatTokens).toHaveLength(wordCount);
        expect(flatTokens.map((t) => t.globalIndex)).toEqual(
          Array.from({ length: wordCount }, (_, i) => i),
        );

        // Script mode formatting preserves exact 1:1 token count (no word splits or drops)
        const legacyWords = flatTokens.map((t) => formatReadingText(t.text, 'legacy_1995'));
        const new2027Words = flatTokens.map((t) => formatReadingText(t.text, 'new_2027'));
        expect(new2027Words).toHaveLength(legacyWords.length);
        expect(new2027Words.every((w) => !/\s/.test(w))).toBe(true);

        // wordTimings strict contract
        expect(page.wordTimings, `[${story.slug}/${page.id}] missing wordTimings`).toBeDefined();
        const timings = page.wordTimings!;
        expect(timings, `[${story.slug}/${page.id}] wordTimings length`).toHaveLength(wordCount);
        expect(page.narrationDurationSec).toBeGreaterThan(0);

        for (let i = 0; i < timings.length; i++) {
          const cur = timings[i]!;
          expect(cur.startSec).toBeGreaterThanOrEqual(0);
          expect(cur.startSec).toBeLessThan(cur.endSec);
          expect(cur.endSec).toBeLessThanOrEqual(page.narrationDurationSec!);
          if (i > 0) {
            expect(timings[i - 1]!.endSec).toBeLessThanOrEqual(cur.startSec);
          }
        }
      }
    }

    // Active word index lookup (before start, mid-word, pause gap, after end)
    const p1Timings = TULKI_BILAN_TURNA_STORY.pages[0]!.wordTimings!;
    expect(resolveActiveWordIndex(p1Timings, 0.05)).toBeNull();
    expect(resolveActiveWordIndex(p1Timings, 0.3)).toBe(0);
    expect(resolveActiveWordIndex(p1Timings, 2.7)).toBeNull(); // natural pause after 'ekan.'
    expect(resolveActiveWordIndex(p1Timings, 3.2)).toBe(6); // 'O‘rmonda'
    expect(resolveActiveWordIndex(p1Timings, 16.18)).toBeNull(); // after last word
    expect(resolveActiveWordIndex(undefined, 1.0)).toBeNull();
  });
});
