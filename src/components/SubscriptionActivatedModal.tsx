import { motion, useReducedMotion } from 'framer-motion';
import {
  ACTIVATED_SUBSCRIPTION_PERKS_UZ,
  formatSubscriptionDateUz,
  getSubscriptionPlan,
  type SubscriptionStatus,
} from '../logic/subscription';
import { playFeedbackChime } from '../utils/audioRecorder';
import { Check, CloseIcon, Sparkles } from './Icons';

interface SubscriptionActivatedModalProps {
  subscription: SubscriptionStatus;
  onStartLearning: () => void;
}

/**
 * One-time celebratory modal shown when a user returns to the app after
 * their subscription has been approved by the admin.
 */
export function SubscriptionActivatedModal({
  subscription,
  onStartLearning,
}: SubscriptionActivatedModalProps) {
  const prefersReducedMotion = useReducedMotion() ?? false;
  const formattedExpiry = formatSubscriptionDateUz(subscription.expiresAt);
  const planTitle = subscription.planId
    ? `${getSubscriptionPlan(subscription.planId).titleUz} obuna`
    : 'Faol obuna';

  return (
    <div
      className="modal-backdrop sub-activated-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sub-activated-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          playFeedbackChime('pop');
          onStartLearning();
        }
      }}
    >
      <motion.div
        initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, scale: 0.92, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: prefersReducedMotion ? 0 : 0.24, type: 'spring', stiffness: 280, damping: 24 }}
        className="modal-card sub-activated-modal"
      >
        <div className="sub-activated-top-row">
          <span className="sub-activated-badge">
            <Sparkles size={15} aria-hidden="true" />
            <span>{planTitle}</span>
          </span>
          <button
            type="button"
            className="btn-circle-close"
            onClick={() => {
              playFeedbackChime('pop');
              onStartLearning();
            }}
            aria-label="Yopish"
          >
            <CloseIcon size={18} />
          </button>
        </div>

        <div className="sub-activated-hero">
          <img
            src="/images/zukko.webp"
            alt="Quvnoq Zukko tulki"
            className="sub-activated-mascot"
            draggable={false}
          />
        </div>

        <h2 id="sub-activated-title" className="sub-activated-title">
          Tabriklaymiz! Obunangiz yoqildi 🎉
        </h2>

        {formattedExpiry && (
          <p className="sub-activated-expiry">
            Amal qilish muddati: <strong>{formattedExpiry} gacha</strong>
          </p>
        )}

        <ul className="sub-activated-perks" aria-label="Ochilgan imkoniyatlar">
          {ACTIVATED_SUBSCRIPTION_PERKS_UZ.map((perk) => (
            <li key={perk}>
              <span className="sub-activated-check" aria-hidden="true">
                <Check size={15} strokeWidth={3} />
              </span>
              <span>{perk}</span>
            </li>
          ))}
        </ul>

        <button
          type="button"
          className="btn-3d-emerald sub-activated-cta"
          onClick={() => {
            playFeedbackChime('chime');
            onStartLearning();
          }}
        >
          O‘qishni boshlash!
        </button>
      </motion.div>
    </div>
  );
}
