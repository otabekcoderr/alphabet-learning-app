import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  countUzbekSyllables,
  DYNAMIC_WORD_POOL,
  type WordPoolItem,
} from '../../data/curriculum';
import {
  buildTrainWagons,
  canRenderInLetterTrain,
  computeTrainSceneMetrics,
  isMicTapDebounced,
  LETTER_TRAIN_FAILURE_THRESHOLD,
  LETTER_TRAIN_MAX_STT_ATTEMPTS,
  resolveLocomotiveTheme,
  resolveZukkoTrainMood,
  shouldActivateTrainTouchFallback,
  shouldAutoPlayTrainInstruction,
  shouldPauseAmbientMotion,
  TRAIN_SCENE_ALIGNMENT,
  ZUKKO_TRAIN_ASSETS,
} from '../../logic/letterTrainLayout';
import {
  SPELLING_FRIENDLY_MIC_CONFIG,
  WORD_FRIENDLY_MIC_CONFIG,
  type MicAutoStopAction,
} from '../../logic/micAutoStop';
import {
  evaluateReadingAttempt,
  LIVE_CHILD_STT_THRESHOLDS,
  READING_THRESHOLDS,
  type WordProgress,
} from '../../logic/pedagogy';
import {
  computeReadingDurations,
  createScaffoldingState,
  markScaffoldingAudioHint,
  pauseScaffoldingForSpeech,
  resumeScaffoldingAfterFalseStart,
  tickScaffolding,
  type ScaffoldingTimerState,
} from '../../logic/scaffoldingTimer';
import { validateSttReading } from '../../logic/sttValidator';
import { getOfflineFallbackEmojiChoices } from '../../logic/wordPoolEngine';
import { trackEvent } from '../../services/analytics';
import {
  INSTRUCTION_FALLBACK_TEXT,
  isSttTerminalOrLimitedError,
  playFeedbackAudio,
  playFeedbackChime,
  playInstructionAudio,
  playLetterRecallAudio,
  playSyllableAudio,
  playWordItemAudio,
  startMicRecording,
  stopActiveAudio,
  verifyAudioWithStt,
  type FeedbackAudioKey,
  type MicRecordingResult,
  type MicSession,
} from '../../utils/audioRecorder';
import { triggerCelebrationBurst } from '../../utils/soundEffects';
import { formatReadingText, type UzbekScriptMode } from '../../utils/uzbekScript';
import { GameVisual } from '../GameVisual';
import { Mic, Sparkles, Square, Volume2 } from '../Icons';
import { LetterBlock } from '../LetterBlock';
import type { WordAttemptReport } from '../LessonPlayer';
import { GameShellHud } from './GameShellHud';

export interface LetterTrainHudProps {
  currentStepDisplay: number;
  totalSteps: number;
  progressPct: number;
  stars?: number;
  worldTitle: string;
  onBack: () => void;
}

export interface LetterTrainGameProps {
  item: WordPoolItem;
  wordProgress?: WordProgress;
  /** 0-based index of the word within the lesson's train exam stage (drives color variety & intro audio). */
  wordIndex?: number;
  /** Auto-play Zukko's voice instruction on mount/entry (true only on the 1st exam word of a lesson). */
  autoPlayIntro?: boolean;
  expressExamOnly?: boolean;
  aiOnline: boolean;
  scriptMode: UzbekScriptMode;
  /** Render its own unified GameShellHud (true for standalone mode, false inside LessonPlayer). */
  showHud?: boolean;
  hudProps?: LetterTrainHudProps;
  initialOfflineFallback?: boolean;
  prevOfflineCorrectIdx?: number | null;
  onOfflineFallbackTriggered?: (reason: 'mic_blocked' | 'stt_failures') => void;
  onOfflineCorrectIdxChange?: (idx: number) => void;
  onLetterHintTap: (letter: string) => void;
  onWordCompleted: (report: WordAttemptReport) => void;
  /** Called after the celebration reveal and train departure animation finish. */
  onStationCleared: (report: WordAttemptReport) => void;
}

const DEPARTURE_DELAY_MS = 1250;

function computeNextFailureCount(currentFailures: number, err: unknown): number {
  if (isSttTerminalOrLimitedError(err)) {
    return Math.max(currentFailures + 1, LETTER_TRAIN_FAILURE_THRESHOLD);
  }
  return currentFailures + 1;
}

/**
 * Game 1 — «Harflar poyezdi» (`LetterTrainGame`).
 *
 * Renders the pixel-aligned WebP toy-3D train arriving at the station,
 * drives the 3-step gentle scaffolding timer (`scaffoldingTimer.ts` untouched),
 * verifies speech via existing `/api/stt`, and provides a complete touch-based
 * 4-picture fallback for offline, denied mic, 429/timeout, or 3-attempt cap.
 */
export function LetterTrainGame({
  item,
  wordProgress,
  wordIndex = 0,
  autoPlayIntro = true,
  expressExamOnly = false,
  aiOnline,
  scriptMode,
  showHud = false,
  hudProps,
  initialOfflineFallback = false,
  prevOfflineCorrectIdx = null,
  onOfflineFallbackTriggered,
  onOfflineCorrectIdxChange,
  onLetterHintTap,
  onWordCompleted,
  onStationCleared,
}: LetterTrainGameProps) {
  const prefersReducedMotion = useReducedMotion() ?? false;

  // Defensive runtime guard: sentences (`kind === 'sentence'`) never enter LetterTrainGame.
  const canRender = canRenderInLetterTrain(item);

  const [browserOnline, setBrowserOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 390,
  );

  const [consecutiveSttFailures, setConsecutiveSttFailures] = useState(0);
  const [micPermissionBlocked, setMicPermissionBlocked] = useState(false);
  const [sttAttemptsOnStation, setSttAttemptsOnStation] = useState(0);

  const [isRecording, setIsRecording] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [showVisualSplit, setShowVisualSplit] = useState(false);
  const [showAudioHint, setShowAudioHint] = useState(false);
  const [stationCleared, setStationCleared] = useState(false);
  const [activeWagonIndex, setActiveWagonIndex] = useState(0);
  const [offlineWrongEmojis, setOfflineWrongEmojis] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<{
    kind: 'gentle' | 'success';
    text: string;
    audioKey?: FeedbackAudioKey;
  } | null>(null);

  const genRef = useRef(0);
  const isMountedRef = useRef(true);
  const micRef = useRef<MicSession | null>(null);
  const departureTimerRef = useRef<number | null>(null);
  const scaffoldingRef = useRef<ScaffoldingTimerState>(createScaffoldingState(0));
  const examRenderStartRef = useRef<number>(0);
  const isCheckingRef = useRef(false);
  const stationClearedRef = useRef(false);
  const lastMicTapRef = useRef<number>(0);
  const consecutiveSttFailuresRef = useRef<number>(0);
  const sttAttemptsRef = useRef<number>(0);
  const wordCompletedReportedRef = useRef<boolean>(false);
  const hasAutoPlayedIntroRef = useRef<boolean>(false);

  const onOfflineFallbackTriggeredRef = useRef(onOfflineFallbackTriggered);
  onOfflineFallbackTriggeredRef.current = onOfflineFallbackTriggered;
  const onOfflineCorrectIdxChangeRef = useRef(onOfflineCorrectIdxChange);
  onOfflineCorrectIdxChangeRef.current = onOfflineCorrectIdxChange;

  const wagons = useMemo(
    () => buildTrainWagons(item, scriptMode, wordIndex),
    [item, scriptMode, wordIndex],
  );
  const locomotiveTheme = useMemo(() => resolveLocomotiveTheme(wordIndex), [wordIndex]);
  const isSingleSyllable = item.syllables.length <= 1;

  const isTouchFallbackActive =
    initialOfflineFallback ||
    shouldActivateTrainTouchFallback({
      aiOnline,
      browserOnline,
      micPermissionBlocked,
      consecutiveSttFailures,
      sttAttemptsOnStation,
      failureThreshold: LETTER_TRAIN_FAILURE_THRESHOLD,
      maxAttempts: LETTER_TRAIN_MAX_STT_ATTEMPTS,
    });

  const offlineChoices = useMemo(() => {
    if (!canRender) return [];
    return getOfflineFallbackEmojiChoices(item, DYNAMIC_WORD_POOL, prevOfflineCorrectIdx);
  }, [canRender, item, prevOfflineCorrectIdx]);

  useEffect(() => {
    if (!isTouchFallbackActive || !canRender) return;
    const correctIdx = offlineChoices.indexOf(item.emoji);
    if (correctIdx !== -1) {
      onOfflineCorrectIdxChangeRef.current?.(correctIdx);
    }
  }, [isTouchFallbackActive, canRender, offlineChoices, item.emoji]);

  // Listen to network and viewport width changes (mobile 360px responsive panning).
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleOnline = () => setBrowserOnline(true);
    const handleOffline = () => setBrowserOnline(false);
    const handleResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('resize', handleResize);
    };
  }, []);

  // Reset per-station state and play station instruction audio when item changes.
  useEffect(() => {
    if (!canRender) return;
    genRef.current += 1;
    if (departureTimerRef.current !== null) {
      window.clearTimeout(departureTimerRef.current);
      departureTimerRef.current = null;
    }
    if (micRef.current) {
      micRef.current.cancel();
      micRef.current = null;
    }

    const now = performance.now();
    examRenderStartRef.current = now;
    scaffoldingRef.current = createScaffoldingState(now);
    isCheckingRef.current = false;
    stationClearedRef.current = false;
    lastMicTapRef.current = 0;
    sttAttemptsRef.current = 0;
    wordCompletedReportedRef.current = false;

    setSttAttemptsOnStation(0);
    setIsRecording(false);
    setIsChecking(false);
    setMicLevel(0);
    setShowVisualSplit(false);
    setShowAudioHint(false);
    setStationCleared(false);
    setActiveWagonIndex(0);
    setOfflineWrongEmojis([]);
    setFeedback(null);

    if (autoPlayIntro && shouldAutoPlayTrainInstruction(wordIndex, hasAutoPlayedIntroRef.current)) {
      hasAutoPlayedIntroRef.current = true;
      const instrKey = isTouchFallbackActive
        ? 'instr_stage3_exam_offline_word'
        : 'instr_stage3_exam_voice_word';
      void playInstructionAudio(instrKey);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.id, canRender]);

  // 3-step gentle scaffolding timer (`scaffoldingTimer.ts` untouched).
  useEffect(() => {
    if (!canRender || isTouchFallbackActive || stationCleared) return;
    const intervalId = window.setInterval(() => {
      if (!isMountedRef.current || isCheckingRef.current || stationClearedRef.current) return;
      const next = tickScaffolding(scaffoldingRef.current, performance.now(), READING_THRESHOLDS);
      scaffoldingRef.current = next;
      if (next.usedVisualSplit) {
        setShowVisualSplit(true);
      }
      if (next.usedAudioHint) {
        setShowAudioHint(true);
      }
    }, 150);
    return () => window.clearInterval(intervalId);
  }, [item.id, canRender, isTouchFallbackActive, stationCleared]);

  // Full cleanup on unmount.
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      genRef.current += 1;
      if (departureTimerRef.current !== null) {
        window.clearTimeout(departureTimerRef.current);
        departureTimerRef.current = null;
      }
      if (micRef.current) {
        micRef.current.cancel();
        micRef.current = null;
      }
      hasAutoPlayedIntroRef.current = false;
      stopActiveAudio();
    };
  }, []);

  if (!canRender) {
    return null;
  }

  const sceneMetrics = computeTrainSceneMetrics(wagons.length, viewportWidth, activeWagonIndex);
  const ambientPaused = shouldPauseAmbientMotion({
    isRecording,
    isChecking,
    prefersReducedMotion,
  });
  const zukkoMood = resolveZukkoTrainMood({
    isCelebrating: stationCleared,
    isRecording,
    isChecking,
  });

  const displayWord = formatReadingText(item.text, scriptMode);

  const replayStationInstruction = () => {
    playFeedbackChime('pop');
    const instrKey = isTouchFallbackActive
      ? 'instr_stage3_exam_offline_word'
      : 'instr_stage3_exam_voice_word';
    void playInstructionAudio(instrKey);
  };

  const handleExamLetterRecall = (rawLetter: string) => {
    // Pass canonical legacy letter to callback and audio layer.
    onLetterHintTap(rawLetter);
    void playLetterRecallAudio(rawLetter);
    scaffoldingRef.current = markScaffoldingAudioHint(scaffoldingRef.current);
    setShowVisualSplit(true);
    setShowAudioHint(true);
  };

  const handleWagonTap = (index: number, rawSegment: string) => {
    setActiveWagonIndex(index);
    playFeedbackChime('pop');
    // Never spoil the exam word before the 8s / 2-attempt audio hint is unlocked.
    if (showAudioHint || stationCleared) {
      if (isSingleSyllable) {
        void playWordItemAudio(item);
      } else {
        void playSyllableAudio(rawSegment);
      }
    }
  };

  const celebrateAndDepart = (report: WordAttemptReport, playWordAudio: boolean) => {
    if (!wordCompletedReportedRef.current) {
      wordCompletedReportedRef.current = true;
      onWordCompleted(report);
    }

    stationClearedRef.current = true;
    setStationCleared(true);
    setFeedback({
      kind: 'success',
      text: 'Barakalla! Poyezd keyingi bekatga yo‘l oldi!',
    });
    playFeedbackChime('chime');
    triggerCelebrationBurst('word');

    if (departureTimerRef.current !== null) {
      window.clearTimeout(departureTimerRef.current);
      departureTimerRef.current = null;
    }

    const myGen = genRef.current;
    const departureWait = new Promise<void>((resolve) => {
      departureTimerRef.current = window.setTimeout(() => {
        departureTimerRef.current = null;
        resolve();
      }, prefersReducedMotion ? 500 : DEPARTURE_DELAY_MS);
    });

    const audioPromise = playWordAudio
      ? playWordItemAudio(item).catch(() => undefined)
      : Promise.resolve();

    void Promise.all([audioPromise, departureWait]).then(() => {
      if (!isMountedRef.current || genRef.current !== myGen) return;
      onStationCleared(report);
    });
  };

  const bumpStationAttempt = (): number => {
    const nextAttempts = sttAttemptsRef.current + 1;
    sttAttemptsRef.current = nextAttempts;
    setSttAttemptsOnStation(nextAttempts);
    if (nextAttempts >= 2) {
      scaffoldingRef.current = markScaffoldingAudioHint(scaffoldingRef.current);
      setShowVisualSplit(true);
      setShowAudioHint(true);
    }
    return nextAttempts;
  };

  const processRecordedSpeech = async (result: MicRecordingResult) => {
    const myGen = genRef.current;
    isCheckingRef.current = true;
    setIsChecking(true);
    setFeedback(null);
    scaffoldingRef.current = pauseScaffoldingForSpeech(scaffoldingRef.current, performance.now());

    try {
      // Strictly pass legacy canonical `item.text` and `item.accept` to STT.
      const resp = await verifyAudioWithStt(result.wavBlob, item.text, item.accept);
      if (genRef.current !== myGen) return;

      consecutiveSttFailuresRef.current = 0;
      setConsecutiveSttFailures(0);

      const syllableCount = item.syllables.length || countUzbekSyllables(item.text);
      const validation = validateSttReading({
        targetWord: item.text,
        parts: item.parts,
        syllableCount,
        acceptAliases: item.accept,
        transcript: resp.transcript,
        isSilence: resp.is_silence,
        confidence: resp.confidence,
        confidenceAvailable: resp.confidence_available,
        thresholds: LIVE_CHILD_STT_THRESHOLDS,
      });

      const resolvedDecision =
        validation.decision === 'low_confidence' && resp.accepted && !resp.is_silence
          ? 'accepted'
          : validation.decision;

      if (resolvedDecision !== 'accepted') {
        const attempts = bumpStationAttempt();
        trackEvent('voice_attempt', {
          result: 'fail',
          ...(resolvedDecision === 'silence' ? { reason: 'no_speech' as const } : {}),
        });

        if (attempts >= LETTER_TRAIN_MAX_STT_ATTEMPTS) {
          setFeedback({
            kind: 'gentle',
            text: 'Keling, endi mos rasmni tanlab poyezdni jo‘natamiz!',
            audioKey: 'fb_listen_then_try',
          });
          void playFeedbackAudio('fb_listen_then_try');
          return;
        }

        if (resolvedDecision === 'silence' || resolvedDecision === 'low_confidence') {
          scaffoldingRef.current = resumeScaffoldingAfterFalseStart(
            scaffoldingRef.current,
            performance.now(),
            READING_THRESHOLDS,
          );
          const audioKey: FeedbackAudioKey =
            resolvedDecision === 'silence' ? 'fb_no_speech' : 'fb_louder_clearer';
          setFeedback({
            kind: 'gentle',
            text:
              resolvedDecision === 'silence'
                ? 'Ovozing eshitilmadi — yana bir bor balandroq aytib ko‘r!'
                : 'Yana bir bor balandroq va aniqroq aytib ko‘r!',
            audioKey,
          });
          void playFeedbackAudio(audioKey);
          return;
        }

        if (resolvedDecision === 'word_collision') {
          setFeedback({
            kind: 'gentle',
            text: `«${formatReadingText(resp.transcript, scriptMode)}» boshqa so‘zga o‘xshadi. Harflarga qarab yana bir bor o‘qi!`,
            audioKey: 'fb_other_word',
          });
          void playFeedbackAudio('fb_other_word');
          return;
        }

        setFeedback({
          kind: 'gentle',
          text: 'Yaxshi harakat! Bo‘g‘inlarga qarab yana bir marta o‘qib ko‘r.',
          audioKey: 'fb_try_syllables',
        });
        void playFeedbackAudio('fb_try_syllables');
        return;
      }

      trackEvent('voice_attempt', { result: 'ok' });
      const durations = computeReadingDurations({
        examRenderTimeMs: scaffoldingRef.current.examRenderTimeMs,
        recordingStartWallMs: result.recordingStartWallMs,
        firstSpeechMs: result.firstSpeechMs,
        lastSpeechMs: result.lastSpeechMs,
        audioDurationMs: result.durationMs,
      });

      const evaluation = evaluateReadingAttempt({
        syllableCount,
        wordCount: 1,
        reactionMs: durations.reactionMs,
        articulationMs: durations.articulationMs,
        usedVisualSplit: scaffoldingRef.current.usedVisualSplit,
        usedAudioHint: scaffoldingRef.current.usedAudioHint,
        spokenCadence: validation.cadence,
        isCorrect: true,
        previousStatus: wordProgress?.status,
        previousIntervalDays: wordProgress?.reviewIntervalDays,
        previousFluentStreak: wordProgress?.fluentStreak,
      });

      const starsEarned =
        evaluation.status === 'mastered' ? 3 : evaluation.status === 'syllable' ? 2 : 1;

      celebrateAndDepart(
        {
          item,
          evaluation,
          reactionMs: durations.reactionMs,
          articulationMs: durations.articulationMs,
          latencyMs: resp.latency_ms,
          usedVoiceAi: true,
          starsEarned,
        },
        true,
      );
    } catch (err) {
      if (genRef.current !== myGen) return;
      trackEvent('voice_attempt', { result: 'fail', reason: 'server' });
      scaffoldingRef.current = resumeScaffoldingAfterFalseStart(
        scaffoldingRef.current,
        performance.now(),
        READING_THRESHOLDS,
      );
      const nextFailures = computeNextFailureCount(consecutiveSttFailuresRef.current, err);
      consecutiveSttFailuresRef.current = nextFailures;
      setConsecutiveSttFailures(nextFailures);

      if (nextFailures >= LETTER_TRAIN_FAILURE_THRESHOLD) {
        onOfflineFallbackTriggeredRef.current?.('stt_failures');
        setFeedback({
          kind: 'gentle',
          text: 'Ovozli tekshiruv hozir band — mos rasmni tanlab davom etamiz!',
        });
      } else {
        setFeedback({
          kind: 'gentle',
          text: 'Aloqa sekinlashdi — yana bir bor mikrofonga o‘qib ko‘r!',
        });
      }
    } finally {
      if (genRef.current === myGen) {
        isCheckingRef.current = false;
        setIsChecking(false);
      }
    }
  };

  const handleMicAutoStop = (
    reason: Exclude<MicAutoStopAction, 'continue'>,
    result: MicRecordingResult,
  ) => {
    micRef.current = null;
    setIsRecording(false);
    setMicLevel(0);

    if (reason === 'stop_no_speech' && result.maxRms < 0.01) {
      const attempts = bumpStationAttempt();
      trackEvent('voice_attempt', { result: 'fail', reason: 'no_speech' });
      if (attempts >= LETTER_TRAIN_MAX_STT_ATTEMPTS) {
        setFeedback({
          kind: 'gentle',
          text: 'Keling, endi mos rasmni tanlab poyezdni jo‘natamiz!',
          audioKey: 'fb_listen_then_try',
        });
        void playFeedbackAudio('fb_listen_then_try');
        return;
      }
      scaffoldingRef.current = resumeScaffoldingAfterFalseStart(
        scaffoldingRef.current,
        performance.now(),
        READING_THRESHOLDS,
      );
      const audioKey: FeedbackAudioKey = attempts >= 2 ? 'fb_listen_together' : 'fb_no_speech';
      setFeedback({
        kind: 'gentle',
        text:
          attempts >= 2
            ? 'Keling, so‘zni birga eshitib o‘qiymiz!'
            : 'Ovozing eshitilmadi — yana bir bor balandroq aytib ko‘r!',
        audioKey,
      });
      void playFeedbackAudio(audioKey);
      return;
    }

    void processRecordedSpeech(result);
  };

  const handleToggleMic = async () => {
    if (isChecking || stationCleared || isTouchFallbackActive) return;
    if (isRecording && micRef.current) {
      const activeSession = micRef.current;
      micRef.current = null;
      setIsRecording(false);
      setMicLevel(0);
      const stopped = await activeSession.stop();
      if (stopped) {
        await processRecordedSpeech(stopped);
      }
      return;
    }

    const nowMs = performance.now();
    if (isMicTapDebounced(lastMicTapRef.current, nowMs)) {
      return;
    }
    lastMicTapRef.current = nowMs;

    stopActiveAudio();
    setFeedback(null);

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setMicPermissionBlocked(true);
      onOfflineFallbackTriggeredRef.current?.('mic_blocked');
      setFeedback({
        kind: 'gentle',
        text: 'Mikrofonga ruxsat berilmadi — mos rasmni tanlash rejimiga o‘tamiz.',
        audioKey: 'fb_mic_blocked_pic',
      });
      void playFeedbackAudio('fb_mic_blocked_pic');
      return;
    }

    const myGen = genRef.current;
    try {
      const micConfig =
        item.syllables.length <= 2 ? WORD_FRIENDLY_MIC_CONFIG : SPELLING_FRIENDLY_MIC_CONFIG;
      const session = await startMicRecording(
        (lvl) => {
          if (genRef.current === myGen) setMicLevel(lvl);
        },
        handleMicAutoStop,
        micConfig,
        (wallTimeMs) => {
          scaffoldingRef.current = pauseScaffoldingForSpeech(scaffoldingRef.current, wallTimeMs);
        },
        { keepWarm: true },
      );
      if (genRef.current !== myGen) {
        session.cancel();
        return;
      }
      micRef.current = session;
      setIsRecording(true);
    } catch {
      if (genRef.current !== myGen) return;
      trackEvent('voice_attempt', { result: 'fail', reason: 'mic_blocked' });
      setMicPermissionBlocked(true);
      onOfflineFallbackTriggeredRef.current?.('mic_blocked');
      setFeedback({
        kind: 'gentle',
        text: 'Mikrofonga ruxsat berilmadi — mos rasmni tanlash rejimiga o‘tamiz.',
        audioKey: 'fb_mic_blocked_pic',
      });
      void playFeedbackAudio('fb_mic_blocked_pic');
    }
  };

  const handleAudioAssist = () => {
    if (stationCleared) return;
    scaffoldingRef.current = markScaffoldingAudioHint(scaffoldingRef.current);
    setShowVisualSplit(true);
    setShowAudioHint(true);

    const syllableCount = item.syllables.length || countUzbekSyllables(item.text);
    const reactionMs = Math.max(0, Math.round(performance.now() - examRenderStartRef.current));
    const evaluation = evaluateReadingAttempt({
      syllableCount,
      wordCount: 1,
      reactionMs,
      articulationMs: 0,
      usedVisualSplit: true,
      usedAudioHint: true,
      isCorrect: true,
    });

    celebrateAndDepart(
      {
        item,
        evaluation,
        reactionMs,
        articulationMs: 0,
        latencyMs: null,
        usedVoiceAi: false,
        starsEarned: 1,
      },
      true,
    );
  };

  const handleOfflinePicturePick = (chosenEmoji: string) => {
    if (stationCleared) return;
    if (chosenEmoji !== item.emoji) {
      if (!offlineWrongEmojis.includes(chosenEmoji)) {
        setOfflineWrongEmojis((prev) => [...prev, chosenEmoji]);
      }
      playFeedbackChime('soft-bonk');
      void playFeedbackAudio('fb_offline_look_again');
      setFeedback({
        kind: 'gentle',
        text: 'Yana bir bor vagonlardagi so‘zga qarab ko‘r-chi!',
        audioKey: 'fb_offline_look_again',
      });
      return;
    }

    const reactionMs = Math.max(250, Math.round(performance.now() - examRenderStartRef.current));
    const syllableCount = item.syllables.length || countUzbekSyllables(item.text);
    const evaluation = evaluateReadingAttempt({
      syllableCount,
      wordCount: 1,
      reactionMs,
      articulationMs: 0,
      usedVisualSplit: scaffoldingRef.current.usedVisualSplit,
      usedAudioHint: scaffoldingRef.current.usedAudioHint,
      isOfflineFallback: true,
      offlineWrongTaps: offlineWrongEmojis.length,
      isCorrect: true,
      previousOfflineStreak: wordProgress?.offlineCorrectStreak ?? 0,
    });

    celebrateAndDepart(
      {
        item,
        evaluation,
        reactionMs,
        articulationMs: 0,
        latencyMs: null,
        usedVoiceAi: false,
        starsEarned: 1,
      },
      true,
    );
  };

  const promptText = stationCleared
    ? `Barakalla! «${displayWord}» bekatidan o‘tdik!`
    : isTouchFallbackActive
      ? INSTRUCTION_FALLBACK_TEXT.instr_stage3_exam_offline_word
      : isRecording
        ? 'Tinglayapman... bemalol o‘qi!'
        : feedback?.kind === 'gentle'
          ? 'Yana bir bor urinib ko‘r!'
          : INSTRUCTION_FALLBACK_TEXT.instr_stage3_exam_voice_word;

  const trainAnimateX = prefersReducedMotion
    ? `${sceneMetrics.activePanOffsetPct}%`
    : stationCleared
      ? '-125%'
      : `${sceneMetrics.activePanOffsetPct}%`;

  return (
    <div className="letter-train-shell" data-testid="letter-train-game">
      {showHud && hudProps && (
        <GameShellHud
          ariaLabel={hudProps.worldTitle}
          currentStepDisplay={hudProps.currentStepDisplay}
          totalSteps={hudProps.totalSteps}
          progressPct={hudProps.progressPct}
          stars={hudProps.stars}
          onExit={hudProps.onBack}
          onReplayAudio={replayStationInstruction}
        />
      )}

      {/* Pixel-aligned Train Viewport (overflow-x hidden camera window) */}
      <div className="letter-train-viewport" aria-label={`Harflar poyezdi: ${displayWord}`}>
        <img
          src={TRAIN_SCENE_ALIGNMENT.trackBg.src}
          alt=""
          aria-hidden="true"
          className="letter-train-bg"
          draggable={false}
        />

        <img
          src={TRAIN_SCENE_ALIGNMENT.station.src}
          alt=""
          aria-hidden="true"
          className="letter-train-station"
          style={{
            bottom: `${TRAIN_SCENE_ALIGNMENT.station.bottomPct}%`,
            left: `${TRAIN_SCENE_ALIGNMENT.station.leftPct}%`,
            height: `${TRAIN_SCENE_ALIGNMENT.station.heightPct}%`,
          }}
          draggable={false}
        />

        <AnimatePresence mode="wait">
          <motion.div
            key={`${item.id}-${wordIndex}`}
            className="letter-train-consist"
            style={{
              bottom: `${TRAIN_SCENE_ALIGNMENT.locomotive.bottomPct}%`,
              height: `${TRAIN_SCENE_ALIGNMENT.locomotive.heightPct}%`,
            }}
            initial={
              prefersReducedMotion
                ? { x: `${sceneMetrics.activePanOffsetPct}%`, opacity: 1 }
                : { x: '115%', opacity: 0.96 }
            }
            animate={{
              x: trainAnimateX,
              y: ambientPaused ? 0 : [0, -1.5, 0],
              opacity: 1,
            }}
            exit={
              prefersReducedMotion
                ? { opacity: 0 }
                : {
                    x: '-125%',
                    opacity: 0.96,
                    transition: { duration: 0.75, ease: [0.4, 0, 1, 1] },
                  }
            }
            transition={{
              x: stationCleared
                ? { duration: 0.85, ease: [0.4, 0, 1, 1] }
                : { type: 'spring', stiffness: 90, damping: 19, mass: 1.05 },
              y: ambientPaused
                ? { duration: 0 }
                : { duration: 1.6, repeat: Infinity, ease: 'easeInOut' },
            }}
          >
            {/* Left-facing locomotive with per-word brand accent */}
            <div className={`letter-train-loco-wrap ${locomotiveTheme.cssClass}`}>
              <img
                src={TRAIN_SCENE_ALIGNMENT.locomotive.src}
                alt="Lokomotiv"
                className="letter-train-loco-img"
                draggable={false}
              />
              <span
                className="letter-train-loco-badge"
                style={{ backgroundColor: locomotiveTheme.accentHex }}
                aria-hidden="true"
              >
                {wordIndex + 1}
              </span>
            </div>

            {/* Wagons carrying syllable / intact single-syllable word */}
            {wagons.map((wagon, idx) => {
              const isActive = idx === activeWagonIndex;
              return (
                <motion.button
                  key={`${item.id}-wagon-${idx}`}
                  type="button"
                  className={`letter-train-wagon-btn ${
                    showVisualSplit ? 'letter-train-wagon-split' : ''
                  } ${isActive && sceneMetrics.needsCameraPan ? 'letter-train-wagon-active' : ''}`}
                  onClick={() => handleWagonTap(idx, wagon.rawText)}
                  aria-label={`${idx + 1}-vagon: ${wagon.displayText}`}
                  animate={
                    showVisualSplit && !ambientPaused
                      ? { scale: isActive ? 1.04 : 1.01 }
                      : { scale: 1 }
                  }
                  transition={{ duration: 0.2 }}
                >
                  <img
                    src={wagon.assetSrc}
                    alt=""
                    aria-hidden="true"
                    className="letter-train-wagon-img"
                    draggable={false}
                  />
                  <span
                    className="letter-train-wagon-signboard"
                    style={{
                      top: `${TRAIN_SCENE_ALIGNMENT.wagon.signboardInsetPct.top}%`,
                      right: `${TRAIN_SCENE_ALIGNMENT.wagon.signboardInsetPct.right}%`,
                      bottom: `${TRAIN_SCENE_ALIGNMENT.wagon.signboardInsetPct.bottom}%`,
                      left: `${TRAIN_SCENE_ALIGNMENT.wagon.signboardInsetPct.left}%`,
                    }}
                  >
                    <span
                      className={`letter-train-wagon-text letter-train-wagon-text-${sceneMetrics.textSizeTier}`}
                      style={{ color: wagon.textColorHex }}
                    >
                      {wagon.displayText}
                    </span>
                  </span>
                </motion.button>
              );
            })}
          </motion.div>
        </AnimatePresence>

        {/* Compact wagon focus dots for 4-syllable mobile camera panning */}
      </div>

      {sceneMetrics.needsCameraPan && wagons.length > 1 && (
        <div className="letter-train-pan-controls" aria-label="Vagonlarni ko‘rish">
          {wagons.map((wagon) => (
            <button
              key={`pan-${wagon.index}`}
              type="button"
              className={`letter-train-pan-dot ${
                activeWagonIndex === wagon.index ? 'letter-train-pan-dot-active' : ''
              }`}
              onClick={() => handleWagonTap(wagon.index, wagon.rawText)}
              aria-label={`${wagon.index + 1}-vagonni markazga olish`}
            >
              {wagon.index + 1}
            </button>
          ))}
        </div>
      )}

      {/* Compact unified station reading card (no duplicate replay button; Hud owns replay) */}
      <div className="letter-train-card">
        <div className="letter-train-card-main">
          <div className="letter-train-zukko-row">
            <motion.div
              className="letter-train-zukko-avatar"
              animate={
                ambientPaused
                  ? { y: 0, scale: 1 }
                  : stationCleared
                    ? { y: [0, -6, 0], scale: [1, 1.05, 1] }
                    : { y: [0, -3, 0] }
              }
              transition={
                ambientPaused
                  ? { duration: 0 }
                  : { duration: stationCleared ? 0.9 : 2.6, repeat: Infinity, ease: 'easeInOut' }
              }
            >
              <img
                src={ZUKKO_TRAIN_ASSETS[zukkoMood]}
                alt="Zukko"
                className="letter-train-zukko-img"
                draggable={false}
              />
            </motion.div>

            <div className="letter-train-bubble">
              <span className="step-pill-tag letter-train-pill">
                {expressExamOnly ? 'Ekspress-Bekat' : 'Harflar poyezdi'}
              </span>
              <p className="letter-train-prompt">{promptText}</p>
            </div>
          </div>

          <div className="letter-train-reading-group">
            {/* Mystery reward card is hidden in touch-fallback mode to save vertical space */}
            {!isTouchFallbackActive && (
              <div className="exam-mystery-stage letter-train-mystery-stage">
                <AnimatePresence mode="wait">
                  {!stationCleared ? (
                    <motion.div
                      key="train-mystery-closed"
                      className="exam-mystery-card letter-train-mystery-card"
                      initial={{ opacity: 0, scale: 0.92 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ rotateY: -90, scale: 0.85, opacity: 0 }}
                      transition={{ duration: prefersReducedMotion ? 0 : 0.22 }}
                      aria-label="Yashirilgan sirli rasm"
                    >
                      <span className="exam-mystery-qmark" aria-hidden="true">
                        ?
                      </span>
                      <span className="exam-mystery-label">Sirli rasm</span>
                    </motion.div>
                  ) : (
                    <motion.div
                      key="train-mystery-open"
                      className="exam-mystery-card exam-mystery-card-revealed letter-train-mystery-card"
                      initial={{ rotateY: 90, scale: 0.7, opacity: 0 }}
                      animate={{ rotateY: 0, scale: 1, opacity: 1 }}
                      transition={
                        prefersReducedMotion
                          ? { duration: 0 }
                          : { type: 'spring', stiffness: 320, damping: 18 }
                      }
                    >
                      <GameVisual
                        emoji={item.emoji}
                        image={item.image}
                        wordId={item.id}
                        alt={displayWord}
                        size={60}
                      />
                      <span className="exam-revealed-badge">
                        <Sparkles size={13} />
                        <span>Ochildi!</span>
                      </span>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}

            {/* Interactive Word Display: intact for 1-syllable words even at 4.5s split! */}
            <div className="exam-word-hero letter-train-word-hero">
              {showVisualSplit && !isSingleSyllable ? (
                <div className="exam-split-row" aria-label="Bo‘g‘in yordami">
                  {item.syllables.map((syl, idx) => (
                    <span key={`train-split-${syl}-${idx}`} className="exam-split-item">
                      {idx > 0 && (
                        <span className="exam-split-dash" aria-hidden="true">
                          -
                        </span>
                      )}
                      <LetterBlock
                        text={syl}
                        size="xl"
                        variant="exam-clean"
                        highlighted={showAudioHint}
                        scriptMode={scriptMode}
                        onLetterTap={handleExamLetterRecall}
                      />
                    </span>
                  ))}
                </div>
              ) : (
                <LetterBlock
                  text={item.text}
                  size="xl"
                  variant="exam-clean"
                  highlighted={showVisualSplit || showAudioHint}
                  scriptMode={scriptMode}
                  onLetterTap={handleExamLetterRecall}
                />
              )}
            </div>
          </div>
        </div>

        {feedback &&
          (feedback.audioKey ? (
            <button
              type="button"
              className={`feedback-banner ${
                feedback.kind === 'success' ? 'feedback-success' : 'feedback-gentle'
              } feedback-banner-clickable letter-train-feedback`}
              onClick={() => {
                if (feedback.audioKey) {
                  void playFeedbackAudio(feedback.audioKey);
                }
              }}
            >
              <Volume2 size={18} />
              <span>{feedback.text}</span>
            </button>
          ) : (
            <div
              className={`feedback-banner ${
                feedback.kind === 'success' ? 'feedback-success' : 'feedback-gentle'
              } letter-train-feedback`}
            >
              {feedback.text}
            </div>
          ))}
      </div>

      {/* Bottom Controls (Thumb Zone): Voice Mic OR 4-Picture Touch Fallback */}
      {isTouchFallbackActive ? (
        <div className="letter-train-fallback-panel" aria-label="Mos rasmni tanlash">
          <div className="offline-2x2-grid letter-train-fallback-grid">
            {offlineChoices.map((emoji) => {
              const isWrong = offlineWrongEmojis.includes(emoji);
              return (
                <motion.button
                  key={`train-pic-${emoji}`}
                  type="button"
                  disabled={stationCleared}
                  whileTap={prefersReducedMotion ? undefined : { scale: 0.94 }}
                  animate={
                    isWrong && !prefersReducedMotion ? { x: [0, -7, 7, -4, 4, 0] } : { x: 0 }
                  }
                  className={`offline-picture-card letter-train-pic-btn ${
                    isWrong ? 'offline-card-wrong' : ''
                  }`}
                  onClick={() => handleOfflinePicturePick(emoji)}
                  aria-label={emoji === item.emoji ? `${displayWord} rasmi` : 'Rasm varianti'}
                >
                  <GameVisual
                    emoji={emoji}
                    image={emoji === item.emoji ? item.image : undefined}
                    wordId={emoji === item.emoji ? item.id : undefined}
                    alt={emoji === item.emoji ? displayWord : undefined}
                    size={64}
                  />
                </motion.button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="voice-mic-dock letter-train-controls">
          <div className="mic-rings-wrapper">
            {isRecording && !prefersReducedMotion && (
              <>
                <motion.span
                  className="mic-pulse-ring"
                  animate={{
                    scale: [1, 1.32 + micLevel * 0.4],
                    opacity: [0.5, 0],
                  }}
                  transition={{ duration: 1.1, repeat: Infinity }}
                  aria-hidden="true"
                />
                <motion.span
                  className="mic-pulse-ring"
                  animate={{
                    scale: [1, 1.18 + micLevel * 0.25],
                    opacity: [0.4, 0],
                  }}
                  transition={{ duration: 1.1, delay: 0.45, repeat: Infinity }}
                  aria-hidden="true"
                />
              </>
            )}

            <motion.button
              type="button"
              disabled={isChecking || stationCleared}
              whileTap={prefersReducedMotion ? undefined : { scale: 0.94 }}
              className={`btn-mic-circle letter-train-mic-btn ${
                isRecording ? 'btn-mic-circle-active' : ''
              }`}
              onClick={() => void handleToggleMic()}
              aria-label={
                isChecking
                  ? 'Tekshirilmoqda'
                  : isRecording
                    ? 'Gapirib bo‘ldim'
                    : 'Mikrofonga o‘qib ber'
              }
            >
              {isRecording ? (
                <Square size={30} fill="currentColor" />
              ) : (
                <Mic size={36} strokeWidth={2.5} />
              )}
            </motion.button>
          </div>

          <span className="mic-caption">
            {isChecking
              ? 'Tekshirilmoqda...'
              : isRecording
                ? 'Tinglayapman... tugatgach bosing'
                : 'Ovoz chiqarib o‘qi'}
          </span>

          {isRecording && (
            <div className="mic-meter" aria-label="Mikrofon ovoz darajasi">
              <div
                className="mic-meter-fill"
                style={{ width: `${Math.round(micLevel * 100)}%` }}
              />
            </div>
          )}

          {showAudioHint && (
            <button
              type="button"
              disabled={stationCleared}
              className="btn-3d-cream letter-train-assist-btn btn-with-icon"
              onClick={handleAudioAssist}
            >
              <Volume2 size={20} />
              <span>Birga aytamiz (Yordam)</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
