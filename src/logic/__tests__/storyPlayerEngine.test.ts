import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  findStoryBySlug,
  INTERACTIVE_STORIES,
  TULKI_BILAN_TURNA_STORY,
  type StoryMediaAsset,
} from '../../data/stories';
import {
  buildStoryPath,
  resolveStoriesRoute,
  STORIES_BASE_PATH,
} from '../stories';
import {
  createInitialStoryChoiceState,
  createInitialSyllableBuildState,
  evaluateStoryChoice,
  isStoryPageReadyToAdvance,
  normalizeStoryToken,
  resolveNarrationAudioAction,
  resolveWordTapAudioAction,
  STORY_SOFT_REVEAL_ATTEMPT,
  stepSyllableBuild,
} from '../storyPlayerEngine';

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

  it('contains the 5-page Tulki bilan Turna story in exact order with safe ready flags', () => {
    expect(INTERACTIVE_STORIES).toHaveLength(1);
    expect(findStoryBySlug('tulki-bilan-turna')).toBe(TULKI_BILAN_TURNA_STORY);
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

    // Every ready=true audio/image asset and every fallbackSrc MUST exist on disk
    const mediaAssets = collectMediaAssets(TULKI_BILAN_TURNA_STORY);
    for (const asset of mediaAssets) {
      if (asset.ready === true) {
        const diskPath = path.join(PUBLIC_DIR, asset.src.replace(/^\//, ''));
        expect(fs.existsSync(diskPath), `Ready image missing: ${diskPath}`).toBe(true);
      }
      if (asset.fallbackSrc) {
        const fallbackDiskPath = path.join(PUBLIC_DIR, asset.fallbackSrc.replace(/^\//, ''));
        expect(fs.existsSync(fallbackDiskPath), `Fallback image missing: ${fallbackDiskPath}`).toBe(
          true,
        );
      }
    }

    for (const page of pages) {
      if (page.narrationAudio.ready === true) {
        const diskPath = path.join(PUBLIC_DIR, page.narrationAudio.src.replace(/^\//, ''));
        expect(fs.existsSync(diskPath), `Ready narration audio missing: ${diskPath}`).toBe(true);
      }
      if (page.highlightWord.audio.ready === true) {
        const diskPath = path.join(PUBLIC_DIR, page.highlightWord.audio.src.replace(/^\//, ''));
        expect(fs.existsSync(diskPath), `Ready word audio missing: ${diskPath}`).toBe(true);
      }
      for (const bubble of page.syllableBuild?.bubbles ?? []) {
        // Phonetic safety: KO‘ must never use plain /audio/syl_ko.mp3
        expect(bubble.audio.src).not.toBe('/audio/syl_ko.mp3');
        if (bubble.audio.ready === true) {
          const diskPath = path.join(PUBLIC_DIR, bubble.audio.src.replace(/^\//, ''));
          expect(fs.existsSync(diskPath), `Ready bubble audio missing: ${diskPath}`).toBe(true);
        }
      }
    }
  });
});

describe('StoryPlayer Pure Engine', () => {
  it('never triggers TTS fallback for long narration audio when ready is false', () => {
    expect(
      resolveNarrationAudioAction({
        src: '/audio/stories/tulki-bilan-turna/page-1.mp3',
        ready: false,
        spokenTextUz: 'Uzun ertak matni',
      }),
    ).toBe('fallback_timer');
    expect(resolveNarrationAudioAction(undefined)).toBe('fallback_timer');
    expect(
      resolveNarrationAudioAction({
        src: '/audio/stories/tulki-bilan-turna/page-1.mp3',
        ready: true,
      }),
    ).toBe('play_static');
  });

  it('routes ZA/LA to static_then_tts and KO‘ (ready=false) straight to tts_only', () => {
    const bubbles = TULKI_BILAN_TURNA_STORY.pages[2]!.syllableBuild!.bubbles;
    const koBubble = bubbles.find((b) => b.id === 'bub-ko-ap')!;
    const zaBubble = bubbles.find((b) => b.id === 'bub-za')!;
    const laBubble = bubbles.find((b) => b.id === 'bub-la')!;

    expect(resolveWordTapAudioAction(koBubble.audio, koBubble.text)).toEqual({
      mode: 'tts_only',
      ttsText: 'ko‘',
    });
    expect(resolveWordTapAudioAction(zaBubble.audio, zaBubble.text)).toEqual({
      mode: 'static_then_tts',
      staticUrl: '/audio/syl_za.mp3',
      ttsText: 'za',
    });
    expect(resolveWordTapAudioAction(laBubble.audio, laBubble.text)).toEqual({
      mode: 'static_then_tts',
      staticUrl: '/audio/syl_la.mp3',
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

    // Wrong 1
    const r1 = evaluateStoryChoice(state, 'opt-cold', question.options, question.softRevealHintUz);
    expect(r1.outcome).toBe('gentle_hint');
    expect(r1.nextState.solved).toBe(false);
    expect(r1.nextState.showReferenceHint).toBe(true);
    expect(r1.nextState.attempts).toBe(1);
    state = r1.nextState;

    // Wrong 2
    const r2 = evaluateStoryChoice(
      state,
      'opt-sleepy',
      question.options,
      question.softRevealHintUz,
    );
    expect(r2.outcome).toBe('gentle_hint');
    expect(r2.nextState.solved).toBe(false);
    expect(r2.nextState.showReferenceHint).toBe(true);
    expect(r2.nextState.attempts).toBe(2);
    state = r2.nextState;

    // Wrong 3 -> soft reveal
    const r3 = evaluateStoryChoice(state, 'opt-cold', question.options, question.softRevealHintUz);
    expect(STORY_SOFT_REVEAL_ATTEMPT).toBe(3);
    expect(r3.outcome).toBe('soft_reveal');
    expect(r3.nextState.solved).toBe(true);
    expect(r3.nextState.revealedByScaffold).toBe(true);
    expect(r3.nextState.selectedOptionId).toBe('opt-plate');

    // Correct on first try
    const direct = evaluateStoryChoice(
      createInitialStoryChoiceState(),
      'opt-plate',
      question.options,
      question.softRevealHintUz,
    );
    expect(direct.outcome).toBe('correct');
    expect(direct.nextState.solved).toBe(true);
    expect(direct.nextState.revealedByScaffold).toBe(false);
  });

  it('assembles KO‘ + ZA into KO‘ZA and gently guides after wrong taps', () => {
    const build = TULKI_BILAN_TURNA_STORY.pages[2]!.syllableBuild!;
    let state = createInitialSyllableBuildState();

    // Distractor LA
    const w1 = stepSyllableBuild(state, 'bub-la', build);
    expect(w1.outcome).toBe('gentle_hint');
    expect(w1.nextState.guidedBubbleId).toBeNull();
    state = w1.nextState;

    // Out of order ZA
    const w2 = stepSyllableBuild(state, 'bub-za', build);
    expect(w2.outcome).toBe('gentle_hint');
    expect(w2.nextState.feedbackUz).toBe(build.wrongOrderHintUz);
    state = w2.nextState;

    // 3rd wrong -> softly highlight KO‘
    const w3 = stepSyllableBuild(state, 'bub-la', build);
    expect(w3.outcome).toBe('gentle_hint');
    expect(w3.nextState.guidedBubbleId).toBe('bub-ko-ap');
    state = w3.nextState;

    // Correct KO‘ then ZA
    const m1 = stepSyllableBuild(state, 'bub-ko-ap', build);
    expect(m1.outcome).toBe('matched_part');
    expect(m1.nextState.assembledSyllables).toEqual(['KO‘']);
    state = m1.nextState;

    const m2 = stepSyllableBuild(state, 'bub-za', build);
    expect(m2.outcome).toBe('completed');
    expect(m2.nextState.assembledSyllables).toEqual(['KO‘', 'ZA']);
    expect(m2.nextState.completed).toBe(true);
  });

  it('gates advancement properly per page kind', () => {
    const [p1, p2, p3, , p5] = TULKI_BILAN_TURNA_STORY.pages;
    expect(isStoryPageReadyToAdvance(p1!, { audioLock: 'fallback_timer' })).toBe(false);
    expect(isStoryPageReadyToAdvance(p1!, { audioLock: 'unlocked' })).toBe(true);

    expect(
      isStoryPageReadyToAdvance(p2!, {
        audioLock: 'unlocked',
        choiceState: createInitialStoryChoiceState(),
      }),
    ).toBe(false);
    expect(
      isStoryPageReadyToAdvance(p3!, {
        audioLock: 'unlocked',
        syllableState: createInitialSyllableBuildState(),
      }),
    ).toBe(false);
    expect(isStoryPageReadyToAdvance(p5!, { audioLock: 'unlocked' })).toBe(true);
  });
});
