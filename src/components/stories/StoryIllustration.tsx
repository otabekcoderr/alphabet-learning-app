import { useEffect, useState } from 'react';
import type { StoryMediaAsset } from '../../data/stories/types';
import { formatReadingText, type UzbekScriptMode } from '../../utils/uzbekScript';
import { BookOpen, Moon, Snowflake, Sparkles } from '../Icons';

interface StoryIllustrationProps {
  asset: StoryMediaAsset;
  scriptMode: UzbekScriptMode;
  variant?: 'default' | 'flush' | 'compact' | 'seamless';
}

export function StoryIllustration({
  asset,
  scriptMode,
  variant = 'default',
}: StoryIllustrationProps) {
  const [primaryFailed, setPrimaryFailed] = useState(false);
  const [fallbackFailed, setFallbackFailed] = useState(false);

  useEffect(() => {
    setPrimaryFailed(false);
    setFallbackFailed(false);
  }, [asset.src, asset.fallbackSrc, asset.ready, asset.iconKind]);

  const showPrimary = asset.ready === true && Boolean(asset.src) && !primaryFailed;
  const showFallback = !showPrimary && Boolean(asset.fallbackSrc) && !fallbackFailed;

  const frameClasses = [
    'story-illustration-frame',
    `story-tone-${asset.accentTone}`,
    variant === 'flush' ? 'story-illustration-frame-flush' : '',
    variant === 'compact' ? 'story-illustration-frame-compact' : '',
    variant === 'seamless' ? 'story-illustration-frame-seamless' : '',
  ]
    .filter(Boolean)
    .join(' ');

  if (showPrimary) {
    const imgClasses = [
      'story-illustration-img',
      asset.fallbackFit === 'contain' ? 'story-illustration-img-contain' : '',
    ]
      .filter(Boolean)
      .join(' ');
    return (
      <div className={frameClasses}>
        <img
          src={asset.src}
          alt={formatReadingText(asset.altUz, scriptMode)}
          className={imgClasses}
          loading="eager"
          decoding="async"
          draggable={false}
          onError={() => setPrimaryFailed(true)}
        />
      </div>
    );
  }

  if (showFallback && asset.fallbackSrc) {
    const imgClasses = [
      'story-illustration-img',
      asset.fallbackFit === 'contain' ? 'story-illustration-img-contain' : '',
    ]
      .filter(Boolean)
      .join(' ');
    return (
      <div className={frameClasses}>
        <img
          src={asset.fallbackSrc}
          alt={formatReadingText(asset.altUz, scriptMode)}
          className={imgClasses}
          loading="eager"
          decoding="async"
          draggable={false}
          onError={() => setFallbackFailed(true)}
        />
      </div>
    );
  }

  if (asset.iconKind) {
    const iconSize = variant === 'compact' ? 32 : 44;
    return (
      <div
        className={`${frameClasses} story-illustration-icon-card`}
        role="img"
        aria-label={formatReadingText(asset.altUz, scriptMode)}
      >
        <span
          className={`story-icon-medallion story-icon-medallion-${asset.iconKind}`}
          aria-hidden="true"
        >
          {asset.iconKind === 'snowflake' ? (
            <Snowflake size={iconSize} strokeWidth={2.2} />
          ) : (
            <Moon size={iconSize} strokeWidth={2.2} />
          )}
        </span>
      </div>
    );
  }

  return (
    <div
      className={frameClasses}
      role="img"
      aria-label={formatReadingText(asset.altUz, scriptMode)}
    >
      <div className="story-scene-card">
        <span className="story-scene-icon-badge" aria-hidden="true">
          {variant === 'compact' ? (
            <BookOpen size={16} strokeWidth={2.4} />
          ) : (
            <Sparkles size={22} strokeWidth={2.4} />
          )}
        </span>
        <p className="story-scene-title">{formatReadingText(asset.sceneTitleUz, scriptMode)}</p>
        {variant !== 'compact' && (
          <p className="story-scene-hint">{formatReadingText(asset.sceneHintUz, scriptMode)}</p>
        )}
      </div>
    </div>
  );
}
