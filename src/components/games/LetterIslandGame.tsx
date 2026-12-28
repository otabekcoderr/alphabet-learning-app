import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import {
  LETTER_ISLAND_ASSETS,
  buildBridgePairTasks,
  buildTraceRoundLetters,
  buildTwinSoundRounds,
  createInitialTwinGameState,
  evaluateTwinAnswerTap,
  type LetterIslandMode,
  type TwinGameState,
  type TwinSoundChoice,
} from '../../logic/letterIslandEngine';
import {
  playFeedbackChime,
  playGameShellVoiceSlot,
  playStaticAudioChain,
  preloadAudioUrls,
  stopActiveAudio,
} from '../../utils/audioRecorder';
import { triggerCelebrationBurst } from '../../utils/soundEffects';
import type { UzbekScriptMode } from '../../utils/uzbekScript';
import { ArrowRight, Check, Home, RotateCcw, Sparkles, Star, Volume2 } from '../Icons';
import { GameShellHud } from './GameShellHud';
import { TraceCanvas } from './TraceCanvas';

export interface LetterIslandGameProps {
  initialMode?: LetterIslandMode;
  seed: string;
  scriptMode: UzbekScriptMode;
  onPlayAgain: (mode?: LetterIslandMode) => void;
  onExit: () => void;
}

const TWIN_ADVANCE_DELAY_MS = 650;
const WOBBLE_CLEAR_DELAY_MS = 520;

const MODE_LABELS: Record<LetterIslandMode, string> = {
  trace: 'Chizish',
  twins: 'Tovushlar',
  bridge: 'Ö Ğ Ş Ç',
};

const NEXT_MODE_MAP: Record<LetterIslandMode, LetterIslandMode> = {
  trace: 'twins',
  twins: 'bridge',
  bridge: 'trace',
};

export function LetterIslandGame({
  initialMode = 'trace',
  seed,
  scriptMode,
  onPlayAgain,
  onExit,
}: LetterIslandGameProps) {
  const prefersReducedMotion = useReducedMotion() ?? false;

  const [mode, setMode] = useState<LetterIslandMode>(initialMode);
  const [roundNonce, setRoundNonce] = useState(0);
  const [showVictory, setShowVictory] = useState(false);

  // Mode 1 («Harfni chiz») state
  const traceTasks = useMemo(
    () => buildTraceRoundLetters(`${seed}-r${roundNonce}`, scriptMode, 5),
    [seed, roundNonce, scriptMode],
  );
  const [traceIndex, setTraceIndex] = useState(0);
  const [traceCompleted, setTraceCompleted] = useState(false);
  const [traceStars, setTraceStars] = useState(0);
  const [traceResetEpoch, setTraceResetEpoch] = useState(0);
  const [traceHintEpoch, setTraceHintEpoch] = useState(0);

  // Mode 2 («Egizak tovushlar») state
  const twinQuestions = useMemo(
    () => buildTwinSoundRounds(`${seed}-t${roundNonce}`, scriptMode),
    [seed, roundNonce, scriptMode],
  );
  const [twinState, setTwinState] = useState<TwinGameState>(() =>
    createInitialTwinGameState(),
  );
  const [wobbleLetterKey, setWobbleLetterKey] = useState<string | null>(null);
  const [correctLetterKey, setCorrectLetterKey] = useState<string | null>(null);
  const [twinLocked, setTwinLocked] = useState(false);

  // Mode 3 («Yangi harf ko‘prigi»: Oʻ↔Ö, Gʻ↔Ğ, Sh↔Ş, Ch↔Ç) state
  const bridgeTasks = useMemo(() => buildBridgePairTasks(), []);
  const [bridgeIndex, setBridgeIndex] = useState(0);
  const [bridgeCompletedIds, setBridgeCompletedIds] = useState<readonly string[]>([]);
  const [bridgeResetEpoch, setBridgeResetEpoch] = useState(0);
  const [bridgeHintEpoch, setBridgeHintEpoch] = useState(0);

  const mountedRef = useRef(true);
  const audioOpIdRef = useRef(0);
  const advanceTimerRef = useRef<number | null>(null);
  const wobbleTimerRef = useRef<number | null>(null);

  const clearTimers = useCallback(() => {
    if (advanceTimerRef.current !== null) {
      window.clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
    if (wobbleTimerRef.current !== null) {
      window.clearTimeout(wobbleTimerRef.current);
      wobbleTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      audioOpIdRef.current += 1;
      clearTimers();
      stopActiveAudio();
    };
  }, [clearTimers]);

  const playStaticUrl = useCallback(async (url: string) => {
    const opId = ++audioOpIdRef.current;
    try {
      await playStaticAudioChain([url]);
    } finally {
      if (!mountedRef.current || audioOpIdRef.current !== opId) return;
    }
  }, []);

  /** Play `[letterSoundUrl, exampleWordUrl]` sequentially via static-only `playStaticAudioChain`. */
  const playLetterAndWordAudio = useCallback(
    async (soundUrl: string, wordUrl: string) => {
      const opId = ++audioOpIdRef.current;
      const firstStatus = await playStaticAudioChain([soundUrl]);
      if (!mountedRef.current || audioOpIdRef.current !== opId) return;
      if (firstStatus === 'aborted' || !wordUrl || wordUrl === soundUrl) return;

      await new Promise<void>((resolve) => {
        window.setTimeout(resolve, 120);
      });
      if (!mountedRef.current || audioOpIdRef.current !== opId) return;
      await playStaticAudioChain([wordUrl]);
    },
    [],
  );

  // Preload static sounds for active mode
  useEffect(() => {
    const urls: string[] = [];
    for (const t of traceTasks) urls.push(t.audioSound, t.wordAudioUrl);
    for (const q of twinQuestions) {
      for (const c of q.choices) urls.push(c.audioSound);
    }
    for (const b of bridgeTasks) {
      urls.push(b.audioSound, b.wordAudioUrl);
    }
    void preloadAudioUrls(urls);
  }, [traceTasks, twinQuestions, bridgeTasks]);

  const currentTraceTask = traceTasks[traceIndex] ?? traceTasks[0]!;
  const currentTwinQuestion = twinQuestions[twinState.currentIndex] ?? twinQuestions[0]!;
  const currentBridgeTask = bridgeTasks[bridgeIndex] ?? bridgeTasks[0]!;
  const isCurrentBridgeDone = bridgeCompletedIds.includes(currentBridgeTask.id);

  // Play gentle mode prompt + [letter sound, example word] on step entry
  useEffect(() => {
    if (showVictory) return;
    const opId = ++audioOpIdRef.current;

    void (async () => {
      if (mode === 'trace') {
        if (traceIndex === 0) {
          await playGameShellVoiceSlot('island_trace_prompt');
        }
        if (!mountedRef.current || audioOpIdRef.current !== opId) return;
        await playLetterAndWordAudio(
          currentTraceTask.audioSound,
          currentTraceTask.wordAudioUrl,
        );
      } else if (mode === 'twins') {
        if (twinState.currentIndex === 0) {
          await playGameShellVoiceSlot('island_twins_prompt');
        }
        if (!mountedRef.current || audioOpIdRef.current !== opId) return;
        await playStaticAudioChain([currentTwinQuestion.target.audioSound]);
      } else {
        if (bridgeIndex === 0) {
          await playGameShellVoiceSlot('island_bridge_prompt');
        }
        if (!mountedRef.current || audioOpIdRef.current !== opId) return;
        await playLetterAndWordAudio(
          currentBridgeTask.audioSound,
          currentBridgeTask.wordAudioUrl,
        );
      }
    })();
  }, [
    mode,
    showVictory,
    traceIndex,
    twinState.currentIndex,
    bridgeIndex,
    roundNonce,
    playLetterAndWordAudio,
    currentTraceTask.audioSound,
    currentTraceTask.wordAudioUrl,
    currentTwinQuestion.target.audioSound,
    currentBridgeTask.audioSound,
    currentBridgeTask.wordAudioUrl,
  ]);

  const resetModeState = useCallback(
    (targetMode: LetterIslandMode, incrementNonce: boolean) => {
      clearTimers();
      stopActiveAudio();
      setShowVictory(false);
      setMode(targetMode);
      if (incrementNonce) {
        setRoundNonce((n) => n + 1);
      }

      if (targetMode === 'trace') {
        setTraceIndex(0);
        setTraceCompleted(false);
        setTraceStars(0);
        setTraceResetEpoch((e) => e + 1);
        setTraceHintEpoch(0);
      } else if (targetMode === 'twins') {
        setTwinState(createInitialTwinGameState());
        setWobbleLetterKey(null);
        setCorrectLetterKey(null);
        setTwinLocked(false);
      } else {
        setBridgeIndex(0);
        setBridgeCompletedIds([]);
        setBridgeResetEpoch((e) => e + 1);
        setBridgeHintEpoch(0);
      }
    },
    [clearTimers],
  );

  const handleSwitchMode = (nextMode: LetterIslandMode) => {
    if (nextMode === mode && !showVictory) return;
    playFeedbackChime('pop');
    resetModeState(nextMode, false);
  };

  const triggerVictory = useCallback(() => {
    setShowVictory(true);
    if (!prefersReducedMotion) {
      triggerCelebrationBurst('round');
    }
    void playGameShellVoiceSlot('island_victory');
  }, [prefersReducedMotion]);

  // Mode 1 handlers
  const handleTraceComplete = useCallback(() => {
    if (traceCompleted) return;
    setTraceCompleted(true);
    setTraceStars((s) => s + 1);
    playFeedbackChime('success');
    if (!prefersReducedMotion) {
      triggerCelebrationBurst('word');
    }
    void playLetterAndWordAudio(
      currentTraceTask.audioSound,
      currentTraceTask.wordAudioUrl,
    );
  }, [
    traceCompleted,
    prefersReducedMotion,
    playLetterAndWordAudio,
    currentTraceTask.audioSound,
    currentTraceTask.wordAudioUrl,
  ]);

  const handleTraceNext = () => {
    if (!traceCompleted) return; // No skip-exploit
    playFeedbackChime('pop');
    if (traceIndex + 1 >= traceTasks.length) {
      triggerVictory();
      return;
    }
    setTraceIndex((i) => i + 1);
    setTraceCompleted(false);
    setTraceResetEpoch((e) => e + 1);
    setTraceHintEpoch(0);
  };

  // Mode 2 handlers
  const handleTwinCardSelect = (choice: TwinSoundChoice) => {
    if (twinLocked || showVictory) return;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const outcome = evaluateTwinAnswerTap(
      twinState,
      twinQuestions,
      choice.letterKey,
      nowMs,
    );

    if (outcome.action === 'ignored' || outcome.action === 'throttled') {
      return;
    }

    if (outcome.action === 'wrong') {
      setTwinState(outcome.state);
      setWobbleLetterKey(choice.letterKey);
      // Zero red X / buzzer: play the tapped letter's actual sound so the child hears the contrast
      void playStaticUrl(choice.audioSound);
      if (wobbleTimerRef.current !== null) {
        window.clearTimeout(wobbleTimerRef.current);
      }
      wobbleTimerRef.current = window.setTimeout(() => {
        wobbleTimerRef.current = null;
        if (mountedRef.current) {
          setWobbleLetterKey((prev) => (prev === choice.letterKey ? null : prev));
        }
      }, WOBBLE_CLEAR_DELAY_MS);
      return;
    }

    // Correct or Completed!
    setTwinLocked(true);
    setCorrectLetterKey(choice.letterKey);
    setWobbleLetterKey(null);
    playFeedbackChime('success');
    if (!prefersReducedMotion) {
      triggerCelebrationBurst('word');
    }
    void playStaticUrl(choice.audioSound);

    advanceTimerRef.current = window.setTimeout(() => {
      advanceTimerRef.current = null;
      if (!mountedRef.current) return;
      setTwinState(outcome.state);
      setCorrectLetterKey(null);
      setTwinLocked(false);
      if (outcome.action === 'completed') {
        triggerVictory();
      }
    }, TWIN_ADVANCE_DELAY_MS);
  };

  // Mode 3 handlers
  const handleBridgeTraceComplete = useCallback(() => {
    if (bridgeCompletedIds.includes(currentBridgeTask.id)) return;
    setBridgeCompletedIds((prev) => [...prev, currentBridgeTask.id]);
    playFeedbackChime('success');
    if (!prefersReducedMotion) {
      triggerCelebrationBurst('word');
    }
    void playLetterAndWordAudio(
      currentBridgeTask.audioSound,
      currentBridgeTask.wordAudioUrl,
    );
  }, [
    bridgeCompletedIds,
    currentBridgeTask,
    prefersReducedMotion,
    playLetterAndWordAudio,
  ]);

  const handleBridgeNext = () => {
    if (!isCurrentBridgeDone) return; // No skip-exploit
    playFeedbackChime('pop');
    if (bridgeIndex + 1 >= bridgeTasks.length) {
      triggerVictory();
      return;
    }
    setBridgeIndex((i) => i + 1);
    setBridgeResetEpoch((e) => e + 1);
    setBridgeHintEpoch(0);
  };

  // Shared HUD metrics
  const hudTotalSteps =
    mode === 'trace'
      ? traceTasks.length
      : mode === 'twins'
        ? twinQuestions.length
        : bridgeTasks.length;

  const hudCompletedCount =
    mode === 'trace'
      ? traceStars
      : mode === 'twins'
        ? twinState.starsEarned
        : bridgeCompletedIds.length;

  const hudStepDisplay =
    mode === 'trace'
      ? traceIndex + 1
      : mode === 'twins'
        ? twinState.currentIndex + 1
        : bridgeIndex + 1;

  const hudProgressPct = showVictory
    ? 100
    : Math.round((hudCompletedCount / Math.max(1, hudTotalSteps)) * 100);

  const handleReplayAudio = () => {
    if (showVictory) {
      void playGameShellVoiceSlot('island_victory');
      return;
    }
    if (mode === 'trace') {
      void playLetterAndWordAudio(
        currentTraceTask.audioSound,
        currentTraceTask.wordAudioUrl,
      );
    } else if (mode === 'twins') {
      void playStaticUrl(currentTwinQuestion.target.audioSound);
    } else {
      void playLetterAndWordAudio(
        currentBridgeTask.audioSound,
        currentBridgeTask.wordAudioUrl,
      );
    }
  };

  const nextRecommendedMode = NEXT_MODE_MAP[mode];

  return (
    <div
      className="letter-island-page"
      data-testid="letter-island-game"
      data-mode={mode}
    >
      <GameShellHud
        ariaLabel="Harf orolchasi"
        currentStepDisplay={hudStepDisplay}
        totalSteps={hudTotalSteps}
        progressPct={hudProgressPct}
        stars={hudCompletedCount}
        onExit={() => {
          clearTimers();
          stopActiveAudio();
          playFeedbackChime('pop');
          onExit();
        }}
        onReplayAudio={handleReplayAudio}
        replayAudioLabel="Tovushni qayta eshitish"
      />

      {showVictory ? (
        <main className="letter-island-victory-wrap" aria-live="polite">
          <div className="letter-island-victory-card">
            <img
              src={LETTER_ISLAND_ASSETS.celebrate}
              alt="Quvonayotgan Zukko"
              className="letter-island-victory-img"
              width={140}
              height={140}
              draggable={false}
            />
            <span className="step-pill-tag letter-island-victory-pill">
              <Sparkles size={14} aria-hidden="true" />
              <span>Harf orolchasi chempioni!</span>
            </span>
            <h2 className="letter-island-victory-title">Barakalla!</h2>
            <p className="letter-island-victory-copy">
              {mode === 'trace'
                ? `Barcha ${traceTasks.length} ta harfni chiroyli chizding!`
                : mode === 'twins'
                  ? `Barcha ${twinQuestions.length} ta egizak tovushni to‘g‘ri topding!`
                  : 'Yangi Ö, Ğ, Ş, Ç harflar ko‘prigidan a’lo o‘tding!'}
            </p>
            <div className="letter-island-victory-stars" aria-label={`${hudTotalSteps} yulduz`}>
              <Star size={20} fill="#F59E0B" color="#B45309" />
              <span>
                {hudTotalSteps} / {hudTotalSteps} yulduz
              </span>
            </div>
            <div className="letter-island-victory-actions">
              <button
                type="button"
                className="btn-3d-emerald letter-island-action-btn"
                onClick={() => {
                  playFeedbackChime('pop');
                  resetModeState(mode, true);
                  onPlayAgain(mode);
                }}
              >
                <RotateCcw size={20} aria-hidden="true" />
                <span>Yana o‘ynash!</span>
              </button>

              <button
                type="button"
                className="btn-3d-gold letter-island-action-btn"
                onClick={() => {
                  playFeedbackChime('pop');
                  resetModeState(nextRecommendedMode, false);
                }}
              >
                <Sparkles size={20} aria-hidden="true" />
                <span>{MODE_LABELS[nextRecommendedMode]}</span>
              </button>

              <button
                type="button"
                className="btn-3d-cream letter-island-action-btn"
                onClick={() => {
                  clearTimers();
                  stopActiveAudio();
                  playFeedbackChime('pop');
                  onExit();
                }}
              >
                <Home size={20} aria-hidden="true" />
                <span>Uyga</span>
              </button>
            </div>
          </div>
        </main>
      ) : (
        <main className="letter-island-stage">
          {/* 3-Mode Switcher */}
          <div
            className="letter-island-mode-bar"
            role="tablist"
            aria-label="Harf orolchasi rejimlari"
          >
            {(['trace', 'twins', 'bridge'] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={mode === m}
                className={`letter-island-mode-btn ${mode === m ? 'is-active' : ''}`}
                onClick={() => handleSwitchMode(m)}
              >
                {MODE_LABELS[m]}
              </button>
            ))}
          </div>

          {/* MODE 1: Harfni chiz (TraceCanvas) */}
          {mode === 'trace' && (
            <section className="letter-island-trace-layout" aria-label="Harfni chizish mashqi">
              <div className="letter-island-prompt-strip">
                <button
                  type="button"
                  className="letter-island-word-chip"
                  onClick={() =>
                    void playLetterAndWordAudio(
                      currentTraceTask.audioSound,
                      currentTraceTask.wordAudioUrl,
                    )
                  }
                  aria-label={`${currentTraceTask.glyph} — ${currentTraceTask.exampleWord} eshitish`}
                >
                  <img
                    src={currentTraceTask.wordImageUrl}
                    alt={currentTraceTask.exampleWord}
                    className="letter-island-word-chip-img"
                    width={36}
                    height={36}
                    draggable={false}
                  />
                  <span className="letter-island-word-chip-text">
                    <span className="letter-island-letter-pair">
                      {currentTraceTask.glyph} · {currentTraceTask.exampleWord}
                    </span>
                  </span>
                </button>

                <span className="letter-island-prompt-text" aria-live="polite">
                  {traceCompleted ? 'Ajoyib! Keyingisiga o‘t!' : 'Chizib ko‘r!'}
                </span>

                <button
                  type="button"
                  className="btn-3d-cream letter-island-sound-btn"
                  onClick={() =>
                    void playLetterAndWordAudio(
                      currentTraceTask.audioSound,
                      currentTraceTask.wordAudioUrl,
                    )
                  }
                  aria-label={`${currentTraceTask.glyph} va ${currentTraceTask.exampleWord} tovushini eshitish`}
                >
                  <Volume2 size={20} strokeWidth={2.5} aria-hidden="true" />
                </button>
              </div>

              <div className="letter-island-canvas-wrap">
                <TraceCanvas
                  glyph={currentTraceTask.glyph}
                  coverageThreshold={currentTraceTask.coverageThreshold}
                  guideStrokes={currentTraceTask.guideStrokes}
                  resetEpoch={traceResetEpoch}
                  hintPulseEpoch={traceHintEpoch}
                  isCompleted={traceCompleted}
                  reducedMotion={prefersReducedMotion}
                  ariaLabel={`${currentTraceTask.glyph} harfini chizish maydoni`}
                  onComplete={handleTraceComplete}
                />
              </div>

              <div className="letter-island-controls-row">
                <button
                  type="button"
                  className="btn-3d-cream letter-island-ctrl-btn"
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
                  className="btn-3d-gold letter-island-ctrl-btn"
                  onClick={() => {
                    playFeedbackChime('pop');
                    setTraceHintEpoch((e) => e + 1);
                    void playLetterAndWordAudio(
                      currentTraceTask.audioSound,
                      currentTraceTask.wordAudioUrl,
                    );
                  }}
                >
                  <Sparkles size={18} aria-hidden="true" />
                  <span>Ko‘rsat</span>
                </button>

                <button
                  type="button"
                  className={`letter-island-ctrl-btn letter-island-next-btn ${
                    traceCompleted ? 'btn-3d-emerald' : 'btn-3d-cream is-locked'
                  }`}
                  disabled={!traceCompleted}
                  onClick={handleTraceNext}
                >
                  <span>{traceIndex + 1 >= traceTasks.length ? 'Yakunlash' : 'Keyingi'}</span>
                  <ArrowRight size={18} aria-hidden="true" />
                </button>
              </div>
            </section>
          )}

          {/* MODE 2: Egizak tovushlar (Audio-Visual Discrimination) */}
          {mode === 'twins' && (
            <section className="letter-island-twins-layout" aria-label="Egizak tovushlar mashqi">
              <div className="letter-island-twins-hero">
                <img
                  src={LETTER_ISLAND_ASSETS.listening}
                  alt="Diqqat bilan tinglayotgan Zukko"
                  className="letter-island-twins-mascot"
                  width={76}
                  height={76}
                  draggable={false}
                />

                <button
                  type="button"
                  className="btn-3d-emerald letter-island-listen-big-btn"
                  onClick={() => void playStaticUrl(currentTwinQuestion.target.audioSound)}
                >
                  <Volume2 size={24} strokeWidth={2.5} aria-hidden="true" />
                  <span>Tovushni eshit</span>
                </button>
              </div>

              <div className="letter-island-twins-grid" role="group" aria-label="Harf kartalari">
                {currentTwinQuestion.choices.map((choice) => {
                  const isWobble = wobbleLetterKey === choice.letterKey;
                  const isCorrect = correctLetterKey === choice.letterKey;
                  const isHint = twinState.hintActive && choice.isTarget && !isCorrect;

                  return (
                    <div
                      key={choice.letterKey}
                      className={`letter-island-twin-card-shell ${
                        isWobble ? 'is-wobble' : ''
                      } ${isCorrect ? 'is-correct' : ''} ${isHint ? 'is-hint' : ''}`}
                    >
                      <button
                        type="button"
                        className="letter-island-twin-select-btn"
                        data-testid={`twin-choice-${choice.letterKey}`}
                        data-is-target={choice.isTarget ? 'true' : 'false'}
                        onClick={() => handleTwinCardSelect(choice)}
                        aria-label={`${choice.displayLabel} harfini tanlash`}
                      >
                        <span className="letter-island-twin-glyph">
                          {choice.displayLabel}
                        </span>
                      </button>

                      <button
                        type="button"
                        className="letter-island-twin-audio-btn"
                        aria-label={`${choice.displayLabel} tovushini eshitish`}
                        onClick={(e) => {
                          e.stopPropagation();
                          void playStaticUrl(choice.audioSound);
                        }}
                      >
                        <Volume2 size={18} strokeWidth={2.5} aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* MODE 3: Yangi harf ko‘prigi (Oʻ↔Ö, Gʻ↔Ğ, Sh↔Ş, Ch↔Ç) */}
          {mode === 'bridge' && (
            <section
              className="letter-island-bridge-layout"
              aria-label="Yangi harf ko‘prigi mashqi"
            >
              <div className="letter-island-bridge-header">
                <button
                  type="button"
                  className={`letter-island-bridge-pair-card ${
                    isCurrentBridgeDone ? 'is-done' : ''
                  }`}
                  onClick={() =>
                    void playLetterAndWordAudio(
                      currentBridgeTask.audioSound,
                      currentBridgeTask.wordAudioUrl,
                    )
                  }
                  aria-label={`${currentBridgeTask.legacyGlyph} va ${currentBridgeTask.newGlyph} tovushini eshitish`}
                >
                  <span className="bridge-glyph-legacy">{currentBridgeTask.legacyGlyph}</span>
                  <ArrowRight size={20} strokeWidth={2.8} className="bridge-arrow" aria-hidden="true" />
                  <span className="bridge-glyph-new">{currentBridgeTask.newGlyph}</span>
                </button>

                <button
                  type="button"
                  className="letter-island-bridge-word-card"
                  onClick={() => void playStaticUrl(currentBridgeTask.wordAudioUrl)}
                  aria-label={`${currentBridgeTask.newWord} so‘zini eshitish`}
                >
                  <img
                    src={currentBridgeTask.wordImageUrl}
                    alt={currentBridgeTask.newWord}
                    className="bridge-word-img"
                    width={46}
                    height={46}
                    draggable={false}
                  />
                  <span className="bridge-word-stack">
                    <span className="bridge-word-legacy">{currentBridgeTask.legacyWord}</span>
                    <span className="bridge-word-new">{currentBridgeTask.newWord}</span>
                  </span>
                  <Volume2 size={16} strokeWidth={2.5} className="bridge-word-speaker" aria-hidden="true" />
                </button>
              </div>

              <div className="letter-island-canvas-wrap is-bridge">
                <TraceCanvas
                  glyph={currentBridgeTask.newGlyph}
                  coverageThreshold={currentBridgeTask.coverageThreshold}
                  guideStrokes={currentBridgeTask.guideStrokes}
                  resetEpoch={bridgeResetEpoch}
                  hintPulseEpoch={bridgeHintEpoch}
                  isCompleted={isCurrentBridgeDone}
                  reducedMotion={prefersReducedMotion}
                  ariaLabel={`Yangi ${currentBridgeTask.newGlyph} harfini chizish maydoni`}
                  onComplete={handleBridgeTraceComplete}
                />
              </div>

              <div className="letter-island-bridge-footer">
                <div className="letter-island-bridge-dots" aria-label="Ko‘prik harflari holati">
                  {bridgeTasks.map((task, i) => {
                    const done = bridgeCompletedIds.includes(task.id);
                    const active = i === bridgeIndex;
                    return (
                      <span
                        key={task.id}
                        className={`bridge-step-chip ${active ? 'is-active' : ''} ${
                          done ? 'is-done' : ''
                        }`}
                        aria-current={active ? 'step' : undefined}
                      >
                        {done && <Check size={12} strokeWidth={3} aria-hidden="true" />}
                        <span>{task.newGlyph}</span>
                      </span>
                    );
                  })}
                </div>

                <div className="letter-island-controls-row">
                  <button
                    type="button"
                    className="btn-3d-cream letter-island-ctrl-btn"
                    onClick={() => {
                      playFeedbackChime('pop');
                      setBridgeCompletedIds((prev) =>
                        prev.filter((id) => id !== currentBridgeTask.id),
                      );
                      setBridgeResetEpoch((e) => e + 1);
                    }}
                  >
                    <RotateCcw size={18} aria-hidden="true" />
                    <span>Tozalash</span>
                  </button>

                  <button
                    type="button"
                    className="btn-3d-gold letter-island-ctrl-btn"
                    onClick={() => {
                      playFeedbackChime('pop');
                      setBridgeHintEpoch((e) => e + 1);
                      void playLetterAndWordAudio(
                        currentBridgeTask.audioSound,
                        currentBridgeTask.wordAudioUrl,
                      );
                    }}
                  >
                    <Sparkles size={18} aria-hidden="true" />
                    <span>Ko‘rsat</span>
                  </button>

                  <button
                    type="button"
                    className={`letter-island-ctrl-btn letter-island-next-btn ${
                      isCurrentBridgeDone ? 'btn-3d-emerald' : 'btn-3d-cream is-locked'
                    }`}
                    disabled={!isCurrentBridgeDone}
                    onClick={handleBridgeNext}
                  >
                    <span>
                      {bridgeIndex + 1 >= bridgeTasks.length ? 'Yakunlash' : 'Keyingi'}
                    </span>
                    <ArrowRight size={18} aria-hidden="true" />
                  </button>
                </div>
              </div>
            </section>
          )}
        </main>
      )}
    </div>
  );
}
