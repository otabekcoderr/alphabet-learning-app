import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  countUzbekSyllables,
  DYNAMIC_WORD_POOL,
  type WordPoolItem,
} from '../../data/curriculum';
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
import {
  applyRaceFrustrationShield,
  buildRaceWordDisplay,
  canRenderInTrainRace,
  computeAdaptiveZukkoPace,
  computeChildBoostStation,
  computeRaceTrackLeftPct,
  isMicTapDebounced,
  LETTER_TRAIN_FAILURE_THRESHOLD,
  LETTER_TRAIN_MAX_STT_ATTEMPTS,
  RACE_FINISH_CATCHUP_DURATION_MS,
  RACE_FINISH_GATE_OFFSCREEN_RIGHT_PCT,
  RACE_FINISH_GATE_TARGET_RIGHT_PCT,
  RACE_SCENE_ALIGNMENT,
  shouldActivateTrainTouchFallback,
  shouldAutoPlayTrainInstruction,
  shouldShowFinishMarker,
  stepChildCruiseStation,
  stepFinishGateRightPct,
  stepZukkoRaceBot,
  withRaceAssetVersion,
  ZUKKO_TRAIN_ASSETS,
} from '../../logic/trainRaceEngine';
import { getOfflineFallbackEmojiChoices } from '../../logic/wordPoolEngine';
import { trackEvent } from '../../services/analytics';
import {
  INSTRUCTION_FALLBACK_TEXT,
  isSttTerminalOrLimitedError,
  playFeedbackAudio,
  playFeedbackChime,
  playGameShellVoiceSlot,
  playInstructionAudio,
  playLetterRecallAudio,
  playWordItemAudio,
  resolveGameShellVoiceSlot,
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
import { ArrowRight, Home, Mic, Sparkles, Square, Star, Volume2 } from '../Icons';
import { LetterBlock } from '../LetterBlock';
import type { WordAttemptReport } from '../LessonPlayer';
import { GameShellHud } from './GameShellHud';

export interface TrainRaceGameProps {
  initialWords: WordPoolItem[];
  worldId: 1 | 2 | 3 | 4;
  worldTitle: string;
  wordProgressMap: Record<string, WordProgress>;
  recentReadingTimesMs: number[];
  aiOnline: boolean;
  scriptMode: UzbekScriptMode;
  onLetterHintTap: (letter: string) => void;
  onWordCompleted: (report: WordAttemptReport) => void;
  onRaceFinished?: (summary: { totalStars: number; completedWords: WordPoolItem[] }) => void;
  onPlayAgain: () => void;
  onExit: () => void;
}

const BOT_TICK_INTERVAL_MS = 150;

function computeNextFailureCount(currentFailures: number, err: unknown): number {
  if (isSttTerminalOrLimitedError(err)) {
    return Math.max(currentFailures + 1, LETTER_TRAIN_FAILURE_THRESHOLD);
  }
  return currentFailures + 1;
}

/**
 * Game 2 — «Poyezd poygasi» (`TrainRaceGame`).
 *
 * Stress-free 5-word cooperative sprint against an adaptive Zukko Bot:
 * - No red "X", no punitive countdown, no losing screen (Zukko waits before the arch!).
 * - Zero inline SVG: uses WebP race track, locomotives, finish arch, and Zukko sprites.
 * - Freezes ambient & bot motion while recording/checking or under `prefers-reduced-motion`.
 * - Strictly excludes World 5 sentences (`kind === 'sentence'`).
 * - Complete 4-picture touch fallback when offline, mic denied, 429/timeout, or 3 STT misses.
 */
export function TrainRaceGame({
  initialWords,
  worldId,
  worldTitle,
  wordProgressMap,
  recentReadingTimesMs,
  aiOnline,
  scriptMode,
  onLetterHintTap,
  onWordCompleted,
  onRaceFinished,
  onPlayAgain,
  onExit,
}: TrainRaceGameProps) {
  const prefersReducedMotion = useReducedMotion() ?? false;

  const safeInitialQueue = useMemo(
    () => initialWords.filter(canRenderInTrainRace),
    [initialWords],
  );
  const [raceQueue, setRaceQueue] = useState<WordPoolItem[]>(() => safeInitialQueue);
  const [introActive, setIntroActive] = useState(true);
  const [stationIdx, setStationIdx] = useState(0);
  const [childCompletedStations, setChildCompletedStations] = useState(0);
  const [childVisualStation, setChildVisualStation] = useState(0);
  const [isChildBoosting, setIsChildBoosting] = useState(false);
  const [zukkoBotStation, setZukkoBotStation] = useState(0);
  const [finishGateRightPct, setFinishGateRightPct] = useState(
    RACE_FINISH_GATE_OFFSCREEN_RIGHT_PCT,
  );
  const [raceFinished, setRaceFinished] = useState(false);
  const [isFinishing, setIsFinishing] = useState(false);
  const [finishAudioDone, setFinishAudioDone] = useState(false);
  const [catchUpDone, setCatchUpDone] = useState(false);
  const [raceStars, setRaceStars] = useState(0);
  const [completedWords, setCompletedWords] = useState<WordPoolItem[]>([]);

  const [browserOnline, setBrowserOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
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
  const [offlineWrongEmojis, setOfflineWrongEmojis] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<{
    kind: 'gentle' | 'success';
    text: string;
    audioKey?: FeedbackAudioKey;
  } | null>(null);

  const genRef = useRef(0);
  const isMountedRef = useRef(true);
  const micRef = useRef<MicSession | null>(null);
  const advanceTimerRef = useRef<number | null>(null);
  const catchUpTimerRef = useRef<number | null>(null);
  const scaffoldingRef = useRef<ScaffoldingTimerState>(createScaffoldingState(0));
  const examRenderStartRef = useRef<number>(0);
  const isRecordingRef = useRef(false);
  const isCheckingRef = useRef(false);
  const stationClearedRef = useRef(false);
  const raceFinishedRef = useRef(false);
  const introActiveRef = useRef(true);
  const boostTimerRef = useRef<number | null>(null);
  const zukkoBotRef = useRef<number>(0);
  const hasPlayedSessionIntroRef = useRef<boolean>(false);
  const lastMicTapRef = useRef<number>(0);
  const consecutiveSttFailuresRef = useRef<number>(0);
  const sttAttemptsRef = useRef<number>(0);
  const consecutiveMissesRef = useRef<number>(0);
  const prevOfflineCorrectIdxRef = useRef<number | null>(null);
  const hasAutoPlayedIntroRef = useRef<boolean>(false);
  const raceStarsRef = useRef<number>(0);
  const completedWordsRef = useRef<WordPoolItem[]>([]);
  const childCompletedRef = useRef<number>(0);
  const stationIdxRef = useRef<number>(0);
  const isFinishingRef = useRef<boolean>(false);
  const pendingFinishSummaryRef = useRef<{
    totalStars: number;
    completedWords: WordPoolItem[];
  } | null>(null);
  const lastBotTickRef = useRef<number>(0);
  const raceQueueRef = useRef<WordPoolItem[]>(safeInitialQueue);
  const wordProgressMapRef = useRef(wordProgressMap);
  const onRaceFinishedRef = useRef(onRaceFinished);

  raceQueueRef.current = raceQueue;
  wordProgressMapRef.current = wordProgressMap;
  onRaceFinishedRef.current = onRaceFinished;
  isRecordingRef.current = isRecording;
  isCheckingRef.current = isChecking;
  raceFinishedRef.current = raceFinished;
  introActiveRef.current = introActive;
  zukkoBotRef.current = zukkoBotStation;
  childCompletedRef.current = childCompletedStations;
  stationIdxRef.current = stationIdx;

  const { zukkoSecondsPerStation } = useMemo(
    () => computeAdaptiveZukkoPace(recentReadingTimesMs),
    [recentReadingTimesMs],
  );

  // Sync queue when parent passes a fresh word set (e.g., on replay)
  useEffect(() => {
    setRaceQueue(safeInitialQueue);
    raceQueueRef.current = safeInitialQueue;
    setStationIdx(0);
    setChildCompletedStations(0);
    childCompletedRef.current = 0;
    setChildVisualStation(0);
    setIsChildBoosting(false);
    setZukkoBotStation(0);
    zukkoBotRef.current = 0;
    setFinishGateRightPct(RACE_FINISH_GATE_OFFSCREEN_RIGHT_PCT);
    setIsFinishing(false);
    isFinishingRef.current = false;
    setFinishAudioDone(false);
    setCatchUpDone(false);
    if (catchUpTimerRef.current !== null) {
      window.clearTimeout(catchUpTimerRef.current);
      catchUpTimerRef.current = null;
    }
    pendingFinishSummaryRef.current = null;
    setRaceFinished(false);
    raceFinishedRef.current = false;
    setRaceStars(0);
    raceStarsRef.current = 0;
    setCompletedWords([]);
    completedWordsRef.current = [];
    consecutiveMissesRef.current = 0;
    prevOfflineCorrectIdxRef.current = null;
    if (!hasPlayedSessionIntroRef.current) {
      setIntroActive(true);
      introActiveRef.current = true;
    }
  }, [safeInitialQueue]);

  // 1-time race intro voice slot on initial entry (use offline instruction when voice AI is unavailable)
  useEffect(() => {
    if (!introActive || hasPlayedSessionIntroRef.current) return;
    hasPlayedSessionIntroRef.current = true;
    hasAutoPlayedIntroRef.current = true;
    if (!aiOnline && !resolveGameShellVoiceSlot('race_intro').recorded) {
      void playInstructionAudio('instr_stage3_exam_offline_word');
      return;
    }
    void playGameShellVoiceSlot('race_intro');
  }, [introActive, aiOnline]);

  const totalStations = Math.max(1, raceQueue.length);
  const currentItem = raceQueue[stationIdx] ?? null;

  const isTouchFallbackActive = shouldActivateTrainTouchFallback({
    aiOnline,
    browserOnline,
    micPermissionBlocked,
    consecutiveSttFailures,
    sttAttemptsOnStation,
    failureThreshold: LETTER_TRAIN_FAILURE_THRESHOLD,
    maxAttempts: LETTER_TRAIN_MAX_STT_ATTEMPTS,
  });

  const offlineChoices = useMemo(() => {
    if (!currentItem) return [];
    return getOfflineFallbackEmojiChoices(
      currentItem,
      DYNAMIC_WORD_POOL,
      prevOfflineCorrectIdxRef.current,
    );
  }, [currentItem]);

  useEffect(() => {
    if (!isTouchFallbackActive || !currentItem) return;
    const correctIdx = offlineChoices.indexOf(currentItem.emoji);
    if (correctIdx !== -1) {
      prevOfflineCorrectIdxRef.current = correctIdx;
    }
  }, [isTouchFallbackActive, currentItem, offlineChoices]);

  // Network state listeners
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleOnline = () => setBrowserOnline(true);
    const handleOffline = () => setBrowserOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Reset per-station state when station changes; auto-play intro audio ONLY ONCE at station 0
  useEffect(() => {
    if (!currentItem || raceFinished || introActive) return;
    genRef.current += 1;
    if (advanceTimerRef.current !== null) {
      window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
    if (micRef.current) {
      micRef.current.cancel();
      micRef.current = null;
    }

    const now = performance.now();
    examRenderStartRef.current = now;
    scaffoldingRef.current = createScaffoldingState(now);
    isCheckingRef.current = false;
    isRecordingRef.current = false;
    stationClearedRef.current = false;
    lastMicTapRef.current = 0;
    sttAttemptsRef.current = 0;

    setSttAttemptsOnStation(0);
    setIsRecording(false);
    setIsChecking(false);
    setMicLevel(0);
    setShowVisualSplit(false);
    setShowAudioHint(false);
    setStationCleared(false);
    setOfflineWrongEmojis([]);
    setFeedback(null);

    if (shouldAutoPlayTrainInstruction(stationIdx, hasAutoPlayedIntroRef.current)) {
      hasAutoPlayedIntroRef.current = true;
      const instrKey = isTouchFallbackActive
        ? 'instr_stage3_exam_offline_word'
        : 'instr_stage3_exam_voice_word';
      void playInstructionAudio(instrKey);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stationIdx, currentItem?.id, raceFinished, introActive]);

  // 3-step progressive scaffolding timer (`scaffoldingTimer.ts` untouched)
  useEffect(() => {
    if (!currentItem || raceFinished || introActive || isTouchFallbackActive || stationCleared) return;
    const intervalId = window.setInterval(() => {
      if (!isMountedRef.current || isCheckingRef.current || stationClearedRef.current) return;
      const next = tickScaffolding(scaffoldingRef.current, performance.now(), READING_THRESHOLDS);
      scaffoldingRef.current = next;
      if (next.usedVisualSplit) setShowVisualSplit(true);
      if (next.usedAudioHint) setShowAudioHint(true);
    }, BOT_TICK_INTERVAL_MS);
    return () => window.clearInterval(intervalId);
  }, [currentItem, raceFinished, introActive, isTouchFallbackActive, stationCleared]);

  // Live race ticker: continuous child cruise + adaptive Zukko Bot (pauses during synchronized ~850ms finish catch-up)
  useEffect(() => {
    if (raceFinished || introActive || isFinishing || raceQueue.length === 0) return;
    lastBotTickRef.current = performance.now();
    const intervalId = window.setInterval(() => {
      if (!isMountedRef.current || isFinishingRef.current) return;
      const now = performance.now();
      const deltaMs = Math.max(0, Math.min(500, now - lastBotTickRef.current));
      lastBotTickRef.current = now;
      setZukkoBotStation((prev) =>
        stepZukkoRaceBot({
          currentBotStation: prev,
          childCompletedStations: childCompletedRef.current,
          totalStations,
          deltaMs,
          zukkoSecondsPerStation,
          isRecording: isRecordingRef.current,
          isChecking: isCheckingRef.current,
          prefersReducedMotion,
          raceFinished: raceFinishedRef.current,
          introPending: introActiveRef.current,
        }),
      );
      setChildVisualStation((prev) =>
        stepChildCruiseStation({
          currentChildVisual: prev,
          childCompletedStations: childCompletedRef.current,
          totalStations,
          deltaMs,
          isRecording: isRecordingRef.current,
          isChecking: isCheckingRef.current,
          prefersReducedMotion,
          raceFinished: raceFinishedRef.current,
          introPending: introActiveRef.current,
        }),
      );
      setFinishGateRightPct((prev) =>
        stepFinishGateRightPct({
          currentRightPct: prev,
          childFinished: isFinishingRef.current,
          deltaMs,
          raceFinished: raceFinishedRef.current,
          introActive: introActiveRef.current,
          prefersReducedMotion,
        }),
      );
    }, BOT_TICK_INTERVAL_MS);
    return () => window.clearInterval(intervalId);
  }, [raceFinished, introActive, isFinishing, raceQueue.length, totalStations, zukkoSecondsPerStation, prefersReducedMotion]);

  // Finish only after: word audio done + synchronized ~850ms ease-out catch-up complete (0ms on reduced-motion).
  useEffect(() => {
    if (!isFinishing || raceFinished || !finishAudioDone || !catchUpDone) return;
    setZukkoBotStation(totalStations);
    setFinishGateRightPct(RACE_FINISH_GATE_TARGET_RIGHT_PCT);
    setRaceFinished(true);
    raceFinishedRef.current = true;
    void playGameShellVoiceSlot('race_victory');
    const summary = pendingFinishSummaryRef.current;
    if (summary) onRaceFinishedRef.current?.(summary);
  }, [
    isFinishing,
    raceFinished,
    finishAudioDone,
    catchUpDone,
    totalStations,
  ]);

  // Full cleanup on unmount
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      genRef.current += 1;
      if (advanceTimerRef.current !== null) {
        window.clearTimeout(advanceTimerRef.current);
        advanceTimerRef.current = null;
      }
      if (catchUpTimerRef.current !== null) {
        window.clearTimeout(catchUpTimerRef.current);
        catchUpTimerRef.current = null;
      }
      if (boostTimerRef.current !== null) {
        window.clearTimeout(boostTimerRef.current);
        boostTimerRef.current = null;
      }
      if (micRef.current) {
        micRef.current.cancel();
        micRef.current = null;
      }
      stopActiveAudio();
    };
  }, []);

  if (raceQueue.length === 0) {
    return (
      <div className="train-race-shell" data-testid="train-race-game">
        <GameShellHud
          ariaLabel={worldTitle}
          currentStepDisplay={1}
          totalSteps={1}
          progressPct={0}
          onExit={onExit}
          onReplayAudio={() => {}}
        />
        <div className="train-race-card">
          <p className="train-race-prompt">Poyga uchun so‘zlar topilmadi.</p>
          <button type="button" className="btn-3d-emerald train-race-action-btn" onClick={onExit}>
            Bosh sahifaga
          </button>
        </div>
      </div>
    );
  }

  const childLeftPct = computeRaceTrackLeftPct(
    raceFinished ? totalStations : childVisualStation,
    totalStations,
  );
  const zukkoLeftPct = computeRaceTrackLeftPct(
    raceFinished ? totalStations : zukkoBotStation,
    totalStations,
  );
  const progressPct = raceFinished
    ? 100
    : Math.round(((childCompletedStations + 0.2) / totalStations) * 100);

  const ambientPaused = isRecording || prefersReducedMotion;
  const parallaxPaused = prefersReducedMotion || introActive || raceFinished;
  const showFinishMarker = shouldShowFinishMarker({
    stationIdx,
    totalStations,
    raceFinished,
    introActive,
  });

  const replayRaceInstruction = () => {
    playFeedbackChime('pop');
    if (introActive) {
      if (!aiOnline && !resolveGameShellVoiceSlot('race_intro').recorded) {
        void playInstructionAudio('instr_stage3_exam_offline_word');
        return;
      }
      void playGameShellVoiceSlot('race_intro');
      return;
    }
    if (raceFinished) {
      void playGameShellVoiceSlot('race_victory');
      return;
    }
    const instrKey = isTouchFallbackActive
      ? 'instr_stage3_exam_offline_word'
      : 'instr_stage3_exam_voice_word';
    void playInstructionAudio(instrKey);
  };

  const handleExit = () => {
    playFeedbackChime('pop');
    stopActiveAudio();
    onExit();
  };

  const handleLetterRecall = (rawLetter: string) => {
    // Strictly pass canonical legacy letter to callback & audio layer.
    onLetterHintTap(rawLetter);
    void playLetterRecallAudio(rawLetter);
    scaffoldingRef.current = markScaffoldingAudioHint(scaffoldingRef.current);
    setShowVisualSplit(true);
    setShowAudioHint(true);
  };

  const handleMissWithFrustrationShield = () => {
    const nextMisses = consecutiveMissesRef.current + 1;
    consecutiveMissesRef.current = nextMisses;
    if (nextMisses >= 2) {
      const shielded = applyRaceFrustrationShield({
        queue: raceQueueRef.current,
        currentStationIdx: stationIdx,
        consecutiveMisses: nextMisses,
        wordProgressMap: wordProgressMapRef.current,
        pool: DYNAMIC_WORD_POOL,
        worldId,
      });
      raceQueueRef.current = shielded;
      setRaceQueue(shielded);
    }
  };

  const celebrateAndAdvance = (report: WordAttemptReport) => {
    if (stationClearedRef.current || raceFinishedRef.current) return;
    stationClearedRef.current = true;
    setStationCleared(true);
    consecutiveMissesRef.current = 0;

    onWordCompleted(report);
    const nextStars = raceStarsRef.current + report.starsEarned;
    raceStarsRef.current = nextStars;
    setRaceStars(nextStars);
    const nextCompleted = [...completedWordsRef.current, report.item];
    completedWordsRef.current = nextCompleted;
    setCompletedWords(nextCompleted);

    const nextCompletedCount = Math.min(totalStations, stationIdx + 1);
    childCompletedRef.current = nextCompletedCount;
    setChildCompletedStations(nextCompletedCount);

    const boostedStation = computeChildBoostStation({
      nextCompletedStations: nextCompletedCount,
      zukkoBotStation: zukkoBotRef.current,
      totalStations,
    });
    setChildVisualStation((prev) => Math.max(prev, boostedStation));
    setIsChildBoosting(true);
    if (boostTimerRef.current !== null) {
      window.clearTimeout(boostTimerRef.current);
    }
    boostTimerRef.current = window.setTimeout(() => {
      boostTimerRef.current = null;
      if (isMountedRef.current) setIsChildBoosting(false);
    }, 1000);

    setFeedback({
      kind: 'success',
      text: 'Barakalla! Poyezding tezlab oldinga o‘tdi!',
    });
    playFeedbackChime('chime');
    triggerCelebrationBurst(nextCompletedCount >= totalStations ? 'round' : 'word');

    const myGen = genRef.current;
    const isFinalStation = stationIdx + 1 >= totalStations;
    if (!isFinalStation) {
      // Non-blocking audio on stations 1..4 so boost flows continuously with zero stall
      void playWordItemAudio(report.item).catch(() => undefined);
      const quickWaitMs = prefersReducedMotion ? 300 : 650;
      advanceTimerRef.current = window.setTimeout(() => {
        advanceTimerRef.current = null;
        if (!isMountedRef.current || genRef.current !== myGen) return;
        setStationIdx((prev) => prev + 1);
      }, quickWaitMs);
      return;
    }

    // Final station: synchronized ~850ms ease-out catch-up for Zukko Bot & finish gate
    // (0ms instant snap under prefers-reduced-motion), then celebratory card appears.
    isFinishingRef.current = true;
    setIsFinishing(true);
    setZukkoBotStation(totalStations);
    setFinishGateRightPct(RACE_FINISH_GATE_TARGET_RIGHT_PCT);
    pendingFinishSummaryRef.current = { totalStars: nextStars, completedWords: nextCompleted };

    if (prefersReducedMotion) {
      setCatchUpDone(true);
    } else {
      if (catchUpTimerRef.current !== null) {
        window.clearTimeout(catchUpTimerRef.current);
      }
      catchUpTimerRef.current = window.setTimeout(() => {
        catchUpTimerRef.current = null;
        if (isMountedRef.current && genRef.current === myGen) {
          setCatchUpDone(true);
        }
      }, RACE_FINISH_CATCHUP_DURATION_MS);
    }

    void playWordItemAudio(report.item)
      .catch(() => undefined)
      .then(() => {
        if (!isMountedRef.current || genRef.current !== myGen) return;
        setFinishAudioDone(true);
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
    if (!currentItem) return;
    const myGen = genRef.current;
    isCheckingRef.current = true;
    setIsChecking(true);
    setFeedback(null);
    scaffoldingRef.current = pauseScaffoldingForSpeech(scaffoldingRef.current, performance.now());

    try {
      // Strictly send canonical legacy `currentItem.text` and `currentItem.accept` to STT.
      const resp = await verifyAudioWithStt(result.wavBlob, currentItem.text, currentItem.accept);
      if (genRef.current !== myGen) return;

      consecutiveSttFailuresRef.current = 0;
      setConsecutiveSttFailures(0);

      const syllableCount = currentItem.syllables.length || countUzbekSyllables(currentItem.text);
      const validation = validateSttReading({
        targetWord: currentItem.text,
        parts: currentItem.parts,
        syllableCount,
        acceptAliases: currentItem.accept,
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

        if (resolvedDecision === 'mismatch' || resolvedDecision === 'word_collision') {
          handleMissWithFrustrationShield();
        }

        if (attempts >= LETTER_TRAIN_MAX_STT_ATTEMPTS) {
          setFeedback({
            kind: 'gentle',
            text: 'Keling, endi mos rasmni tanlab marraga yuramiz!',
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
            text: `«${formatReadingText(resp.transcript, scriptMode)}» boshqa so‘zga o‘xshadi. Harflarga qarab o‘qi!`,
            audioKey: 'fb_other_word',
          });
          void playFeedbackAudio('fb_other_word');
          return;
        }

        setFeedback({
          kind: 'gentle',
          text: 'Yaxshi harakat! Bo‘g‘inlarga qarab yana bir bor o‘qi.',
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

      const prevProg = wordProgressMapRef.current[currentItem.id];
      const evaluation = evaluateReadingAttempt({
        syllableCount,
        wordCount: 1,
        reactionMs: durations.reactionMs,
        articulationMs: durations.articulationMs,
        usedVisualSplit: scaffoldingRef.current.usedVisualSplit,
        usedAudioHint: scaffoldingRef.current.usedAudioHint,
        spokenCadence: validation.cadence,
        isCorrect: true,
        previousStatus: prevProg?.status,
        previousIntervalDays: prevProg?.reviewIntervalDays,
        previousFluentStreak: prevProg?.fluentStreak,
      });

      const starsEarned =
        evaluation.status === 'mastered' ? 3 : evaluation.status === 'syllable' ? 2 : 1;

      celebrateAndAdvance({
        item: currentItem,
        evaluation,
        reactionMs: durations.reactionMs,
        articulationMs: durations.articulationMs,
        latencyMs: resp.latency_ms,
        usedVoiceAi: true,
        starsEarned,
      });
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
        setFeedback({
          kind: 'gentle',
          text: 'Ovozli tekshiruv band — mos rasmni tanlab poygani davom ettiramiz!',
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
    isRecordingRef.current = false;
    setIsRecording(false);
    setMicLevel(0);

    if (reason === 'stop_no_speech' && result.maxRms < 0.01) {
      const attempts = bumpStationAttempt();
      trackEvent('voice_attempt', { result: 'fail', reason: 'no_speech' });
      if (attempts >= LETTER_TRAIN_MAX_STT_ATTEMPTS) {
        setFeedback({
          kind: 'gentle',
          text: 'Keling, endi mos rasmni tanlab marraga yuramiz!',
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
    if (isChecking || stationCleared || raceFinished || isTouchFallbackActive || !currentItem) {
      return;
    }
    if (isRecording && micRef.current) {
      const activeSession = micRef.current;
      micRef.current = null;
      isRecordingRef.current = false;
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
        currentItem.syllables.length <= 2 ? WORD_FRIENDLY_MIC_CONFIG : SPELLING_FRIENDLY_MIC_CONFIG;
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
      isRecordingRef.current = true;
      setIsRecording(true);
    } catch {
      if (genRef.current !== myGen) return;
      trackEvent('voice_attempt', { result: 'fail', reason: 'mic_blocked' });
      setMicPermissionBlocked(true);
      setFeedback({
        kind: 'gentle',
        text: 'Mikrofonga ruxsat berilmadi — mos rasmni tanlash rejimiga o‘tamiz.',
        audioKey: 'fb_mic_blocked_pic',
      });
      void playFeedbackAudio('fb_mic_blocked_pic');
    }
  };

  const handleAudioAssist = () => {
    if (stationCleared || raceFinished || !currentItem) return;
    scaffoldingRef.current = markScaffoldingAudioHint(scaffoldingRef.current);
    setShowVisualSplit(true);
    setShowAudioHint(true);

    const syllableCount = currentItem.syllables.length || countUzbekSyllables(currentItem.text);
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

    celebrateAndAdvance({
      item: currentItem,
      evaluation,
      reactionMs,
      articulationMs: 0,
      latencyMs: null,
      usedVoiceAi: false,
      starsEarned: 1,
    });
  };

  const handleOfflinePicturePick = (chosenEmoji: string) => {
    if (stationCleared || raceFinished || !currentItem) return;
    if (chosenEmoji !== currentItem.emoji) {
      if (!offlineWrongEmojis.includes(chosenEmoji)) {
        setOfflineWrongEmojis((prev) => [...prev, chosenEmoji]);
      }
      handleMissWithFrustrationShield();
      playFeedbackChime('soft-bonk');
      void playFeedbackAudio('fb_offline_look_again');
      setFeedback({
        kind: 'gentle',
        text: 'Yana bir bor so‘zga qarab mos rasmni tanla!',
        audioKey: 'fb_offline_look_again',
      });
      return;
    }

    const reactionMs = Math.max(250, Math.round(performance.now() - examRenderStartRef.current));
    const syllableCount = currentItem.syllables.length || countUzbekSyllables(currentItem.text);
    const prevProg = wordProgressMapRef.current[currentItem.id];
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
      previousOfflineStreak: prevProg?.offlineCorrectStreak ?? 0,
    });

    celebrateAndAdvance({
      item: currentItem,
      evaluation,
      reactionMs,
      articulationMs: 0,
      latencyMs: null,
      usedVoiceAi: false,
      starsEarned: 1,
    });
  };

  const wordDisplay = currentItem ? buildRaceWordDisplay(currentItem, scriptMode) : null;
  const zukkoMood = raceFinished || stationCleared ? 'celebrate' : isRecording || isChecking ? 'listening' : 'conductor';

  const promptText = isFinishing
    ? 'Barakalla! Marraga yaqinlashyapmiz!'
    : stationCleared
    ? 'Barakalla! Keyingi bekatga kettik!'
    : isTouchFallbackActive
      ? INSTRUCTION_FALLBACK_TEXT.instr_stage3_exam_offline_word
      : isRecording
        ? 'Tinglayapman... bemalol o‘qi!'
        : feedback?.kind === 'gentle'
          ? 'Yana bir bor urinib ko‘r!'
          : 'So‘zni tez va aniq o‘qib marraga yuramiz!';

  return (
    <div className="lesson-immersive-shell train-race-page">
      <div
        className={`train-race-shell ${raceFinished ? 'is-race-finished' : ''}`}
        data-testid="train-race-game"
        data-race-finished={raceFinished ? 'true' : 'false'}
      >
        <GameShellHud
          ariaLabel={worldTitle}
          currentStepDisplay={Math.min(stationIdx + 1, totalStations)}
          totalSteps={totalStations}
          progressPct={progressPct}
          onExit={handleExit}
          onReplayAudio={replayRaceInstruction}
        />

        <div className="train-race-body">
          <div className="train-race-track-col">
            {/* Dual-Lane WebP Race Track (overflow: hidden, zero inline SVG) */}
            <div
              className="train-race-viewport"
              aria-label={`Poyezd poygasi: ${Math.min(childCompletedStations, totalStations)}/${totalStations}`}
            >
          <div
            className={`train-race-bg-strip ${parallaxPaused ? 'is-paused' : ''}`}
            aria-hidden="true"
          >
            <img
              src={withRaceAssetVersion(RACE_SCENE_ALIGNMENT.trackBg.src)}
              alt=""
              className="train-race-bg-tile"
              draggable={false}
            />
            <img
              src={withRaceAssetVersion(RACE_SCENE_ALIGNMENT.trackBg.src)}
              alt=""
              className="train-race-bg-tile"
              draggable={false}
            />
          </div>

          {/* Stationary sun tucked behind fluffy cloud (decoupled from parallax, zero inline SVG) */}
          <img
            src={withRaceAssetVersion(RACE_SCENE_ALIGNMENT.sunCloud.src)}
            alt=""
            aria-hidden="true"
            className="train-race-sun-cloud"
            style={{
              top: `${RACE_SCENE_ALIGNMENT.sunCloud.topPct}%`,
              right: `${RACE_SCENE_ALIGNMENT.sunCloud.rightPct}%`,
              height: `${RACE_SCENE_ALIGNMENT.sunCloud.heightPct}%`,
            }}
            draggable={false}
          />

          {/* 2-layer Finish Gate — BACK pillar & ground checkered strip BEHIND both locomotives */}
          {showFinishMarker && (
            <motion.img
              src={withRaceAssetVersion(RACE_SCENE_ALIGNMENT.finishArchBack.src)}
              alt=""
              aria-hidden="true"
              className="train-race-finish-back"
              style={{
                bottom: `${RACE_SCENE_ALIGNMENT.finishArchBack.bottomPct}%`,
                height: `${RACE_SCENE_ALIGNMENT.finishArchBack.heightPct}%`,
              }}
              initial={false}
              animate={{ right: `${finishGateRightPct}%` }}
              transition={
                prefersReducedMotion
                  ? { duration: 0 }
                  : isFinishing
                    ? { duration: RACE_FINISH_CATCHUP_DURATION_MS / 1000, ease: [0.22, 1, 0.36, 1] }
                    : { duration: 0.16, ease: 'linear' }
              }
              draggable={false}
            />
          )}

          {/* Upper Lane: Adaptive friendly Zukko Bot (natively faces RIGHT) */}
          <motion.div
            className="train-race-loco train-race-loco-zukko"
            style={{
              bottom: `${RACE_SCENE_ALIGNMENT.zukkoLoco.bottomPct}%`,
              height: `${RACE_SCENE_ALIGNMENT.zukkoLoco.heightPct}%`,
            }}
            animate={{
              left: `${zukkoLeftPct}%`,
              y: parallaxPaused ? 0 : [0, -1.5, 0],
            }}
            transition={{
              left: prefersReducedMotion
                ? { duration: 0 }
                : isFinishing
                  ? { duration: RACE_FINISH_CATCHUP_DURATION_MS / 1000, ease: [0.22, 1, 0.36, 1] }
                  : { duration: 0.35, ease: 'linear' },
              y: parallaxPaused
                ? { duration: 0 }
                : { duration: 1.7, repeat: Infinity, ease: 'easeInOut' },
            }}
          >
            <img
              src={withRaceAssetVersion(RACE_SCENE_ALIGNMENT.zukkoLoco.src)}
              alt="Zukko poyezdi"
              className="train-race-zukko-loco-img"
              draggable={false}
            />
          </motion.div>

          {/* Lower Lane: Child Locomotive (flipped horizontally to face RIGHT) */}
          <motion.div
            className={`train-race-loco train-race-loco-child ${
              isChildBoosting ? 'train-race-loco-boosting' : ''
            }`}
            style={{
              bottom: `${RACE_SCENE_ALIGNMENT.childLoco.bottomPct}%`,
              height: `${RACE_SCENE_ALIGNMENT.childLoco.heightPct}%`,
            }}
            animate={{
              left: `${childLeftPct}%`,
              y: parallaxPaused ? 0 : [0, -1.5, 0],
            }}
            transition={{
              left: prefersReducedMotion
                ? { duration: 0 }
                : { duration: isChildBoosting ? 1.0 : 0.45, ease: [0.22, 1, 0.36, 1] },
              y: parallaxPaused
                ? { duration: 0 }
                : { duration: 1.45, repeat: Infinity, ease: 'easeInOut' },
            }}
          >
            <img
              src={RACE_SCENE_ALIGNMENT.childLoco.src}
              alt="Sening poyezding"
              className="train-race-child-loco-img"
              draggable={false}
            />
          </motion.div>

          {/* 2-layer Finish Gate — FRONT pillar, high arch & crisp MARRA banner IN FRONT of locomotives */}
          {showFinishMarker && (
            <motion.div
              className="train-race-finish-front-wrap"
              style={{
                bottom: `${RACE_SCENE_ALIGNMENT.finishArchFront.bottomPct}%`,
                height: `${RACE_SCENE_ALIGNMENT.finishArchFront.heightPct}%`,
              }}
              initial={false}
              animate={{ right: `${finishGateRightPct}%` }}
              transition={
                prefersReducedMotion
                  ? { duration: 0 }
                  : isFinishing
                    ? { duration: RACE_FINISH_CATCHUP_DURATION_MS / 1000, ease: [0.22, 1, 0.36, 1] }
                    : { duration: 0.16, ease: 'linear' }
              }
            >
              <img
                src={withRaceAssetVersion(RACE_SCENE_ALIGNMENT.finishArchFront.src)}
                alt="Marra darvozasi"
                className="train-race-finish-front-img"
                draggable={false}
              />
              <span
                className="train-race-marra-label"
                style={{
                  top: `${RACE_SCENE_ALIGNMENT.finishArchFront.marraBannerPct.top}%`,
                  left: `${RACE_SCENE_ALIGNMENT.finishArchFront.marraBannerPct.left}%`,
                  width: `${RACE_SCENE_ALIGNMENT.finishArchFront.marraBannerPct.width}%`,
                  height: `${RACE_SCENE_ALIGNMENT.finishArchFront.marraBannerPct.height}%`,
                }}
              >
                MARRA
              </span>
            </motion.div>
          )}
          </div>

          {/* Station Marker Strip (1..5) */}
          <div className="train-race-stations-strip" aria-label="Poyga bekatlari">
            {raceQueue.map((word, idx) => {
              const isDone = idx < childCompletedStations || raceFinished;
              const isCurrent = idx === stationIdx && !raceFinished;
              return (
                <span
                  key={`race-dot-${word.id}-${idx}`}
                  className={`train-race-station-dot ${
                    isDone ? 'is-done' : isCurrent ? 'is-current' : ''
                  }`}
                >
                  {idx + 1}
                </span>
              );
            })}
          </div>
          </div>

          <div className="train-race-panel-col">

        {introActive ? (
          <motion.div
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.22 }}
            className="train-race-card train-race-intro-card"
          >
            <div className="train-race-intro-row">
              <img
                src={ZUKKO_TRAIN_ASSETS.conductor}
                alt="Mashinist Zukko"
                className="train-race-intro-zukko"
                draggable={false}
              />
              <div className="train-race-intro-copy">
                <span className="step-pill-tag letter-train-pill">Poyezd poygasi</span>
                <h2 className="train-race-intro-title">Tayyormisan?</h2>
                <p className="train-race-intro-desc">
                  Har bir so‘zni ovoz chiqarib o‘qi — shunda poyezding tezlab marraga uchadi!
                </p>
              </div>
            </div>
            <button
              type="button"
              className="btn-3d-emerald train-race-intro-btn btn-with-icon"
              onClick={() => {
                playFeedbackChime('pop');
                stopActiveAudio();
                introActiveRef.current = false;
                setIntroActive(false);
              }}
            >
              <span>Boshladik!</span>
              <ArrowRight size={20} />
            </button>
          </motion.div>
        ) : raceFinished ? (
          <motion.div
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.25 }}
            className="train-race-card train-race-finish-card"
          >
            <div className="train-race-finish-top">
              <img
                src={ZUKKO_TRAIN_ASSETS.celebrate}
                alt="Quvonayotgan Zukko"
                className="train-race-finish-zukko"
                draggable={false}
              />
              <div className="train-race-finish-copy">
                <span className="step-pill-tag">
                  <Sparkles size={13} />
                  <span>Poyga tugadi</span>
                </span>
                <h2 className="train-race-finish-title">Barakalla! Poyezding marraga birinchi yetdi!</h2>
                <span className="stars-pill-3d train-race-stars-pill">
                  <Star size={17} fill="#F59E0B" color="#B45309" />
                  <span>+{raceStars} Yulduz</span>
                </span>
              </div>
            </div>

            <div className="train-race-words-summary">
              {completedWords.map((word, idx) => (
                <span key={`race-done-${word.id}-${idx}`} className="train-race-word-badge">
                  {formatReadingText(word.text, scriptMode)}
                </span>
              ))}
            </div>

            <div className="train-race-finish-actions">
              <button
                type="button"
                className="btn-3d-emerald train-race-action-btn btn-with-icon"
                onClick={() => {
                  playFeedbackChime('pop');
                  stopActiveAudio();
                  onPlayAgain();
                }}
              >
                <span>Yana poyga!</span>
                <ArrowRight size={20} />
              </button>
              <button
                type="button"
                className="btn-3d-cream train-race-action-btn btn-with-icon"
                onClick={handleExit}
              >
                <Home size={18} />
                <span>Bosh sahifaga</span>
              </button>
            </div>
          </motion.div>
        ) : (
          currentItem &&
          wordDisplay && (
            <>
              <div className="train-race-card">
                <div className="train-race-zukko-row">
                  <motion.div
                    className="train-race-zukko-avatar"
                    animate={
                      ambientPaused
                        ? { y: 0, scale: 1 }
                        : stationCleared
                          ? { y: [0, -5, 0], scale: [1, 1.05, 1] }
                          : { y: [0, -2.5, 0] }
                    }
                    transition={
                      ambientPaused
                        ? { duration: 0 }
                        : { duration: stationCleared ? 0.85 : 2.5, repeat: Infinity, ease: 'easeInOut' }
                    }
                  >
                    <img
                      src={ZUKKO_TRAIN_ASSETS[zukkoMood]}
                      alt="Zukko"
                      className="train-race-zukko-img"
                      draggable={false}
                    />
                  </motion.div>

                  <div className="train-race-bubble">
                    <span className="step-pill-tag letter-train-pill">Poyezd poygasi</span>
                    <p className="train-race-prompt">{promptText}</p>
                  </div>
                </div>

                {/* Reading target: Baloo 2 (#134E4A), 1-syllable words stay intact even at 4.5s split */}
                <div className="exam-word-hero train-race-word-hero">
                  {showVisualSplit && !wordDisplay.isSingleSyllable ? (
                    <div className="exam-split-row" aria-label="Bo‘g‘in yordami">
                      {wordDisplay.rawSyllables.map((rawSyl, idx) => (
                        <span key={`race-split-${rawSyl}-${idx}`} className="exam-split-item">
                          {idx > 0 && (
                            <span className="exam-split-dash" aria-hidden="true">
                              -
                            </span>
                          )}
                          <LetterBlock
                            text={rawSyl}
                            size="xl"
                            variant="exam-clean"
                            highlighted={showAudioHint}
                            scriptMode={scriptMode}
                            onLetterTap={handleLetterRecall}
                          />
                        </span>
                      ))}
                    </div>
                  ) : (
                    <LetterBlock
                      text={currentItem.text}
                      size="xl"
                      variant="exam-clean"
                      highlighted={showVisualSplit || showAudioHint}
                      scriptMode={scriptMode}
                      onLetterTap={handleLetterRecall}
                    />
                  )}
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

              {isTouchFallbackActive ? (
                <div className="letter-train-fallback-panel" aria-label="Mos rasmni tanlash">
                  <div className="offline-2x2-grid letter-train-fallback-grid">
                    {offlineChoices.map((emoji) => {
                      const isWrong = offlineWrongEmojis.includes(emoji);
                      return (
                        <motion.button
                          key={`race-pic-${emoji}`}
                          type="button"
                          disabled={stationCleared}
                          whileTap={prefersReducedMotion ? undefined : { scale: 0.94 }}
                          animate={
                            isWrong && !prefersReducedMotion
                              ? { x: [0, -7, 7, -4, 4, 0] }
                              : { x: 0 }
                          }
                          className={`offline-picture-card letter-train-pic-btn ${
                            isWrong ? 'offline-card-wrong' : ''
                          }`}
                          onClick={() => handleOfflinePicturePick(emoji)}
                          aria-label={
                            emoji === currentItem.emoji
                              ? `${wordDisplay.displayText} rasmi`
                              : 'Rasm varianti'
                          }
                        >
                          <GameVisual
                            emoji={emoji}
                            image={emoji === currentItem.emoji ? currentItem.image : undefined}
                            wordId={emoji === currentItem.emoji ? currentItem.id : undefined}
                            alt={emoji === currentItem.emoji ? wordDisplay.displayText : undefined}
                            size={60}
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
            </>
          )
        )}
          </div>
        </div>
      </div>
    </div>
  );
}
