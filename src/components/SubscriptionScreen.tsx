import type { MouseEvent } from 'react';
import {
  ArrowLeft,
  Check,
  ExternalLink,
  Lock,
  ShieldCheck,
  Sparkles,
} from './Icons';
import { createLegalLinkHandler, LEGAL_PATHS, type LegalKind } from './LegalScreen';
import { StorybookBackdrop } from './StorybookBackdrop';

export const SUBSCRIPTION_PRIMARY_PATH = '/obuna';
export const SUBSCRIPTION_PATHS = ['/obuna', '/tariflar'] as const;
export const SUBSCRIPTION_TELEGRAM_URL = 'https://t.me/zukkokidsuz_bot';

export function isSubscriptionPath(pathname: string): boolean {
  const normalized = (pathname || '').trim().toLowerCase().replace(/\/+$/, '') || '/';
  return (SUBSCRIPTION_PATHS as readonly string[]).includes(normalized);
}

export function createSubscriptionLinkHandler(
  onOpenSubscription?: () => void,
  onBeforeOpen?: () => void,
): (event: MouseEvent<HTMLAnchorElement>) => void {
  return (event) => {
    if (!onOpenSubscription) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
      return;
    }
    event.preventDefault();
    onBeforeOpen?.();
    onOpenSubscription();
  };
}

interface SubscriptionScreenProps {
  onBack: () => void;
  onOpenLegal?: (kind: LegalKind) => void;
  backLabel?: string;
}

const TRUST_ITEMS = [
  {
    title: 'Avto-yechilish YO‘Q',
    desc: 'Karta ma’lumotlari saqlanmaydi va avtomatik pul yechilmaydi.',
  },
  {
    title: 'Reklamasiz',
    desc: 'Bolani chalg‘ituvchi tashqi banner va reklamalar mutlaqo yo‘q.',
  },
  {
    title: 'Bolaga to‘lov oynasi ko‘rsatilmaydi',
    desc: 'Xarita, darslar va barcha o‘yinlar 100% bolalar uchun toza.',
  },
  {
    title: 'Bepul sinab ko‘rish',
    desc: 'Avval karta kiritmasdan sinab ko‘ring, keyin qaror qiling.',
  },
] as const;

const ACTIVATION_STEPS = [
  {
    step: '1',
    title: 'Botga kiring',
    desc: '«19 000 so‘mga faollashtirish» tugmasini bosib @zukkokidsuz_bot ga o‘ting.',
  },
  {
    step: '2',
    title: 'To‘lov chekini yuboring',
    desc: 'Botdagi ko‘rsatma bo‘yicha to‘lab, chek skrinshotini yuboring.',
  },
  {
    step: '3',
    title: 'Obuna 1 daqiqada faollashadi',
    desc: 'Tasdiqlangach, barcha olamlar va ovozli mashqlar darhol ochiladi.',
  },
] as const;

const SUBSCRIPTION_FAQS = [
  {
    q: 'Avto-yechilish bormi? Keyingi oy avtomatik pul yechiladimi?',
    a: 'Yo‘q! ZukkoKids’da avto-yechilish YO‘Q. Bank kartangiz ma’lumotlari saqlanmaydi va ruxsatingizsiz hech qanday mablag‘ yechilmaydi.',
  },
  {
    q: '30 kunlik muddat tugagach nima bo‘ladi?',
    a: '30 kun tugagach obuna avtomatik uzaytirilmaydi. Farzandingizning barcha yulduzlari, o‘qilgan so‘zlari va natijalari saqlanib qoladi, ilova esa bepul boshlang‘ich rejimda ishlashda davom etadi.',
  },
  {
    q: 'Obuna qanday faollashtiriladi?',
    a: '«19 000 so‘mga faollashtirish» tugmasi orqali @zukkokidsuz_bot ga kirasiz, to‘lov chekini yuborasiz va obuna 1 daqiqa ichida faollashtiriladi.',
  },
  {
    q: 'Bolalar ekranida to‘lov yoki chegirma oynasi chiqadimi?',
    a: 'Hech qachon. Bolalar ekranida (xarita, darslar va barcha o‘yinlarda) obuna, chegirma yoki to‘lov tugmalari ko‘rsatilmaydi — tariflar faqat ota-onalar uchun ajratilgan.',
  },
] as const;

export function SubscriptionScreen({
  onBack,
  onOpenLegal,
  backLabel = 'Bosh sahifaga qaytish',
}: SubscriptionScreenProps) {
  return (
    <div className="fullscreen-flow-shell subscription-page-shell">
      <StorybookBackdrop />

      <div className="fullscreen-flow-topbar subscription-topbar">
        <a
          href="/"
          className="fullscreen-flow-brand"
          aria-label="ZukkoKids — Bosh sahifa"
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
            e.preventDefault();
            onBack();
          }}
        >
          <img
            src="/images/logo.webp"
            alt="ZukkoKids"
            className="brand-logo-img"
            draggable={false}
          />
        </a>

        <button
          type="button"
          className="btn-3d-cream btn-compact btn-with-icon"
          onClick={onBack}
        >
          <ArrowLeft size={16} />
          <span>{backLabel}</span>
        </button>
      </div>

      <main className="fullscreen-flow-card subscription-flow-card">
        {/* New Year Promo Banner (Parents Only) */}
        <section className="subscription-promo-banner" aria-label="Yangi yil chegirmasi">
          <div className="subscription-promo-eyebrow">
            <Sparkles size={15} />
            <span>Faqat ota-onalar uchun · Yangi yil taklifi</span>
          </div>
          <h1 className="subscription-title">5-yanvargacha bayram chegirmasi!</h1>
          <p className="subscription-subtitle">
            1 oylik to‘liq obuna <strong>29 000 so‘m</strong> o‘rniga atigi{' '}
            <strong>19 000 so‘m / 30 kun</strong>. Avto-yechilish YO‘Q — karta ulash shart emas.
          </p>
        </section>

        {/* 3 Plan Cards */}
        <section className="subscription-plans-grid" aria-label="Obuna tariflari">
          {/* Plan 1: Free */}
          <article className="subscription-plan-card">
            <div className="subscription-plan-header">
              <span className="subscription-plan-badge subscription-plan-badge-neutral">
                Boshlang‘ich
              </span>
              <h2 className="subscription-plan-name">Bepul</h2>
              <div className="subscription-price-row">
                <span className="subscription-price-current">0 so‘m</span>
              </div>
              <p className="subscription-plan-caption">
                Karta kiritmasdan darhol sinab ko‘rish uchun
              </p>
            </div>

            <ul className="subscription-feature-list">
              <li>
                <Check size={16} className="subscription-check-icon" />
                <span>Asosiy boshlang‘ich mashqlar va harflar</span>
              </li>
              <li>
                <Check size={16} className="subscription-check-icon" />
                <span>Reklamasiz xavfsiz bolalar muhiti</span>
              </li>
              <li>
                <Check size={16} className="subscription-check-icon" />
                <span>Karta kiritmasdan darhol sinab ko‘rish</span>
              </li>
            </ul>

            <div className="subscription-plan-footer">
              <button
                type="button"
                className="btn-3d-cream subscription-plan-btn"
                onClick={onBack}
              >
                Bepul sinab ko‘rish
              </button>
            </div>
          </article>

          {/* Plan 2: 1-Month Featured */}
          <article className="subscription-plan-card subscription-plan-card-featured">
            <div className="subscription-plan-header">
              <span className="subscription-plan-badge subscription-plan-badge-featured">
                Asosiy · Tavsiya etilgan
              </span>
              <h2 className="subscription-plan-name">1 oylik obuna</h2>
              <div className="subscription-price-row">
                <del className="subscription-price-old">29 000 so‘m</del>
                <span className="subscription-price-current subscription-price-featured">
                  19 000 so‘m
                </span>
                <span className="subscription-price-period">/ 30 kun</span>
              </div>
              <p className="subscription-plan-caption subscription-plan-promo-note">
                Yangi yil chegirmasi (5-yanvargacha) · Avto-yechilish YO‘Q
              </p>
            </div>

            <ul className="subscription-feature-list">
              <li>
                <Check size={16} className="subscription-check-icon" />
                <span>Barcha 5 ta o‘qish olami to‘liq ochiq</span>
              </li>
              <li>
                <Check size={16} className="subscription-check-icon" />
                <span>Jonli ovozli AI (STT) mashqlari to‘liq ochiq</span>
              </li>
              <li>
                <Check size={16} className="subscription-check-icon" />
                <span>Avto-yechilish YO‘Q — 30 kundan keyin pul yechilmaydi</span>
              </li>
              <li>
                <Check size={16} className="subscription-check-icon" />
                <span>Ota-ona diagnostikasi va kunlik hisobotlar</span>
              </li>
            </ul>

            <div className="subscription-plan-footer">
              <a
                href={SUBSCRIPTION_TELEGRAM_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-3d-emerald subscription-plan-btn subscription-cta-link"
              >
                <span>19 000 so‘mga faollashtirish</span>
                <ExternalLink size={16} />
              </a>
            </div>
          </article>

          {/* Plan 3: Family (Coming Soon) */}
          <article className="subscription-plan-card subscription-plan-card-muted">
            <div className="subscription-plan-header">
              <span className="subscription-plan-badge subscription-plan-badge-soon">
                Tez kunda
              </span>
              <h2 className="subscription-plan-name">Oila</h2>
              <div className="subscription-price-row">
                <span className="subscription-price-soon-label">3 tagacha farzand</span>
              </div>
              <p className="subscription-plan-caption">
                Bir oiladagi bir nechta farzandlar uchun alohida profillar
              </p>
            </div>

            <ul className="subscription-feature-list">
              <li>
                <Check size={16} className="subscription-check-icon" />
                <span>3 tagacha farzand uchun alohida progress</span>
              </li>
              <li>
                <Check size={16} className="subscription-check-icon" />
                <span>Har bir farzand uchun alohida ota-ona hisoboti</span>
              </li>
              <li>
                <Check size={16} className="subscription-check-icon" />
                <span>Barcha olamlar va ovozli (STT) mashqlar</span>
              </li>
            </ul>

            <div className="subscription-plan-footer">
              <button
                type="button"
                className="subscription-plan-btn subscription-plan-btn-disabled"
                disabled
                aria-disabled="true"
              >
                <Lock size={15} />
                <span>Tez kunda</span>
              </button>
            </div>
          </article>
        </section>

        {/* 3-Step Manual Activation Guide */}
        <section className="subscription-steps-card" aria-labelledby="subscription-steps-heading">
          <h2 id="subscription-steps-heading" className="subscription-section-title">
            Qanday faollashtiriladi?
          </h2>
          <ol className="subscription-steps-grid">
            {ACTIVATION_STEPS.map((item) => (
              <li key={item.step} className="subscription-step-item">
                <span className="subscription-step-num" aria-hidden="true">
                  {item.step}
                </span>
                <div>
                  <strong className="subscription-step-title">{item.title}</strong>
                  <p className="subscription-step-desc">{item.desc}</p>
                </div>
              </li>
            ))}
          </ol>
          <div className="subscription-steps-cta">
            <a
              href={SUBSCRIPTION_TELEGRAM_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="subscription-bot-inline-link"
            >
              <span>Telegram botga o‘tish (@zukkokidsuz_bot)</span>
              <ExternalLink size={15} />
            </a>
          </div>
        </section>

        {/* Trust Block */}
        <section className="subscription-trust-section" aria-labelledby="subscription-trust-heading">
          <div className="subscription-trust-header">
            <ShieldCheck size={20} color="#059669" />
            <h2 id="subscription-trust-heading" className="subscription-section-title" style={{ margin: 0 }}>
              Ota-onalar uchun ishonch kafolati
            </h2>
          </div>
          <div className="subscription-trust-grid">
            {TRUST_ITEMS.map((item) => (
              <div key={item.title} className="subscription-trust-item">
                <strong>{item.title}</strong>
                <p>{item.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Short FAQ */}
        <section className="subscription-faq-section" aria-labelledby="subscription-faq-heading">
          <h2 id="subscription-faq-heading" className="subscription-section-title">
            Ko‘p so‘raladigan savollar
          </h2>
          <div className="welcome-faq-list">
            {SUBSCRIPTION_FAQS.map((item, idx) => (
              <details key={item.q} className="welcome-faq-item" open={idx === 0}>
                <summary className="welcome-faq-summary">
                  <span>{item.q}</span>
                  <svg
                    className="welcome-faq-chevron"
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </summary>
                <div className="welcome-faq-answer">
                  <p>{item.a}</p>
                </div>
              </details>
            ))}
          </div>
        </section>

        <footer className="legal-card-footer subscription-card-footer">
          <button type="button" className="btn-3d-cream btn-compact" onClick={onBack}>
            {backLabel}
          </button>
          <span className="legal-links-inline">
            <a
              href={LEGAL_PATHS.privacy}
              onClick={createLegalLinkHandler('privacy', onOpenLegal)}
            >
              Maxfiylik siyosati
            </a>
            <span aria-hidden="true">·</span>
            <a
              href={LEGAL_PATHS.terms}
              onClick={createLegalLinkHandler('terms', onOpenLegal)}
            >
              Foydalanish shartlari
            </a>
          </span>
        </footer>
      </main>
    </div>
  );
}
