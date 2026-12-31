export type StoryPageKind =
  | 'listen_repeat'
  | 'choice_image'
  | 'syllable_build'
  | 'ending_moral';

export type StoryAccentTone = 'warm' | 'emerald' | 'amber' | 'sky';

export interface StoryAudioAsset {
  /** Static MP3 path under `/audio/...` (auto-played once `ready` is set to `true`). */
  src: string;
  /** Set to `true` only after the `.mp3` file exists in `public/audio/` to avoid 404s. */
  ready?: boolean;
  /** Spoken fallback text used strictly for short word/syllable taps via `/api/tts`. */
  spokenTextUz?: string;
}

export interface StoryMediaAsset {
  /** Static WebP path under `/images/...` (auto-rendered once `ready` is set to `true`). */
  src: string;
  /** Set to `true` only after the `.webp` file exists in `public/images/` to avoid 404s. */
  ready?: boolean;
  /** Optional existing verified `.webp` fallback shown before the dedicated illustration is uploaded. */
  fallbackSrc?: string;
  /** Object-fit used for `fallbackSrc` (`contain` for character cutouts, `cover` for full scenes). */
  fallbackFit?: 'cover' | 'contain';
  altUz: string;
  /** Short scene title shown inside the warm CSS storybook card if no image is ready. */
  sceneTitleUz: string;
  /** Short scene caption shown inside the warm CSS storybook card if no image is ready. */
  sceneHintUz: string;
  accentTone: StoryAccentTone;
}

export interface StoryHighlightWord {
  /** Canonical Uzbek Latin word displayed through `formatReadingText(..., scriptMode)`. */
  word: string;
  syllables?: readonly string[];
  audio: StoryAudioAsset;
}

export interface StoryChoiceOption {
  id: string;
  labelUz: string;
  isCorrect: boolean;
  image: StoryMediaAsset;
  wrongHintUz?: string;
  wrongHintAudio?: StoryAudioAsset;
}

export interface StorySyllableBubble {
  id: string;
  /** Canonical Uzbek Latin syllable (`KOʻ`/`KO‘`, `ZA`, `LA`). */
  text: string;
  audio: StoryAudioAsset;
}

export interface StoryChoiceQuestion {
  promptUz: string;
  promptAudio?: StoryAudioAsset;
  options: readonly StoryChoiceOption[];
  /** Optional mini-illustration shown inside the gentle hint callout after a wrong tap. */
  hintReferenceImage?: StoryMediaAsset;
  hintReferenceCaptionUz?: string;
  /** Shown gently on the 3rd attempt when the correct option is softly revealed. */
  softRevealHintUz: string;
}

export interface StorySyllableBuild {
  targetWord: string;
  targetSyllables: readonly string[];
  bubbles: readonly StorySyllableBubble[];
  promptUz: string;
  wrongHintUz: string;
  wrongOrderHintUz: string;
  softRevealHintUz: string;
  completedMessageUz: string;
}

export interface StoryEndingContent {
  moralTitleUz: string;
  moralTextUz: string;
  proverbUz: string;
  parentPromptTitleUz: string;
  parentQuestionUz: string;
}

export interface StoryPage {
  id: string;
  pageNumber: number;
  kind: StoryPageKind;
  chapterTitleUz: string;
  illustration: StoryMediaAsset;
  paragraphsUz: readonly string[];
  narrationAudio: StoryAudioAsset;
  highlightWord: StoryHighlightWord;
  question?: StoryChoiceQuestion;
  syllableBuild?: StorySyllableBuild;
  ending?: StoryEndingContent;
}

export interface InteractiveStory {
  slug: string;
  titleUz: string;
  subtitleUz: string;
  ageRangeUz: string;
  durationUz: string;
  cover: StoryMediaAsset;
  pages: readonly StoryPage[];
}
