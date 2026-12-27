import { motion, useReducedMotion } from 'framer-motion';
import { ZUKKO_SLEEPY_ASSET } from '../../logic/softCap';
import { playFeedbackChime, playGameShellVoiceSlot } from '../../utils/audioRecorder';
import { Clock, Lock, Volume2 } from '../Icons';

export interface SoftCapModalProps {
  mode: 'gentle_nudge' | 'sleep_cap';
  childName: string;
  practicedMinutes: number;
  effectiveLimitMinutes: number;
  onTakeRest: () => void;
  onPlayOneMoreRound?: () => void;
  onOpenAlphabet?: () => void;
  onRequestParentBonus?: () => void;
}

/**
 * Friendly Soft Cap rest screen using `public/images/games/zukko-sleepy.webp`.
 * - `gentle_nudge` (10 min): offers primary «Dam olaman» and 1-time PIN-free «Yana 1 ta o‘ynayman».
 * - `sleep_cap` (daily limit + grace exhausted): offers «Dam olaman», «Harflarni takrorlash»,
 *   and PIN-protected «Ota-ona (+5 daqiqa)».
 */
export function SoftCapModal({
  mode,
  childName,
  practicedMinutes,
  effectiveLimitMinutes,
  onTakeRest,
  onPlayOneMoreRound,
  onOpenAlphabet,
  onRequestParentBonus,
}: SoftCapModalProps) {
  const prefersReducedMotion = useReducedMotion() ?? false;
  const displayName = childName.trim() || 'Bolajon';
  const isNudge = mode === 'gentle_nudge';

  const messageText = isNudge
    ? `Zukko biroz esnayapti! Bugun ${practicedMinutes} daqiqa ajoyib o‘qiding — ko‘zlarimiz biroz dam olsinmi?`
    : `Barakalla, ${displayName}! Bugungi ${effectiveLimitMinutes} daqiqalik mashqni a’lo bajarding! Zukko uyquga ketdi — ertaga yana davom etamiz.`;

  return (
    <div
      className="modal-backdrop soft-cap-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="soft-cap-title"
    >
      <motion.div
        initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, scale: 0.94, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: prefersReducedMotion ? 0 : 0.22 }}
        className="modal-card soft-cap-modal"
      >
        <div className="soft-cap-badge">
          <Clock size={16} />
          <span>{isNudge ? 'Dam olish vaqti' : 'Bugungi me’yor tugadi'}</span>
        </div>

        <motion.div
          className="soft-cap-art-wrap"
          animate={prefersReducedMotion ? { y: 0 } : { y: [0, -4, 0] }}
          transition={
            prefersReducedMotion
              ? { duration: 0 }
              : { duration: 3.2, repeat: Infinity, ease: 'easeInOut' }
          }
        >
          <img
            src={ZUKKO_SLEEPY_ASSET}
            alt="Uxlayotgan Zukko"
            className="soft-cap-sleepy-img"
            draggable={false}
          />
        </motion.div>

        <h2 id="soft-cap-title" className="soft-cap-title">
          {isNudge ? 'Zukko biroz charchadi' : 'Ko‘zlarimiz dam olsin!'}
        </h2>

        <p className="soft-cap-message">{messageText}</p>

        <button
          type="button"
          className="btn-3d-cream soft-cap-audio-btn btn-with-icon"
          onClick={() => {
            playFeedbackChime('pop');
            void playGameShellVoiceSlot('softcap_sleepy');
          }}
        >
          <Volume2 size={18} />
          <span>Eshitish</span>
        </button>

        <div className="soft-cap-actions">
          <button
            type="button"
            className="btn-3d-emerald soft-cap-action-btn"
            onClick={() => {
              playFeedbackChime('pop');
              onTakeRest();
            }}
          >
            Dam olaman
          </button>

          {isNudge && onPlayOneMoreRound && (
            <button
              type="button"
              className="btn-3d-cream soft-cap-action-btn"
              onClick={() => {
                playFeedbackChime('pop');
                onPlayOneMoreRound();
              }}
            >
              Yana 1 ta o‘ynayman
            </button>
          )}

          {!isNudge && onOpenAlphabet && (
            <button
              type="button"
              className="btn-3d-cream soft-cap-action-btn"
              onClick={() => {
                playFeedbackChime('pop');
                onOpenAlphabet();
              }}
            >
              Harflarni takrorlash
            </button>
          )}

          {!isNudge && onRequestParentBonus && (
            <button
              type="button"
              className="btn-3d-cream soft-cap-action-btn btn-with-icon"
              onClick={() => {
                playFeedbackChime('pop');
                onRequestParentBonus();
              }}
            >
              <Lock size={16} color="#D97706" />
              <span>Ota-ona (+5 daqiqa)</span>
            </button>
          )}
        </div>
      </motion.div>
    </div>
  );
}
