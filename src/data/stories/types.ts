export type StoryPageKind =
  | 'listen_repeat'
  | 'choice_image'
  | 'syllable_build'
  | 'ending_moral';

export type StoryAccentTone = 'warm' | 'emerald' | 'amber' | 'sky';
export type StoryCardIconKind = 'snowflake' | 'moon';

export interface StoryAudioAsset {
  /** Static MP3 path under `/audio/...` (auto-played once `ready` is set to `true`). */
  src: string;
  /** Set to `true` only after the `.mp3` file exists in `public/audio/` to avoid 404s. */
  ready?: boolean;
  /** Spoken fallback text used strictly for short word/syllable/option taps via `/api/tts`. */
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
  /** Optional Lucide icon card visual when no `.webp` image is used (no inline `<svg>` drawings). */
  iconKind?: StoryCardIconKind;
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
  /** Audio played when the child taps the option's `🔊` button. */
  audio?: StoryAudioAsset;
  wrongHintUz?: string;
  wrongHintAudio?: StoryAudioAsset;
}

export interface StorySyllableBubble {
  id: string;
  /** Canonical Uzbek Latin syllable (`KO‘`, `ZA`, `LA`). */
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
  /** Optional audio played automatically and on `🔊` tap when a wrong hint appears. */
  hintAudio?: StoryAudioAsset;
  /** Shown gently on the 3rd attempt when the correct option is softly revealed. */
  softRevealHintUz: string;
}

export interface StorySyllableBuild {
  targetWord: string;
  targetSyllables: readonly string[];
  bubbles: readonly StorySyllableBubble[];
  promptUz: string;
  promptAudio?: StoryAudioAsset;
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
  audio?: StoryAudioAsset;
}

export interface StoryWordTiming {
  startSec: number;
  endSec: number;
}

export interface StoryPage {
  id: string;
  pageNumber: number;
  kind: StoryPageKind;
  chapterTitleUz: string;
  illustration: StoryMediaAsset;
  paragraphsUz: readonly string[];
  narrationAudio: StoryAudioAsset;
  /** Audio duration in seconds (verified against disk MP3). */
  narrationDurationSec?: number;
  /** Per-word read-along timestamps aligned 1:1 to tokenized `paragraphsUz`. */
  wordTimings?: readonly StoryWordTiming[];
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
