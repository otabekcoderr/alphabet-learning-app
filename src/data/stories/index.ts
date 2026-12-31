import { TULKI_BILAN_TURNA_STORY } from './tulkiBilanTurna';
import type { InteractiveStory } from './types';

export type {
  InteractiveStory,
  StoryAccentTone,
  StoryAudioAsset,
  StoryChoiceOption,
  StoryChoiceQuestion,
  StoryEndingContent,
  StoryHighlightWord,
  StoryMediaAsset,
  StoryPage,
  StoryPageKind,
  StorySyllableBubble,
  StorySyllableBuild,
  StoryWordTiming,
} from './types';

export { TULKI_BILAN_TURNA_STORY };

export const INTERACTIVE_STORIES: readonly InteractiveStory[] = [TULKI_BILAN_TURNA_STORY];

export function findStoryBySlug(slug: string): InteractiveStory | null {
  const clean = (slug || '').trim().toLowerCase();
  if (!clean) return null;
  return INTERACTIVE_STORIES.find((story) => story.slug.toLowerCase() === clean) ?? null;
}
