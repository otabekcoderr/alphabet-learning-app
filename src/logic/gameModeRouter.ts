import type { InterleavedSessionStep } from './wordPoolEngine';
import { MISTAKE_EXCLUDED_WORD_IDS, canRenderInZukkoMistake } from './zukkoMistakeEngine';

/**
 * Thin Stage-1 router layered cleanly ABOVE `getStage1GameMode` (without editing
 * protected `src/logic/wordPoolEngine.ts`).
 *
 * Returns the `stage1OrderIndex` that should render `ZukkoMistakeGame` in the
 * current lesson session, or `null` when no eligible slot exists.
 *
 * Pedagogical rules:
 * - Only `kind === 'word'` (World 5 sentences stay in `sentence_builder`).
 * - Never on `sourceBucket === 'new'` (a child must not be asked to spot a mistake
 *   in a word they are seeing for the very first time).
 * - Never on words in `MISTAKE_EXCLUDED_WORD_IDS` (e.g. unfamiliar `maral`).
 * - Only at `stage1OrderIndex >= 1` (never the very first step of a session).
 * - At most 1 `ZukkoMistakeGame` per lesson session.
 */
export function pickZukkoMistakeStage1Index(
  queue: readonly InterleavedSessionStep[],
): number | null {
  for (const step of queue) {
    if (step.phase !== 'stage1_build') continue;
    if (step.stage1OrderIndex === null || step.stage1OrderIndex < 1) continue;
    if (step.entry.sourceBucket === 'new') continue;
    if (MISTAKE_EXCLUDED_WORD_IDS.has(step.entry.item.id)) continue;
    if (!canRenderInZukkoMistake(step.entry.item)) continue;
    return step.stage1OrderIndex;
  }
  return null;
}
