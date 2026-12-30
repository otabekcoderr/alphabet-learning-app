export type SubscriptionPlanId = '1m' | '3m' | '6m';

export interface SubscriptionPlanOption {
  id: SubscriptionPlanId;
  titleUz: string;
  durationDays: number;
  durationLabelUz: string;
  amountUzs: number;
  perMonthLabelUz: string;
  badgeUz?: string;
  savingsPct: number;
  recommended?: boolean;
  featuresUz: readonly string[];
}

export interface SubscriptionPendingRequest {
  id: string;
  planId: SubscriptionPlanId;
  amountUzs: number;
  promoCode: string | null;
  discountPercent: number;
  createdAt: string;
}

export interface SubscriptionStatus {
  isActive: boolean;
  planId: SubscriptionPlanId | null;
  expiresAt: string | null;
  pendingRequest: SubscriptionPendingRequest | null;
}

export const EMPTY_SUBSCRIPTION_STATUS: SubscriptionStatus = {
  isActive: false,
  planId: null,
  expiresAt: null,
  pendingRequest: null,
};

export const PAYMENT_CARD_INFO = {
  network: 'UzCard',
  displayNumber: '5614 6820 9158 9178',
  rawNumber: '5614682091589178',
  holderName: 'Umarov Tohirjon',
} as const;

export const SUPPORT_TELEGRAM_URL = 'https://t.me/dasturchiotabek';
export const SUPPORT_TELEGRAM_HANDLE = '@dasturchiotabek';

export const FREE_DAILY_ROUNDS_LIMIT = 2;
export const FREE_DAILY_SECONDS_LIMIT = 10 * 60; // 10 minutes
export const MAX_RECEIPT_UPLOAD_BYTES = 2 * 1024 * 1024; // 2 MB
export const SUBSCRIPTION_ACTIVATED_SEEN_KEY = 'alifbo_sub_activated_seen_expires_v1';

export const ACTIVATED_SUBSCRIPTION_PERKS_UZ: readonly string[] = [
  'Barcha 5 ta o‘qish olami ochiq',
  '4 ta mini-o‘yin cheksiz',
  'Jonli ovozli AI (STT) mashqlari',
  'Kunlik bepul cheklovsiz foydalanish',
];

export function shouldShowSubscriptionActivatedModal(
  subscription: SubscriptionStatus,
  storage?: Storage | null,
): boolean {
  if (!subscription.isActive || !subscription.expiresAt) {
    return false;
  }
  const ls =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
        ? window.localStorage
        : null;
  if (!ls) return false;
  try {
    return ls.getItem(SUBSCRIPTION_ACTIVATED_SEEN_KEY) !== subscription.expiresAt;
  } catch {
    return false;
  }
}

export function markSubscriptionActivatedModalSeen(
  expiresAt: string | null | undefined,
  storage?: Storage | null,
): void {
  if (!expiresAt) return;
  const ls =
    storage !== undefined
      ? storage
      : typeof window !== 'undefined'
        ? window.localStorage
        : null;
  if (!ls) return;
  try {
    ls.setItem(SUBSCRIPTION_ACTIVATED_SEEN_KEY, expiresAt);
  } catch {
    // Ignore storage quota errors
  }
}

const SHARED_REAL_FEATURES_UZ: readonly string[] = [
  'Barcha 5 ta o‘qish olami (138 ta so‘z va gap)',
  '4 ta mini-o‘yin va cheksiz kunlik mashqlar',
  'Jonli ovozli AI (STT) tekshiruvi',
  'Ota-ona diagnostikasi va Telegram eslatmalar',
];

export const SUBSCRIPTION_PLAN_OPTIONS: readonly SubscriptionPlanOption[] = [
  {
    id: '1m',
    titleUz: '1 oylik',
    durationDays: 30,
    durationLabelUz: '30 kun',
    amountUzs: 29_000,
    perMonthLabelUz: '29 000 so‘m / oy',
    savingsPct: 0,
    featuresUz: SHARED_REAL_FEATURES_UZ,
  },
  {
    id: '3m',
    titleUz: '3 oylik',
    durationDays: 90,
    durationLabelUz: '90 kun',
    amountUzs: 69_000,
    perMonthLabelUz: '23 000 so‘m / oy',
    badgeUz: 'Tavsiya etilgan · -20%',
    savingsPct: 20,
    recommended: true,
    featuresUz: SHARED_REAL_FEATURES_UZ,
  },
  {
    id: '6m',
    titleUz: '6 oylik',
    durationDays: 180,
    durationLabelUz: '180 kun',
    amountUzs: 119_000,
    perMonthLabelUz: '~19 800 so‘m / oy',
    badgeUz: 'Eng foydali · -32%',
    savingsPct: 32,
    featuresUz: SHARED_REAL_FEATURES_UZ,
  },
];

export const DEFAULT_SELECTED_PLAN_ID: SubscriptionPlanId = '3m';

export function getSubscriptionPlan(planId: SubscriptionPlanId): SubscriptionPlanOption {
  return (
    SUBSCRIPTION_PLAN_OPTIONS.find((p) => p.id === planId) ?? SUBSCRIPTION_PLAN_OPTIONS[1]!
  );
}

export function formatUzs(amount: number): string {
  return Math.max(0, Math.round(amount))
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

export function computeDiscountedPriceUzs(baseAmountUzs: number, discountPercent: number): number {
  const safeBase = Math.max(0, Math.round(baseAmountUzs));
  const safePct = Number.isFinite(discountPercent)
    ? Math.min(95, Math.max(0, Math.round(discountPercent)))
    : 0;
  return Math.max(0, Math.round((safeBase * (100 - safePct)) / 100));
}

export function normalizePromoCodeInput(raw: string): string {
  return (raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 24);
}

/**
 * World 1 is always free. Worlds 2–5 require an active subscription.
 */
export function isWorldLockedForUser(worldId: number, hasActiveSubscription: boolean): boolean {
  if (hasActiveSubscription) return false;
  return worldId >= 2 && worldId <= 5;
}

/**
 * Free daily cap check (2 full rounds OR 10 practiced minutes per day).
 * Subscribed users are never blocked by the free cap (their parent-configured
 * healthy screen-time Soft Cap remains in effect separately).
 */
export function isFreeDailyLimitReached(params: {
  hasActiveSubscription: boolean;
  dailyPracticeDate: string;
  todayDateStr: string;
  todayPracticedSeconds: number;
  dailyRoundsDate?: string;
  dailyRoundsCompleted?: number;
}): boolean {
  if (params.hasActiveSubscription) return false;
  const samePracticeDay =
    params.dailyPracticeDate !== '' && params.dailyPracticeDate >= params.todayDateStr;
  const practicedSec = samePracticeDay ? Math.max(0, params.todayPracticedSeconds) : 0;

  const sameRoundsDay =
    Boolean(params.dailyRoundsDate) && (params.dailyRoundsDate ?? '') >= params.todayDateStr;
  const roundsToday = sameRoundsDay ? Math.max(0, params.dailyRoundsCompleted ?? 0) : 0;

  return roundsToday >= FREE_DAILY_ROUNDS_LIMIT || practicedSec >= FREE_DAILY_SECONDS_LIMIT;
}

export function formatSubscriptionDateUz(isoString: string | null | undefined): string {
  if (!isoString) return '';
  const ms = Date.parse(isoString);
  if (!Number.isFinite(ms)) return '';
  const d = new Date(ms);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}.${mm}.${yyyy}`;
}

export function normalizeSubscriptionStatus(raw: unknown): SubscriptionStatus {
  if (!raw || typeof raw !== 'object') {
    return EMPTY_SUBSCRIPTION_STATUS;
  }
  const obj = raw as Record<string, unknown>;
  const expiresAt = typeof obj.expiresAt === 'string' && obj.expiresAt ? obj.expiresAt : null;
  const expiresMs = expiresAt ? Date.parse(expiresAt) : Number.NaN;
  const isActive = Boolean(obj.isActive) && Number.isFinite(expiresMs) && expiresMs > Date.now();
  const planId =
    obj.planId === '1m' || obj.planId === '3m' || obj.planId === '6m' ? obj.planId : null;

  let pendingRequest: SubscriptionPendingRequest | null = null;
  if (obj.pendingRequest && typeof obj.pendingRequest === 'object') {
    const pr = obj.pendingRequest as Record<string, unknown>;
    if (
      typeof pr.id === 'string' &&
      (pr.planId === '1m' || pr.planId === '3m' || pr.planId === '6m') &&
      typeof pr.amountUzs === 'number'
    ) {
      pendingRequest = {
        id: pr.id,
        planId: pr.planId,
        amountUzs: pr.amountUzs,
        promoCode: typeof pr.promoCode === 'string' ? pr.promoCode : null,
        discountPercent: typeof pr.discountPercent === 'number' ? pr.discountPercent : 0,
        createdAt: typeof pr.createdAt === 'string' ? pr.createdAt : '',
      };
    }
  }

  return {
    isActive,
    planId: isActive ? planId : null,
    expiresAt: isActive ? expiresAt : null,
    pendingRequest,
  };
}

/**
 * Downscale large phone screenshots client-side (max 1280px, JPEG 0.82)
 * so uploads stay fast and well under Vercel's payload limits.
 */
export async function compressReceiptImage(file: File): Promise<Blob> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return file;
  }
  if (file.size <= 350 * 1024 && (file.type === 'image/jpeg' || file.type === 'image/webp')) {
    return file;
  }

  return new Promise<Blob>((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const maxDim = 1280;
        let w = img.naturalWidth || img.width;
        let h = img.naturalHeight || img.height;
        if (w > maxDim || h > maxDim) {
          const scale = Math.min(maxDim / w, maxDim / h);
          w = Math.max(1, Math.round(w * scale));
          h = Math.max(1, Math.round(h * scale));
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(url);
          resolve(file);
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        canvas.toBlob(
          (blob) => {
            URL.revokeObjectURL(url);
            resolve(blob && blob.size < file.size ? blob : file);
          },
          'image/jpeg',
          0.82,
        );
      } catch {
        URL.revokeObjectURL(url);
        resolve(file);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(file);
    };
    img.src = url;
  });
}

export async function fetchSubscriptionStatusApi(): Promise<SubscriptionStatus | null> {
  try {
    const res = await fetch('/api/notifications?action=subscription-status', {
      credentials: 'include',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { ok?: boolean; subscription?: unknown };
    if (!data.ok) return null;
    return normalizeSubscriptionStatus(data.subscription);
  } catch {
    return null;
  }
}

export async function validatePromoCodeApi(
  code: string,
): Promise<
  | { ok: true; code: string; discountPercent: number }
  | { ok: false; errorUz: string }
> {
  const normalized = normalizePromoCodeInput(code);
  if (normalized.length < 3) {
    return { ok: false, errorUz: 'Promokodni to‘liq kiriting (kamida 3 ta belgi).' };
  }
  try {
    const res = await fetch('/api/notifications?action=subscription-promo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ code: normalized }),
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      code?: string;
      discountPercent?: number;
      errorUz?: string;
    } | null;
    if (!res.ok || !data?.ok || !data.code || typeof data.discountPercent !== 'number') {
      return {
        ok: false,
        errorUz: data?.errorUz || 'Bunday faol promokod topilmadi.',
      };
    }
    return {
      ok: true,
      code: data.code,
      discountPercent: data.discountPercent,
    };
  } catch {
    return {
      ok: false,
      errorUz: 'Server bilan bog‘lanib bo‘lmadi. Internetni tekshiring.',
    };
  }
}

export async function submitSubscriptionReceiptApi(params: {
  planId: SubscriptionPlanId;
  file: File;
  promoCode?: string | null;
}): Promise<
  | { ok: true; requestId: string; amountUzs: number; subscription: SubscriptionStatus }
  | { ok: false; code?: string; errorUz: string }
> {
  try {
    const preparedBlob = await compressReceiptImage(params.file);
    if (preparedBlob.size > MAX_RECEIPT_UPLOAD_BYTES) {
      return { ok: false, errorUz: 'Rasm hajmi 2 MB dan oshmasligi kerak.' };
    }

    const form = new FormData();
    form.set('planId', params.planId);
    if (params.promoCode) {
      form.set('promoCode', params.promoCode);
    }
    const ext = preparedBlob.type === 'image/png' ? 'png' : preparedBlob.type === 'image/webp' ? 'webp' : 'jpg';
    form.set('receipt', preparedBlob, `chek.${ext}`);

    const res = await fetch('/api/notifications?action=subscription-receipt', {
      method: 'POST',
      credentials: 'include',
      body: form,
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      code?: string;
      errorUz?: string;
      requestId?: string;
      amountUzs?: number;
      subscription?: unknown;
    } | null;

    if (!res.ok || !data?.ok || !data.requestId) {
      return {
        ok: false,
        code: data?.code,
        errorUz: data?.errorUz || 'Chekni yuborishda xatolik yuz berdi. Qaytadan urinib ko‘ring.',
      };
    }

    return {
      ok: true,
      requestId: data.requestId,
      amountUzs: typeof data.amountUzs === 'number' ? data.amountUzs : 0,
      subscription: normalizeSubscriptionStatus(data.subscription),
    };
  } catch {
    return {
      ok: false,
      errorUz: 'Server bilan bog‘lanib bo‘lmadi. Internetni tekshiring.',
    };
  }
}
