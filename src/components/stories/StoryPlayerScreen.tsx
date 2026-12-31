import { useCallback, useEffect, useRef, useState } from 'react';
import { findStoryBySlug, type StoryPage } from '../../data/stories';
import { useDocumentMeta } from '../../logic/articles';
import { buildStoryPath } from '../../logic/stories';
import {
  createInitialStoryChoiceState,
  createInitialSyllableBuildState,
  evaluateStoryChoice,
  isStoryPageReadyToAdvance,
  resolveNarrationAudioAction,
  resolveWordTapAudioAction,
  stepSyllableBuild,
  STORY_FALLBACK_UNLOCK_MS,
  type StoryAudioLockState,
  type StoryChoiceState,
  type StorySyllableBuildState,
} from '../../logic/storyPlayerEngine';
import {
  playAudioClip,
  playAudioClipWithStatus,
  playFeedbackChime,
  playPraiseAudio,
  speakUzbekText,
  startGestureAudioClip,
  stopActiveAudio,
} from '../../utils/audioRecorder';
import { formatReadingText, type UzbekScriptMode } from '../../utils/uzbekScript';
import {
  ArrowLeft,
  ArrowRight,
  CheckIcon,
  MessageCircle,
  Play,
  RotateCcw,
  Sparkles,
  Volume2,
} from '../Icons';
import { StorybookBackdrop } from '../StorybookBackdrop';
import { StoryIllustration } from './StoryIllustration';
import '../../styles/stories.css';

interface StoryPlayerScreenProps {
  slug: string;
  scriptMode: UzbekScriptMode;
  onBackToCatalog: () => void;
  onExitToApp: () => void;
}

export function StoryPlayerScreen({
  slug,
  scriptMode,
  onBackToCatalog,
  onExitToApp,
}: StoryPlayerScreenProps) {
  const story = findStoryBySlug(slug);

  useDocumentMeta({
    title: story ? `${story.titleUz} — ZukkoKids Ertaklar` : 'Ertak topilmadi — ZukkoKids',
    description: story
      ? `${story.titleUz}: ${story.subtitleUz}`
      : 'Tanlangan interaktiv ertak topilmadi.',
    canonicalPath: buildStoryPath(slug),
  });

  const [pageIndex, setPageIndex] = useState(0);
  const [audioLock, setAudioLock] = useState<StoryAudioLockState>('fallback_timer');
  const [audioNoticeUz, setAudioNoticeUz] = useState<string | null>(null);
  const [speakingWord, setSpeakingWord] = useState(false);
  const [choiceStates, setChoiceStates] = useState<Record<string, StoryChoiceState>>({});
  const [syllableStates, setSyllableStates] = useState<Record<string, StorySyllableBuildState>>({});
  const [wobbleTargetId, setWobbleTargetId] = useState<string | null>(null);

  const fallbackTimerRef = useRef<number | null>(null);
  const wobbleTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const wordSeqRef = useRef(0);

  const clearFallbackTimer = useCallback(() => {
    if (fallbackTimerRef.current !== null) {
      window.clearTimeout(fallbackTimerRef.current);
      fallbackTimerRef.current = null;
    }
  }, []);

  const triggerWobble = useCallback((id: string) => {
    if (wobbleTimerRef.current !== null) {
      window.clearTimeout(wobbleTimerRef.current);
    }
    setWobbleTargetId(id);
    wobbleTimerRef.current = window.setTimeout(() => {
      if (mountedRef.current) setWobbleTargetId(null);
      wobbleTimerRef.current = null;
    }, 380);
  }, []);

  const currentPage: StoryPage | null = story ? (story.pages[pageIndex] ?? null) : null;

  const startNarrationForPage = useCallback(
    (page: StoryPage, adoptGestureClip: boolean) => {
      clearFallbackTimer();
      setAudioNoticeUz(null);

      const action = resolveNarrationAudioAction(page.narrationAudio);
      if (action === 'fallback_timer') {
        setAudioLock('fallback_timer');
        fallbackTimerRef.current = window.setTimeout(() => {
          if (mountedRef.current) {
            setAudioLock('unlocked');
          }
          fallbackTimerRef.current = null;
        }, STORY_FALLBACK_UNLOCK_MS);
        return;
      }

      setAudioLock('playing');
      void playAudioClipWithStatus(page.narrationAudio.src, undefined, {
        adoptGestureClip,
      }).then((status) => {
        if (!mountedRef.current) return;
        if (status === 'aborted') return;
        if (status === 'played') {
          setAudioLock('unlocked');
          return;
        }
        if (status === 'autoplay_blocked') {
          setAudioLock('autoplay_blocked');
          return;
        }
        setAudioLock('fallback_timer');
        fallbackTimerRef.current = window.setTimeout(() => {
          if (mountedRef.current) {
            setAudioLock('unlocked');
          }
          fallbackTimerRef.current = null;
        }, STORY_FALLBACK_UNLOCK_MS);
      });
    },
    [clearFallbackTimer],
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearFallbackTimer();
      if (wobbleTimerRef.current !== null) {
        window.clearTimeout(wobbleTimerRef.current);
      }
      stopActiveAudio();
    };
  }, [clearFallbackTimer]);

  // Reset state if story slug changes
  useEffect(() => {
    setPageIndex(0);
    setChoiceStates({});
    setSyllableStates({});
    setSpeakingWord(false);
    setAudioNoticeUz(null);
  }, [slug]);

  // Run audio-lock whenever page changes
  useEffect(() => {
    if (!currentPage) return;
    startNarrationForPage(currentPage, true);
    return () => {
      clearFallbackTimer();
      stopActiveAudio();
    };
  }, [currentPage, startNarrationForPage, clearFallbackTimer]);

  const handleUnlockManually = useCallback(() => {
    playFeedbackChime('pop');
    clearFallbackTimer();
    stopActiveAudio();
    setAudioLock('unlocked');
  }, [clearFallbackTimer]);

  const handleReplayNarration = useCallback(() => {
    if (!currentPage) return;
    playFeedbackChime('pop');
    if (resolveNarrationAudioAction(currentPage.narrationAudio) === 'play_static') {
      startNarrationForPage(currentPage, false);
      return;
    }
    clearFallbackTimer();
    setAudioLock('unlocked');
    setAudioNoticeUz('Bu sahifa ovozi tez kunda qo‘shiladi — hozir birga o‘qib ko‘ring!');
  }, [currentPage, clearFallbackTimer, startNarrationForPage]);

  const handleTapHighlightWord = useCallback(async () => {
    if (!currentPage) return;
    playFeedbackChime('pop');
    const seq = ++wordSeqRef.current;
    setSpeakingWord(true);
    const wordAction = resolveWordTapAudioAction(
      currentPage.highlightWord.audio,
      currentPage.highlightWord.word.toLowerCase(),
    );
    try {
      if (wordAction.mode === 'static_then_tts') {
        await playAudioClip(wordAction.staticUrl, wordAction.ttsText);
      } else {
        await speakUzbekText(wordAction.ttsText);
      }
    } finally {
      if (mountedRef.current && wordSeqRef.current === seq) {
        setSpeakingWord(false);
      }
    }
  }, [currentPage]);

  const handleSelectChoice = useCallback(
    (optionId: string) => {
      if (!currentPage?.question || audioLock !== 'unlocked') return;
      const prev = choiceStates[currentPage.id] ?? createInitialStoryChoiceState();
      const result = evaluateStoryChoice(
        prev,
        optionId,
        currentPage.question.options,
        currentPage.question.softRevealHintUz,
      );
      if (result.outcome === 'ignored') return;

      setChoiceStates((map) => ({ ...map, [currentPage.id]: result.nextState }));

      if (result.outcome === 'correct') {
        playFeedbackChime('success');
        void playPraiseAudio();
      } else if (result.outcome === 'soft_reveal') {
        playFeedbackChime('pop');
      } else {
        playFeedbackChime('pop');
        triggerWobble(optionId);
      }
    },
    [currentPage, audioLock, choiceStates, triggerWobble],
  );

  const handleTapSyllableBubble = useCallback(
    (bubbleId: string) => {
      if (!currentPage?.syllableBuild || audioLock !== 'unlocked') return;
      const bubble = currentPage.syllableBuild.bubbles.find((b) => b.id === bubbleId);
      if (!bubble) return;

      const prev = syllableStates[currentPage.id] ?? createInitialSyllableBuildState();
      const result = stepSyllableBuild(prev, bubbleId, currentPage.syllableBuild);
      if (result.outcome === 'ignored') return;

      setSyllableStates((map) => ({ ...map, [currentPage.id]: result.nextState }));

      const bubbleAudio = resolveWordTapAudioAction(bubble.audio, bubble.text.toLowerCase());
      const playBubbleVoice = () => {
        if (bubbleAudio.mode === 'static_then_tts') {
          void playAudioClip(bubbleAudio.staticUrl, bubbleAudio.ttsText);
        } else {
          void speakUzbekText(bubbleAudio.ttsText);
        }
      };

      if (result.outcome === 'completed') {
        playFeedbackChime('success');
        void playPraiseAudio();
      } else if (result.outcome === 'matched_part') {
        playFeedbackChime('pop');
        playBubbleVoice();
      } else {
        playFeedbackChime('pop');
        triggerWobble(bubbleId);
        playBubbleVoice();
      }
    },
    [currentPage, audioLock, syllableStates, triggerWobble],
  );

  const goToPage = useCallback(
    (nextIndex: number) => {
      if (!story) return;
      const targetPage = story.pages[nextIndex];
      if (!targetPage) return;
      playFeedbackChime('pop');
      if (resolveNarrationAudioAction(targetPage.narrationAudio) === 'play_static') {
        startGestureAudioClip(targetPage.narrationAudio.src);
      }
      setPageIndex(nextIndex);
      if (typeof window !== 'undefined') {
        window.scrollTo?.(0, 0);
      }
    },
    [story, startGestureAudioClip],
  );

  const handleRestart = useCallback(() => {
    setChoiceStates({});
    setSyllableStates({});
    setAudioNoticeUz(null);
    goToPage(0);
  }, [goToPage]);

  if (!story || !currentPage) {
    return (
      <div className="stories-page-shell">
        <StorybookBackdrop />
        <main className="stories-main-wrap">
          <section className="stories-hero-card">
            <h1 className="stories-hero-title">Ertak topilmadi</h1>
            <p className="stories-hero-subtitle">
              Tanlangan ertak hozircha mavjud emas. Ertaklar ro‘yxatiga qaytib, boshqasini tanlang.
            </p>
            <div className="story-nav-row">
              <button
                type="button"
                className="btn-3d-emerald story-nav-btn"
                onClick={onBackToCatalog}
              >
                <ArrowLeft size={18} strokeWidth={2.5} aria-hidden="true" />
                <span>Ertaklar ro‘yxati</span>
              </button>
            </div>
          </section>
        </main>
      </div>
    );
  }

  const totalPages = story.pages.length;
  const isLocked = audioLock !== 'unlocked';
  const choiceState = choiceStates[currentPage.id] ?? createInitialStoryChoiceState();
  const syllableState = syllableStates[currentPage.id] ?? createInitialSyllableBuildState();
  const canAdvance = isStoryPageReadyToAdvance(currentPage, {
    audioLock,
    choiceState,
    syllableState,
  });
  const isLastPage = pageIndex === totalPages - 1;
  const isTextHeavyChoice =
    currentPage.kind === 'choice_image' &&
    Boolean(currentPage.question?.options.some((opt) => opt.labelUz.length > 14));

  return (
    <div className="stories-page-shell story-player-shell">
      <StorybookBackdrop />

      <header className="story-player-topbar">
        <button
          type="button"
          className="btn-3d-cream stories-back-btn"
          onClick={() => {
            playFeedbackChime('pop');
            onBackToCatalog();
          }}
        >
          <ArrowLeft size={18} strokeWidth={2.5} aria-hidden="true" />
          <span>Chiqish</span>
        </button>

        <div className="story-progress-center">
          <h1 className="story-player-title">{formatReadingText(story.titleUz, scriptMode)}</h1>
          <div
            className="story-progress-dots"
            role="progressbar"
            aria-valuemin={1}
            aria-valuemax={totalPages}
            aria-valuenow={pageIndex + 1}
            aria-label={`${pageIndex + 1}-sahifa, jami ${totalPages} sahifa`}
          >
            {story.pages.map((p, idx) => (
              <span
                key={p.id}
                className={[
                  'story-progress-dot',
                  idx < pageIndex ? 'story-progress-dot-done' : '',
                  idx === pageIndex ? 'story-progress-dot-active' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
              />
            ))}
          </div>
        </div>

        <button
          type="button"
          className="story-audio-replay-btn"
          onClick={handleReplayNarration}
          aria-label="Sahifa ovozini qayta eshitish"
          title="Qayta eshitish"
        >
          <Volume2 size={22} strokeWidth={2.5} aria-hidden="true" />
        </button>
      </header>

      <main className="story-player-card">
        <div className="story-media-panel">
          <StoryIllustration asset={currentPage.illustration} scriptMode={scriptMode} />
        </div>

        <div className="story-text-panel">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <span className="story-chapter-label">
              {currentPage.pageNumber}/{totalPages} ·{' '}
              {formatReadingText(currentPage.chapterTitleUz, scriptMode)}
            </span>

            <div className="story-paragraphs">
              {currentPage.paragraphsUz.map((para, idx) => (
                <p key={idx} className="story-paragraph">
                  {formatReadingText(para, scriptMode)}
                </p>
              ))}
            </div>

            <div className="story-highlight-row">
              <span className="story-highlight-caption">O‘zing o‘qib ko‘r:</span>
              <button
                type="button"
                className={`story-highlight-word-btn ${
                  speakingWord ? 'story-highlight-word-speaking' : ''
                }`}
                onClick={() => void handleTapHighlightWord()}
                aria-label={`${currentPage.highlightWord.word} so‘zini eshitish`}
              >
                <span>{formatReadingText(currentPage.highlightWord.word, scriptMode)}</span>
                <Volume2 size={20} strokeWidth={2.5} aria-hidden="true" />
              </button>
            </div>

            {isLocked && (
              <div className="story-lock-bar" role="status" aria-live="polite">
                <span>
                  {audioLock === 'playing'
                    ? 'Ertak o‘qilyapti — diqqat bilan tingla...'
                    : audioLock === 'autoplay_blocked'
                      ? 'Tinglash uchun tugmani bos!'
                      : 'Tayyorlanamiz — sahifani o‘qib ko‘r!'}
                </span>
                <div className="story-lock-actions">
                  {audioLock === 'autoplay_blocked' && (
                    <button
                      type="button"
                      className="story-lock-btn story-lock-btn-primary"
                      onClick={handleReplayNarration}
                    >
                      <Play size={16} fill="currentColor" aria-hidden="true" />
                      <span>Tinglash</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="story-lock-btn"
                    onClick={handleUnlockManually}
                  >
                    <CheckIcon size={16} />
                    <span>Tingladim</span>
                  </button>
                </div>
              </div>
            )}

            {audioNoticeUz && <p className="story-audio-note">{audioNoticeUz}</p>}

            {/* Page 2 & 4: 3-option non-punitive question */}
            {currentPage.kind === 'choice_image' && currentPage.question && (
              <div
                className={`story-interactive-zone ${
                  isLocked ? 'story-interactive-locked' : ''
                }`}
                aria-disabled={isLocked}
              >
                <h2 className="story-question-prompt">
                  {formatReadingText(currentPage.question.promptUz, scriptMode)}
                </h2>

                <div
                  className={`story-options-grid ${
                    isTextHeavyChoice ? 'story-options-grid-text-heavy' : ''
                  }`}
                >
                  {currentPage.question.options.map((opt) => {
                    const isSelectedCorrect =
                      choiceState.solved && opt.isCorrect;
                    const isSoftWrong =
                      !choiceState.solved && choiceState.wrongOptionIds.includes(opt.id);
                    const isWobbling = wobbleTargetId === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={isLocked || choiceState.solved}
                        className={[
                          'story-option-btn',
                          isSelectedCorrect ? 'story-option-btn-correct' : '',
                          isSoftWrong ? 'story-option-btn-soft-wrong' : '',
                          isWobbling ? 'story-option-btn-wobble' : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                        onClick={() => handleSelectChoice(opt.id)}
                      >
                        <div className="story-option-thumb">
                          <StoryIllustration
                            asset={opt.image}
                            scriptMode={scriptMode}
                            variant="compact"
                          />
                        </div>
                        <span>{formatReadingText(opt.labelUz, scriptMode)}</span>
                      </button>
                    );
                  })}
                </div>

                {choiceState.feedbackUz && (
                  <div
                    className={`story-feedback-box ${
                      choiceState.solved ? 'story-feedback-success' : 'story-feedback-hint'
                    }`}
                    role="status"
                    aria-live="polite"
                  >
                    <span>{formatReadingText(choiceState.feedbackUz, scriptMode)}</span>

                    {choiceState.showReferenceHint &&
                      currentPage.question.hintReferenceImage && (
                        <div className="story-hint-ref-row">
                          <div className="story-hint-ref-thumb">
                            <StoryIllustration
                              asset={currentPage.question.hintReferenceImage}
                              scriptMode={scriptMode}
                              variant="compact"
                            />
                          </div>
                          {currentPage.question.hintReferenceCaptionUz && (
                            <p className="story-hint-ref-caption">
                              {formatReadingText(
                                currentPage.question.hintReferenceCaptionUz,
                                scriptMode,
                              )}
                            </p>
                          )}
                        </div>
                      )}
                  </div>
                )}
              </div>
            )}

            {/* Page 3: Syllable assembly (KO‘ + ZA = KO‘ZA) */}
            {currentPage.kind === 'syllable_build' && currentPage.syllableBuild && (
              <div
                className={`story-interactive-zone ${
                  isLocked ? 'story-interactive-locked' : ''
                }`}
                aria-disabled={isLocked}
              >
                <h2 className="story-question-prompt">
                  {formatReadingText(currentPage.syllableBuild.promptUz, scriptMode)}
                </h2>

                <div className="story-syllable-slots" aria-label="Yig‘ilayotgan so‘z">
                  {currentPage.syllableBuild.targetSyllables.map((_, idx) => {
                    const filled = syllableState.assembledSyllables[idx];
                    return (
                      <div key={idx} style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                        {idx > 0 && (
                          <span className="story-syllable-plus" aria-hidden="true">
                            +
                          </span>
                        )}
                        <span
                          className={`story-syllable-slot ${
                            filled ? 'story-syllable-slot-filled' : ''
                          }`}
                        >
                          {filled ? formatReadingText(filled, scriptMode) : '___'}
                        </span>
                      </div>
                    );
                  })}
                </div>

                <div className="story-bubbles-row">
                  {currentPage.syllableBuild.bubbles.map((bubble) => {
                    const isUsed = syllableState.selectedBubbleIds.includes(bubble.id);
                    const isGuided = syllableState.guidedBubbleId === bubble.id;
                    const isWobbling = wobbleTargetId === bubble.id;
                    return (
                      <button
                        key={bubble.id}
                        type="button"
                        disabled={isLocked || isUsed || syllableState.completed}
                        className={[
                          'story-bubble-btn',
                          isUsed ? 'story-bubble-btn-used' : '',
                          isGuided ? 'story-bubble-btn-guided' : '',
                          isWobbling ? 'story-option-btn-wobble' : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                        onClick={() => handleTapSyllableBubble(bubble.id)}
                      >
                        {formatReadingText(bubble.text, scriptMode)}
                      </button>
                    );
                  })}
                </div>

                {syllableState.feedbackUz && (
                  <div
                    className={`story-feedback-box ${
                      syllableState.completed ? 'story-feedback-success' : 'story-feedback-hint'
                    }`}
                    role="status"
                    aria-live="polite"
                  >
                    <span>{formatReadingText(syllableState.feedbackUz, scriptMode)}</span>
                  </div>
                )}
              </div>
            )}

            {/* Page 5: Ending moral + Parent prompt */}
            {currentPage.kind === 'ending_moral' && currentPage.ending && (
              <div className="story-ending-cards">
                <section className="story-moral-card">
                  <h2 className="story-moral-title">
                    <Sparkles size={18} strokeWidth={2.5} aria-hidden="true" />
                    <span>{formatReadingText(currentPage.ending.moralTitleUz, scriptMode)}</span>
                  </h2>
                  <p className="story-moral-text">
                    {formatReadingText(currentPage.ending.moralTextUz, scriptMode)}
                  </p>
                  <p className="story-proverb-pill">
                    {formatReadingText(currentPage.ending.proverbUz, scriptMode)}
                  </p>
                </section>

                <section className="story-parent-card">
                  <h2 className="story-parent-title">
                    <MessageCircle size={18} strokeWidth={2.5} aria-hidden="true" />
                    <span>
                      {formatReadingText(currentPage.ending.parentPromptTitleUz, scriptMode)}
                    </span>
                  </h2>
                  <p className="story-parent-text">
                    {formatReadingText(currentPage.ending.parentQuestionUz, scriptMode)}
                  </p>
                </section>
              </div>
            )}
          </div>

          <div className="story-nav-row">
            {isLastPage ? (
              <>
                <button
                  type="button"
                  className="btn-3d-emerald story-nav-btn"
                  onClick={handleRestart}
                >
                  <RotateCcw size={19} strokeWidth={2.5} aria-hidden="true" />
                  <span>Yana o‘qish</span>
                </button>
                <button
                  type="button"
                  className="btn-3d-cream story-nav-btn"
                  onClick={() => {
                    playFeedbackChime('pop');
                    onExitToApp();
                  }}
                >
                  <ArrowLeft size={19} strokeWidth={2.5} aria-hidden="true" />
                  <span>Chiqish</span>
                </button>
              </>
            ) : (
              <>
                {pageIndex > 0 && (
                  <button
                    type="button"
                    className="btn-3d-cream story-nav-btn"
                    style={{ flex: '0 0 auto', minWidth: 56, padding: '0 16px' }}
                    aria-label="Oldingi sahifa"
                    onClick={() => goToPage(pageIndex - 1)}
                  >
                    <ArrowLeft size={20} strokeWidth={2.5} aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  className="btn-3d-emerald story-nav-btn"
                  disabled={!canAdvance}
                  onClick={() => goToPage(pageIndex + 1)}
                >
                  <span>Keyingi sahifa</span>
                  <ArrowRight size={20} strokeWidth={2.5} aria-hidden="true" />
                </button>
              </>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
