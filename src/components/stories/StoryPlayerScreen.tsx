import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  findStoryBySlug,
  type StoryAudioAsset,
  type StoryChoiceOption,
  type StoryPage,
} from '../../data/stories';
import { useDocumentMeta } from '../../logic/articles';
import { buildStoryPath } from '../../logic/stories';
import {
  createInitialStoryChoiceState,
  createInitialSyllableBuildState,
  evaluateStoryChoice,
  isStoryPageReadyToAdvance,
  pageHasTaskStage,
  resolveActiveWordIndex,
  resolveNarrationAudioAction,
  resolveStageAudio,
  resolveStoryNextStep,
  resolveStoryPrevStep,
  resolveWordTapAudioAction,
  stepSyllableBuild,
  STORY_FALLBACK_UNLOCK_MS,
  tokenizeStoryParagraphs,
  type StoryAudioLockState,
  type StoryChoiceState,
  type StoryPageStage,
  type StorySyllableBuildState,
} from '../../logic/storyPlayerEngine';
import {
  getActiveAudioPlaybackSnapshot,
  pauseActiveAudio,
  playAudioClip,
  playAudioClipWithStatus,
  playFeedbackChime,
  playPraiseAudio,
  resumeActiveAudio,
  speakUzbekText,
  startGestureAudioClip,
  stopActiveAudio,
} from '../../utils/audioRecorder';
import { formatReadingText, type UzbekScriptMode } from '../../utils/uzbekScript';
import {
  ArrowLeft,
  ArrowRight,
  CheckIcon,
  CloseIcon,
  MessageCircle,
  Pause,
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
  const [stage, setStage] = useState<StoryPageStage>('read');
  const [audioLock, setAudioLock] = useState<StoryAudioLockState>('unlocked');
  const [isNarrationPlaying, setIsNarrationPlaying] = useState(false);
  const [isNarrationPaused, setIsNarrationPaused] = useState(false);
  const [nextPulseActive, setNextPulseActive] = useState(false);
  const [activeWordIndex, setActiveWordIndex] = useState<number | null>(null);
  const [speakingControlId, setSpeakingControlId] = useState<string | null>(null);
  const [choiceStates, setChoiceStates] = useState<Record<string, StoryChoiceState>>({});
  const [syllableStates, setSyllableStates] = useState<Record<string, StorySyllableBuildState>>({});
  const [wobbleTargetId, setWobbleTargetId] = useState<string | null>(null);

  const fallbackTimerRef = useRef<number | null>(null);
  const wobbleTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const audioSeqRef = useRef(0);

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

  const tokenizedParagraphs = useMemo(
    () => (currentPage ? tokenizeStoryParagraphs(currentPage.paragraphsUz) : []),
    [currentPage],
  );

  const startStageAudio = useCallback(
    (page: StoryPage, activeStage: StoryPageStage, adoptGestureClip: boolean) => {
      clearFallbackTimer();
      const seq = ++audioSeqRef.current;
      setSpeakingControlId(null);
      setIsNarrationPaused(false);
      setActiveWordIndex(null);
      setNextPulseActive(false);

      const stageAudio = resolveStageAudio(page, activeStage);
      const isTaskLockStage =
        activeStage === 'task' &&
        (page.kind === 'choice_image' || page.kind === 'syllable_build');

      const action = resolveNarrationAudioAction(stageAudio);
      if (action === 'fallback_timer' || !stageAudio) {
        setIsNarrationPlaying(false);
        if (isTaskLockStage) {
          setAudioLock('fallback_timer');
          fallbackTimerRef.current = window.setTimeout(() => {
            if (mountedRef.current && audioSeqRef.current === seq) {
              setAudioLock('unlocked');
            }
            fallbackTimerRef.current = null;
          }, STORY_FALLBACK_UNLOCK_MS);
        } else {
          setAudioLock('unlocked');
        }
        return;
      }

      setIsNarrationPlaying(true);
      setAudioLock(isTaskLockStage ? 'playing' : 'unlocked');

      void playAudioClipWithStatus(stageAudio.src, undefined, {
        adoptGestureClip,
      }).then((status) => {
        if (!mountedRef.current || audioSeqRef.current !== seq) return;
        setIsNarrationPlaying(false);
        setIsNarrationPaused(false);
        setActiveWordIndex(null);
        if (status === 'aborted') return;
        if (status === 'played') {
          setAudioLock('unlocked');
          if (activeStage === 'read') {
            setNextPulseActive(true);
          }
          return;
        }
        if (status === 'autoplay_blocked') {
          setAudioLock(isTaskLockStage ? 'autoplay_blocked' : 'unlocked');
          return;
        }
        if (isTaskLockStage) {
          setAudioLock('fallback_timer');
          fallbackTimerRef.current = window.setTimeout(() => {
            if (mountedRef.current && audioSeqRef.current === seq) {
              setAudioLock('unlocked');
            }
            fallbackTimerRef.current = null;
          }, STORY_FALLBACK_UNLOCK_MS);
        } else {
          setAudioLock('unlocked');
        }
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
    setStage('read');
    setChoiceStates({});
    setSyllableStates({});
    setSpeakingControlId(null);
    setIsNarrationPlaying(false);
    setIsNarrationPaused(false);
    setActiveWordIndex(null);
    setNextPulseActive(false);
  }, [slug]);

  // Play narration or question audio whenever page or stage changes
  useEffect(() => {
    if (!currentPage) return;
    startStageAudio(currentPage, stage, true);
    return () => {
      clearFallbackTimer();
      stopActiveAudio();
    };
  }, [currentPage, stage, startStageAudio, clearFallbackTimer]);

  // Real-time Read-Along word synchronization via active <audio>.currentTime
  useEffect(() => {
    if (stage !== 'read' || !isNarrationPlaying || !currentPage?.wordTimings?.length) {
      return;
    }
    const timings = currentPage.wordTimings;
    let rafId = 0;
    let cancelled = false;

    const tick = () => {
      if (cancelled) return;
      const snap = getActiveAudioPlaybackSnapshot();
      if (snap.active && !snap.paused) {
        const nextIdx = resolveActiveWordIndex(timings, snap.currentTime);
        setActiveWordIndex((prev) => (prev === nextIdx ? prev : nextIdx));
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
    };
  }, [stage, isNarrationPlaying, currentPage]);

  const handleToggleNarrationPlayPause = useCallback(() => {
    if (!currentPage) return;
    playFeedbackChime('pop');

    if (isNarrationPlaying) {
      if (stage === 'read') {
        // Pause in place so the last active Read-Along word stays highlighted
        const snap = getActiveAudioPlaybackSnapshot();
        const frozenWord = resolveActiveWordIndex(currentPage.wordTimings, snap.currentTime);
        if (pauseActiveAudio()) {
          setIsNarrationPlaying(false);
          setIsNarrationPaused(true);
          if (frozenWord !== null) {
            setActiveWordIndex(frozenWord);
          }
          return;
        }
      }
      audioSeqRef.current += 1;
      clearFallbackTimer();
      stopActiveAudio();
      setIsNarrationPlaying(false);
      setIsNarrationPaused(false);
      setActiveWordIndex(null);
      setAudioLock('unlocked');
      return;
    }

    if (stage === 'read' && isNarrationPaused) {
      setNextPulseActive(false);
      void resumeActiveAudio().then((resumed) => {
        if (!mountedRef.current) return;
        if (resumed) {
          setIsNarrationPlaying(true);
          setIsNarrationPaused(false);
        } else {
          startStageAudio(currentPage, stage, false);
        }
      });
      return;
    }

    startStageAudio(currentPage, stage, false);
  }, [currentPage, isNarrationPlaying, isNarrationPaused, stage, clearFallbackTimer, startStageAudio]);

  const handleUnlockManually = useCallback(() => {
    playFeedbackChime('pop');
    audioSeqRef.current += 1;
    clearFallbackTimer();
    stopActiveAudio();
    setIsNarrationPlaying(false);
    setIsNarrationPaused(false);
    setActiveWordIndex(null);
    setAudioLock('unlocked');
  }, [clearFallbackTimer]);

  const playClipForControl = useCallback(
    async (controlId: string, audio: StoryAudioAsset | undefined, fallbackText: string) => {
      const seq = ++audioSeqRef.current;
      clearFallbackTimer();
      setIsNarrationPlaying(false);
      setIsNarrationPaused(false);
      setActiveWordIndex(null);
      setSpeakingControlId(controlId);

      const action = resolveWordTapAudioAction(audio, fallbackText);
      try {
        if (action.mode === 'static_then_tts') {
          await playAudioClip(action.staticUrl, action.ttsText);
        } else if (action.ttsText) {
          await speakUzbekText(action.ttsText);
        }
      } finally {
        if (mountedRef.current && audioSeqRef.current === seq) {
          setSpeakingControlId(null);
        }
      }
    },
    [clearFallbackTimer],
  );

  const handleTapHighlightWord = useCallback(() => {
    if (!currentPage) return;
    playFeedbackChime('pop');
    void playClipForControl(
      `highlight-${currentPage.id}`,
      currentPage.highlightWord.audio,
      currentPage.highlightWord.word.toLowerCase(),
    );
  }, [currentPage, playClipForControl]);

  const handleSpeakQuestionPrompt = useCallback(() => {
    if (!currentPage) return;
    playFeedbackChime('pop');
    const promptAudio = resolveStageAudio(currentPage, 'task');
    if (promptAudio && resolveNarrationAudioAction(promptAudio) === 'play_static') {
      startStageAudio(currentPage, 'task', false);
    }
  }, [currentPage, startStageAudio]);

  const handleSpeakOption = useCallback(
    (option: StoryChoiceOption) => {
      playFeedbackChime('pop');
      void playClipForControl(`opt-${option.id}`, option.audio, option.labelUz);
    },
    [playClipForControl],
  );

  const handleSpeakHint = useCallback(() => {
    if (!currentPage?.question?.hintAudio) return;
    playFeedbackChime('pop');
    void playClipForControl(
      `hint-${currentPage.id}`,
      currentPage.question.hintAudio,
      currentPage.question.hintReferenceCaptionUz ?? '',
    );
  }, [currentPage, playClipForControl]);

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
        if (currentPage.question.hintAudio?.ready) {
          void playClipForControl(
            `hint-${currentPage.id}`,
            currentPage.question.hintAudio,
            currentPage.question.softRevealHintUz,
          );
        }
      } else {
        playFeedbackChime('pop');
        triggerWobble(optionId);
        const picked = currentPage.question.options.find((opt) => opt.id === optionId);
        const hintAudio = picked?.wrongHintAudio ?? currentPage.question.hintAudio;
        if (hintAudio?.ready) {
          void playClipForControl(
            `hint-${currentPage.id}`,
            hintAudio,
            picked?.wrongHintUz ?? currentPage.question.hintReferenceCaptionUz ?? '',
          );
        }
      }
    },
    [currentPage, audioLock, choiceStates, triggerWobble, playClipForControl],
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

      if (result.outcome === 'completed') {
        playFeedbackChime('success');
        void playPraiseAudio();
      } else if (result.outcome === 'matched_part') {
        playFeedbackChime('pop');
        void playClipForControl(`bub-${bubble.id}`, bubble.audio, bubble.text.toLowerCase());
      } else {
        playFeedbackChime('pop');
        triggerWobble(bubbleId);
        void playClipForControl(`bub-${bubble.id}`, bubble.audio, bubble.text.toLowerCase());
      }
    },
    [currentPage, audioLock, syllableStates, triggerWobble, playClipForControl],
  );

  const applyTransition = useCallback(
    (nextPageIndex: number, nextStage: StoryPageStage) => {
      if (!story) return;
      const targetPage = story.pages[nextPageIndex];
      if (!targetPage) return;

      playFeedbackChime('pop');
      setNextPulseActive(false);
      setActiveWordIndex(null);
      setIsNarrationPaused(false);
      const targetAudio = resolveStageAudio(targetPage, nextStage);
      if (targetAudio && resolveNarrationAudioAction(targetAudio) === 'play_static') {
        startGestureAudioClip(targetAudio.src);
      } else {
        stopActiveAudio();
      }
      setPageIndex(nextPageIndex);
      setStage(nextStage);
      if (typeof window !== 'undefined') {
        window.scrollTo?.(0, 0);
      }
    },
    [story],
  );

  const handleNextStep = useCallback(() => {
    if (!story) return;
    const step = resolveStoryNextStep(story.pages, pageIndex, stage);
    if (step.kind === 'stay') return;
    applyTransition(step.pageIndex, step.stage);
  }, [story, pageIndex, stage, applyTransition]);

  const handlePrevStep = useCallback(() => {
    if (!story) return;
    const step = resolveStoryPrevStep(story.pages, pageIndex, stage);
    if (step.kind === 'stay') return;
    applyTransition(step.pageIndex, step.stage);
  }, [story, pageIndex, stage, applyTransition]);

  const handleRestart = useCallback(() => {
    setChoiceStates({});
    setSyllableStates({});
    applyTransition(0, 'read');
  }, [applyTransition]);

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
  const isLocked = stage === 'task' && audioLock !== 'unlocked';
  const choiceState = choiceStates[currentPage.id] ?? createInitialStoryChoiceState();
  const syllableState = syllableStates[currentPage.id] ?? createInitialSyllableBuildState();
  const canAdvance = isStoryPageReadyToAdvance(currentPage, {
    stage,
    audioLock,
    choiceState,
    syllableState,
  });
  const isLastPage = pageIndex === totalPages - 1;
  const hasTask = pageHasTaskStage(currentPage);
  const nextStepLabel =
    stage === 'read' && hasTask
      ? currentPage.kind === 'ending_moral'
        ? 'Xulosa'
        : 'Savolga o‘tish'
      : 'Keyingi sahifa';
  const shouldPulseTaskNext =
    stage === 'task' &&
    !isLastPage &&
    ((currentPage.kind === 'choice_image' && choiceState.solved) ||
      (currentPage.kind === 'syllable_build' && syllableState.completed));

  /* ===== STAGE 1: SOOPER BOOKS CLEAN READING PAGE (`read`) ===== */
  if (stage === 'read') {
    const isHighlightSpeaking = speakingControlId === `highlight-${currentPage.id}`;
    return (
      <div className="stories-page-shell story-book-shell">
        <header className="story-book-topbar">
          <button
            type="button"
            className="story-close-circle-btn"
            onClick={() => {
              playFeedbackChime('pop');
              stopActiveAudio();
              onBackToCatalog();
            }}
            aria-label="Ertaklar ro‘yxatiga qaytish"
            title="Chiqish"
          >
            <CloseIcon size={20} />
          </button>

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

          <span className="story-page-counter" aria-hidden="true">
            {currentPage.pageNumber}/{totalPages}
          </span>
        </header>

        <main className="story-book-spread">
          <div className="story-book-art-wrap">
            <StoryIllustration
              asset={currentPage.illustration}
              scriptMode={scriptMode}
              variant="seamless"
            />
          </div>

          <div className="story-book-copy-wrap">
            <div className="story-book-paragraphs">
              {tokenizedParagraphs.map((tokens, pIdx) => (
                <p key={pIdx} className="story-book-paragraph">
                  {tokens.map((token, tIdx) => {
                    const isActive = activeWordIndex === token.globalIndex;
                    return (
                      <Fragment key={token.globalIndex}>
                        {tIdx > 0 && ' '}
                        <span
                          data-word-index={token.globalIndex}
                          className={`story-word ${isActive ? 'story-word--active' : ''}`}
                        >
                          {formatReadingText(token.text, scriptMode)}
                        </span>
                      </Fragment>
                    );
                  })}
                </p>
              ))}
            </div>

            <div className="story-highlight-row story-highlight-row-book">
              <span className="story-highlight-caption">O‘zing o‘qib ko‘r:</span>
              <button
                type="button"
                className={`story-highlight-word-btn ${
                  isHighlightSpeaking ? 'story-highlight-word-speaking' : ''
                }`}
                onClick={handleTapHighlightWord}
                aria-label={`${currentPage.highlightWord.word} so‘zini eshitish`}
              >
                <span>{formatReadingText(currentPage.highlightWord.word, scriptMode)}</span>
                <Volume2 size={20} strokeWidth={2.5} aria-hidden="true" />
              </button>
            </div>
          </div>
        </main>

        {/* Floating Sooper Books Capsule Controls */}
        <nav className="story-capsule-dock" aria-label="Sahifa boshqaruvi">
          <div className="story-capsule-pill">
            <button
              type="button"
              className="story-capsule-btn story-capsule-btn-nav"
              disabled={pageIndex === 0}
              onClick={handlePrevStep}
              aria-label="Oldingi sahifa"
            >
              <ArrowLeft size={22} strokeWidth={2.6} aria-hidden="true" />
            </button>

            <button
              type="button"
              className={`story-capsule-btn story-capsule-btn-play ${
                isNarrationPlaying ? 'story-capsule-btn-playing' : ''
              }`}
              onClick={handleToggleNarrationPlayPause}
              aria-label={isNarrationPlaying ? 'Ovozni to‘xtatish' : 'Sahifani tinglash'}
              aria-pressed={isNarrationPlaying}
            >
              {isNarrationPlaying ? (
                <Pause size={24} fill="currentColor" aria-hidden="true" />
              ) : (
                <Play size={24} fill="currentColor" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              className={`story-capsule-btn story-capsule-btn-next ${
                nextPulseActive ? 'story-next-pulse' : ''
              }`}
              onClick={handleNextStep}
              aria-label={nextStepLabel}
            >
              <ArrowRight size={22} strokeWidth={2.6} aria-hidden="true" />
            </button>
          </div>
        </nav>
      </div>
    );
  }

  /* ===== STAGE 2: CLEAN FOCUSED ACTIVITY / ENDING (`task`) ===== */
  return (
    <div className="stories-page-shell story-task-shell">
      <StorybookBackdrop />

      <header className="story-task-topbar">
        <button
          type="button"
          className="btn-3d-cream story-return-book-btn"
          onClick={handlePrevStep}
        >
          <ArrowLeft size={18} strokeWidth={2.5} aria-hidden="true" />
          <span>Ertakka qaytish</span>
        </button>

        <div
          className="story-progress-dots"
          role="progressbar"
          aria-valuemin={1}
          aria-valuemax={totalPages}
          aria-valuenow={pageIndex + 1}
          aria-label={`${pageIndex + 1}-sahifa topshirig‘i`}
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

        <button
          type="button"
          className="story-close-circle-btn"
          onClick={() => {
            playFeedbackChime('pop');
            stopActiveAudio();
            onBackToCatalog();
          }}
          aria-label="Ertaklar ro‘yxatiga qaytish"
          title="Chiqish"
        >
          <CloseIcon size={20} />
        </button>
      </header>

      <main className="story-task-card">
        <div className="story-task-scroll-body">
          {isLocked && (
          <div className="story-lock-bar" role="status" aria-live="polite">
            <span>
              {audioLock === 'playing'
                ? 'Savol o‘qilyapti — diqqat bilan tingla...'
                : audioLock === 'autoplay_blocked'
                  ? 'Savolni tinglash uchun tugmani bos!'
                  : 'Tayyorlanamiz...'}
            </span>
            <div className="story-lock-actions">
              {audioLock === 'autoplay_blocked' && (
                <button
                  type="button"
                  className="story-lock-btn story-lock-btn-primary"
                  onClick={handleSpeakQuestionPrompt}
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

        {/* Page 2 & 4: Simplified voiced 3-option question */}
        {currentPage.kind === 'choice_image' && currentPage.question && (
          <div className="story-task-body">
            <div className="story-task-prompt-row">
              <h1 className="story-task-prompt">
                {formatReadingText(currentPage.question.promptUz, scriptMode)}
              </h1>
              <button
                type="button"
                className={`story-voice-btn ${isNarrationPlaying ? 'story-voice-btn-playing' : ''}`}
                onClick={handleSpeakQuestionPrompt}
                aria-label="Savolni qayta eshitish"
                title="Eshitish"
              >
                <Volume2 size={22} strokeWidth={2.5} aria-hidden="true" />
              </button>
            </div>

            <div
              className={`story-choice-cards-grid ${isLocked ? 'story-interactive-locked' : ''}`}
              aria-disabled={isLocked}
            >
              {currentPage.question.options.map((opt) => {
                const isSelectedCorrect = choiceState.solved && opt.isCorrect;
                const isSoftWrong =
                  !choiceState.solved && choiceState.wrongOptionIds.includes(opt.id);
                const isWobbling = wobbleTargetId === opt.id;
                const isOptSpeaking = speakingControlId === `opt-${opt.id}`;

                return (
                  <div
                    key={opt.id}
                    className={[
                      'story-choice-card-shell',
                      isSelectedCorrect ? 'story-choice-card-correct' : '',
                      isSoftWrong ? 'story-choice-card-soft-wrong' : '',
                      isWobbling ? 'story-option-btn-wobble' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                  >
                    <button
                      type="button"
                      className="story-choice-card-select"
                      disabled={isLocked || choiceState.solved}
                      onClick={() => handleSelectChoice(opt.id)}
                    >
                      <div className="story-choice-card-visual">
                        <StoryIllustration
                          asset={opt.image}
                          scriptMode={scriptMode}
                          variant="compact"
                        />
                      </div>
                      <span className="story-choice-card-label">
                        {formatReadingText(opt.labelUz, scriptMode)}
                      </span>
                    </button>

                    <button
                      type="button"
                      className={`story-option-audio-btn ${
                        isOptSpeaking ? 'story-voice-btn-playing' : ''
                      }`}
                      aria-label={`${opt.labelUz} javobini eshitish`}
                      title="Eshitish"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSpeakOption(opt);
                      }}
                    >
                      <Volume2 size={18} strokeWidth={2.5} aria-hidden="true" />
                    </button>
                  </div>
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
                <div className="story-feedback-header-row">
                  <span>{formatReadingText(choiceState.feedbackUz, scriptMode)}</span>
                  {currentPage.question.hintAudio && !choiceState.solved && (
                    <button
                      type="button"
                      className={`story-voice-btn story-voice-btn-sm ${
                        speakingControlId === `hint-${currentPage.id}`
                          ? 'story-voice-btn-playing'
                          : ''
                      }`}
                      onClick={handleSpeakHint}
                      aria-label="Ishorani qayta eshitish"
                      title="Eshitish"
                    >
                      <Volume2 size={18} strokeWidth={2.5} aria-hidden="true" />
                    </button>
                  )}
                </div>

                {choiceState.showReferenceHint && currentPage.question.hintReferenceImage && (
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
                        {formatReadingText(currentPage.question.hintReferenceCaptionUz, scriptMode)}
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
          <div className="story-task-body">
            <div className="story-task-prompt-row">
              <h1 className="story-task-prompt">
                {formatReadingText(currentPage.syllableBuild.promptUz, scriptMode)}
              </h1>
              <button
                type="button"
                className={`story-voice-btn ${isNarrationPlaying ? 'story-voice-btn-playing' : ''}`}
                onClick={handleSpeakQuestionPrompt}
                aria-label="Topshiriqni qayta eshitish"
                title="Eshitish"
              >
                <Volume2 size={22} strokeWidth={2.5} aria-hidden="true" />
              </button>
            </div>

            <div
              className={`story-interactive-zone ${isLocked ? 'story-interactive-locked' : ''}`}
              aria-disabled={isLocked}
            >
              <div className="story-syllable-slots" aria-label="Yig‘ilayotgan so‘z">
                {currentPage.syllableBuild.targetSyllables.map((_, idx) => {
                  const filled = syllableState.assembledSyllables[idx];
                  return (
                    <div
                      key={idx}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}
                    >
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
          </div>
        )}

        {/* Page 5: Ending moral + Parent prompt */}
        {currentPage.kind === 'ending_moral' && currentPage.ending && (
          <div className="story-ending-cards">
            <section className="story-moral-card">
              <div className="story-feedback-header-row">
                <h1 className="story-moral-title">
                  <Sparkles size={20} strokeWidth={2.5} aria-hidden="true" />
                  <span>{formatReadingText(currentPage.ending.moralTitleUz, scriptMode)}</span>
                </h1>
                {currentPage.ending.audio && (
                  <button
                    type="button"
                    className={`story-voice-btn story-voice-btn-sm ${
                      isNarrationPlaying ? 'story-voice-btn-playing' : ''
                    }`}
                    onClick={handleToggleNarrationPlayPause}
                    aria-label={isNarrationPlaying ? 'Ovozni to‘xtatish' : 'Xulosani tinglash'}
                    title="Tinglash"
                  >
                    {isNarrationPlaying ? (
                      <Pause size={18} fill="currentColor" aria-hidden="true" />
                    ) : (
                      <Volume2 size={18} strokeWidth={2.5} aria-hidden="true" />
                    )}
                  </button>
                )}
              </div>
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
                  stopActiveAudio();
                  onExitToApp();
                }}
              >
                <ArrowLeft size={19} strokeWidth={2.5} aria-hidden="true" />
                <span>Chiqish</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              className={`btn-3d-emerald story-nav-btn ${
                shouldPulseTaskNext ? 'story-next-pulse story-next-pulse-rect' : ''
              }`}
              disabled={!canAdvance}
              onClick={handleNextStep}
            >
              <span>Keyingi sahifa</span>
              <ArrowRight size={20} strokeWidth={2.5} aria-hidden="true" />
            </button>
          )}
        </div>
      </main>
    </div>
  );
}
