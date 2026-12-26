import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { ALIFBE_LETTERS_29, type AlifbeLetterInfo } from '../data/curriculum';
import {
  buildLetterQuizChoices,
  selectAlphabetReviewQueue,
  type LetterMasteryEntry,
} from '../logic/alphabetReview';
import { getAvatarOption } from '../logic/gamification';
import { WORD_FRIENDLY_MIC_CONFIG, type MicAutoStopAction } from '../logic/micAutoStop';
import { fisherYatesShuffle } from '../logic/optionShuffle';
import { LIVE_CHILD_STT_THRESHOLDS } from '../logic/pedagogy';
import { validateSttReading } from '../logic/sttValidator';
import {
  playFeedbackAudio,
  playFeedbackChime,
  playInstructionAudio,
  playInstructionThenLetter,
  playLetterRecallAudio,
  playPraiseAudio,
  playWrongFeedbackAudio,
  preloadAlphabetAudio,
  releaseWarmMicStream,
  startMicRecording,
  stopActiveAudio,
  verifyAudioWithStt,
  warmUpMicStreamIfPermitted,
  type FeedbackAudioKey,
  type MicRecordingResult,
  type MicSession,
} from '../utils/audioRecorder';
import { triggerCelebrationBurst } from '../utils/soundEffects';
import {
  DEFAULT_UZBEK_SCRIPT_MODE,
  formatReadingText,
  type UzbekScriptMode,
} from '../utils/uzbekScript';
import { AnimatedCharacter } from './AnimatedCharacter';
import { GameVisual } from './GameVisual';
import { ArrowLeft, ArrowRight, BookOpen, Check, Gamepad2, Mic, RotateCcw, Square, Star, Volume2 } from './Icons';
import { StorybookBackdrop } from './StorybookBackdrop';

interface AlphabetRecallDrawerProps {
  letterHintCounts: Record<string, number>;
  letterMastery: Record<string, LetterMasteryEntry>;
  avatarId: string;
  aiOnline: boolean;
  totalStars?: number;
  scriptMode?: UzbekScriptMode;
  onLetterHintTap: (letter: string) => void;
  onLetterReviewed: (payload: {
    letter: string;
    perfectRound: boolean;
    usedVoiceAi: boolean;
    starsEarned: number;
  }) => void;
  onClose: () => void;
}

type DrawerMode = 'chart' | 'game';
type MicroStep = 'listen_pick' | 'picture_match' | 'say_or_confirm';

interface RoundLetterOutcome {
  entry: AlifbeLetterInfo;
  perfect: boolean;
  usedVoiceAi: boolean;
}

const CHART_ORDER = [
  'A', 'B', 'D', 'E', 'F', 'G',
  'H', 'I', 'J', 'K', 'L', 'M',
  'N', 'O', 'P', 'Q', 'R', 'S',
  'T', 'U', 'V', 'X', 'Y', 'Z',
  "O'", "G'", 'SH', 'CH', 'NG', '’',
] as const;

/** Order all 29 Uzbek letters + tutuq belgisi (’) into a uniform 30-tile sequence. */
export function getOrderedAlphabetTiles(
  catalog: readonly AlifbeLetterInfo[] = ALIFBE_LETTERS_29,
): AlifbeLetterInfo[] {
  const byLetter = new Map(catalog.map((item) => [item.letter, item]));
  const ordered: AlifbeLetterInfo[] = [];
  for (const code of CHART_ORDER) {
    const found = byLetter.get(code);
    if (found) ordered.push(found);
  }
  for (const item of catalog) {
    if (!ordered.includes(item)) ordered.push(item);
  }
  return ordered;
}

const TILE_ACCENTS = [
  'tile-accent-coral',
  'tile-accent-gold',
  'tile-accent-teal',
  'tile-accent-orange',
  'tile-accent-purple',
  'tile-accent-blue',
] as const;

/**
 * Full-screen Uzbek Alphabet page (29 letters + tutuq belgisi = 30 tiles) matching Mockup 06
 * (`06_ozbek_alifbosi_29_harf.jpg`), paired with the 5-letter interactive review game.
 */
export function AlphabetRecallDrawer({
  letterHintCounts,
  letterMastery,
  avatarId,
  aiOnline,
  totalStars = 0,
  scriptMode = DEFAULT_UZBEK_SCRIPT_MODE,
  onLetterHintTap,
  onLetterReviewed,
  onClose,
}: AlphabetRecallDrawerProps) {
  const orderedAlphabet = useMemo(() => getOrderedAlphabetTiles(ALIFBE_LETTERS_29), []);

  const [mode, setMode] = useState<DrawerMode>('chart');
  const [selected, setSelected] = useState<AlifbeLetterInfo | null>(orderedAlphabet[0] ?? null);

  // Sequential 5-letter game state
  const [roundEpoch, setRoundEpoch] = useState(0);
  const [queue, setQueue] = useState<AlifbeLetterInfo[]>(() =>
    selectAlphabetReviewQueue({
      catalog: ALIFBE_LETTERS_29,
      letterHintCounts,
      letterMastery,
      shuffleQueue: true,
    }),
  );
  const [idx, setIdx] = useState(0);
  const [microStep, setMicroStep] = useState<MicroStep>('listen_pick');
  const [hadMistake, setHadMistake] = useState(false);
  const [pickedCorrectKey, setPickedCorrectKey] = useState<string | null>(null);
  const [wrongKey, setWrongKey] = useState<string | null>(null);
  const [roundStars, setRoundStars] = useState(0);
  const [roundResults, setRoundResults] = useState<RoundLetterOutcome[]>([]);
  const [roundDone, setRoundDone] = useState(false);
  const [stepChoices, setStepChoices] = useState<AlifbeLetterInfo[]>(() =>
    queue[0] ? buildLetterQuizChoices(queue[0], ALIFBE_LETTERS_29) : [],
  );
  const [stepTileAccents, setStepTileAccents] = useState<string[]>(() =>
    fisherYatesShuffle(TILE_ACCENTS),
  );

  const [isRecording, setIsRecording] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [sttFallbackActive, setSttFallbackActive] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [voiceMsg, setVoiceMsg] = useState<{
    text: string;
    audioKey: FeedbackAudioKey;
  } | null>(null);

  const micRef = useRef<MicSession | null>(null);
  const timerRef = useRef<number | null>(null);
  const wrongClearTimerRef = useRef<number | null>(null);
  const praiseTimerRef = useRef<number | null>(null);
  const wrongSeqRef = useRef<number>(0);
  const lastRoundLettersRef = useRef<string[]>([]);

  useEffect(() => {
    void preloadAlphabetAudio();
    if (aiOnline) {
      void warmUpMicStreamIfPermitted();
    }
  }, [aiOnline]);
  const slotHistoryRef = useRef<{
    lastOverallIdx: number | null;
    lastByStep: Record<'listen_pick' | 'picture_match', number | null>;
    sameStepStreak: Record<'listen_pick' | 'picture_match', number>;
    recentDistractors: string[];
  }>({
    lastOverallIdx: null,
    lastByStep: { listen_pick: null, picture_match: null },
    sameStepStreak: { listen_pick: 0, picture_match: 0 },
    recentDistractors: [],
  });

  const avatar = getAvatarOption(avatarId);
  const current = queue[idx] ?? null;

  const prepareStepChoices = (
    target: AlifbeLetterInfo,
    step: 'listen_pick' | 'picture_match',
  ) => {
    const history = slotHistoryRef.current;
    const nextChoices = buildLetterQuizChoices(
      target,
      ALIFBE_LETTERS_29,
      undefined,
      history.lastOverallIdx,
      Math.random,
      {
        previousSameStepCorrectIndex: history.lastByStep[step],
        sameStepRepeatStreak: history.sameStepStreak[step],
        recentDistractorLetters: history.recentDistractors,
      },
    );
    const correctIdx = nextChoices.findIndex((entry) => entry.letter === target.letter);
    if (correctIdx !== -1) {
      history.sameStepStreak[step] =
        history.lastByStep[step] === correctIdx ? history.sameStepStreak[step] + 1 : 0;
      history.lastByStep[step] = correctIdx;
      history.lastOverallIdx = correctIdx;
    }
    history.recentDistractors = nextChoices
      .filter((entry) => entry.letter !== target.letter)
      .map((entry) => entry.letter);
    setStepChoices(nextChoices);
    setStepTileAccents(fisherYatesShuffle(TILE_ACCENTS).slice(0, nextChoices.length));
  };

  const clearInteractionTimers = () => {
    wrongSeqRef.current += 1;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (wrongClearTimerRef.current !== null) {
      window.clearTimeout(wrongClearTimerRef.current);
      wrongClearTimerRef.current = null;
    }
  };

  const resetStepInteractionState = (opts?: { resetMistake?: boolean }) => {
    clearInteractionTimers();
    setPickedCorrectKey(null);
    setWrongKey(null);
    setVoiceMsg(null);
    if (opts?.resetMistake) {
      setHadMistake(false);
    }
    try {
      if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
    } catch {
      // Ignore focus blur errors
    }
  };

  const cancelOngoingMedia = () => {
    clearInteractionTimers();
    if (praiseTimerRef.current !== null) {
      window.clearTimeout(praiseTimerRef.current);
      praiseTimerRef.current = null;
    }
    if (micRef.current) {
      micRef.current.cancel();
      micRef.current = null;
    }
    setIsRecording(false);
    setIsChecking(false);
    setMicLevel(0);
    stopActiveAudio();
  };

  useEffect(() => {
    return () => {
      cancelOngoingMedia();
      releaseWarmMicStream();
    };
  }, []);

  useEffect(() => {
    if (mode === 'chart') {
      void playInstructionAudio('instr_alpha_chart');
      return;
    }
    if (mode !== 'game' || roundDone || !current) return;
    if (microStep === 'listen_pick') {
      if (idx === 0) {
        void playInstructionThenLetter('instr_alpha_listen', current.letter);
      } else {
        void playLetterRecallAudio(current.letter, { skipChime: true });
      }
      return;
    }
    if (microStep === 'picture_match') {
      void playInstructionAudio('instr_alpha_picture');
      return;
    }
    if (microStep === 'say_or_confirm') {
      void playInstructionAudio('instr_alpha_say');
    }
  }, [mode, roundDone, microStep, idx, roundEpoch, current]);

  const handleClose = () => {
    playFeedbackChime('pop');
    cancelOngoingMedia();
    onClose();
  };

  const startFreshGameRound = () => {
    cancelOngoingMedia();
    resetStepInteractionState({ resetMistake: true });
    setSttFallbackActive(false);

    const nextQueue = selectAlphabetReviewQueue({
      catalog: ALIFBE_LETTERS_29,
      letterHintCounts,
      letterMastery,
      previousRoundLetters: lastRoundLettersRef.current,
      shuffleQueue: true,
    });
    lastRoundLettersRef.current = nextQueue.map((entry) => entry.letter);
    setQueue(nextQueue);
    setRoundEpoch((prev) => prev + 1);
    setIdx(0);
    setMicroStep('listen_pick');
    setRoundStars(0);
    setRoundResults([]);
    setRoundDone(false);
    if (nextQueue[0]) {
      prepareStepChoices(nextQueue[0], 'listen_pick');
    } else {
      setStepChoices([]);
    }
  };

  const handleSwitchMode = (nextMode: DrawerMode) => {
    if (nextMode === mode) return;
    playFeedbackChime('pop');
    if (nextMode === 'game') {
      startFreshGameRound();
      setMode('game');
      return;
    }
    cancelOngoingMedia();
    resetStepInteractionState({ resetMistake: true });
    setMode(nextMode);
  };

  const handleStartNewRound = () => {
    playFeedbackChime('pop');
    startFreshGameRound();
  };

  const handleChartTap = (entry: AlifbeLetterInfo) => {
    playFeedbackChime('marimba');
    setSelected(entry);
    onLetterHintTap(entry.letter);
    void playLetterRecallAudio(entry.letter);
  };

  const stepSelectedLetter = (delta: -1 | 1) => {
    if (orderedAlphabet.length === 0) return;
    const currentIdx = selected
      ? orderedAlphabet.findIndex((item) => item.letter === selected.letter)
      : 0;
    const baseIdx = currentIdx >= 0 ? currentIdx : 0;
    const nextIdx = (baseIdx + delta + orderedAlphabet.length) % orderedAlphabet.length;
    const nextEntry = orderedAlphabet[nextIdx];
    if (nextEntry) {
      handleChartTap(nextEntry);
    }
  };

  const handlePickLetterChoice = (entry: AlifbeLetterInfo) => {
    if (!current || pickedCorrectKey !== null) return;
    if (entry.letter === current.letter) {
      clearInteractionTimers();
      setPickedCorrectKey(entry.letter);
      setWrongKey(null);
      playFeedbackChime('chime');
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        resetStepInteractionState();
        prepareStepChoices(current, 'picture_match');
        setMicroStep('picture_match');
      }, 420);
      return;
    }

    if (wrongClearTimerRef.current !== null) {
      window.clearTimeout(wrongClearTimerRef.current);
      wrongClearTimerRef.current = null;
    }
    setHadMistake(true);
    setWrongKey(entry.letter);
    playFeedbackChime('soft-bonk');
    wrongClearTimerRef.current = window.setTimeout(() => {
      wrongClearTimerRef.current = null;
      setWrongKey((prev) => (prev === entry.letter ? null : prev));
    }, 550);

    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    wrongSeqRef.current += 1;
    const seqId = wrongSeqRef.current;
    const targetLetter = current.letter;
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      void (async () => {
        await playWrongFeedbackAudio();
        if (wrongSeqRef.current !== seqId) return;
        await playLetterRecallAudio(targetLetter, { skipChime: true });
      })();
    }, 240);
  };

  const handlePickPictureChoice = (entry: AlifbeLetterInfo) => {
    if (!current || pickedCorrectKey !== null) return;
    if (entry.letter === current.letter) {
      clearInteractionTimers();
      setPickedCorrectKey(entry.letter);
      setWrongKey(null);
      playFeedbackChime('chime');
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        resetStepInteractionState();
        setMicroStep('say_or_confirm');
      }, 420);
      return;
    }

    if (wrongClearTimerRef.current !== null) {
      window.clearTimeout(wrongClearTimerRef.current);
      wrongClearTimerRef.current = null;
    }
    setHadMistake(true);
    setWrongKey(entry.letter);
    playFeedbackChime('soft-bonk');
    wrongClearTimerRef.current = window.setTimeout(() => {
      wrongClearTimerRef.current = null;
      setWrongKey((prev) => (prev === entry.letter ? null : prev));
    }, 550);
    void playWrongFeedbackAudio();
  };

  const finishCurrentLetter = (usedVoiceAi: boolean) => {
    if (!current) return;
    cancelOngoingMedia();
    resetStepInteractionState({ resetMistake: true });
    const perfectRound = !hadMistake;
    const starsEarned = perfectRound ? 2 : 1;

    onLetterReviewed({
      letter: current.letter,
      perfectRound,
      usedVoiceAi,
      starsEarned,
    });

    setRoundStars((prev) => prev + starsEarned);
    setRoundResults((prev) => [...prev, { entry: current, perfect: perfectRound, usedVoiceAi }]);

    if (idx + 1 < queue.length) {
      const nextLetter = queue[idx + 1]!;
      prepareStepChoices(nextLetter, 'listen_pick');
      setIdx((prev) => prev + 1);
      setMicroStep('listen_pick');
    } else {
      triggerCelebrationBurst('round');
      praiseTimerRef.current = window.setTimeout(() => {
        praiseTimerRef.current = null;
        void playPraiseAudio('alphabet_complete');
      }, 750);
      setRoundDone(true);
    }
  };

  const processVoiceSample = async (result: MicRecordingResult) => {
    if (!current) return;
    setIsChecking(true);
    setVoiceMsg(null);

    try {
      const acceptAliases = Array.from(
        new Set([current.exampleWord.toLowerCase(), current.letter.toLowerCase()]),
      );
      const sttRes = await verifyAudioWithStt(result.wavBlob, current.exampleWord, acceptAliases);
      const validation = validateSttReading({
        targetWord: current.exampleWord,
        parts: [current.exampleWord],
        syllableCount: 1,
        acceptAliases,
        transcript: sttRes.transcript,
        isSilence: sttRes.is_silence,
        confidence: sttRes.confidence,
        confidenceAvailable: sttRes.confidence_available,
        thresholds: LIVE_CHILD_STT_THRESHOLDS,
      });

      if (validation.decision === 'accepted' || (sttRes.accepted && !sttRes.is_silence)) {
        finishCurrentLetter(true);
        return;
      }

      playFeedbackChime('soft-bonk');
      if (sttRes.is_silence) {
        setVoiceMsg({
          text: 'Ovozing eshitilmadi — yana bir bor balandroq aytib ko‘r!',
          audioKey: 'fb_no_speech',
        });
        void playFeedbackAudio('fb_no_speech');
      } else {
        setVoiceMsg({
          text: `«${current.exampleWord}» so‘zini yana bir bor aniqroq aytib ko‘r!`,
          audioKey: 'fb_alpha_repeat',
        });
        void playFeedbackAudio('fb_alpha_repeat');
      }
    } catch {
      setSttFallbackActive(true);
      setVoiceMsg(null);
      void playLetterRecallAudio(current.letter, { skipChime: true });
    } finally {
      setIsChecking(false);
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
      playFeedbackChime('soft-bonk');
      setVoiceMsg({
        text: 'Ovozing eshitilmadi — yana bir bor balandroq aytib ko‘r!',
        audioKey: 'fb_no_speech',
      });
      void playFeedbackAudio('fb_no_speech');
      return;
    }
    void processVoiceSample(result);
  };

  const toggleMicCheck = async () => {
    if (isChecking || !current || microStep !== 'say_or_confirm') return;
    if (!isRecording) {
      setVoiceMsg(null);
      try {
        const session = await startMicRecording(
          (lvl) => setMicLevel(lvl),
          handleMicAutoStop,
          WORD_FRIENDLY_MIC_CONFIG,
          undefined,
          { keepWarm: true },
        );
        micRef.current = session;
        setIsRecording(true);
      } catch {
        setVoiceMsg({
          text: 'Mikrofonga ruxsat berilmadi — pastdagi tugma bilan davom eting.',
          audioKey: 'fb_alpha_mic_blocked',
        });
        void playFeedbackAudio('fb_alpha_mic_blocked');
      }
    } else if (micRef.current) {
      const active = micRef.current;
      micRef.current = null;
      setIsRecording(false);
      setMicLevel(0);
      const stopped = await active.stop();
      if (stopped) {
        await processVoiceSample(stopped);
      }
    }
  };

  const renderChartTile = (entry: AlifbeLetterInfo, idxInGrid: number) => {
    const tapCount = letterHintCounts[entry.letter] ?? 0;
    const isSelected = selected?.letter === entry.letter;
    const isMastered = letterMastery[entry.letter]?.status === 'mastered';
    const isMark = entry.category === 'mark';
    const accentClass = TILE_ACCENTS[idxInGrid % TILE_ACCENTS.length] ?? 'tile-accent-blue';
    const rawShortLabel = isMark ? entry.letter : (entry.display.split(' ')[0] ?? entry.letter);
    const shortLabel = isMark ? rawShortLabel : formatReadingText(rawShortLabel, scriptMode);
    const displayPair = isMark ? entry.display : formatReadingText(entry.display, scriptMode);
    const displayExample = formatReadingText(entry.exampleWord, scriptMode);

    return (
      <motion.button
        key={entry.letter}
        type="button"
        whileHover={{ y: -3, scale: 1.04 }}
        whileTap={{ y: 3, scale: 0.94 }}
        transition={{ type: 'spring', stiffness: 420, damping: 22 }}
        className={`alifbo-3d-tile ${accentClass} ${
          isMark ? 'alifbo-3d-tile-mark' : ''
        } ${isSelected ? 'alifbo-3d-tile-selected' : ''}`}
        onClick={() => handleChartTap(entry)}
        aria-label={`${displayPair} — ${displayExample}`}
      >
        {isMastered && (
          <span className="alphabet-mastery-check" aria-label="Mustahkamlangan">
            <Check size={11} strokeWidth={3} />
          </span>
        )}
        <strong className="alifbo-tile-glyph">{shortLabel}</strong>
        {isMark && <span className="alifbo-tile-mark-sub">tutuq</span>}
        {tapCount > 0 && (
          <span
            className="alphabet-mini-badge"
            title={`Eshitish/eslatma soni: ${tapCount} marta`}
            aria-label={`${tapCount} marta eshitilgan`}
          >
            {tapCount}
          </span>
        )}
      </motion.button>
    );
  };

  const gameProgressPct = queue.length
    ? Math.round(
        ((roundDone
          ? queue.length
          : idx +
            (microStep === 'say_or_confirm' ? 0.75 : microStep === 'picture_match' ? 0.45 : 0.15)) /
          queue.length) *
          100,
      )
    : 0;

  const selectedUpperRaw = selected ? selected.display.split(' ')[0] ?? selected.letter : '';
  const selectedLowerRaw = selected ? selected.display.split(' ')[1] ?? '' : '';
  const selectedUpper =
    selected && selected.category !== 'mark'
      ? formatReadingText(selectedUpperRaw, scriptMode)
      : selectedUpperRaw;
  const selectedLower =
    selected && selected.category !== 'mark'
      ? formatReadingText(selectedLowerRaw, scriptMode)
      : selectedLowerRaw;
  const selectedDisplay =
    selected && selected.category !== 'mark'
      ? formatReadingText(selected.display, scriptMode)
      : (selected?.display ?? '');
  const selectedExampleWord = selected ? formatReadingText(selected.exampleWord, scriptMode) : '';

  return (
    <div className="alphabet-screen-shell">
      <StorybookBackdrop />

      <header className="alphabet-screen-header">
        <div className="alphabet-header-left">
          <button
            type="button"
            className="brand"
            onClick={handleClose}
            aria-label="ZukkoKids — Bosh sahifaga"
          >
            <img src="/images/logo.webp" alt="ZukkoKids" className="brand-logo-img" draggable={false} />
          </button>

          <button
            type="button"
            className="btn-3d-cream btn-compact btn-with-icon nav-btn alphabet-back-btn"
            onClick={handleClose}
            aria-label="Bosh sahifaga qaytish"
          >
            <ArrowLeft size={16} strokeWidth={2.5} />
            <span className="alphabet-back-label">Bosh sahifa</span>
          </button>
        </div>

        <div className="alphabet-header-center">
          <h1 className="alphabet-page-title">O‘zbek Alifbosi</h1>
          <div className="alphabet-segmented-tabs" role="tablist" aria-label="Alifbo bo‘limlari">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'chart'}
              title="29 ta harf va 1 ta tutuq belgisi (jami 30 ta)"
              className={`alphabet-seg-tab ${mode === 'chart' ? 'alphabet-seg-tab-active' : ''}`}
              onClick={() => handleSwitchMode('chart')}
            >
              <BookOpen size={15} />
              <span>29 harf + ’</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'game'}
              className={`alphabet-seg-tab ${mode === 'game' ? 'alphabet-seg-tab-active' : ''}`}
              onClick={() => handleSwitchMode('game')}
            >
              <Gamepad2 size={15} />
              <span>Harf o‘yini</span>
            </button>
          </div>
        </div>

        <div className="alphabet-header-right">
          <span className="stars-pill-3d alphabet-stars-pill" aria-label="Jami yulduzlar">
            <Star size={17} fill="#F59E0B" color="#B45309" />
            <span>{totalStars}</span>
          </span>
        </div>
      </header>

      <main className="alphabet-main-content">
        {mode === 'chart' ? (
          <div className="alphabet-chart-layout">
            {/* Left 62%: Unified 30-tile grid (29 letters + tutuq belgisi) */}
            <section className="alphabet-tiles-panel" aria-label="O‘zbek alifbosi harflari">
              <div className="alphabet-grid-6col">
                {orderedAlphabet.map((entry, idxInGrid) => renderChartTile(entry, idxInGrid))}
              </div>
              <p className="alphabet-grid-legend">
                29 ta harf + tutuq belgisi (30) · Katakcha burchagidagi raqam — harf necha marta
                eshitilganini ko‘rsatadi.
              </p>
            </section>

            {/* Right 38% (Desktop) / Sticky Compact Horizontal Card (Mobile) */}
            {selected && (
              <aside className="alphabet-preview-panel">
                <motion.div
                  key={selected.letter}
                  initial={{ scale: 0.96, opacity: 0.7 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 320, damping: 24 }}
                  className="alphabet-showcase-card"
                >
                  <div className="alphabet-showcase-main">
                    <div className="alphabet-showcase-top">
                      <div className="alphabet-pair-display" aria-label={selectedDisplay}>
                        <span className="pair-upper">{selectedUpper}</span>
                        {selected.category === 'mark' ? (
                          <span className="pair-mark-label">Tutuq</span>
                        ) : (
                          selectedLower &&
                          !selectedLower.startsWith('(') && (
                            <span className="pair-lower">{selectedLower}</span>
                          )
                        )}
                      </div>

                      <div className="alphabet-showcase-visual">
                        <GameVisual
                          emoji={selected.exampleEmoji}
                          wordId={selected.letter === '’' ? 'alo' : undefined}
                          letter={selected.letter}
                          alt={selected.exampleWord}
                          size={124}
                        />
                      </div>

                      <div className="alphabet-showcase-meta">
                        <div className="alphabet-showcase-word">{selectedExampleWord}</div>
                        <div className="alphabet-showcase-sound">
                          Tovushi: «{selected.soundTextUz}»
                        </div>
                      </div>
                    </div>

                    <div className="alphabet-showcase-controls">
                      <button
                        type="button"
                        className="btn-3d-cream alphabet-step-btn"
                        onClick={() => stepSelectedLetter(-1)}
                        aria-label="Oldingi harf"
                      >
                        <ArrowLeft size={16} strokeWidth={2.6} />
                      </button>
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.97 }}
                        className="btn-3d-emerald alphabet-listen-btn btn-with-icon"
                        onClick={() => void playLetterRecallAudio(selected.letter)}
                      >
                        <Volume2 size={19} strokeWidth={2.6} />
                        <span>Eshitish</span>
                      </motion.button>
                      <button
                        type="button"
                        className="btn-3d-cream alphabet-step-btn"
                        onClick={() => stepSelectedLetter(1)}
                        aria-label="Keyingi harf"
                      >
                        <ArrowRight size={16} strokeWidth={2.6} />
                      </button>
                    </div>
                  </div>

                  <img
                    src="/images/zukko.webp"
                    alt="Zukko Tulki"
                    className="alphabet-peeking-zukko"
                    draggable={false}
                  />
                </motion.div>
              </aside>
            )}
          </div>
        ) : roundDone ? (
          <motion.section
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="alphabet-game-card"
          >
            <div className="step-body">
              <AnimatedCharacter
                mood="celebrating"
                size={128}
                avatarId={avatar.id}
                layout="stacked"
                bubblePosition="top"
                speechText={`Barakalla! ${queue.length} ta harfni takrorlab, ${roundStars} ta yulduzcha to‘plading!`}
                onReplaySpeech={() => void playPraiseAudio('alphabet_complete')}
              />

              <div className="round-summary-words">
                {roundResults.map(({ entry, perfect, usedVoiceAi }) => (
                  <span
                    key={entry.letter}
                    className={`round-word-pill ${
                      perfect ? 'status-badge-mastered' : 'status-badge-syllable'
                    }`}
                  >
                    <GameVisual
                      emoji={entry.exampleEmoji}
                      wordId={entry.letter === '’' ? 'alo' : undefined}
                      letter={entry.letter}
                      alt={entry.exampleWord}
                      size={22}
                    />
                    <span>
                      {entry.category === 'mark'
                        ? entry.display
                        : formatReadingText(entry.display, scriptMode)}
                    </span>
                    <span>{usedVoiceAi ? '🎤' : perfect ? '★' : '✓'}</span>
                  </span>
                ))}
              </div>

              <div className="step-actions">
                <button
                  type="button"
                  className="btn-3d-emerald btn-with-icon"
                  onClick={handleStartNewRound}
                >
                  <RotateCcw size={18} />
                  <span>Yana 5 ta harf o‘ynash</span>
                </button>
                <button
                  type="button"
                  className="btn-3d-cream"
                  onClick={() => handleSwitchMode('chart')}
                >
                  Barcha harflarni ko‘rish
                </button>
              </div>
            </div>
          </motion.section>
        ) : current ? (
          <motion.section
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="alphabet-game-card"
          >
            <div className="alphabet-progress-bar">
              <div
                className="duo-progress-track"
                role="progressbar"
                aria-label="Harf o‘yini jarayoni"
                aria-valuenow={idx + 1}
                aria-valuemin={1}
                aria-valuemax={queue.length}
              >
                <div className="duo-progress-fill" style={{ width: `${gameProgressPct}%` }} />
              </div>
              <span className="stars-pill-3d">
                {idx + 1} / {queue.length}
              </span>
            </div>

            {microStep === 'listen_pick' && (
              <div className="step-body">
                <AnimatedCharacter
                  mood={wrongKey ? 'encouraging' : 'speaking'}
                  size={104}
                  avatarId={avatar.id}
                  layout="stacked"
                  bubblePosition="top"
                  speechText="Quloq sol! Eshitilgan harfni top!"
                  onReplaySpeech={() => void playInstructionAudio('instr_alpha_listen')}
                />

                <button
                  type="button"
                  className="btn-3d-cream btn-compact btn-with-icon alphabet-replay-btn"
                  onClick={() => void playLetterRecallAudio(current.letter)}
                >
                  <Volume2 size={17} />
                  <span>Qayta eshitish</span>
                </button>

                <div className="alphabet-quiz-choices">
                  {stepChoices.map((entry, cIdx) => {
                    const isCorrect = pickedCorrectKey === entry.letter;
                    const isWrong = wrongKey === entry.letter;
                    const accentClass =
                      stepTileAccents[cIdx] ?? TILE_ACCENTS[cIdx % TILE_ACCENTS.length];
                    return (
                      <motion.button
                        key={`${roundEpoch}-${idx}-${microStep}-${entry.letter}`}
                        type="button"
                        whileHover={{ scale: 1.05 }}
                        whileTap={{ scale: 0.94 }}
                        animate={isWrong ? { x: [0, -8, 8, -5, 5, 0] } : { x: 0 }}
                        transition={{ duration: 0.35 }}
                        className={`alifbo-3d-tile alphabet-quiz-tile ${accentClass} ${
                          isCorrect ? 'choice-correct' : isWrong ? 'choice-wrong' : ''
                        }`}
                        onClick={() => handlePickLetterChoice(entry)}
                      >
                        <strong className="alifbo-tile-glyph">
                          {entry.category === 'mark'
                            ? entry.display
                            : formatReadingText(entry.display, scriptMode)}
                        </strong>
                      </motion.button>
                    );
                  })}
                </div>
              </div>
            )}

            {microStep === 'picture_match' && (
              <div className="step-body">
                <AnimatedCharacter
                  mood={wrongKey ? 'encouraging' : 'speaking'}
                  size={104}
                  avatarId={avatar.id}
                  layout="stacked"
                  bubblePosition="top"
                  speechText="Bu harfga mos rasmni top!"
                  onReplaySpeech={() => void playInstructionAudio('instr_alpha_picture')}
                />

                <div className="alphabet-target-badge">
                  <strong className="pair-upper alphabet-target-glyph">
                    {current.category === 'mark'
                      ? current.display
                      : formatReadingText(current.display, scriptMode)}
                  </strong>
                  <span className="muted-text alphabet-target-sound">
                    Tovushi: «{current.soundTextUz}»
                  </span>
                </div>

                <div className="emoji-choices-row">
                  {stepChoices.map((entry) => {
                    const isCorrect = pickedCorrectKey === entry.letter;
                    const isWrong = wrongKey === entry.letter;
                    return (
                      <motion.button
                        key={`${roundEpoch}-${idx}-${microStep}-${entry.letter}`}
                        type="button"
                        whileHover={{ scale: 1.06 }}
                        whileTap={{ scale: 0.93 }}
                        animate={isWrong ? { x: [0, -8, 8, -5, 5, 0] } : { x: 0 }}
                        className={`emoji-choice-btn ${
                          isCorrect ? 'choice-correct' : isWrong ? 'choice-wrong' : ''
                        }`}
                        onClick={() => handlePickPictureChoice(entry)}
                        aria-label={`${entry.exampleWord} rasmi`}
                      >
                        <GameVisual
                          emoji={entry.exampleEmoji}
                          wordId={entry.letter === '’' ? 'alo' : undefined}
                          letter={entry.letter}
                          alt={entry.exampleWord}
                          size={72}
                        />
                      </motion.button>
                    );
                  })}
                </div>
              </div>
            )}

            {microStep === 'say_or_confirm' && (
              <div className="step-body">
                <span className="step-badge">3-qadam · Ovoz chiqarib ayt!</span>

                <div className="alphabet-target-badge">
                  <GameVisual
                    emoji={current.exampleEmoji}
                    wordId={current.letter === '’' ? 'alo' : undefined}
                    letter={current.letter}
                    alt={current.exampleWord}
                    size={76}
                  />
                  <strong className="pair-upper alphabet-target-glyph">
                    {current.category === 'mark'
                      ? current.display
                      : formatReadingText(current.display, scriptMode)}
                  </strong>
                  <span className="alphabet-showcase-word alphabet-target-word">
                    {formatReadingText(current.exampleWord, scriptMode)}
                  </span>
                </div>

                <button
                  type="button"
                  className="btn-3d-cream btn-compact btn-with-icon alphabet-replay-btn"
                  onClick={() => void playLetterRecallAudio(current.letter)}
                >
                  <Volume2 size={17} />
                  <span>Eshitish</span>
                </button>

                {voiceMsg && (
                  <button
                    type="button"
                    className="feedback-banner feedback-gentle feedback-banner-clickable"
                    onClick={() => void playFeedbackAudio(voiceMsg.audioKey)}
                  >
                    <Volume2 size={16} />
                    <span>{voiceMsg.text}</span>
                  </button>
                )}

                {aiOnline && !sttFallbackActive && current.category !== 'mark' ? (
                  <div className="voice-controls">
                    <button
                      type="button"
                      disabled={isChecking}
                      className={`btn-mic-circle ${isRecording ? 'btn-mic-circle-active' : ''}`}
                      onClick={() => void toggleMicCheck()}
                      aria-label={
                        isChecking
                          ? 'Tekshirilmoqda'
                          : isRecording
                            ? 'Gapirib bo‘ldim'
                            : `Mikrofonga ${current.exampleWord} deb ayt`
                      }
                    >
                      {isRecording ? <Square size={30} fill="currentColor" /> : <Mic size={34} />}
                    </button>
                    <span className="mic-caption">
                      {isChecking
                        ? 'Tekshirilmoqda...'
                        : isRecording
                          ? 'Tinglayapman — gapirib bo‘lgach bosing'
                          : `«${formatReadingText(current.exampleWord, scriptMode)}» deb ayt`}
                    </span>

                    {isRecording && (
                      <div className="mic-meter" aria-label="Mikrofon ovoz darajasi">
                        <div
                          className="mic-meter-fill"
                          style={{ width: `${Math.round(micLevel * 100)}%` }}
                        />
                      </div>
                    )}

                    <button
                      type="button"
                      className="btn-3d-cream"
                      onClick={() => {
                        playFeedbackChime('pop');
                        finishCurrentLetter(false);
                      }}
                    >
                      Eshitdim, keyingi harf →
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="btn-3d-emerald"
                    onClick={() => {
                      playFeedbackChime('pop');
                      finishCurrentLetter(false);
                    }}
                  >
                    Aytdim, davom etamiz! →
                  </button>
                )}
              </div>
            )}
          </motion.section>
        ) : null}
      </main>
    </div>
  );
}
