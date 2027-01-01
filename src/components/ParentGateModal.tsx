import { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  PARENT_GATE_AUDIO_URLS,
  playFeedbackChime,
  playStaticAudioChain,
  stopActiveAudio,
} from '../utils/audioRecorder';
import { CloseIcon, Lock, ShieldCheck, Volume2 } from './Icons';

export type ParentGateReason = 'locked_world' | 'daily_limit';

interface ParentGateModalProps {
  reason: ParentGateReason;
  worldTitle?: string;
  onProceedToTariffs: () => void;
  onClose: () => void;
  onPlayFreeWorld?: () => void;
}

/**
 * Gentle 1-step Parental Gate shown when a child taps a locked world (2–5)
 * or exhausts the free daily practice limit (2 rounds / 10 min).
 * Includes spoken Uzbek VoiceLab guidance for 5-year-olds who cannot read yet.
 */
export function ParentGateModal({
  reason,
  worldTitle,
  onProceedToTariffs,
  onClose,
  onPlayFreeWorld,
}: ParentGateModalProps) {
  const prefersReducedMotion = useReducedMotion() ?? false;
  const isLockedWorld = reason === 'locked_world';
  const audioUrl = PARENT_GATE_AUDIO_URLS[reason];
  const [isSpeaking, setIsSpeaking] = useState(false);

  const playGateAudio = () => {
    setIsSpeaking(true);
    void playStaticAudioChain([audioUrl]).finally(() => {
      setIsSpeaking(false);
    });
  };

  useEffect(() => {
    let active = true;
    setIsSpeaking(true);
    void playStaticAudioChain([audioUrl]).finally(() => {
      if (active) setIsSpeaking(false);
    });
    return () => {
      active = false;
      stopActiveAudio();
    };
  }, [audioUrl]);

  const handleClose = () => {
    stopActiveAudio();
    playFeedbackChime('pop');
    onClose();
  };

  const heading = isLockedWorld
    ? 'Bu olam hali yopiq — ota-onangni chaqir!'
    : 'Bugungi bepul darslar tugadi — ota-onangni chaqir!';

  const description = isLockedWorld
    ? `${worldTitle ? `«${worldTitle}»` : 'Bu olam'} obuna bilan ochiladi. Ota-onangiz bilan birga tariflarni ko‘rib, barcha olamlarni ochishingiz mumkin.`
    : 'Bugungi bepul darslar yakunlandi! Davom etish va barcha olamlarni ochish uchun ota-onangizni chaqiring.';

  return (
    <div
      className="modal-backdrop parent-gate-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="parent-gate-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          handleClose();
        }
      }}
    >
      <motion.div
        initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, scale: 0.94, y: 14 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: prefersReducedMotion ? 0 : 0.2 }}
        className="modal-card parent-gate-modal"
      >
        <div className="parent-gate-top-row">
          <span className="parent-gate-pill">
            <Lock size={15} aria-hidden="true" />
            <span>Ota-ona uchun</span>
          </span>
          <button
            type="button"
            className="btn-circle-close"
            onClick={handleClose}
            aria-label="Yopish"
          >
            <CloseIcon size={18} />
          </button>
        </div>

        <div className="parent-gate-hero">
          <img
            src="/images/zukko.webp"
            alt="Zukko tulki"
            className="parent-gate-mascot"
            draggable={false}
          />
          <button
            type="button"
            className={`btn-3d-cream parent-gate-audio-btn ${isSpeaking ? 'is-speaking' : ''}`}
            onClick={playGateAudio}
            aria-label="Tushuntirishni qayta eshitish"
            title="Qayta eshitish"
          >
            <Volume2 size={24} strokeWidth={2.5} aria-hidden="true" />
          </button>
        </div>

        <h2 id="parent-gate-title" className="parent-gate-title">
          {heading}
        </h2>

        <p className="parent-gate-desc">{description}</p>

        <div className="parent-gate-note">
          <ShieldCheck size={16} color="#059669" aria-hidden="true" />
          <span>0-olam, 1-olam va 29 harfli alifbo bepul · Avto-yechilish YO‘Q</span>
        </div>

        <div className="parent-gate-actions">
          <button
            type="button"
            className="btn-3d-orange parent-gate-primary-btn"
            onClick={() => {
              stopActiveAudio();
              playFeedbackChime('pop');
              onProceedToTariffs();
            }}
          >
            Ota-onaman · Tariflarni ko‘rish
          </button>

          {isLockedWorld && onPlayFreeWorld ? (
            <button
              type="button"
              className="btn-3d-cream parent-gate-secondary-btn"
              onClick={() => {
                stopActiveAudio();
                playFeedbackChime('pop');
                onPlayFreeWorld();
              }}
            >
              1-olamda bepul o‘ynash
            </button>
          ) : (
            <button
              type="button"
              className="btn-3d-cream parent-gate-secondary-btn"
              onClick={handleClose}
            >
              Orqaga qaytish
            </button>
          )}
        </div>
      </motion.div>
    </div>
  );
}
