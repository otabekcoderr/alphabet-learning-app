import { useEffect, useRef, useState, type ChangeEvent, type MouseEvent } from 'react';
import {
  ACTIVATED_SUBSCRIPTION_PERKS_UZ,
  compressReceiptImage,
  computeDiscountedPriceUzs,
  DEFAULT_SELECTED_PLAN_ID,
  EMPTY_SUBSCRIPTION_STATUS,
  formatSubscriptionDateUz,
  formatUzs,
  getSubscriptionPlan,
  MAX_RAW_RECEIPT_INPUT_BYTES,
  MAX_RECEIPT_UPLOAD_BYTES,
  normalizePromoCodeInput,
  PAYMENT_CARD_INFO,
  SUBSCRIPTION_PLAN_OPTIONS,
  submitSubscriptionReceiptApi,
  SUPPORT_TELEGRAM_HANDLE,
  SUPPORT_TELEGRAM_URL,
  validatePromoCodeApi,
  type SubscriptionPlanId,
  type SubscriptionStatus,
} from '../logic/subscription';
import { playFeedbackChime } from '../utils/audioRecorder';
import {
  ArrowLeft,
  Check,
  CloseIcon,
  CopyIcon,
  ExternalLink,
  Lock,
  Send,
  ShieldCheck,
  Upload,
} from './Icons';
import { createLegalLinkHandler, LEGAL_PATHS, type LegalKind } from './LegalScreen';
import { StorybookBackdrop } from './StorybookBackdrop';

export const SUBSCRIPTION_PRIMARY_PATH = '/obuna';
export const SUBSCRIPTION_PATHS = ['/obuna', '/tariflar'] as const;
export const SUBSCRIPTION_TELEGRAM_URL = SUPPORT_TELEGRAM_URL;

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
  isAuthenticated?: boolean;
  isGuest?: boolean;
  publicId?: string;
  subscription?: SubscriptionStatus;
  initialPlanId?: SubscriptionPlanId;
  onSelectPlanChange?: (planId: SubscriptionPlanId) => void;
  onRequestAuth?: () => void;
  onSubscriptionUpdated?: (next: SubscriptionStatus) => void;
}

export function SubscriptionScreen({
  onBack,
  onOpenLegal,
  backLabel = 'Orqaga',
  isAuthenticated = false,
  isGuest = false,
  publicId,
  subscription = EMPTY_SUBSCRIPTION_STATUS,
  initialPlanId = DEFAULT_SELECTED_PLAN_ID,
  onSelectPlanChange,
  onRequestAuth,
  onSubscriptionUpdated,
}: SubscriptionScreenProps) {
  const [selectedPlanId, setSelectedPlanId] = useState<SubscriptionPlanId>(initialPlanId);
  const [copiedCard, setCopiedCard] = useState(false);

  // Promo code state
  const [promoInput, setPromoInput] = useState('');
  const [promoLoading, setPromoLoading] = useState(false);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [appliedPromo, setAppliedPromo] = useState<{
    code: string;
    discountPercent: number;
  } | null>(null);

  // Receipt upload state (stores compressed blob + original display name)
  const [receiptFile, setReceiptFile] = useState<Blob | null>(null);
  const [receiptFileName, setReceiptFileName] = useState<string>('');
  const [receiptCompressing, setReceiptCompressing] = useState(false);
  const [receiptPreviewUrl, setReceiptPreviewUrl] = useState<string | null>(null);
  const [submitBusy, setSubmitBusy] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedSuccess, setSubmittedSuccess] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const canUploadReceipt = isAuthenticated && !isGuest;
  const activePlan = getSubscriptionPlan(selectedPlanId);
  const discountPct = appliedPromo?.discountPercent ?? 0;
  const finalAmountUzs = computeDiscountedPriceUzs(activePlan.amountUzs, discountPct);
  const hasDiscount = discountPct > 0 && finalAmountUzs < activePlan.amountUzs;

  useEffect(() => {
    return () => {
      if (receiptPreviewUrl) {
        URL.revokeObjectURL(receiptPreviewUrl);
      }
    };
  }, [receiptPreviewUrl]);

  // If subscription became active and no new pending request exists, clear local submitted state
  useEffect(() => {
    if (subscription.isActive && !subscription.pendingRequest) {
      setSubmittedSuccess(false);
    }
  }, [subscription.isActive, subscription.pendingRequest]);

  const handleSelectPlan = (planId: SubscriptionPlanId) => {
    playFeedbackChime('pop');
    setSelectedPlanId(planId);
    onSelectPlanChange?.(planId);
  };

  const handleCopyCard = async () => {
    playFeedbackChime('pop');
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(PAYMENT_CARD_INFO.rawNumber);
      } else if (typeof document !== 'undefined') {
        const ta = document.createElement('textarea');
        ta.value = PAYMENT_CARD_INFO.rawNumber;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedCard(true);
      window.setTimeout(() => setCopiedCard(false), 2500);
    } catch {
      setCopiedCard(false);
    }
  };

  const handleApplyPromo = async () => {
    const normalized = normalizePromoCodeInput(promoInput);
    if (!normalized) {
      setPromoError('Promokodni kiriting.');
      return;
    }
    setPromoLoading(true);
    setPromoError(null);
    const res = await validatePromoCodeApi(normalized);
    setPromoLoading(false);
    if (!res.ok) {
      playFeedbackChime('soft-bonk');
      setPromoError(res.errorUz);
      return;
    }
    playFeedbackChime('chime');
    setAppliedPromo({ code: res.code, discountPercent: res.discountPercent });
    setPromoInput(res.code);
    setPromoError(null);
  };

  const handleClearPromo = () => {
    playFeedbackChime('pop');
    setAppliedPromo(null);
    setPromoInput('');
    setPromoError(null);
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    event.target.value = '';
    setSubmitError(null);
    if (!file) return;

    if (file.type && !file.type.startsWith('image/')) {
      setSubmitError('Faqat rasm faylini (JPG, PNG, WebP) yuklang.');
      return;
    }
    if (file.size > MAX_RAW_RECEIPT_INPUT_BYTES) {
      setSubmitError('Rasm hajmi juda katta (maksimum 15 MB gacha rasm tanlang).');
      return;
    }

    setReceiptCompressing(true);
    try {
      const compressed = await compressReceiptImage(file);
      if (compressed.size > MAX_RECEIPT_UPLOAD_BYTES) {
        setSubmitError('Rasm hajmi siqilgandan keyin ham 2 MB dan katta. Iltimos, skrinshot yuklang.');
        return;
      }
      if (receiptPreviewUrl) {
        URL.revokeObjectURL(receiptPreviewUrl);
      }
      setReceiptFile(compressed);
      setReceiptFileName(file.name || 'chek.jpg');
      setReceiptPreviewUrl(URL.createObjectURL(compressed));
    } catch {
      setSubmitError('Rasmni tayyorlashda xatolik yuz berdi. Boshqa rasm tanlab ko‘ring.');
    } finally {
      setReceiptCompressing(false);
    }
  };

  const handleClearReceipt = () => {
    playFeedbackChime('pop');
    if (receiptPreviewUrl) {
      URL.revokeObjectURL(receiptPreviewUrl);
    }
    setReceiptFile(null);
    setReceiptFileName('');
    setReceiptPreviewUrl(null);
    setSubmitError(null);
  };

  const handleSubmitReceipt = async () => {
    if (!canUploadReceipt || !receiptFile || submitBusy || receiptCompressing) return;
    setSubmitBusy(true);
    setSubmitError(null);

    const res = await submitSubscriptionReceiptApi({
      planId: selectedPlanId,
      file: receiptFile,
      promoCode: appliedPromo?.code ?? null,
    });
    setSubmitBusy(false);

    if (!res.ok) {
      playFeedbackChime('soft-bonk');
      setSubmitError(res.errorUz);
      return;
    }

    playFeedbackChime('chime');
    setSubmittedSuccess(true);
    setReceiptFile(null);
    setReceiptFileName('');
    if (receiptPreviewUrl) {
      URL.revokeObjectURL(receiptPreviewUrl);
      setReceiptPreviewUrl(null);
    }
    onSubscriptionUpdated?.(res.subscription);
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const formattedExpiry = formatSubscriptionDateUz(subscription.expiresAt);
  const activePlanTitle = subscription.planId
    ? `${getSubscriptionPlan(subscription.planId).titleUz} obuna`
    : 'Faol obuna';
  const hasPendingRequest = Boolean(subscription.pendingRequest);
  const showConfirmationCard =
    hasPendingRequest || (submittedSuccess && !subscription.isActive);
  const showActiveCard = subscription.isActive && !hasPendingRequest;

  return (
    <div className="fullscreen-flow-shell subscription-page-shell">
      <StorybookBackdrop />

      {/* Top Navigation Bar */}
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
          onClick={() => {
            playFeedbackChime('pop');
            onBack();
          }}
        >
          <ArrowLeft size={16} />
          <span>{backLabel}</span>
        </button>
      </div>

      <main className="fullscreen-flow-card subscription-flow-card">
        {/* Header */}
        <header className="tariffs-header">
          <h1 className="tariffs-title">Tariflar</h1>
          <p className="tariffs-subtitle">
            Bepul rejimda <strong>1-olam</strong> va <strong>29 harfli alifbo</strong> ochiq.
            Obuna barcha <strong>5 ta o‘qish olami</strong>, <strong>4 ta mini-o‘yin</strong> va{' '}
            <strong>ovozli AI (STT)</strong> ni to‘liq ochadi. <strong>Avto-yechilish YO‘Q.</strong>
          </p>
        </header>

        {/* Active Subscription Card (shown when active and no new pending request) */}
        {showActiveCard && (
          <section className="tariffs-active-card" role="status">
            <div className="tariffs-active-card-head">
              <div className="tariffs-active-icon" aria-hidden="true">
                <ShieldCheck size={26} color="#FFFFFF" />
              </div>
              <div>
                <h2 className="tariffs-active-title">Obunangiz faol! ✅</h2>
                <p className="tariffs-active-meta">
                  <strong>{activePlanTitle}</strong>
                  {formattedExpiry ? ` · ${formattedExpiry} gacha` : ''}
                </p>
              </div>
            </div>

            <ul className="tariffs-active-perks" aria-label="Ochilgan imkoniyatlar">
              {ACTIVATED_SUBSCRIPTION_PERKS_UZ.map((perk) => (
                <li key={perk}>
                  <Check size={15} className="tariffs-active-check" aria-hidden="true" />
                  <span>{perk}</span>
                </li>
              ))}
            </ul>

            <p className="tariffs-active-extend-note">
              Istasangiz quyidan obunangizni oldindan uzaytirishingiz ham mumkin.
            </p>
          </section>
        )}

        {/* Confirmation State (only when pending or just submitted while not yet active) */}
        {showConfirmationCard && (
          <section className="tariffs-confirm-card" role="status" aria-live="polite">
            <div className="tariffs-confirm-icon" aria-hidden="true">
              <Check size={28} strokeWidth={3} />
            </div>
            <h2 className="tariffs-confirm-title">
              So‘rovingiz qabul qilindi, 12 soat ichida tasdiqlanadi
            </h2>
            <p className="tariffs-confirm-desc">
              Chekingiz adminga yuborildi. Tasdiqlangach barcha 5 ta olam va o‘yinlar avtomatik
              ochiladi
              {subscription.pendingRequest
                ? ` (${getSubscriptionPlan(subscription.pendingRequest.planId).titleUz} — ${formatUzs(subscription.pendingRequest.amountUzs)} so‘m)`
                : ''}
              .
            </p>
            <div className="tariffs-support-box tariffs-support-box-inline">
              <p>Muammo bo‘lsa yoki obuna 12 soat ichida yoqilmasa, bizga yozing:</p>
              <a
                href={SUPPORT_TELEGRAM_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-3d-cream btn-compact btn-with-icon tariffs-support-link"
              >
                <Send size={15} />
                <span>{SUPPORT_TELEGRAM_HANDLE}</span>
                <ExternalLink size={14} />
              </a>
            </div>
          </section>
        )}

        {/* STEP 1: Select Tariff */}
        <section className="tariffs-step-section" aria-labelledby="step-1-heading">
          <div className="tariffs-step-heading-row">
            <span className="tariffs-step-badge" aria-hidden="true">
              1
            </span>
            <h2 id="step-1-heading" className="tariffs-step-title">
              Tarifni tanlang
            </h2>
          </div>

          <div className="tariffs-plans-grid" role="radiogroup" aria-label="Obuna tariflari">
            {SUBSCRIPTION_PLAN_OPTIONS.map((plan) => {
              const isSelected = plan.id === selectedPlanId;
              const planFinalPrice = computeDiscountedPriceUzs(plan.amountUzs, discountPct);
              const showPlanDiscount = discountPct > 0 && planFinalPrice < plan.amountUzs;

              return (
                <button
                  key={plan.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  className={`tariffs-plan-card ${
                    isSelected ? 'tariffs-plan-card-selected' : ''
                  }`}
                  onClick={() => handleSelectPlan(plan.id)}
                >
                  <div className="tariffs-plan-top">
                    <span className="tariffs-plan-name">{plan.titleUz}</span>
                    {plan.badgeUz ? (
                      <span
                        className={`tariffs-plan-pill ${
                          plan.recommended
                            ? 'tariffs-plan-pill-orange'
                            : 'tariffs-plan-pill-emerald'
                        }`}
                      >
                        {plan.badgeUz}
                      </span>
                    ) : (
                      <span className="tariffs-plan-pill tariffs-plan-pill-neutral">
                        {plan.durationLabelUz}
                      </span>
                    )}
                  </div>

                  <div className="tariffs-plan-price-block">
                    {showPlanDiscount && (
                      <del className="tariffs-plan-price-old">
                        {formatUzs(plan.amountUzs)} so‘m
                      </del>
                    )}
                    <div className="tariffs-plan-price-main">
                      <span>{formatUzs(planFinalPrice)}</span>
                      <small>so‘m</small>
                    </div>
                    <span className="tariffs-plan-duration">
                      {plan.durationLabelUz} · {plan.perMonthLabelUz}
                    </span>
                  </div>

                  <ul className="tariffs-plan-features">
                    {plan.featuresUz.map((feat) => (
                      <li key={feat}>
                        <Check size={15} className="tariffs-check-icon" aria-hidden="true" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>

                  <span className="tariffs-plan-select-indicator" aria-hidden="true">
                    {isSelected ? '✓ Tanlandi' : 'Tanlash'}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Promo code input bar */}
          <div className="tariffs-promo-bar">
            {appliedPromo ? (
              <div className="tariffs-promo-applied">
                <span className="tariffs-promo-chip">
                  <Check size={15} aria-hidden="true" />
                  <span>
                    Promokod <strong>{appliedPromo.code}</strong> (-{appliedPromo.discountPercent}
                    %) qo‘llandi
                  </span>
                </span>
                <button
                  type="button"
                  className="tariffs-promo-clear-btn"
                  onClick={handleClearPromo}
                  aria-label="Promokodni olib tashlash"
                >
                  <CloseIcon size={15} />
                  <span>O‘chirish</span>
                </button>
              </div>
            ) : (
              <div className="tariffs-promo-form">
                <label htmlFor="tariffs-promo-input" className="sr-only">
                  Promokod
                </label>
                <input
                  id="tariffs-promo-input"
                  type="text"
                  value={promoInput}
                  onChange={(e) => {
                    setPromoInput(e.target.value.toUpperCase());
                    if (promoError) setPromoError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleApplyPromo();
                    }
                  }}
                  placeholder="Promokod bormi? (ixtiyoriy)"
                  maxLength={24}
                  className="tariffs-promo-input"
                />
                <button
                  type="button"
                  className="btn-3d-cream btn-compact tariffs-promo-apply-btn"
                  disabled={promoLoading || !promoInput.trim()}
                  onClick={() => void handleApplyPromo()}
                >
                  {promoLoading ? 'Tekshirilmoqda...' : 'Qo‘llash'}
                </button>
              </div>
            )}
            {promoError && (
              <p className="tariffs-inline-error" role="alert">
                {promoError}
              </p>
            )}
          </div>
        </section>

        {/* STEP 2: Transfer to UzCard */}
        <section className="tariffs-step-section" aria-labelledby="step-2-heading">
          <div className="tariffs-step-heading-row">
            <span className="tariffs-step-badge" aria-hidden="true">
              2
            </span>
            <h2 id="step-2-heading" className="tariffs-step-title">
              {hasDiscount && (
                <del className="tariffs-step-old-price">{formatUzs(activePlan.amountUzs)}</del>
              )}{' '}
              <span className="tariffs-step-amount">{formatUzs(finalAmountUzs)} so‘m</span> ni
              kartaga o‘tkazing
            </h2>
          </div>

          {!canUploadReceipt && (
            <div className="tariffs-guest-notice">
              <Lock size={16} aria-hidden="true" />
              <span>
                To‘lovdan oldin hisobingizga kiring — shunda obuna aynan sizning hisobingizga
                ulanadi.
              </span>
            </div>
          )}

          <div className="tariffs-card-box">
            <div className="tariffs-card-box-top">
              <span className="tariffs-card-network">{PAYMENT_CARD_INFO.network}</span>
              <span className="tariffs-card-plan-tag">
                {activePlan.titleUz} ({activePlan.durationLabelUz})
              </span>
            </div>

            <div className="tariffs-card-number" aria-label="Karta raqami">
              {PAYMENT_CARD_INFO.displayNumber}
            </div>

            <div className="tariffs-card-footer">
              <div className="tariffs-card-holder">
                <span className="tariffs-card-holder-label">Karta egasi</span>
                <strong>{PAYMENT_CARD_INFO.holderName}</strong>
              </div>

              <button
                type="button"
                className={`btn-3d-cream btn-compact btn-with-icon tariffs-copy-btn ${
                  copiedCard ? 'tariffs-copy-btn-done' : ''
                }`}
                onClick={() => void handleCopyCard()}
              >
                {copiedCard ? (
                  <>
                    <Check size={16} />
                    <span>Nusxalandi ✓</span>
                  </>
                ) : (
                  <>
                    <CopyIcon size={16} />
                    <span>Karta raqamini nusxalash</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <p className="tariffs-step-hint">
            Click, Payme, Uzum yoki bank ilovasidan kartaga o‘tkazma qiling.
          </p>
        </section>

        {/* STEP 3: Upload Receipt Screenshot */}
        <section className="tariffs-step-section" aria-labelledby="step-3-heading">
          <div className="tariffs-step-heading-row">
            <span className="tariffs-step-badge" aria-hidden="true">
              3
            </span>
            <h2 id="step-3-heading" className="tariffs-step-title">
              Chek skrinshotini yuklang
            </h2>
          </div>

          {!canUploadReceipt ? (
            <div className="tariffs-auth-gate-box">
              <p>
                Obuna sizning hisobingizga bog‘lanishi va boshqa qurilmalarda ham ishlashi uchun
                avval 1 daqiqada hisob yarating yoki kiring. Hozirgi barcha yulduz va
                natijalaringiz saqlanib qoladi!
              </p>
              <button
                type="button"
                className="btn-3d-orange tariffs-submit-btn"
                onClick={() => {
                  playFeedbackChime('pop');
                  onRequestAuth?.();
                }}
              >
                Hisob yaratish / Kirish
              </button>
            </div>
          ) : (
            <>
              {publicId && (
                <p className="tariffs-account-line">
                  Hisob ID: <strong>{publicId.replace(/^(\d{4})(\d{4})$/, '$1-$2')}</strong>
                </p>
              )}

              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/*"
                className="tariffs-file-input-hidden"
                style={{ display: 'none' }}
                onChange={(e) => void handleFileChange(e)}
                aria-label="Chek skrinshotini tanlash"
              />

              {receiptCompressing ? (
                <div className="tariffs-upload-dropzone" role="status" aria-live="polite">
                  <span className="tariffs-upload-label">Rasm tayyorlanmoqda...</span>
                  <span className="tariffs-upload-sub">Hajmi avtomatik kichraytirilmoqda</span>
                </div>
              ) : receiptPreviewUrl && receiptFile ? (
                <div className="tariffs-upload-preview">
                  <img
                    src={receiptPreviewUrl}
                    alt="Yuklangan to‘lov cheki"
                    className="tariffs-upload-thumb"
                  />
                  <div className="tariffs-upload-preview-meta">
                    <strong className="tariffs-upload-filename">
                      {receiptFileName || 'chek.jpg'}
                    </strong>
                    <span className="muted-text">
                      {Math.max(1, Math.round(receiptFile.size / 1024))} KB · Tayyor
                    </span>
                    <div className="tariffs-upload-preview-actions">
                      <button
                        type="button"
                        className="btn-3d-cream btn-compact"
                        onClick={() => fileInputRef.current?.click()}
                      >
                        Almashtirish
                      </button>
                      <button
                        type="button"
                        className="tariffs-promo-clear-btn"
                        onClick={handleClearReceipt}
                      >
                        O‘chirish
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  className="tariffs-upload-dropzone"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload size={24} className="tariffs-upload-icon" aria-hidden="true" />
                  <span className="tariffs-upload-label">↑ Rasmni tanlash</span>
                  <span className="tariffs-upload-sub">JPG, PNG yoki WebP · Avtomatik siqiladi</span>
                </button>
              )}

              <p className="tariffs-step-hint">
                To‘lov summasi va sanasi ko‘rinib tursin. Admin 12 soat ichida tasdiqlaydi.
              </p>

              {submitError && (
                <p className="tariffs-inline-error" role="alert">
                  {submitError}
                </p>
              )}

              {showConfirmationCard ? (
                <div className="tariffs-inline-success-pill" role="status" aria-live="polite">
                  <Check size={18} strokeWidth={3} aria-hidden="true" />
                  <span>So‘rovingiz qabul qilindi ✅</span>
                </div>
              ) : (
                <button
                  type="button"
                  className="btn-3d-orange tariffs-submit-btn"
                  disabled={!receiptFile || submitBusy || receiptCompressing}
                  onClick={() => void handleSubmitReceipt()}
                >
                  {submitBusy ? 'Yuborilmoqda...' : 'Tasdiqlashga yuborish'}
                </button>
              )}
            </>
          )}
        </section>

        {/* Mandatory Support / Help Block */}
        <section className="tariffs-support-box" aria-label="Yordam va aloqa">
          <p>Muammo bo‘lsa yoki obuna 12 soat ichida yoqilmasa, bizga yozing:</p>
          <a
            href={SUPPORT_TELEGRAM_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-3d-cream btn-compact btn-with-icon tariffs-support-link"
          >
            <Send size={15} />
            <span>{SUPPORT_TELEGRAM_HANDLE}</span>
            <ExternalLink size={14} />
          </a>
        </section>

        <footer className="legal-card-footer subscription-card-footer">
          <button
            type="button"
            className="btn-3d-cream btn-compact"
            onClick={() => {
              playFeedbackChime('pop');
              onBack();
            }}
          >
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
            <a href={LEGAL_PATHS.terms} onClick={createLegalLinkHandler('terms', onOpenLegal)}>
              Foydalanish shartlari
            </a>
          </span>
        </footer>
      </main>
    </div>
  );
}
