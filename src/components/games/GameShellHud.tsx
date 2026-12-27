import { motion, useReducedMotion } from 'framer-motion';
import { CloseIcon, Star, Volume2 } from '../Icons';

export interface GameShellHudProps {
  ariaLabel: string;
  currentStepDisplay: number;
  totalSteps: number;
  progressPct: number;
  /** Optional stars badge shown alongside progress in standalone game shells. */
  stars?: number;
  onExit: () => void;
  onReplayAudio: () => void;
  replayAudioLabel?: string;
}

/**
 * Unified top HUD bar for 2.5-A Game Shells guaranteeing spatial predictability
 * and >= 56×56px touch targets across all 3 games:
 * - Top-left: Exit button (56×56px)
 * - Top-center: Progress bar
 * - Top-right: Step/Star indicator + Replay audio button (56×56px)
 */
export function GameShellHud({
  ariaLabel,
  currentStepDisplay,
  totalSteps,
  progressPct,
  stars,
  onExit,
  onReplayAudio,
  replayAudioLabel = 'Yo‘riqnomani qayta eshitish',
}: GameShellHudProps) {
  const prefersReducedMotion = useReducedMotion() ?? false;
  const safeTotal = Math.max(1, totalSteps);
  const clampedStep = Math.max(1, Math.min(currentStepDisplay, safeTotal));
  const clampedPct = Math.max(0, Math.min(100, progressPct));

  return (
    <header className="lesson-hud-bar game-shell-hud" aria-label={ariaLabel}>
      <button
        type="button"
        className="btn-circle-close-coral game-shell-hud-btn game-shell-hud-exit"
        onClick={onExit}
        aria-label="O‘yindan chiqish"
      >
        <CloseIcon size={24} />
      </button>

      <div
        className="lesson-hud-progress-track game-shell-hud-progress"
        role="progressbar"
        aria-label="Mashq jarayoni"
        aria-valuenow={clampedStep}
        aria-valuemin={1}
        aria-valuemax={safeTotal}
      >
        <motion.div
          className="lesson-hud-progress-fill"
          animate={{ width: `${clampedPct}%` }}
          transition={
            prefersReducedMotion
              ? { duration: 0 }
              : { type: 'spring', stiffness: 220, damping: 24 }
          }
        >
          <span className="lesson-hud-progress-gloss" aria-hidden="true" />
        </motion.div>
      </div>

      <div className="game-shell-hud-right">
        <span className="stars-pill-3d lesson-hud-counter game-shell-hud-counter">
          <Star size={17} fill="#F59E0B" color="#B45309" />
          <span>
            {typeof stars === 'number' ? stars : `${clampedStep} / ${safeTotal}`}
          </span>
        </span>

        <button
          type="button"
          className="btn-3d-cream game-shell-hud-btn game-shell-hud-replay"
          onClick={onReplayAudio}
          aria-label={replayAudioLabel}
        >
          <Volume2 size={24} />
        </button>
      </div>
    </header>
  );
}
