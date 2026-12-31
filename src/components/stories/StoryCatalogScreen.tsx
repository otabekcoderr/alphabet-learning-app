import { INTERACTIVE_STORIES } from '../../data/stories';
import {
  buildStoryPath,
  createStoriesLinkHandler,
  STORIES_BASE_PATH,
} from '../../logic/stories';
import { useDocumentMeta } from '../../logic/articles';
import { playFeedbackChime } from '../../utils/audioRecorder';
import { formatReadingText, type UzbekScriptMode } from '../../utils/uzbekScript';
import { ArrowLeft, BookOpen, Clock, Play, Sparkles } from '../Icons';
import { StorybookBackdrop } from '../StorybookBackdrop';
import { StoryIllustration } from './StoryIllustration';
import '../../styles/stories.css';

interface StoryCatalogScreenProps {
  scriptMode: UzbekScriptMode;
  backLabel?: string;
  onBack: () => void;
  onOpenStory: (slug: string) => void;
}

export function StoryCatalogScreen({
  scriptMode,
  backLabel = 'Orqaga',
  onBack,
  onOpenStory,
}: StoryCatalogScreenProps) {
  useDocumentMeta({
    title: 'Ertaklar — ZukkoKids interaktiv ertaklar',
    description:
      '5–7 yoshli bolalar uchun o‘zbekcha interaktiv ertaklar: tinglang, so‘zlarni o‘qing va qiziqarli savollarga javob bering.',
    canonicalPath: STORIES_BASE_PATH,
  });

  return (
    <div className="stories-page-shell">
      <StorybookBackdrop />

      <header className="stories-topbar">
        <button
          type="button"
          className="btn-3d-cream stories-back-btn"
          onClick={() => {
            playFeedbackChime('pop');
            onBack();
          }}
        >
          <ArrowLeft size={18} strokeWidth={2.5} aria-hidden="true" />
          <span>{backLabel}</span>
        </button>

        <span className="story-meta-pill">
          <BookOpen size={14} strokeWidth={2.5} aria-hidden="true" />
          <span>Ertaklar</span>
        </span>
      </header>

      <main className="stories-main-wrap">
        <section className="stories-hero-card">
          <span className="stories-eyebrow">
            <Sparkles size={15} strokeWidth={2.4} aria-hidden="true" />
            <span>5–7 yosh uchun interaktiv ertaklar</span>
          </span>
          <h1 className="stories-hero-title">
            {formatReadingText('Ertak tinglab, o‘qishni o‘rganamiz!', scriptMode)}
          </h1>
          <p className="stories-hero-subtitle">
            {formatReadingText(
              'Har bir ertak qisqa sahifalardan iborat: jazosiz savollar, bo‘g‘inlardan so‘z yig‘ish va yakunda ota-ona bilan suhbat.',
              scriptMode,
            )}
          </p>
        </section>

        <section className="stories-catalog-grid" aria-label="Ertaklar ro‘yxati">
          {INTERACTIVE_STORIES.map((story) => (
            <article key={story.slug} className="story-catalog-card">
              <StoryIllustration asset={story.cover} scriptMode={scriptMode} variant="flush" />

              <div className="story-catalog-card-body">
                <div className="story-meta-row">
                  <span className="story-meta-pill">{story.ageRangeUz}</span>
                  <span className="story-meta-pill story-meta-pill-amber">
                    <Clock size={13} strokeWidth={2.5} aria-hidden="true" />
                    <span>{story.durationUz}</span>
                  </span>
                  <span className="story-meta-pill">{story.pages.length} sahifa</span>
                </div>

                <h2 className="story-catalog-title">
                  {formatReadingText(story.titleUz, scriptMode)}
                </h2>
                <p className="story-catalog-desc">
                  {formatReadingText(story.subtitleUz, scriptMode)}
                </p>

                <a
                  href={buildStoryPath(story.slug)}
                  className="btn-3d-emerald story-catalog-cta"
                  onClick={createStoriesLinkHandler(
                    (nextSlug) => {
                      if (nextSlug) onOpenStory(nextSlug);
                    },
                    story.slug,
                    () => playFeedbackChime('pop'),
                  )}
                >
                  <Play size={20} fill="currentColor" aria-hidden="true" />
                  <span>Ertakni boshlash</span>
                </a>
              </div>
            </article>
          ))}

          <article className="story-catalog-coming-soon" aria-label="Tez kunda yangi ertaklar">
            <span className="story-coming-soon-icon" aria-hidden="true">
              <Sparkles size={28} strokeWidth={2.4} />
            </span>
            <h2 className="story-catalog-title">Tez kunda yangi ertaklar</h2>
            <p className="story-catalog-desc">
              {formatReadingText(
                'Yangi o‘zbek xalq ertaklari va qiziqarli topshiriqlar tayyorlanmoqda.',
                scriptMode,
              )}
            </p>
          </article>
        </section>
      </main>
    </div>
  );
}
