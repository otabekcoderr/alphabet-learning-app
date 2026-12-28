import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import type { WordPoolItem } from '../../data/curriculum';
import {
  ZUKKO_MISTAKE_ASSETS,
  applyMistakeTap,
  buildZukkoMistakeRound,
  canRenderInZukkoMistake,
  createInitialMistakeTapState,
  type MistakeOption,
  type ZukkoMistakeRound,
  type ZukkoMistakeTapState,
} from '../../logic/zukkoMistakeEngine';
import {
  playFeedbackChime,
  playGameShellVoiceSlot,
  playStaticAudioChain,
  preloadAudioUrls,
  stopActiveAudio,
} from '../../utils/audioRecorder';
import { triggerCelebrationBurst } from '../../utils/soundEffects';
import { formatReadingText, type UzbekScriptMode } from '../../utils/uzbekScript';
import { GameVisual } from '../GameVisual';
import { Home, RotateCcw, Sparkles, Star, Volume2 } from '../Icons';
import { GameShellHud } from './GameShellHud';

export interface ZukkoMistakeGameProps {
  /** 'sprint' = standalone 5-round resting game; 'lesson' = single Stage 1 round inside LessonPlayer. */
  variant: 'sprint' | 'lesson';
  /** Words to play (1 item for 'lesson', up to 5 items for 'sprint'). */
  words: readonly WordPoolItem[];
  /** Starting round index offset (used in 'lesson' for mode rotation). */
  roundIndexOffset?: number;
  /** Deterministic seed for round generation. */
  seed: string;
  scriptMode: UzbekScriptMode;
  worldTitle: string;
  /** Render unified GameShellHud (false inside LessonPlayer which renders its own GameShellHud). */
  showHud?: boolean;
  /** Called after the child solves a round and full-word audio finishes (used by LessonPlayer). */
  onRoundSolved?: (item: WordPoolItem) => void;
  /** Called when all sprint rounds finish (never mutates pedagogy/spaced repetition). */
  onSprintFinished?: () => void;
  onPlayAgain?: () => void;
  onExit: () => void;
}

const SOLVED_ADVANCE_PAUSE_MS = 320;
const HINT_AUDIO_PAUSE_MS = 220;

export function ZukkoMistakeGame({
  variant,
  words,
  roundIndexOffset = 0,
  seed,
  scriptMode,
  worldTitle,
  showHud = variant === 'sprint',
  onRoundSolved,
  onSprintFinished,
  onPlayAgain,
  onExit,
}: ZukkoMistakeGameProps) {
  const prefersReducedMotion = useReducedMotion() ?? false;

  // Defensive filter: World 5 sentences never enter ZukkoMistakeGame
  const safeWords = useMemo(
    () => words.filter((item) => canRenderInZukkoMistake(item)),
    [words],
  );

  // Pre-build the entire deterministic round sequence with anti-streak across consecutive rounds
  const rounds = useMemo<ZukkoMistakeRound[]>(() => {
    const built: ZukkoMistakeRound[] = [];
    let prevCorrectIdx: number | null = null;
    for (let i = 0; i < safeWords.length; i++) {
      const round = buildZukkoMistakeRound(safeWords[i]!, {
        roundIndex: roundIndexOffset + i,
        seed,
        prevCorrectIndex: prevCorrectIdx,
      });
      built.push(round);
      prevCorrectIdx = round.correctIndex;
    }
    return built;
  }, [safeWords, roundIndexOffset, seed]);

  const [roundIdx, setRoundIdx] = useState(0);
  const [tapState, setTapState] = useState<ZukkoMistakeTapState>(() =>
    createInitialMistakeTapState(),
  );
  const [wobbleOptionId, setWobbleOptionId] = useState<string | null>(null);
  const [wobbleTick, setWobbleTick] = useState(0);
  const [isAudioPlaying, setIsAudioPlaying] = useState(false);
  const [sprintDone, setSprintDone] = useState(false);
  const [starsEarned, setStarsEarned] = useState(0);

  const mountedRef = useRef(true);
  const audioOpIdRef = useRef(0);
  const advancingRef = useRef(false);
  const advanceTimerRef = useRef<number | null>(null);
  const introPlayedRef = useRef(false);
  const onRoundSolvedRef = useRef(onRoundSolved);
  onRoundSolvedRef.current = onRoundSolved;
  const onSprintFinishedRef = useRef(onSprintFinished);
  onSprintFinishedRef.current = onSprintFinished;

  const activeRound = rounds[roundIdx] ?? null;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      audioOpIdRef.current += 1;
      if (advanceTimerRef.current !== null) {
        window.clearTimeout(advanceTimerRef.current);
        advanceTimerRef.current = null;
      }
      stopActiveAudio();
    };
  }, []);

  // Reset local state when words/seed change
  useEffect(() => {
    audioOpIdRef.current += 1;
    advancingRef.current = false;
    introPlayedRef.current = false;
    if (advanceTimerRef.current !== null) {
      window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
    setRoundIdx(0);
    setTapState(createInitialMistakeTapState());
    setWobbleOptionId(null);
    setSprintDone(false);
    setStarsEarned(0);
  }, [rounds]);

  // Preload static audio for the current round
  useEffect(() => {
    if (!activeRound || sprintDone) return;
    const urls: string[] = [];
    if (activeRound.item.audioSound) urls.push(activeRound.item.audioSound);
    for (const u of activeRound.zukkoWrongAudioCandidates) urls.push(u);
    for (const u of activeRound.correctAudioCandidates) urls.push(u);
    for (const opt of activeRound.options) {
      for (const u of opt.audioCandidates) urls.push(u);
    }
    void preloadAudioUrls(urls);
  }, [activeRound, sprintDone]);

  // Play gentle intro once at the start of the game (if intro slot is unrecorded/silent, play target word audio)
  useEffect(() => {
    if (!activeRound || sprintDone || introPlayedRef.current) return;
    introPlayedRef.current = true;
    const opId = ++audioOpIdRef.current;
    setIsAudioPlaying(true);
    void (async () => {
      try {
        const played = await playGameShellVoiceSlot('mistake_intro');
        if (
          !played &&
          mountedRef.current &&
          audioOpIdRef.current === opId &&
          activeRound.item.audioSound
        ) {
          await playStaticAudioChain([activeRound.item.audioSound]);
        }
      } finally {
        if (mountedRef.current && audioOpIdRef.current === opId) {
          setIsAudioPlaying(false);
        }
      }
    })();
  }, [activeRound, sprintDone]);

  const runStaticAudio = useCallback(async (urls: readonly string[]) => {
    const opId = ++audioOpIdRef.current;
    setIsAudioPlaying(true);
    try {
      await playStaticAudioChain(urls);
    } finally {
      if (mountedRef.current && audioOpIdRef.current === opId) {
        setIsAudioPlaying(false);
      }
    }
  }, []);

  const handleReplayAudio = useCallback(() => {
    if (!activeRound) return;
    playFeedbackChime('pop');
    if (sprintDone) {
      const opId = ++audioOpIdRef.current;
      setIsAudioPlaying(true);
      void playGameShellVoiceSlot('mistake_victory').finally(() => {
        if (mountedRef.current && audioOpIdRef.current === opId) {
          setIsAudioPlaying(false);
        }
      });
      return;
    }
    if (activeRound.item.audioSound) {
      void runStaticAudio([activeRound.item.audioSound]);
    }
  }, [activeRound, sprintDone, runStaticAudio]);

  const handleTapPicture = useCallback(() => {
    if (!activeRound || !activeRound.item.audioSound) return;
    playFeedbackChime('pop');
    void runStaticAudio([activeRound.item.audioSound]);
  }, [activeRound, runStaticAudio]);

  const handleTapMistakeSlot = useCallback(() => {
    if (!activeRound) return;
    playFeedbackChime('pop');
    if (tapState.solved) {
      if (activeRound.item.audioSound) {
        void runStaticAudio([activeRound.item.audioSound]);
      }
      return;
    }
    void runStaticAudio(activeRound.zukkoWrongAudioCandidates);
  }, [activeRound, tapState.solved, runStaticAudio]);

  const handleOptionTap = useCallback(
    (option: MistakeOption) => {
      if (!activeRound || tapState.solved || advancingRef.current) return;

      const nextState = applyMistakeTap(tapState, activeRound, option.id);
      setTapState(nextState);

      if (!nextState.solved) {
        // Gentle elaborative feedback: soft wobble + play the tapped wrong syllable/sound
        setWobbleOptionId(option.id);
        setWobbleTick((t) => t + 1);
        playFeedbackChime('tap');

        const opId = ++audioOpIdRef.current;
        setIsAudioPlaying(true);
        void (async () => {
          await playStaticAudioChain(option.audioCandidates);
          if (!mountedRef.current || audioOpIdRef.current !== opId) return;
          // At hintLevel >= 2, gently play the correct syllable/sound so the child hears the contrast
          if (nextState.hintLevel >= 2) {
            await new Promise<void>((resolve) => {
              window.setTimeout(resolve, HINT_AUDIO_PAUSE_MS);
            });
            if (!mountedRef.current || audioOpIdRef.current !== opId) return;
            await playStaticAudioChain(activeRound.correctAudioCandidates);
          }
          if (mountedRef.current && audioOpIdRef.current === opId) {
            setIsAudioPlaying(false);
          }
        })();
        return;
      }

      // Correct tap! Celebrate + play full word audio to completion, then advance
      advancingRef.current = true;
      setWobbleOptionId(null);
      setStarsEarned((prev) => prev + 1);
      playFeedbackChime('success');
      if (!prefersReducedMotion) {
        triggerCelebrationBurst('word');
      }

      const opId = ++audioOpIdRef.current;
      setIsAudioPlaying(true);
      void (async () => {
        if (activeRound.item.audioSound) {
          await playStaticAudioChain([activeRound.item.audioSound]);
        }
        if (!mountedRef.current || audioOpIdRef.current !== opId) return;

        if (variant === 'sprint' && roundIdx + 1 < rounds.length) {
          await playGameShellVoiceSlot('mistake_fixed');
          if (!mountedRef.current || audioOpIdRef.current !== opId) return;
        }

        setIsAudioPlaying(false);

        advanceTimerRef.current = window.setTimeout(() => {
          advanceTimerRef.current = null;
          if (!mountedRef.current) return;

          if (variant === 'lesson') {
            advancingRef.current = false;
            onRoundSolvedRef.current?.(activeRound.item);
            return;
          }

          if (roundIdx + 1 < rounds.length) {
            setRoundIdx((prev) => prev + 1);
            setTapState(createInitialMistakeTapState());
            setWobbleOptionId(null);
            advancingRef.current = false;
          } else {
            setSprintDone(true);
            advancingRef.current = false;
            if (!prefersReducedMotion) {
              triggerCelebrationBurst('round');
            }
            onSprintFinishedRef.current?.();
            const victoryOpId = ++audioOpIdRef.current;
            setIsAudioPlaying(true);
            void playGameShellVoiceSlot('mistake_victory').finally(() => {
              if (mountedRef.current && audioOpIdRef.current === victoryOpId) {
                setIsAudioPlaying(false);
              }
            });
          }
        }, SOLVED_ADVANCE_PAUSE_MS);
      })();
    },
    [activeRound, tapState, prefersReducedMotion, variant, roundIdx, rounds.length],
  );

  if (!activeRound) {
    return null;
  }

  const totalRounds = Math.max(1, rounds.length);
  const currentStepDisplay = Math.min(totalRounds, roundIdx + 1);
  const progressPct = sprintDone
    ? 100
    : Math.round(((roundIdx + (tapState.solved ? 1 : 0.2)) / totalRounds) * 100);

  const modeBadgeUz =
    activeRound.mode === 'sound_swap' ? 'Tovush sehrgari' : 'Xatoni top!';

  const promptTextUz = tapState.solved
    ? `Barakalla! «${formatReadingText(activeRound.item.text, scriptMode)}» to‘g‘ri yozildi!`
    : tapState.hintLevel >= 2
      ? 'Yana bir quloq sol — to‘g‘ri kartani tanla!'
      : activeRound.mode === 'sound_swap'
        ? 'Zukko bitta tovushda adashdi! To‘g‘ri harfni tanla:'
        : 'Zukko bitta bo‘g‘inda adashdi! To‘g‘risini tanla:';

  const isLongWord = activeRound.slots.length >= 6 || activeRound.item.syllables.length >= 4;
  const zukkoImgSrc =
    tapState.solved || sprintDone
      ? ZUKKO_MISTAKE_ASSETS.celebrate
      : ZUKKO_MISTAKE_ASSETS.confused;

  const freezeAmbient = prefersReducedMotion || isAudioPlaying;

  return (
    <div
      className={`zukko-mistake-page ${variant === 'lesson' ? 'zukko-mistake-page-lesson' : ''}`}
      data-testid="zukko-mistake-game"
      data-mode={activeRound.mode}
    >
      {showHud && (
        <GameShellHud
          ariaLabel={`${worldTitle} — Zukko adashdi`}
          currentStepDisplay={currentStepDisplay}
          totalSteps={totalRounds}
          progressPct={progressPct}
          stars={variant === 'sprint' ? starsEarned : undefined}
          onExit={() => {
            stopActiveAudio();
            playFeedbackChime('pop');
            onExit();
          }}
          onReplayAudio={handleReplayAudio}
          replayAudioLabel="So‘zni qayta eshitish"
        />
      )}

      {sprintDone ? (
        <main className="zukko-mistake-victory-wrap" aria-live="polite">
          <div className="zukko-mistake-victory-card">
            <img
              src={ZUKKO_MISTAKE_ASSETS.celebrate}
              alt="Quvonayotgan Zukko"
              className="zukko-mistake-victory-img"
              width={160}
              height={160}
            />
            <span className="step-pill-tag zukko-mistake-mode-pill">
              <Sparkles size={14} aria-hidden="true" />
              <span>Zukko xursand!</span>
            </span>
            <h2 className="zukko-mistake-victory-title">Barakalla!</h2>
            <p className="zukko-mistake-victory-copy">
              Zukkoga barcha {totalRounds} ta so‘zni to‘g‘ri tuzatishga yordam berding!
            </p>
            <div className="zukko-mistake-victory-stars" aria-label={`${starsEarned} yulduz`}>
              <Star size={22} fill="#F59E0B" color="#B45309" />
              <span>+{starsEarned} yulduz</span>
            </div>
            <div className="zukko-mistake-victory-actions">
              {onPlayAgain && (
                <button
                  type="button"
                  className="btn-3d-emerald zukko-mistake-action-btn"
                  onClick={() => {
                    stopActiveAudio();
                    playFeedbackChime('pop');
                    onPlayAgain();
                  }}
                >
                  <RotateCcw size={20} aria-hidden="true" />
                  <span>Yana o‘ynash!</span>
                </button>
              )}
              <button
                type="button"
                className="btn-3d-cream zukko-mistake-action-btn"
                onClick={() => {
                  stopActiveAudio();
                  playFeedbackChime('pop');
                  onExit();
                }}
              >
                <Home size={20} aria-hidden="true" />
                <span>Bosh sahifaga</span>
              </button>
            </div>
          </div>
        </main>
      ) : (
        <main className="zukko-mistake-stage">
          {/* Top badge + visual hero row */}
          <div className="zukko-mistake-hero-col">
            <div className="zukko-mistake-badge-row">
              <span className="step-pill-tag zukko-mistake-mode-pill">
                <Sparkles size={14} aria-hidden="true" />
                <span>{modeBadgeUz}</span>
              </span>
            </div>

            <div className="zukko-mistake-scene-card">
              <motion.button
                type="button"
                className="zukko-mistake-pic-btn"
                onClick={handleTapPicture}
                whileTap={prefersReducedMotion ? undefined : { scale: 0.96 }}
                aria-label="So‘z rasmini bosib eshitish"
              >
                <GameVisual
                  emoji={activeRound.item.emoji}
                  image={activeRound.item.image}
                  wordId={activeRound.item.id}
                  alt={formatReadingText(activeRound.item.text, scriptMode)}
                  size={84}
                />
                <span className="zukko-mistake-pic-sound" aria-hidden="true">
                  <Volume2 size={16} />
                </span>
              </motion.button>

              <motion.img
                src={zukkoImgSrc}
                alt={tapState.solved ? 'Quvonayotgan Zukko' : 'Adashgan Zukko'}
                className="zukko-mistake-fox-img"
                width={108}
                height={108}
                animate={
                  freezeAmbient
                    ? { y: 0, rotate: 0 }
                    : tapState.solved
                      ? { y: [0, -8, 0], rotate: [0, -3, 3, 0] }
                      : { y: [0, -3, 0] }
                }
                transition={
                  freezeAmbient
                    ? { duration: 0 }
                    : tapState.solved
                      ? { duration: 0.55 }
                      : { duration: 2.6, repeat: Infinity, ease: 'easeInOut' }
                }
              />
            </div>

            <p className="zukko-mistake-prompt" aria-live="polite">
              {promptTextUz}
            </p>
          </div>

          {/* Interactive word slots + 3-4 answer option cards */}
          <div className="zukko-mistake-play-col">
            <div
              className={`zukko-mistake-word-row ${
                activeRound.mode === 'sound_swap' ? 'is-sound-mode' : 'is-syllable-mode'
              } ${isLongWord ? 'is-compact' : ''}`}
              role="group"
              aria-label="Zukko yozgan so‘z"
            >
              {activeRound.slots.map((slot, idx) => {
                const isMistakeSlot = slot.isMistake;
                const displayLegacy =
                  isMistakeSlot && tapState.solved
                    ? activeRound.correctLegacy
                    : slot.legacyText;
                const displayText = formatReadingText(displayLegacy, scriptMode);

                if (isMistakeSlot) {
                  return (
                    <motion.button
                      key={`slot-${idx}`}
                      type="button"
                      className={`zukko-mistake-slot is-target ${
                        tapState.solved ? 'is-fixed' : 'is-wrong-mark'
                      }`}
                      onClick={handleTapMistakeSlot}
                      aria-label={
                        tapState.solved
                          ? `Tuzatilgan qism: ${displayText}`
                          : `Zukko adashgan qism: ${displayText}. Bosib eshiting`
                      }
                      animate={
                        tapState.solved && !prefersReducedMotion
                          ? { scale: [1, 1.12, 1] }
                          : !freezeAmbient
                            ? { y: [0, -2, 0] }
                            : { y: 0 }
                      }
                      transition={
                        freezeAmbient
                          ? { duration: 0 }
                          : tapState.solved
                            ? { duration: 0.35 }
                            : { duration: 1.8, repeat: Infinity, ease: 'easeInOut' }
                      }
                    >
                      <span>{displayText}</span>
                    </motion.button>
                  );
                }

                return (
                  <span key={`slot-${idx}`} className="zukko-mistake-slot is-static">
                    {displayText}
                  </span>
                );
              })}
            </div>

            <div
              className={`zukko-mistake-options-grid ${
                activeRound.options.length === 3 ? 'is-three' : 'is-four'
              }`}
              role="group"
              aria-label="To‘g‘ri variantni tanlang"
            >
              {activeRound.options.map((opt) => {
                const displayText = formatReadingText(opt.legacyText, scriptMode);
                const wasTriedWrong = tapState.wrongOptionIds.includes(opt.id);
                const isWobbling = wobbleOptionId === opt.id;
                const isGlowingHint =
                  !tapState.solved && tapState.hintLevel >= 3 && opt.isCorrect;
                const isSolvedCorrect = tapState.solved && opt.isCorrect;

                return (
                  <motion.button
                    key={`${opt.id}-${isWobbling ? wobbleTick : 0}`}
                    type="button"
                    className={`zukko-mistake-option-btn ${
                      isSolvedCorrect
                        ? 'is-correct'
                        : isGlowingHint
                          ? 'is-hint-glow'
                          : wasTriedWrong
                            ? 'is-tried'
                            : ''
                    }`}
                    disabled={tapState.solved}
                    onClick={() => handleOptionTap(opt)}
                    aria-label={`Variant: ${displayText}`}
                    animate={
                      isWobbling
                        ? prefersReducedMotion
                          ? { opacity: [1, 0.55, 1] }
                          : { x: [0, -6, 6, -4, 4, 0] }
                        : isSolvedCorrect && !prefersReducedMotion
                          ? { scale: [1, 1.07, 1] }
                          : { x: 0, opacity: 1 }
                    }
                    transition={{ duration: 0.34 }}
                  >
                    <span className="zukko-mistake-option-text">{displayText}</span>
                  </motion.button>
                );
              })}
            </div>
          </div>
        </main>
      )}
    </div>
  );
}
