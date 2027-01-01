interface WorldIslandArtProps {
  worldId: 0 | 1 | 2 | 3 | 4 | 5 | 'syllable_forest';
  className?: string;
}

const WORLD_ISLAND_IMAGE_MAP: Record<WorldIslandArtProps['worldId'], string> = {
  0: '/images/worlds/world-6-syllables.webp',
  1: '/images/worlds/world-1-forest.webp',
  2: '/images/worlds/world-2-valley.webp',
  3: '/images/worlds/world-3-digraphs.webp',
  4: '/images/worlds/world-4-castle.webp',
  5: '/images/worlds/world-5-space.webp',
  syllable_forest: '/images/worlds/world-6-syllables.webp',
};

/**
 * Storybook floating island illustrations for the 5 Reading Worlds plus the
 * upcoming "Bo‘g‘inlashni o‘rgatish" forest island.
 */
export function WorldIslandArt({ worldId, className = '' }: WorldIslandArtProps) {
  return (
    <img
      src={WORLD_ISLAND_IMAGE_MAP[worldId]}
      alt=""
      aria-hidden="true"
      loading="eager"
      decoding="async"
      draggable={false}
      className={`world-island-svg world-island-img ${className}`.trim()}
    />
  );
}
