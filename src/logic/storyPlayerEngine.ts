import type {
  StoryAudioAsset,
  StoryChoiceOption,
  StoryPage,
  StorySyllableBuild,
  StoryWordTiming,
} from '../data/stories/types';

export const STORY_FALLBACK_UNLOCK_MS = 1800;
export const STORY_SOFT_REVEAL_ATTEMPT = 3;

export type StoryPageStage = 'read' | 'task';

export type StoryAudioLockState =
  | 'playing'
  | 'autoplay_blocked'
  | 'fallback_timer'
  | 'unlocked';

export type NarrationAudioAction = 'play_static' | 'fallback_timer';

export type WordTapAudioAction =
  | { mode: 'static_then_tts'; staticUrl: string; ttsText: string }
  | { mode: 'tts_only'; ttsText: string };

/**
 * Normalize Uzbek tokens strictly for logic matching (apostrophe variants unified),
 * while UI display continues to use `formatReadingText(..., scriptMode)`.
 */
export function normalizeStoryToken(value: string): string {
  return (value || '')
    .trim()
    .replace(/[‘ʻʼ’`´']/g, "'")
    .replace(/\s+/g, ' ')
    .toUpperCase();
}

/**
 * Pages with a question, syllable build, or ending moral use a 2-step `read` -> `task` flow.
 * Pure listening pages (`listen_repeat`, e.g., Page 1) advance straight to the next page.
 */
export function pageHasTaskStage(page: StoryPage): boolean {
  return page.kind !== 'listen_repeat';
}

export interface StoryStepTransition {
  kind: 'enter_task' | 'back_to_read' | 'go_page' | 'stay';
  pageIndex: number;
  stage: StoryPageStage;
}

export function resolveStoryNextStep(
  pages: readonly StoryPage[],
  pageIndex: number,
  stage: StoryPageStage,
): StoryStepTransition {
  const current = pages[pageIndex];
  if (!current) {
    return { kind: 'stay', pageIndex, stage };
  }
  if (stage === 'read' && pageHasTaskStage(current)) {
    return { kind: 'enter_task', pageIndex, stage: 'task' };
  }
  if (pageIndex + 1 < pages.length) {
    return { kind: 'go_page', pageIndex: pageIndex + 1, stage: 'read' };
  }
  return { kind: 'stay', pageIndex, stage };
}

export function resolveStoryPrevStep(
  pages: readonly StoryPage[],
  pageIndex: number,
  stage: StoryPageStage,
): StoryStepTransition {
  if (!pages[pageIndex]) {
    return { kind: 'stay', pageIndex, stage };
  }
  if (stage === 'task') {
    return { kind: 'back_to_read', pageIndex, stage: 'read' };
  }
  if (pageIndex > 0) {
    return { kind: 'go_page', pageIndex: pageIndex - 1, stage: 'read' };
  }
  return { kind: 'stay', pageIndex, stage };
}

export function resolveStageAudio(
  page: StoryPage,
  stage: StoryPageStage,
): StoryAudioAsset | undefined {
  if (stage === 'read') {
    return page.narrationAudio;
  }
  if (page.kind === 'choice_image') {
    return page.question?.promptAudio;
  }
  if (page.kind === 'syllable_build') {
    return page.syllableBuild?.promptAudio;
  }
  if (page.kind === 'ending_moral') {
    return page.ending?.audio;
  }
  return undefined;
}

/**
 * Long story narration and question prompts must NEVER fall back to `/api/tts`
 * while static `.mp3` files are absent. When `ready !== true`, unlock cleanly via timer.
 */
export function resolveNarrationAudioAction(audio?: StoryAudioAsset): NarrationAudioAction {
  if (audio && audio.ready === true && Boolean(audio.src.trim())) {
    return 'play_static';
  }
  return 'fallback_timer';
}

/**
 * Short highlight words, options, and syllable bubbles play static MP3 first only when `ready === true`,
 * otherwise go straight to cached `/api/tts` without triggering a 404 request.
 */
export function resolveWordTapAudioAction(
  audio: StoryAudioAsset | undefined,
  fallbackText: string,
): WordTapAudioAction {
  const ttsText = (audio?.spokenTextUz ?? fallbackText).trim();
  if (audio && audio.ready === true && Boolean(audio.src.trim())) {
    return {
      mode: 'static_then_tts',
      staticUrl: audio.src,
      ttsText,
    };
  }
  return {
    mode: 'tts_only',
    ttsText,
  };
}

export interface StoryChoiceState {
  attempts: number;
  selectedOptionId: string | null;
  wrongOptionIds: readonly string[];
  solved: boolean;
  revealedByScaffold: boolean;
  feedbackUz: string | null;
  showReferenceHint: boolean;
}

export function createInitialStoryChoiceState(): StoryChoiceState {
  return {
    attempts: 0,
    selectedOptionId: null,
    wrongOptionIds: [],
    solved: false,
    revealedByScaffold: false,
    feedbackUz: null,
    showReferenceHint: false,
  };
}

export interface StoryChoiceEvaluation {
  nextState: StoryChoiceState;
  outcome: 'ignored' | 'correct' | 'gentle_hint' | 'soft_reveal';
}

/**
 * Non-punitive choice evaluation:
 * - Wrong taps never produce a failure/red-X state; they return warm guidance.
 * - On the 3rd wrong attempt (`STORY_SOFT_REVEAL_ATTEMPT`), softly reveals the right option.
 */
export function evaluateStoryChoice(
  state: StoryChoiceState,
  optionId: string,
  options: readonly StoryChoiceOption[],
  softRevealHintUz: string,
): StoryChoiceEvaluation {
  if (state.solved) {
    return { nextState: state, outcome: 'ignored' };
  }
  const picked = options.find((opt) => opt.id === optionId);
  if (!picked) {
    return { nextState: state, outcome: 'ignored' };
  }

  if (picked.isCorrect) {
    return {
      outcome: 'correct',
      nextState: {
        ...state,
        attempts: state.attempts + 1,
        selectedOptionId: picked.id,
        solved: true,
        revealedByScaffold: false,
        feedbackUz: 'Barakalla! Juda to‘g‘ri topding!',
        showReferenceHint: false,
      },
    };
  }

  const nextAttempts = state.attempts + 1;
  const nextWrongIds = state.wrongOptionIds.includes(picked.id)
    ? state.wrongOptionIds
    : [...state.wrongOptionIds, picked.id];

  if (nextAttempts >= STORY_SOFT_REVEAL_ATTEMPT) {
    const correctOption = options.find((opt) => opt.isCorrect);
    return {
      outcome: 'soft_reveal',
      nextState: {
        attempts: nextAttempts,
        selectedOptionId: correctOption?.id ?? null,
        wrongOptionIds: nextWrongIds,
        solved: true,
        revealedByScaffold: true,
        feedbackUz: softRevealHintUz,
        showReferenceHint: true,
      },
    };
  }

  return {
    outcome: 'gentle_hint',
    nextState: {
      attempts: nextAttempts,
      selectedOptionId: picked.id,
      wrongOptionIds: nextWrongIds,
      solved: false,
      revealedByScaffold: false,
      feedbackUz: picked.wrongHintUz ?? 'Yaqin kelding! Yana bir bor o‘ylab ko‘r.',
      showReferenceHint: true,
    },
  };
}

export interface StorySyllableBuildState {
  selectedBubbleIds: readonly string[];
  assembledSyllables: readonly string[];
  wrongAttempts: number;
  lastWrongBubbleId: string | null;
  guidedBubbleId: string | null;
  feedbackUz: string | null;
  completed: boolean;
}

export function createInitialSyllableBuildState(): StorySyllableBuildState {
  return {
    selectedBubbleIds: [],
    assembledSyllables: [],
    wrongAttempts: 0,
    lastWrongBubbleId: null,
    guidedBubbleId: null,
    feedbackUz: null,
    completed: false,
  };
}

export interface StorySyllableStepResult {
  nextState: StorySyllableBuildState;
  outcome: 'ignored' | 'matched_part' | 'completed' | 'gentle_hint';
}

export function stepSyllableBuild(
  state: StorySyllableBuildState,
  bubbleId: string,
  config: StorySyllableBuild,
): StorySyllableStepResult {
  if (state.completed) {
    return { nextState: state, outcome: 'ignored' };
  }
  const bubble = config.bubbles.find((b) => b.id === bubbleId);
  if (!bubble || state.selectedBubbleIds.includes(bubble.id)) {
    return { nextState: state, outcome: 'ignored' };
  }

  const nextIndex = state.assembledSyllables.length;
  const expectedSyllable = config.targetSyllables[nextIndex];
  if (!expectedSyllable) {
    return { nextState: state, outcome: 'ignored' };
  }

  const pickedNorm = normalizeStoryToken(bubble.text);
  const expectedNorm = normalizeStoryToken(expectedSyllable);

  if (pickedNorm === expectedNorm) {
    const nextSelectedIds = [...state.selectedBubbleIds, bubble.id];
    const nextAssembled = [...state.assembledSyllables, bubble.text];
    const isCompleted = nextAssembled.length === config.targetSyllables.length;
    return {
      outcome: isCompleted ? 'completed' : 'matched_part',
      nextState: {
        selectedBubbleIds: nextSelectedIds,
        assembledSyllables: nextAssembled,
        wrongAttempts: state.wrongAttempts,
        lastWrongBubbleId: null,
        guidedBubbleId: null,
        feedbackUz: isCompleted
          ? config.completedMessageUz
          : 'Zo‘r! Endi keyingi bo‘g‘inni bos!',
        completed: isCompleted,
      },
    };
  }

  const nextWrongAttempts = state.wrongAttempts + 1;
  const isPartOfTargetLater = config.targetSyllables
    .slice(nextIndex + 1)
    .some((syl) => normalizeStoryToken(syl) === pickedNorm);

  const guidedBubble =
    nextWrongAttempts >= STORY_SOFT_REVEAL_ATTEMPT
      ? config.bubbles.find(
          (b) =>
            !state.selectedBubbleIds.includes(b.id) &&
            normalizeStoryToken(b.text) === expectedNorm,
        )
      : undefined;

  return {
    outcome: 'gentle_hint',
    nextState: {
      ...state,
      wrongAttempts: nextWrongAttempts,
      lastWrongBubbleId: bubble.id,
      guidedBubbleId: guidedBubble?.id ?? null,
      feedbackUz: guidedBubble
        ? config.softRevealHintUz
        : isPartOfTargetLater
          ? config.wrongOrderHintUz
          : config.wrongHintUz,
    },
  };
}

export interface StoryParagraphToken {
  text: string;
  globalIndex: number;
}

/**
 * Tokenize canonical story paragraphs into word tokens with sequential global indices.
 * Indices remain 1:1 identical across `legacy_1995` and `new_2027` script modes because
 * `formatReadingText(token.text, scriptMode)` runs per token without changing word count.
 */
export function tokenizeStoryParagraphs(
  paragraphs: readonly string[],
): StoryParagraphToken[][] {
  let cursor = 0;
  return paragraphs.map((paragraph) => {
    const rawWords = paragraph.trim().split(/\s+/).filter(Boolean);
    return rawWords.map((text) => {
      const token: StoryParagraphToken = { text, globalIndex: cursor };
      cursor += 1;
      return token;
    });
  });
}

export function countStoryWords(paragraphs: readonly string[]): number {
  let total = 0;
  for (const paragraph of paragraphs) {
    const trimmed = paragraph.trim();
    if (!trimmed) continue;
    total += trimmed.split(/\s+/).length;
  }
  return total;
}

/**
 * Resolve the currently spoken word index from real `<audio>.currentTime`.
 * Returns `null` before speech starts, during inter-sentence pauses, or after speech ends.
 */
export function resolveActiveWordIndex(
  timings: readonly StoryWordTiming[] | undefined,
  currentTimeSec: number,
): number | null {
  if (!timings || timings.length === 0 || !Number.isFinite(currentTimeSec) || currentTimeSec < 0) {
    return null;
  }
  let lo = 0;
  let hi = timings.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const entry = timings[mid]!;
    const isLast = mid === timings.length - 1;
    if (currentTimeSec < entry.startSec) {
      hi = mid - 1;
    } else if (isLast ? currentTimeSec > entry.endSec : currentTimeSec >= entry.endSec) {
      lo = mid + 1;
    } else {
      return mid;
    }
  }
  return null;
}

export function isStoryPageReadyToAdvance(
  page: StoryPage,
  runtime: {
    stage: StoryPageStage;
    audioLock: StoryAudioLockState;
    choiceState?: StoryChoiceState;
    syllableState?: StorySyllableBuildState;
  },
): boolean {
  if (runtime.stage === 'read') {
    return true;
  }
  if (page.kind === 'choice_image') {
    return Boolean(runtime.choiceState?.solved);
  }
  if (page.kind === 'syllable_build') {
    return Boolean(runtime.syllableState?.completed);
  }
  return true;
}
