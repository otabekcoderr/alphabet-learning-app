import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import {
  WORLD0_ASSETS,
  WORLD0_AUDIO,
  WORLD0_LESSONS,
  WORLD0_META,
  collectWorld0AssetPaths,
  getWorld0Lesson,
  type World0BlendStep,
  type World0DecodePickStep,
  type World0LessonId,
  type World0ListenStep,
  type World0MasteryGateStep,
  type World0MemoryMiniStep,
  type World0PhonemicPickStep,
  type World0PickOption,
  type World0TraceStep,
} from '../../data/world0Curriculum';
import { resolveTraceGuideStrokes } from '../../logic/letterIslandEngine';
import {
  WORLD0_ADVANCE_MAX_WAIT_MS,
  WORLD0_HINT_WRONG_THRESHOLD,
  WORLD0_MEMORY_MISMATCH_DELAY_MS,
  WORLD0_TAP_COOLDOWN_MS,
  clearWorld0ActiveStep,
  createWorld0MasteryGateState,
  createWorld0MemoryState,
  createWorld0StepAdvanceGuard,
  deterministicShuffleWorld0,
  evaluateWorld0MasteryTap,
  getWorld0LessonTotalSteps,
  isWorld0LessonUnlocked,
  loadWorld0ActiveStep,
  normalizeWorld0Progress,
  resolveNextWorld0LessonId,
  resolveWorld0MemoryMismatch,
  saveWorld0ActiveStep,
  tapWorld0MemoryCard,
  type World0MasteryGateState,
  type World0MemoryState,
  type World0ProgressState,
} from '../../logic/world0Engine';
import {
  playFeedbackChime,
  playStaticAudioChain,
  preloadAudioUrls,
  stopActiveAudio,
} from '../../utils/audioRecorder';
import { triggerCelebrationBurst } from '../../utils/soundEffects';
import { ArrowRight, Check, Home, RotateCcw, Sparkles, Star, Volume2 } from '../Icons';
import { GameShellHud } from './GameShellHud';
import { TraceCanvas } from './TraceCanvas';
import '../../styles/world0.css';

export interface World0PlayerProps {
  progress: World0ProgressState;
  initialLessonId?: World0LessonId;
  seed: string;
  onLessonCompleted: (payload: {
    lessonId: World0LessonId;
    masteryFirstTryScore?: number;
  }) => void;
  onGoToWorld1: () => void;
  onExit: () => void;
}

const STEP_ADVANCE_DELAY_MS = 650;
const WOBBLE_CLEAR_DELAY_MS = 480;

export function World0Player({
  progress,
  initialLessonId,
  seed,
  onLessonCompleted,
  onGoToWorld1,
  onExit,
}: World0PlayerProps) {
  const prefersReducedMotion = useReducedMotion() ?? false;
  const normProgress = useMemo(() => normalizeWorld0Progress(progress), [progress]);

  const initialResume = useMemo(() => {
    const saved = loadWorld0ActiveStep();
    if (
      saved &&
      isWorld0LessonUnlocked(normProgress, saved.lessonId) &&
      (!initialLessonId || initialLessonId === saved.lessonId)
    ) {
      return saved;
    }
    const targetLessonId =
      initialLessonId && isWorld0LessonUnlocked(normProgress, initialLessonId)
        ? initialLessonId
        : resolveNextWorld0LessonId(normProgress);
    return { lessonId: targetLessonId, stepIndex: 0 };
  }, [initialLessonId, normProgress]);

  const [lessonId, setLessonId] = useState<World0LessonId>(initialResume.lessonId);
  const [stepIndex, setStepIndex] = useState<number>(initialResume.stepIndex);
  const [runNonce, setRunNonce] = useState(0);
  const [showVictory, setShowVictory] = useState(false);
  const [lastMasteryScore, setLastMasteryScore] = useState<number | null>(null);
  const [isAdvancingStep, setIsAdvancingStep] = useState(false);

  // Per-step interactive state
  const [listenTapped, setListenTapped] = useState(false);
  const [traceCompleted, setTraceCompleted] = useState(false);
  const [traceResetEpoch, setTraceResetEpoch] = useState(0);
  const [traceHintEpoch, setTraceHintEpoch] = useState(0);

  // Blend state
  const [blendStage, setBlendStage] = useState<0 | 1 | 2>(0);

  // Pick state (phonemic_pick & decode_pick)
  const [pickWrongCount, setPickWrongCount] = useState(0);
  const [wobbleOptId, setWobbleOptId] = useState<string | null>(null);
  const [correctOptId, setCorrectOptId] = useState<string | null>(null);
  const [pickLocked, setPickLocked] = useState(false);
  const lastPickTapMsRef = useRef<number>(0);

  // Lesson 6 mini-memory & mastery gate state
  const [memoryState, setMemoryState] = useState<World0MemoryState | null>(null);
  const [masteryState, setMasteryState] = useState<World0MasteryGateState>(() =>
    createWorld0MasteryGateState(),
  );
  const [masteryRetryNonce, setMasteryRetryNonce] = useState(0);
  const [masteryLocked, setMasteryLocked] = useState(false);

  const mountedRef = useRef(true);
  const audioOpIdRef = useRef(0);
  const advanceGuardRef = useRef(createWorld0StepAdvanceGuard(WORLD0_ADVANCE_MAX_WAIT_MS));
  const wobbleTimerRef = useRef<number | null>(null);
  const memoryTimerRef = useRef<number | null>(null);

  const clearNonAdvanceTimers = useCallback(() => {
    if (wobbleTimerRef.current !== null) {
      window.clearTimeout(wobbleTimerRef.current);
      wobbleTimerRef.current = null;
    }
    if (memoryTimerRef.current !== null) {
      window.clearTimeout(memoryTimerRef.current);
      memoryTimerRef.current = null;
    }
  }, []);

  const clearAllTimersAndAdvance = useCallback(() => {
    advanceGuardRef.current.cancelAll();
    setIsAdvancingStep(false);
    clearNonAdvanceTimers();
  }, [clearNonAdvanceTimers]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      audioOpIdRef.current += 1;
      clearAllTimersAndAdvance();
      stopActiveAudio();
    };
  }, [clearAllTimersAndAdvance]);

  // Persist current lessonId + stepIndex in sessionStorage so accidental refresh resumes cleanly
  useEffect(() => {
    if (showVictory) {
      clearWorld0ActiveStep();
      return;
    }
    saveWorld0ActiveStep(lessonId, stepIndex);
  }, [lessonId, stepIndex, showVictory]);

  // Preload static World 0.1 audio clips on mount
  useEffect(() => {
    const { audioUrls } = collectWorld0AssetPaths();
    void preloadAudioUrls(audioUrls);
  }, []);

  const playStaticSafe = useCallback(async (url: string) => {
    const opId = ++audioOpIdRef.current;
    try {
      await playStaticAudioChain([url]);
    } finally {
      if (!mountedRef.current || audioOpIdRef.current !== opId) return;
    }
  }, []);

  const playSequenceSafe = useCallback(async (urls: readonly string[], gapMs = 110) => {
    const opId = ++audioOpIdRef.current;
    for (let i = 0; i < urls.length; i++) {
      const url = urls[i];
      if (!url) continue;
      if (!mountedRef.current || audioOpIdRef.current !== opId) return;
      const status = await playStaticAudioChain([url]);
      if (!mountedRef.current || audioOpIdRef.current !== opId) return;
      if (status === 'aborted') return;
      if (i < urls.length - 1 && gapMs > 0) {
        await new Promise<void>((resolve) => {
          window.setTimeout(resolve, gapMs);
        });
      }
    }
  }, []);

  const lesson = useMemo(() => getWorld0Lesson(lessonId), [lessonId]);
  const currentStep = lesson.steps[stepIndex] ?? lesson.steps[0]!;

  // Reset per-step UI state cleanly when step changes
  const resetStepLocalState = useCallback(
    (nextStep: typeof currentStep, nextSeed: string) => {
      clearNonAdvanceTimers();
      setIsAdvancingStep(false);
      setListenTapped(false);
      setTraceCompleted(false);
      setTraceResetEpoch((e) => e + 1);
      setTraceHintEpoch(0);
      setBlendStage(0);
      setPickWrongCount(0);
      setWobbleOptId(null);
      setCorrectOptId(null);
      setPickLocked(false);
      setMasteryLocked(false);

      if (nextStep.kind === 'memory_mini') {
        setMemoryState(createWorld0MemoryState(nextStep.pairs, nextSeed));
      } else {
        setMemoryState(null);
      }

      if (nextStep.kind === 'mastery_gate') {
        setMasteryState(
          createWorld0MasteryGateState(
            nextStep.questions.length,
            nextStep.minFirstTryCorrect,
          ),
        );
      }
    },
    [clearNonAdvanceTimers],
  );

  // Initialize memory/mastery state on step entry & play gentle entry audio
  useEffect(() => {
    if (showVictory) return;
    resetStepLocalState(currentStep, `${seed}-l${lessonId}-s${stepIndex}-r${runNonce}`);

    if (currentStep.kind === 'listen') {
      // Play single clean letter recall clip ("O. Olma.") — never chain sound + recall
      void playStaticSafe(currentStep.recallAudioUrl);
    } else if (currentStep.kind === 'trace') {
      void playSequenceSafe([WORLD0_AUDIO.tracePrompt, currentStep.soundAudioUrl], 120);
    } else if (currentStep.kind === 'phonemic_pick') {
      void playSequenceSafe([currentStep.promptAudioUrl, currentStep.targetAudioUrl], 120);
    } else if (currentStep.kind === 'blend') {
      if (stepIndex === 2) {
        void playSequenceSafe([WORLD0_AUDIO.blendPrompt, currentStep.partAudioUrls[0]], 120);
      } else {
        void playStaticSafe(currentStep.partAudioUrls[0]);
      }
    } else if (currentStep.kind === 'decode_pick') {
      if (currentStep.autoPlayTargetAudio) {
        void playStaticSafe(currentStep.targetAudioUrl);
      }
    } else if (currentStep.kind === 'memory_mini') {
      void playStaticSafe(WORLD0_AUDIO.memoryIntro);
    } else if (currentStep.kind === 'mastery_gate') {
      const firstQ = currentStep.questions[0];
      if (firstQ?.mode === 'audio_to_text' && firstQ.targetAudioUrl) {
        void playStaticSafe(firstQ.targetAudioUrl);
      }
    }
  }, [
    lessonId,
    stepIndex,
    runNonce,
    showVictory,
    currentStep,
    seed,
    resetStepLocalState,
    playSequenceSafe,
    playStaticSafe,
  ]);

  // Play audio for subsequent questions in Lesson 6 Mastery Gate
  useEffect(() => {
    if (showVictory || currentStep.kind !== 'mastery_gate') return;
    if (masteryState.status !== 'active' || masteryState.questionIndex === 0) return;
    const q = currentStep.questions[masteryState.questionIndex];
    if (q?.mode === 'audio_to_text' && q.targetAudioUrl) {
      void playStaticSafe(q.targetAudioUrl);
    }
  }, [
    showVictory,
    currentStep,
    masteryState.status,
    masteryState.questionIndex,
    playStaticSafe,
  ]);

  const finishCurrentLesson = useCallback(
    (masteryScore?: number) => {
      clearAllTimersAndAdvance();
      clearWorld0ActiveStep();
      setShowVictory(true);
      setLastMasteryScore(typeof masteryScore === 'number' ? masteryScore : null);
      if (!prefersReducedMotion) {
        triggerCelebrationBurst('round');
      }
      void playStaticSafe(WORLD0_AUDIO.victory);
      onLessonCompleted({
        lessonId,
        ...(typeof masteryScore === 'number' ? { masteryFirstTryScore: masteryScore } : {}),
      });
    },
    [clearAllTimersAndAdvance, prefersReducedMotion, playStaticSafe, onLessonCompleted, lessonId],
  );

  const advanceToNextStep = useCallback(() => {
    clearNonAdvanceTimers();
    if (stepIndex + 1 >= lesson.steps.length) {
      finishCurrentLesson();
      return;
    }
    setStepIndex((i) => i + 1);
  }, [clearNonAdvanceTimers, stepIndex, lesson.steps.length, finishCurrentLesson]);

  const scheduleGuaranteedAdvance = useCallback(
    (onAdvance: () => void, delayMs = STEP_ADVANCE_DELAY_MS) => {
      setIsAdvancingStep(true);
      advanceGuardRef.current.schedule(() => {
        if (!mountedRef.current) return;
        try {
          onAdvance();
        } finally {
          if (mountedRef.current) {
            setIsAdvancingStep(false);
          }
        }
      }, delayMs);
    },
    [],
  );

  const handleSelectLesson = (targetId: World0LessonId) => {
    if (!isWorld0LessonUnlocked(normProgress, targetId)) return;
    if (targetId === lessonId && !showVictory) return;
    clearAllTimersAndAdvance();
    clearWorld0ActiveStep();
    stopActiveAudio();
    playFeedbackChime('pop');
    setShowVictory(false);
    setLastMasteryScore(null);
    setLessonId(targetId);
    setStepIndex(0);
    setMasteryRetryNonce(0);
    setRunNonce((n) => n + 1);
  };

  // Shuffled options for pick & mastery questions
  const activePickOptions: readonly World0PickOption[] = useMemo(() => {
    if (currentStep.kind === 'phonemic_pick' || currentStep.kind === 'decode_pick') {
      return deterministicShuffleWorld0(
        currentStep.options,
        `${seed}-l${lessonId}-${currentStep.id}-r${runNonce}`,
      );
    }
    return [];
  }, [currentStep, seed, lessonId, runNonce]);

  const activeMasteryQuestion =
    currentStep.kind === 'mastery_gate'
      ? (currentStep.questions[masteryState.questionIndex] ?? currentStep.questions[0]!)
      : null;

  const activeMasteryOptions: readonly World0PickOption[] = useMemo(() => {
    if (!activeMasteryQuestion) return [];
    return deterministicShuffleWorld0(
      activeMasteryQuestion.options,
      `${seed}-mg-${activeMasteryQuestion.id}-r${runNonce}-m${masteryRetryNonce}`,
    );
  }, [activeMasteryQuestion, seed, runNonce, masteryRetryNonce]);

  // Trace complete handler
  const handleTraceComplete = useCallback(() => {
    if (traceCompleted || currentStep.kind !== 'trace') return;
    setTraceCompleted(true);
    playFeedbackChime('success');
    if (!prefersReducedMotion) {
      triggerCelebrationBurst('word');
    }
    void playStaticSafe(currentStep.recallAudioUrl);
  }, [traceCompleted, currentStep, prefersReducedMotion, playStaticSafe]);

  // Blend wagon tap handler
  const handleBlendWagonTap = (wagonIdx: 0 | 1, step: World0BlendStep) => {
    if (wagonIdx === 0) {
      playFeedbackChime('pop');
      void playStaticSafe(step.partAudioUrls[0]);
      if (blendStage === 0) {
        setBlendStage(1);
      }
      return;
    }
    if (blendStage === 0) {
      // Gently guide child to tap Wagon 1 first
      playFeedbackChime('pop');
      void playStaticSafe(step.partAudioUrls[0]);
      return;
    }
    if (blendStage === 1) {
      setBlendStage(2);
      playFeedbackChime('success');
      if (!prefersReducedMotion) {
        triggerCelebrationBurst('word');
      }
      void playSequenceSafe([step.partAudioUrls[1], step.resultAudioUrl], 180);
      return;
    }
    playFeedbackChime('pop');
    void playStaticSafe(step.resultAudioUrl);
  };

  // Pick tap handler (phonemic_pick & decode_pick)
  const handlePickOptionTap = (
    opt: World0PickOption,
    step: World0PhonemicPickStep | World0DecodePickStep,
  ) => {
    if (advanceGuardRef.current.isAdvancing() || pickLocked || showVictory) return;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - lastPickTapMsRef.current < WORLD0_TAP_COOLDOWN_MS) return;
    lastPickTapMsRef.current = nowMs;

    if (!opt.isTarget) {
      setPickWrongCount((c) => c + 1);
      setWobbleOptId(opt.id);
      void playStaticSafe(opt.audioUrl);
      if (wobbleTimerRef.current !== null) {
        window.clearTimeout(wobbleTimerRef.current);
      }
      wobbleTimerRef.current = window.setTimeout(() => {
        wobbleTimerRef.current = null;
        if (mountedRef.current) {
          setWobbleOptId((prev) => (prev === opt.id ? null : prev));
        }
      }, WOBBLE_CLEAR_DELAY_MS);
      return;
    }

    setPickLocked(true);
    setCorrectOptId(opt.id);
    setWobbleOptId(null);
    playFeedbackChime('success');
    if (!prefersReducedMotion) {
      triggerCelebrationBurst('word');
    }
    const audioToPlay =
      step.kind === 'decode_pick' ? step.targetAudioUrl : opt.audioUrl;
    // Audio plays fire-and-forget; step advance is guaranteed even if audio fails or is interrupted
    void playStaticSafe(audioToPlay);
    scheduleGuaranteedAdvance(() => advanceToNextStep(), STEP_ADVANCE_DELAY_MS);
  };

  // Mini-memory tap handler (Lesson 6, Step 1)
  const handleMemoryCardTap = (cardId: string) => {
    if (!memoryState || showVictory || advanceGuardRef.current.isAdvancing()) return;
    const res = tapWorld0MemoryCard(memoryState, cardId);
    if (res.action === 'ignored') return;
    setMemoryState(res.state);

    if (res.action === 'flipped_first') {
      playFeedbackChime('pop');
      if (res.card) {
        void playStaticSafe(res.card.pair.audioUrl);
      }
      return;
    }

    if (res.action === 'mismatched') {
      playFeedbackChime('pop');
      if (res.card) {
        void playStaticSafe(res.card.pair.audioUrl);
      }
      if (memoryTimerRef.current !== null) {
        window.clearTimeout(memoryTimerRef.current);
      }
      memoryTimerRef.current = window.setTimeout(() => {
        memoryTimerRef.current = null;
        if (!mountedRef.current) return;
        setMemoryState((prev) => (prev ? resolveWorld0MemoryMismatch(prev) : prev));
      }, WORLD0_MEMORY_MISMATCH_DELAY_MS);
      return;
    }

    // matched or completed
    playFeedbackChime('success');
    if (!prefersReducedMotion) {
      triggerCelebrationBurst('word');
    }
    if (res.card) {
      void playStaticSafe(res.card.pair.audioUrl);
    }
    if (res.action === 'completed') {
      scheduleGuaranteedAdvance(() => advanceToNextStep(), STEP_ADVANCE_DELAY_MS + 150);
    }
  };

  // Mastery gate tap handler (Lesson 6, Step 2 — anti-guess!)
  const handleMasteryOptionTap = (opt: World0PickOption) => {
    if (
      advanceGuardRef.current.isAdvancing() ||
      masteryLocked ||
      showVictory ||
      currentStep.kind !== 'mastery_gate'
    ) {
      return;
    }
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const res = evaluateWorld0MasteryTap(
      masteryState,
      activeMasteryOptions,
      opt.id,
      nowMs,
    );

    if (res.action === 'ignored' || res.action === 'throttled') return;

    if (res.action === 'wrong') {
      setMasteryState(res.state);
      setWobbleOptId(opt.id);
      void playStaticSafe(opt.audioUrl);
      if (wobbleTimerRef.current !== null) {
        window.clearTimeout(wobbleTimerRef.current);
      }
      wobbleTimerRef.current = window.setTimeout(() => {
        wobbleTimerRef.current = null;
        if (mountedRef.current) {
          setWobbleOptId((prev) => (prev === opt.id ? null : prev));
        }
      }, WOBBLE_CLEAR_DELAY_MS);
      return;
    }

    setMasteryLocked(true);
    setCorrectOptId(opt.id);
    setWobbleOptId(null);
    playFeedbackChime('success');
    if (!prefersReducedMotion) {
      triggerCelebrationBurst('word');
    }
    void playStaticSafe(opt.audioUrl);

    scheduleGuaranteedAdvance(() => {
      setMasteryState(res.state);
      setCorrectOptId(null);
      setMasteryLocked(false);

      if (res.action === 'passed') {
        finishCurrentLesson(res.state.firstTryCorrectCount);
      } else if (res.action === 'needs_retry') {
        void playStaticSafe(WORLD0_AUDIO.tryAgain);
      }
    }, STEP_ADVANCE_DELAY_MS);
  };

  const handleRetryMasteryGate = (step: World0MasteryGateStep) => {
    clearAllTimersAndAdvance();
    stopActiveAudio();
    playFeedbackChime('pop');
    setMasteryRetryNonce((n) => n + 1);
    setMasteryState(
      createWorld0MasteryGateState(step.questions.length, step.minFirstTryCorrect),
    );
    setWobbleOptId(null);
    setCorrectOptId(null);
    setMasteryLocked(false);
    const firstQ = step.questions[0];
    if (firstQ?.mode === 'audio_to_text' && firstQ.targetAudioUrl) {
      void playStaticSafe(firstQ.targetAudioUrl);
    }
  };

  // HUD calculations
  const hudTotalSteps = getWorld0LessonTotalSteps(lessonId);
  const hudCurrentStep =
    currentStep.kind === 'mastery_gate'
      ? Math.min(hudTotalSteps, stepIndex + masteryState.questionIndex + 1)
      : Math.min(hudTotalSteps, stepIndex + 1);
  const hudProgressPct = showVictory
    ? 100
    : Math.round(((hudCurrentStep - 1) / Math.max(1, hudTotalSteps)) * 100);
  const completedCount = normProgress.completedLessonIds.length;

  const handleReplayAudio = () => {
    if (advanceGuardRef.current.isAdvancing()) return;
    if (showVictory) {
      void playStaticSafe(WORLD0_AUDIO.victory);
      return;
    }
    if (currentStep.kind === 'listen' || currentStep.kind === 'trace') {
      void playStaticSafe(currentStep.recallAudioUrl);
    } else if (currentStep.kind === 'phonemic_pick') {
      void playStaticSafe(currentStep.targetAudioUrl);
    } else if (currentStep.kind === 'blend') {
      if (blendStage === 2) {
        void playStaticSafe(currentStep.resultAudioUrl);
      } else {
        void playStaticSafe(currentStep.partAudioUrls[blendStage === 1 ? 1 : 0]);
      }
    } else if (currentStep.kind === 'decode_pick') {
      void playStaticSafe(currentStep.targetAudioUrl);
    } else if (currentStep.kind === 'memory_mini') {
      void playStaticSafe(WORLD0_AUDIO.memoryIntro);
    } else if (currentStep.kind === 'mastery_gate') {
      if (masteryState.status === 'needs_retry') {
        void playStaticSafe(WORLD0_AUDIO.tryAgain);
      } else if (activeMasteryQuestion?.targetAudioUrl) {
        void playStaticSafe(activeMasteryQuestion.targetAudioUrl);
      } else {
        void playStaticSafe(WORLD0_AUDIO.pickPrompt);
      }
    }
  };

  const renderListenStep = (step: World0ListenStep) => (
    <section className="w0-card-stage w0-listen-layout" aria-label="Yangi harf bilan tanishuv">
      <p className="w0-prompt-banner">{step.promptUz}</p>

      <div className="w0-listen-pair">
        <button
          type="button"
          className={`w0-letter-hero-btn ${step.isVowel ? 'is-vowel' : 'is-consonant'} ${
            listenTapped ? 'is-heard' : ''
          }`}
          data-testid="w0-listen-letter-btn"
          onClick={() => {
            playFeedbackChime('pop');
            setListenTapped(true);
            void playStaticSafe(step.recallAudioUrl);
          }}
          aria-label={`${step.letter} tovushini eshitish`}
        >
          <span className="w0-letter-hero-glyph">{step.displayPair}</span>
          <span className="w0-letter-hero-hint">
            <Volume2 size={20} strokeWidth={2.5} aria-hidden="true" />
            <span>Tovushni eshit</span>
          </span>
        </button>

        <div className="w0-listen-art-card">
          <img
            src={step.imageSrc}
            alt={step.imageAltUz}
            className="w0-listen-art-img"
            width={136}
            height={136}
            draggable={false}
          />
          <button
            type="button"
            className="btn-3d-cream w0-audio-pill-btn"
            onClick={() => {
              playFeedbackChime('pop');
              setListenTapped(true);
              void playStaticSafe(step.recallAudioUrl);
            }}
            aria-label={`${step.imageAltUz} tovushini eshitish`}
          >
            <Volume2 size={20} strokeWidth={2.5} aria-hidden="true" />
            <span>Eshitish</span>
          </button>
        </div>
      </div>

      <div className="w0-bottom-action-row">
        <button
          type="button"
          className="btn-3d-emerald w0-primary-btn"
          data-testid="w0-listen-next-btn"
          onClick={() => {
            playFeedbackChime('pop');
            advanceToNextStep();
          }}
        >
          <span>Chizishga o‘tamiz!</span>
          <ArrowRight size={20} aria-hidden="true" />
        </button>
      </div>
    </section>
  );

  const renderTraceStep = (step: World0TraceStep) => (
    <section className="w0-card-stage w0-trace-layout" aria-label="Harfni chizish mashqi">
      <div className="w0-trace-header">
        <button
          type="button"
          className="w0-trace-chip-btn"
          onClick={() => void playStaticSafe(step.recallAudioUrl)}
          aria-label={`${step.glyph} tovushini eshitish`}
        >
          <img
            src={step.imageSrc}
            alt={step.imageAltUz}
            className="w0-trace-chip-img"
            width={40}
            height={40}
            draggable={false}
          />
          <span className="w0-trace-chip-label">{step.displayPair}</span>
          <Volume2 size={18} strokeWidth={2.5} aria-hidden="true" />
        </button>

        <span className="w0-trace-status" aria-live="polite">
          {traceCompleted ? 'Ajoyib! Endi davom et!' : step.promptUz}
        </span>
      </div>

      <div className="w0-trace-canvas-wrap">
        <TraceCanvas
          glyph={step.glyph}
          coverageThreshold={step.coverageThreshold}
          guideStrokes={resolveTraceGuideStrokes(step.glyph)}
          resetEpoch={traceResetEpoch}
          hintPulseEpoch={traceHintEpoch}
          isCompleted={traceCompleted}
          reducedMotion={prefersReducedMotion}
          ariaLabel={`${step.glyph} harfini chizish maydoni`}
          onComplete={handleTraceComplete}
        />
      </div>

      <div className="w0-trace-controls">
        <button
          type="button"
          className="btn-3d-cream w0-ctrl-btn"
          onClick={() => {
            playFeedbackChime('pop');
            setTraceCompleted(false);
            setTraceResetEpoch((e) => e + 1);
          }}
        >
          <RotateCcw size={18} aria-hidden="true" />
          <span>Tozalash</span>
        </button>

        <button
          type="button"
          className="btn-3d-gold w0-ctrl-btn"
          onClick={() => {
            playFeedbackChime('pop');
            setTraceHintEpoch((e) => e + 1);
            void playStaticSafe(step.soundAudioUrl);
          }}
        >
          <Sparkles size={18} aria-hidden="true" />
          <span>Ko‘rsat</span>
        </button>

        <button
          type="button"
          className={`w0-ctrl-btn w0-ctrl-next ${
            traceCompleted ? 'btn-3d-emerald' : 'btn-3d-cream is-locked'
          }`}
          data-testid="w0-trace-next-btn"
          disabled={!traceCompleted}
          onClick={() => {
            if (!traceCompleted) return;
            playFeedbackChime('pop');
            advanceToNextStep();
          }}
        >
          <span>Keyingi</span>
          <ArrowRight size={18} aria-hidden="true" />
        </button>
      </div>
    </section>
  );

  const renderBlendStep = (step: World0BlendStep) => (
    <section className="w0-card-stage w0-blend-layout" aria-label="Bo‘g‘in va so‘z ulash mashqi">
      <p className="w0-prompt-banner">{step.promptUz}</p>

      <div className={`w0-blend-track ${blendStage === 2 ? 'is-joined' : ''}`}>
        <button
          type="button"
          className={`w0-wagon-btn w0-wagon-left ${blendStage >= 1 ? 'is-active' : 'is-ready'}`}
          data-testid="w0-blend-wagon-0"
          onClick={() => handleBlendWagonTap(0, step)}
          aria-label={`Birinchi vagon: ${step.parts[0]}`}
        >
          <img
            src={WORLD0_ASSETS.wagonOrange}
            alt=""
            aria-hidden="true"
            className="w0-wagon-bg-img"
            width={140}
            height={92}
            draggable={false}
          />
          <span className="w0-wagon-glyph">{step.parts[0]}</span>
        </button>

        <span className="w0-blend-plus" aria-hidden="true">
          +
        </span>

        <button
          type="button"
          className={`w0-wagon-btn w0-wagon-right ${
            blendStage === 1 ? 'is-ready' : blendStage === 2 ? 'is-active' : 'is-waiting'
          }`}
          data-testid="w0-blend-wagon-1"
          onClick={() => handleBlendWagonTap(1, step)}
          aria-label={`Ikkinchi vagon: ${step.parts[1]}`}
        >
          <img
            src={WORLD0_ASSETS.wagonEmerald}
            alt=""
            aria-hidden="true"
            className="w0-wagon-bg-img"
            width={140}
            height={92}
            draggable={false}
          />
          <span className="w0-wagon-glyph">{step.parts[1]}</span>
        </button>
      </div>

      <div className={`w0-blend-result-slot ${blendStage === 2 ? 'is-visible' : ''}`}>
        {blendStage === 2 ? (
          <button
            type="button"
            className="w0-blend-result-card"
            onClick={() => {
              playFeedbackChime('pop');
              void playStaticSafe(step.resultAudioUrl);
            }}
            aria-label={`${step.resultText} ni qayta eshitish`}
          >
            {step.resultImageSrc && (
              <img
                src={step.resultImageSrc}
                alt={step.resultImageAltUz ?? step.resultText}
                className="w0-blend-result-img"
                width={64}
                height={64}
                draggable={false}
              />
            )}
            <span className="w0-blend-result-word">{step.resultText}</span>
            <Volume2 size={22} strokeWidth={2.5} aria-hidden="true" />
          </button>
        ) : (
          <p className="w0-blend-helper">
            {blendStage === 0
              ? `1-vagonni (${step.parts[0]}) bos!`
              : `Endi 2-vagonni (${step.parts[1]}) bos!`}
          </p>
        )}
      </div>

      <div className="w0-bottom-action-row">
        <button
          type="button"
          className={`w0-primary-btn ${
            blendStage === 2 ? 'btn-3d-emerald' : 'btn-3d-cream is-locked'
          }`}
          data-testid="w0-blend-next-btn"
          disabled={blendStage !== 2}
          onClick={() => {
            if (blendStage !== 2) return;
            playFeedbackChime('pop');
            advanceToNextStep();
          }}
        >
          <span>Keyingi</span>
          <ArrowRight size={20} aria-hidden="true" />
        </button>
      </div>
    </section>
  );

  const renderPickStep = (step: World0PhonemicPickStep | World0DecodePickStep) => {
    const showHint = pickWrongCount >= WORLD0_HINT_WRONG_THRESHOLD;
    const isTextReadMode =
      step.kind === 'decode_pick' && step.mode === 'text_to_picture';
    const hasPromptImage =
      step.kind === 'phonemic_pick' && Boolean(step.promptImageSrc);

    return (
      <section className="w0-card-stage w0-pick-layout" aria-label="Tanlash mashqi">
        <p className="w0-prompt-banner">{step.promptUz}</p>

        <div className="w0-pick-hero">
          {isTextReadMode && step.targetText ? (
            <div className="w0-read-word-pill">
              <span className="w0-read-word-text">
                {showHint && step.targetSyllableHint
                  ? step.targetSyllableHint
                  : step.targetText}
              </span>
              <button
                type="button"
                className="btn-3d-cream w0-hero-speaker-btn"
                disabled={isAdvancingStep}
                onClick={() => {
                  if (advanceGuardRef.current.isAdvancing()) return;
                  void playStaticSafe(step.targetAudioUrl);
                }}
                aria-label="So‘zni eshitish"
              >
                <Volume2 size={20} strokeWidth={2.5} aria-hidden="true" />
              </button>
            </div>
          ) : hasPromptImage && step.kind === 'phonemic_pick' && step.promptImageSrc ? (
            <div className="w0-prompt-pic-hero">
              <img
                src={step.promptImageSrc}
                alt={step.promptImageAltUz ?? 'Rasm'}
                className="w0-prompt-pic-img"
                width={84}
                height={84}
                draggable={false}
              />
              <button
                type="button"
                className="btn-3d-emerald w0-listen-action-btn"
                onClick={() => void playStaticSafe(step.targetAudioUrl)}
              >
                <Volume2 size={22} strokeWidth={2.5} aria-hidden="true" />
                <span>Eshitish</span>
              </button>
            </div>
          ) : (
            <div className="w0-prompt-audio-hero">
              <img
                src={WORLD0_ASSETS.listening}
                alt="Tinglayotgan Zukko"
                className="w0-mascot-sm"
                width={68}
                height={68}
                draggable={false}
              />
              <button
                type="button"
                className="btn-3d-emerald w0-listen-action-btn"
                onClick={() => void playStaticSafe(step.targetAudioUrl)}
              >
                <Volume2 size={22} strokeWidth={2.5} aria-hidden="true" />
                <span>Tovushni eshit</span>
              </button>
            </div>
          )}
        </div>

        <div
          className={`w0-options-grid w0-cols-${activePickOptions.length}`}
          role="group"
          aria-label="Javob variantlari"
        >
          {activePickOptions.map((opt) => {
            const isWobble = wobbleOptId === opt.id;
            const isCorrect = correctOptId === opt.id;
            const isHint = showHint && opt.isTarget && !isCorrect;
            const showPerCardSpeaker = opt.kind === 'picture' && !isTextReadMode;

            return (
              <div
                key={opt.id}
                className={`w0-option-shell ${isWobble ? 'is-wobble' : ''} ${
                  isCorrect ? 'is-correct' : ''
                } ${isHint ? 'is-hint' : ''}`}
              >
                <button
                  type="button"
                  className="w0-option-select-btn"
                  data-testid={`w0-opt-${opt.id}`}
                  data-is-target={opt.isTarget ? 'true' : 'false'}
                  onClick={() => handlePickOptionTap(opt, step)}
                  aria-label={opt.altUz}
                >
                  {opt.kind === 'picture' && opt.imageSrc ? (
                    <img
                      src={opt.imageSrc}
                      alt={opt.altUz}
                      className="w0-option-pic-img"
                      width={86}
                      height={86}
                      draggable={false}
                    />
                  ) : (
                    <span className="w0-option-glyph">{opt.text}</span>
                  )}
                </button>

                {showPerCardSpeaker && (
                  <div className="w0-option-audio-bar">
                    <button
                      type="button"
                      className="w0-option-speaker-btn"
                      disabled={isAdvancingStep}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (advanceGuardRef.current.isAdvancing()) return;
                        void playStaticSafe(opt.audioUrl);
                      }}
                      aria-label={`${opt.altUz} nomini eshitish`}
                    >
                      <Volume2 size={18} strokeWidth={2.5} aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    );
  };

  const renderMemoryMiniStep = (step: World0MemoryMiniStep) => {
    const board = memoryState;
    if (!board) return null;

    return (
      <section className="w0-card-stage w0-memory-layout" aria-label="Qisqa xotira juftligi">
        <div className="w0-memory-header">
          <p className="w0-prompt-banner">{step.promptUz}</p>
          <span className="w0-memory-counter">
            {board.matchedPairIds.length} / {step.pairs.length} juft
          </span>
        </div>

        <div className="w0-memory-grid" role="group" aria-label="Xotira kartalari">
          {board.cards.map((card) => {
            const isMatched = board.matchedPairIds.includes(card.pairId);
            const isFlipped = isMatched || board.flippedIds.includes(card.id);
            const isHint = !isMatched && board.hintPairId === card.pairId;

            return (
              <button
                key={card.id}
                type="button"
                className={`w0-memory-card ${isFlipped ? 'is-flipped' : 'is-back'} ${
                  isMatched ? 'is-matched' : ''
                } ${isHint ? 'is-hint' : ''}`}
                data-testid={`w0-mem-${card.id}`}
                onClick={() => handleMemoryCardTap(card.id)}
                aria-label={
                  isFlipped
                    ? card.kind === 'word'
                      ? `${card.pair.plainText} so‘zi`
                      : card.pair.imageAltUz
                    : 'Yopiq karta'
                }
              >
                {isFlipped ? (
                  card.kind === 'word' ? (
                    <span className="w0-memory-word">{card.pair.displayText}</span>
                  ) : (
                    <img
                      src={card.pair.imageSrc}
                      alt={card.pair.imageAltUz}
                      className="w0-memory-img"
                      width={74}
                      height={74}
                      draggable={false}
                    />
                  )
                ) : (
                  <span className="w0-memory-back-star" aria-hidden="true">
                    <Star size={28} fill="#F59E0B" color="#B45309" />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>
    );
  };

  const renderMasteryGateStep = (step: World0MasteryGateStep) => {
    if (masteryState.status === 'needs_retry') {
      return (
        <section className="w0-card-stage w0-retry-layout" aria-live="polite">
          <img
            src={WORLD0_ASSETS.conductor}
            alt="Zukko tulki"
            className="w0-victory-img"
            width={116}
            height={116}
            draggable={false}
          />
          <h2 className="w0-retry-title">Zo‘r harakat! Yana bir urinib ko‘ramiz!</h2>
          <p className="w0-retry-copy">
            {masteryState.totalQuestions} tadan {masteryState.firstTryCorrectCount} tasini
            birinchi urinishda topding. Kamida {masteryState.minFirstTryCorrect} tasini
            ishonch bilan topsang — 0-olam chempioni bo‘lasan!
          </p>
          <button
            type="button"
            className="btn-3d-emerald w0-primary-btn"
            data-testid="w0-mastery-retry-btn"
            onClick={() => handleRetryMasteryGate(step)}
          >
            <RotateCcw size={20} aria-hidden="true" />
            <span>Qayta urinish</span>
          </button>
        </section>
      );
    }

    const q = activeMasteryQuestion;
    if (!q) return null;

    return (
      <section className="w0-card-stage w0-pick-layout" aria-label="Mustaqil tekshiruv">
        <div className="w0-mastery-top-meta">
          <span className="w0-mastery-badge">
            Tekshiruv: {masteryState.questionIndex + 1} / {masteryState.totalQuestions}
          </span>
          <span className="w0-mastery-score-pill">
            <Star size={16} fill="#F59E0B" color="#B45309" aria-hidden="true" />
            <span>{masteryState.firstTryCorrectCount} birinchi urinish</span>
          </span>
        </div>

        <p className="w0-prompt-banner">{q.promptUz}</p>

        <div className="w0-pick-hero">
          {q.mode === 'picture_to_text' && q.promptImageSrc ? (
            <div className="w0-prompt-pic-hero">
              <img
                src={q.promptImageSrc}
                alt={q.promptImageAltUz ?? 'Rasm'}
                className="w0-prompt-pic-img"
                width={92}
                height={92}
                draggable={false}
              />
            </div>
          ) : (
            <div className="w0-prompt-audio-hero">
              <img
                src={WORLD0_ASSETS.listening}
                alt="Tinglayotgan Zukko"
                className="w0-mascot-sm"
                width={68}
                height={68}
                draggable={false}
              />
              <button
                type="button"
                className="btn-3d-emerald w0-listen-action-btn"
                onClick={() => {
                  if (q.targetAudioUrl) {
                    void playStaticSafe(q.targetAudioUrl);
                  }
                }}
              >
                <Volume2 size={22} strokeWidth={2.5} aria-hidden="true" />
                <span>Tovushni eshit</span>
              </button>
            </div>
          )}
        </div>

        <div
          className="w0-options-grid w0-cols-3"
          role="group"
          aria-label="Mustaqil tekshiruv variantlari"
        >
          {activeMasteryOptions.map((opt) => {
            const isWobble = wobbleOptId === opt.id;
            const isCorrect = correctOptId === opt.id;
            return (
              <div
                key={opt.id}
                className={`w0-option-shell ${isWobble ? 'is-wobble' : ''} ${
                  isCorrect ? 'is-correct' : ''
                }`}
              >
                <button
                  type="button"
                  className="w0-option-select-btn"
                  data-testid={`w0-mg-opt-${opt.id}`}
                  data-is-target={opt.isTarget ? 'true' : 'false'}
                  onClick={() => handleMasteryOptionTap(opt)}
                  aria-label={opt.altUz}
                >
                  <span className="w0-option-glyph">{opt.text}</span>
                </button>
              </div>
            );
          })}
        </div>
      </section>
    );
  };

  const nextLessonId = lessonId < 6 ? ((lessonId + 1) as World0LessonId) : null;

  return (
    <div
      className="world0-page"
      data-testid="world0-player"
      data-lesson-id={lessonId}
      data-step-kind={showVictory ? 'victory' : currentStep.kind}
    >
      <GameShellHud
        ariaLabel={WORLD0_META.fullTitleUz}
        currentStepDisplay={hudCurrentStep}
        totalSteps={hudTotalSteps}
        progressPct={hudProgressPct}
        stars={completedCount}
        onExit={() => {
          clearAllTimersAndAdvance();
          clearWorld0ActiveStep();
          stopActiveAudio();
          playFeedbackChime('pop');
          onExit();
        }}
        onReplayAudio={handleReplayAudio}
        replayAudioLabel="Tovushni qayta eshitish"
      />

      {/* 6-Micro-Lesson Strip (O, A, N, M, I, ★) */}
      <nav className="w0-lesson-strip" aria-label="0-olam mikro-darslari">
        {WORLD0_LESSONS.map((item) => {
          const isDone = normProgress.completedLessonIds.includes(item.id);
          const isActive = item.id === lessonId;
          const isUnlocked = isWorld0LessonUnlocked(normProgress, item.id);
          return (
            <button
              key={item.id}
              type="button"
              disabled={!isUnlocked}
              aria-current={isActive ? 'step' : undefined}
              className={`w0-lesson-pill ${isActive ? 'is-active' : ''} ${
                isDone ? 'is-done' : ''
              } ${!isUnlocked ? 'is-locked' : ''}`}
              onClick={() => handleSelectLesson(item.id)}
              aria-label={`${item.titleUz}${isDone ? ' (tugatilgan)' : !isUnlocked ? ' (yopiq)' : ''}`}
            >
              {isDone && <Check size={13} strokeWidth={3} aria-hidden="true" />}
              <span>{item.badgeUz}</span>
            </button>
          );
        })}
      </nav>

      {showVictory ? (
        <main className="w0-victory-wrap" aria-live="polite">
          <div className="w0-victory-card">
            <img
              src={WORLD0_ASSETS.celebrate}
              alt="Quvonayotgan Zukko"
              className="w0-victory-img"
              width={128}
              height={128}
              draggable={false}
            />
            <span className="step-pill-tag w0-victory-pill">
              <Sparkles size={14} aria-hidden="true" />
              <span>{lesson.titleUz}</span>
            </span>
            <h2 className="w0-victory-title">Barakalla!</h2>
            <p className="w0-victory-copy">
              {lessonId === 6
                ? `Sen «O, A, N, M, I» harflarini a’lo o‘rganding${
                    lastMasteryScore !== null ? ` (${lastMasteryScore}/5 birinchi urinishda!)` : '!'
                  } Endi 1-olamga tayyorsan!`
                : `${lesson.titleUz} muvaffaqiyatli tugadi!`}
            </p>
            <div className="w0-victory-actions">
              {nextLessonId ? (
                <button
                  type="button"
                  className="btn-3d-emerald w0-victory-btn"
                  data-testid="w0-victory-next-lesson"
                  onClick={() => handleSelectLesson(nextLessonId)}
                >
                  <span>Keyingi dars!</span>
                  <ArrowRight size={20} aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="button"
                  className="btn-3d-emerald w0-victory-btn"
                  data-testid="w0-victory-world1"
                  onClick={() => {
                    clearAllTimersAndAdvance();
                    clearWorld0ActiveStep();
                    stopActiveAudio();
                    playFeedbackChime('pop');
                    onGoToWorld1();
                  }}
                >
                  <span>1-olamga o‘tish!</span>
                  <ArrowRight size={20} aria-hidden="true" />
                </button>
              )}

              <button
                type="button"
                className="btn-3d-gold w0-victory-btn"
                onClick={() => {
                  clearAllTimersAndAdvance();
                  clearWorld0ActiveStep();
                  stopActiveAudio();
                  playFeedbackChime('pop');
                  setShowVictory(false);
                  setStepIndex(0);
                  setMasteryRetryNonce(0);
                  setRunNonce((n) => n + 1);
                }}
              >
                <RotateCcw size={20} aria-hidden="true" />
                <span>Qayta mashq</span>
              </button>

              <button
                type="button"
                className="btn-3d-cream w0-victory-btn"
                onClick={() => {
                  clearAllTimersAndAdvance();
                  clearWorld0ActiveStep();
                  stopActiveAudio();
                  playFeedbackChime('pop');
                  onExit();
                }}
              >
                <Home size={20} aria-hidden="true" />
                <span>Xaritaga</span>
              </button>
            </div>
          </div>
        </main>
      ) : (
        <main className="w0-stage-main">
          {currentStep.kind === 'listen' && renderListenStep(currentStep)}
          {currentStep.kind === 'trace' && renderTraceStep(currentStep)}
          {currentStep.kind === 'blend' && renderBlendStep(currentStep)}
          {(currentStep.kind === 'phonemic_pick' || currentStep.kind === 'decode_pick') &&
            renderPickStep(currentStep)}
          {currentStep.kind === 'memory_mini' && renderMemoryMiniStep(currentStep)}
          {currentStep.kind === 'mastery_gate' && renderMasteryGateStep(currentStep)}
        </main>
      )}
    </div>
  );
}
