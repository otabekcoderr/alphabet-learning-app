import type { MouseEvent } from 'react';

export const STORIES_BASE_PATH = '/ertaklar';

export type StoriesRoute =
  | { view: 'index' }
  | { view: 'player'; slug: string };

export function resolveStoriesRoute(pathname: string): StoriesRoute | null {
  const normalized = (pathname || '').trim().toLowerCase().replace(/\/+$/, '') || '/';
  if (normalized === STORIES_BASE_PATH) {
    return { view: 'index' };
  }
  if (normalized.startsWith(`${STORIES_BASE_PATH}/`)) {
    const rawSlug = normalized.slice(STORIES_BASE_PATH.length + 1);
    try {
      const slug = decodeURIComponent(rawSlug).trim();
      if (slug && !slug.includes('/')) {
        return { view: 'player', slug };
      }
    } catch {
      return null;
    }
  }
  return null;
}

export function buildStoryPath(slug?: string): string {
  const clean = (slug || '').trim();
  if (!clean) return STORIES_BASE_PATH;
  return `${STORIES_BASE_PATH}/${encodeURIComponent(clean)}`;
}

export function createStoriesLinkHandler(
  onOpenStories?: (slug?: string) => void,
  slug?: string,
  onBeforeOpen?: () => void,
): (event: MouseEvent<HTMLAnchorElement>) => void {
  return (event) => {
    if (!onOpenStories) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
      return;
    }
    event.preventDefault();
    onBeforeOpen?.();
    onOpenStories(slug);
  };
}
