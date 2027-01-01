import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { DYNAMIC_WORD_POOL, type WordPoolItem } from '../../data/curriculum';
import {
  MEMORY_MATCH_ASSETS,
  MEMORY_MISMATCH_FLIP_DELAY_MS,
  applyMemoryCardTap,
  buildMemoryMatchBoard,
  buildMemoryWordDisplayLines,
  createInitialMemoryMatchState,
  resolveMemoryMismatch,
  type MemoryCard,
  type MemoryMatchDifficulty,
  type MemoryMatchGameState,
} from '../../logic/memoryMatchEngine';
import type { WordProgress } from '../../logic/pedagogy';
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
import { ArrowRight, Home, RotateCcw, Sparkles, Star, Volume2 } from '../Icons';
import { GameShellHud } from './GameShellHud';

export interface MemoryMatchGameProps {
  worldId: 1 | 2 | 3 | 4;
  worldTitle: string;
  difficulty: MemoryMatchDifficulty;
  /** 'standalone' = Hub game with difficulty switch; 'lesson_bonus' = 3-pair post-lesson relief round. */
  variant?: 'standalone' | 'lesson_bonus';
  /** Optional lesson words to prioritize on the board (backfills safely to guarantee exact pairCount). */
  seedItems?: readonly WordPoolItem[];
  seed: string;
  scriptMode: UzbekScriptMode;
  wordProgressMap: Record<string, WordProgress>;
  seenWordIds: readonly string[];
  onChangeDifficulty: (next: MemoryMatchDifficulty) => void;
  onPlayAgain: (nextDifficulty?: MemoryMatchDifficulty) => void;
  onContinueNextLesson?: () => void;
  onExit: () => void;
}

const VICTORY_TRANSITION_DELAY_MS = 420;

export function MemoryMatchGame({
  worldId,
  worldTitle,
  difficulty,
  variant = 'standalone',
  seedItems,
  seed,
  scriptMode,
  wordProgressMap,
  seenWordIds,
  onChangeDifficulty,
  onPlayAgain,
  onContinueNextLesson,
  onExit,
}: MemoryMatchGameProps) {
  const prefersReducedMotion = useReducedMotion() ?? false;
  const isLessonBonus = variant === 'lesson_bonus';

  const board = useMemo(
    () =>
      buildMemoryMatchBoard({
        worldId,
        difficulty,
        pool: DYNAMIC_WORD_POOL,
        seedItems,
        wordProgressMap,
        seenWordIds,
        seed,
      }),
    [worldId, difficulty, seedItems, wordProgressMap, seenWordIds, seed],
  );

  const [gameState, setGameState] = useState<MemoryMatchGameState>(() =>
    createInitialMemoryMatchState(),
  );
  const [showVictory, setShowVictory] = useState(false);

  const mountedRef = useRef(true);
  const audioOpIdRef = useRef(0);
  const mismatchTimerRef = useRef<number | null>(null);
  const victoryTimerRef = useRef<number | null>(null);
  const lastSpokenUrlRef = useRef<string | null>(null);

  const clearPendingTimers = useCallback(() => {
    if (mismatchTimerRef.current !== null) {
      window.clearTimeout(mismatchTimerRef.current);
      mismatchTimerRef.current = null;
    }
    if (victoryTimerRef.current !== null) {
      window.clearTimeout(victoryTimerRef.current);
      victoryTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      audioOpIdRef.current += 1;
      clearPendingTimers();
      stopActiveAudio();
    };
  }, [clearPendingTimers]);

  // Reset board state and preload static word audios whenever board changes
  useEffect(() => {
    audioOpIdRef.current += 1;
    clearPendingTimers();
    stopActiveAudio();
    lastSpokenUrlRef.current = null;
    setGameState(createInitialMemoryMatchState());
    setShowVictory(false);

    const urls = board.pairs
      .map((item) => item.audioSound)
      .filter((u): u is string => Boolean(u));
    void preloadAudioUrls(urls);

    const opId = ++audioOpIdRef.current;
    void playGameShellVoiceSlot('memory_intro').catch(() => {
      // Unrecorded intro slot intentionally stays silent
      if (!mountedRef.current || audioOpIdRef.current !== opId) return;
    });
  }, [board, clearPendingTimers]);

  const playWordStaticAudio = useCallback(async (audioUrl: string | null | undefined) => {
    if (!audioUrl) return;
    lastSpokenUrlRef.current = audioUrl;
    const opId = ++audioOpIdRef.current;
    try {
      await playStaticAudioChain([audioUrl]);
    } finally {
      if (!mountedRef.current || audioOpIdRef.current !== opId) return;
    }
  }, []);

  const handleReplayAudio = useCallback(() => {
    if (showVictory) {
      playFeedbackChime('pop');
      const opId = ++audioOpIdRef.current;
      void playGameShellVoiceSlot('memory_victory').catch(() => {
        if (!mountedRef.current || audioOpIdRef.current !== opId) return;
      });
      return;
    }

    if (lastSpokenUrlRef.current) {
      void playWordStaticAudio(lastSpokenUrlRef.current);
      return;
    }

    playFeedbackChime('pop');
  }, [showVictory, playWordStaticAudio]);

  const handleCardTap = useCallback(
    (card: MemoryCard) => {
      const outcome = applyMemoryCardTap(gameState, board, card.id);
      if (outcome.action === 'ignored') return;

      setGameState(outcome.state);

      if (outcome.action === 'flipped_first') {
        if (card.kind === 'word') {
          void playWordStaticAudio(card.item.audioSound);
        } else {
          playFeedbackChime('pop');
        }
        return;
      }

      if (outcome.action === 'mismatched') {
        if (card.kind === 'word') {
          void playWordStaticAudio(card.item.audioSound);
        } else {
          playFeedbackChime('pop');
        }

        if (mismatchTimerRef.current !== null) {
          window.clearTimeout(mismatchTimerRef.current);
        }
        mismatchTimerRef.current = window.setTimeout(() => {
          mismatchTimerRef.current = null;
          if (!mountedRef.current) return;
          setGameState((prev) => resolveMemoryMismatch(prev, board));
        }, MEMORY_MISMATCH_FLIP_DELAY_MS);
        return;
      }

      // Matched or Completed!
      playFeedbackChime('success');
      if (outcome.action === 'matched') {
        if (!prefersReducedMotion) {
          triggerCelebrationBurst('word');
        }
        void playWordStaticAudio(outcome.matchedItem?.audioSound);
        return;
      }

      // Completed all pairs
      const opId = ++audioOpIdRef.current;
      const finalAudioUrl = outcome.matchedItem?.audioSound;
      if (finalAudioUrl) {
        lastSpokenUrlRef.current = finalAudioUrl;
      }

      void (async () => {
        if (finalAudioUrl) {
          await playStaticAudioChain([finalAudioUrl]);
        }
        if (!mountedRef.current || audioOpIdRef.current !== opId) return;

        victoryTimerRef.current = window.setTimeout(() => {
          victoryTimerRef.current = null;
          if (!mountedRef.current || audioOpIdRef.current !== opId) return;
          setShowVictory(true);
          if (!prefersReducedMotion) {
            triggerCelebrationBurst('round');
          }
          void playGameShellVoiceSlot('memory_victory');
        }, VICTORY_TRANSITION_DELAY_MS);
      })();
    },
    [gameState, board, prefersReducedMotion, playWordStaticAudio],
  );

  const matchedCount = gameState.matchedPairIds.length;
  const totalPairs = Math.max(1, board.pairs.length);
  const progressPct = showVictory
    ? 100
    : Math.round((matchedCount / totalPairs) * 100);

  const otherDifficulty: MemoryMatchDifficulty = difficulty === 'easy' ? 'medium' : 'easy';
  const statusPromptUz = gameState.hintPairId
    ? 'Yorishgan kartalarga qara!'
    : 'So‘z va rasm juftini top!';

  return (
    <div
      className="memory-match-page"
      data-testid="memory-match-game"
      data-difficulty={difficulty}
    >
      <GameShellHud
        ariaLabel={`${worldTitle} — Xotira juftligi`}
        currentStepDisplay={Math.max(1, matchedCount)}
        totalSteps={totalPairs}
        progressPct={progressPct}
        stars={matchedCount}
        onExit={() => {
          clearPendingTimers();
          stopActiveAudio();
          playFeedbackChime('pop');
          onExit();
        }}
        onReplayAudio={handleReplayAudio}
        replayAudioLabel="So‘zni qayta eshitish"
      />

      {showVictory ? (
        <main className="memory-match-victory-wrap" aria-live="polite">
          <div className="memory-match-victory-card">
            <img
              src={MEMORY_MATCH_ASSETS.celebrate}
              alt="Quvonayotgan Zukko"
              className="memory-match-victory-img"
              width={148}
              height={148}
              draggable={false}
            />
            <span className="step-pill-tag memory-match-victory-pill">
              <Sparkles size={14} aria-hidden="true" />
              <span>Xotira chempioni!</span>
            </span>
            <h2 className="memory-match-victory-title">Barakalla!</h2>
            <p className="memory-match-victory-copy">
              Barcha {totalPairs} ta so‘z va rasm juftligini topding!
            </p>
            <div className="memory-match-victory-stars" aria-label={`${totalPairs} juftlik`}>
              <Star size={20} fill="#F59E0B" color="#B45309" />
              <span>{totalPairs} / {totalPairs} juftlik</span>
            </div>
            <div className="memory-match-victory-actions">
              {isLessonBonus && onContinueNextLesson ? (
                <button
                  type="button"
                  className="btn-3d-emerald memory-match-action-btn"
                  onClick={() => {
                    clearPendingTimers();
                    stopActiveAudio();
                    playFeedbackChime('pop');
                    onContinueNextLesson();
                  }}
                >
                  <span>Keyingi dars!</span>
                  <ArrowRight size={20} aria-hidden="true" />
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className="btn-3d-emerald memory-match-action-btn"
                    onClick={() => {
                      clearPendingTimers();
                      stopActiveAudio();
                      playFeedbackChime('pop');
                      onPlayAgain(difficulty);
                    }}
                  >
                    <RotateCcw size={20} aria-hidden="true" />
                    <span>Yana o‘ynash!</span>
                  </button>

                  <button
                    type="button"
                    className="btn-3d-gold memory-match-action-btn"
                    onClick={() => {
                      clearPendingTimers();
                      stopActiveAudio();
                      playFeedbackChime('pop');
                      onPlayAgain(otherDifficulty);
                    }}
                  >
                    <Sparkles size={20} aria-hidden="true" />
                    <span>
                      {otherDifficulty === 'medium' ? 'O‘rta (6 juft)' : 'Oson (4 juft)'}
                    </span>
                  </button>
                </>
              )}

              <button
                type="button"
                className="btn-3d-cream memory-match-action-btn"
                onClick={() => {
                  clearPendingTimers();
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
        <main className="memory-match-stage">
          <div className={`memory-match-toolbar ${isLessonBonus ? 'is-centered' : ''}`}>
            {!isLessonBonus && (
              <div
                className="memory-difficulty-switch"
                role="group"
                aria-label="Qiyinlik darajasi"
              >
                <button
                  type="button"
                  className={`memory-diff-btn ${difficulty === 'easy' ? 'is-active' : ''}`}
                  aria-pressed={difficulty === 'easy'}
                  onClick={() => {
                    if (difficulty === 'easy') return;
                    playFeedbackChime('pop');
                    onChangeDifficulty('easy');
                  }}
                >
                  Oson (4)
                </button>
                <button
                  type="button"
                  className={`memory-diff-btn ${difficulty === 'medium' ? 'is-active' : ''}`}
                  aria-pressed={difficulty === 'medium'}
                  onClick={() => {
                    if (difficulty === 'medium') return;
                    playFeedbackChime('pop');
                    onChangeDifficulty('medium');
                  }}
                >
                  O‘rta (6)
                </button>
              </div>
            )}

            <span
              className={`memory-status-pill ${gameState.hintPairId ? 'is-hint-active' : ''}`}
              aria-live="polite"
            >
              <Sparkles size={14} aria-hidden="true" />
              <span>{statusPromptUz}</span>
            </span>
          </div>

          <div
            className={`memory-board-grid ${
              difficulty === 'mini'
                ? 'is-mini'
                : difficulty === 'easy'
                  ? 'is-easy'
                  : 'is-medium'
            }`}
            role="grid"
            aria-label="Xotira juftligi kartalari"
          >
            {board.cards.map((card, index) => {
              const isMatched = gameState.matchedPairIds.includes(card.pairId);
              const isFlipped = gameState.flippedCardIds.includes(card.id);
              const isRevealed = isMatched || isFlipped;
              const isHinted =
                !isRevealed &&
                gameState.hintPairId !== null &&
                gameState.hintPairId === card.pairId;

              const wordLines =
                card.kind === 'word'
                  ? buildMemoryWordDisplayLines(
                      card.item,
                      scriptMode,
                      board.showSyllableHyphens,
                    )
                  : null;
              const formattedLabel = formatReadingText(card.item.text, scriptMode);

              const ariaLabel = isRevealed
                ? card.kind === 'word'
                  ? `So‘z kartasi: ${formattedLabel}${isMatched ? ' (topildi)' : ''}`
                  : `Rasm kartasi: ${formattedLabel}${isMatched ? ' (topildi)' : ''}`
                : `Yopiq karta ${index + 1}`;

              return (
                <button
                  key={card.id}
                  type="button"
                  className={`memory-card-btn ${isRevealed ? 'is-revealed' : ''} ${
                    isMatched ? 'is-matched' : ''
                  } ${isHinted ? 'is-hint' : ''}`}
                  data-card-id={card.id}
                  data-card-kind={card.kind}
                  data-pair-id={card.pairId}
                  aria-label={ariaLabel}
                  aria-expanded={isRevealed}
                  onClick={() => handleCardTap(card)}
                >
                  <span className="memory-card-inner">
                    {/* Face-down back */}
                    <span className="memory-card-face memory-card-back" aria-hidden={isRevealed}>
                      <span className="memory-card-back-ring">
                        <Sparkles size={24} strokeWidth={2.4} aria-hidden="true" />
                      </span>
                    </span>

                    {/* Face-up front */}
                    <span
                      className={`memory-card-face memory-card-front ${
                        card.kind === 'word' ? 'is-word-face' : 'is-picture-face'
                      }`}
                      aria-hidden={!isRevealed}
                    >
                      {isMatched && (
                        <span className="memory-card-match-star" aria-hidden="true">
                          <Star size={14} fill="#F59E0B" color="#B45309" />
                        </span>
                      )}

                      {card.kind === 'word' && wordLines ? (
                        <span
                          className={`memory-card-word-text ${
                            wordLines.length > 1 ? 'is-multiline' : ''
                          } ${wordLines.some((l) => l.length >= 7) ? 'is-long' : ''}`}
                        >
                          {wordLines.map((line, lineIdx) => (
                            <span key={lineIdx} className="memory-card-word-line">
                              {line}
                            </span>
                          ))}
                          <span className="memory-card-word-speaker" aria-hidden="true">
                            <Volume2 size={14} strokeWidth={2.5} />
                          </span>
                        </span>
                      ) : (
                        <span className="memory-card-pic-wrap">
                          <GameVisual
                            emoji={card.item.emoji}
                            image={card.item.image}
                            wordId={card.item.id}
                            alt={formattedLabel}
                            size={84}
                            className="memory-card-pic-img"
                          />
                        </span>
                      )}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </main>
      )}
    </div>
  );
}
