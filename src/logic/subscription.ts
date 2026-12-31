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
export const TARGET_RECEIPT_BYTES = 500 * 1024; // 500 KB target after compression
export const MAX_RECEIPT_UPLOAD_BYTES = 2 * 1024 * 1024; // 2 MB hard upload cap
export const MAX_RAW_RECEIPT_INPUT_BYTES = 15 * 1024 * 1024; // 15 MB phone photo input cap
export const SUBSCRIPTION_ACTIVATED_SEEN_KEY = 'alifbo_sub_activated_seen_expires_v1';
export const SUBSCRIPTION_CACHE_STORAGE_KEY = 'alifbo_subscription_cache_v1';
const GUEST_TRIAL_USER_ID = 'guest_trial';

export interface CachedSubscriptionRecord {
  version: 1;
  userId: string;
  active: boolean;
  plan: SubscriptionPlanId | null;
  expiresAt: string | null;
  pendingRequest: SubscriptionPendingRequest | null;
  checkedAt: string;
}

export type SubscriptionStatusFetchResult =
  | { kind: 'ok'; status: SubscriptionStatus }
  | { kind: 'unauthorized' }
  | { kind: 'transient_error'; httpStatus?: number; reason: string };

function resolveStorage(storage?: Storage | null): Storage | null {
  if (storage !== undefined) return storage;
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function isCacheableUserId(userId: string | null | undefined): userId is string {
  return typeof userId === 'string' && userId.trim().length > 0 && userId !== GUEST_TRIAL_USER_ID;
}

export function isSubscriptionEffectivelyActive(
  status: SubscriptionStatus,
  nowMs: number = Date.now(),
): boolean {
  if (!status.isActive || !status.expiresAt) return false;
  const expiresMs = Date.parse(status.expiresAt);
  return Number.isFinite(expiresMs) && expiresMs > nowMs;
}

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

export function normalizeSubscriptionStatus(
  raw: unknown,
  nowMs: number = Date.now(),
): SubscriptionStatus {
  if (!raw || typeof raw !== 'object') {
    return EMPTY_SUBSCRIPTION_STATUS;
  }
  const obj = raw as Record<string, unknown>;
  const expiresAt = typeof obj.expiresAt === 'string' && obj.expiresAt ? obj.expiresAt : null;
  const expiresMs = expiresAt ? Date.parse(expiresAt) : Number.NaN;
  const isActive = Boolean(obj.isActive) && Number.isFinite(expiresMs) && expiresMs > nowMs;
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

export function clearVerifiedSubscriptionCache(storage?: Storage | null): void {
  const ls = resolveStorage(storage);
  if (!ls) return;
  try {
    ls.removeItem(SUBSCRIPTION_CACHE_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function writeVerifiedSubscriptionCache(
  userId: string | null | undefined,
  status: SubscriptionStatus,
  options?: { storage?: Storage | null; nowMs?: number },
): void {
  const ls = resolveStorage(options?.storage);
  if (!ls) return;
  if (!isCacheableUserId(userId)) {
    clearVerifiedSubscriptionCache(ls);
    return;
  }
  const nowMs = options?.nowMs ?? Date.now();
  const normalized = normalizeSubscriptionStatus(status, nowMs);
  const record: CachedSubscriptionRecord = {
    version: 1,
    userId,
    active: normalized.isActive,
    plan: normalized.planId,
    expiresAt: normalized.expiresAt,
    pendingRequest: normalized.pendingRequest,
    checkedAt: new Date(nowMs).toISOString(),
  };
  try {
    ls.setItem(SUBSCRIPTION_CACHE_STORAGE_KEY, JSON.stringify(record));
  } catch {
    // Ignore storage quota errors
  }
}

export function readVerifiedSubscriptionCache(
  userId: string | null | undefined,
  options?: { storage?: Storage | null; nowMs?: number },
): SubscriptionStatus | null {
  if (!isCacheableUserId(userId)) return null;
  const ls = resolveStorage(options?.storage);
  if (!ls) return null;
  let raw: string | null = null;
  try {
    raw = ls.getItem(SUBSCRIPTION_CACHE_STORAGE_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as Partial<CachedSubscriptionRecord> | null;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      parsed.version !== 1 ||
      typeof parsed.userId !== 'string' ||
      parsed.userId !== userId
    ) {
      return null;
    }
    const nowMs = options?.nowMs ?? Date.now();
    const normalized = normalizeSubscriptionStatus(
      {
        isActive: parsed.active,
        planId: parsed.plan,
        expiresAt: parsed.expiresAt,
        pendingRequest: parsed.pendingRequest ?? null,
      },
      nowMs,
    );
    if (parsed.active && !normalized.isActive) {
      // Cached subscription genuinely expired — update persisted cache immediately
      writeVerifiedSubscriptionCache(userId, normalized, { storage: ls, nowMs });
    }
    return normalized;
  } catch {
    return null;
  }
}

export function hydrateInitialSubscriptionStatus(
  account: { id: string; isGuest?: boolean } | null | undefined,
  options?: { storage?: Storage | null; nowMs?: number },
): SubscriptionStatus {
  if (!account || account.isGuest || !isCacheableUserId(account.id)) {
    return EMPTY_SUBSCRIPTION_STATUS;
  }
  return readVerifiedSubscriptionCache(account.id, options) ?? EMPTY_SUBSCRIPTION_STATUS;
}

export interface SubscriptionSyncController {
  getActiveUserId: () => string | null;
  getSequence: () => number;
  bindUser: (
    userId: string | null | undefined,
    options?: { storage?: Storage | null },
  ) => { userChanged: boolean; seq: number };
  beginRequest: (userId: string | null | undefined) => number | null;
  commitDirect: (
    userId: string,
    rawStatus: unknown,
    options?: { storage?: Storage | null; nowMs?: number },
  ) => { status: SubscriptionStatus; seq: number };
  resolveRequest: (params: {
    seq: number;
    userId: string;
    currentStatus: SubscriptionStatus;
    result: SubscriptionStatusFetchResult;
    storage?: Storage | null;
    nowMs?: number;
  }) => { applied: boolean; status: SubscriptionStatus };
  reset: (options?: { storage?: Storage | null }) => number;
}

export function createSubscriptionSyncController(
  initialUserId?: string | null,
): SubscriptionSyncController {
  let activeUserId: string | null = isCacheableUserId(initialUserId) ? initialUserId : null;
  let seq = 0;

  return {
    getActiveUserId: () => activeUserId,
    getSequence: () => seq,

    bindUser(userId, options) {
      const nextId = isCacheableUserId(userId) ? userId : null;
      const userChanged = activeUserId !== nextId;
      if (userChanged) {
        seq += 1;
        activeUserId = nextId;
        clearVerifiedSubscriptionCache(options?.storage);
      }
      return { userChanged, seq };
    },

    beginRequest(userId) {
      if (!isCacheableUserId(userId)) return null;
      if (activeUserId !== userId) {
        activeUserId = userId;
      }
      seq += 1;
      return seq;
    },

    commitDirect(userId, rawStatus, options) {
      const nowMs = options?.nowMs ?? Date.now();
      seq += 1;
      if (!isCacheableUserId(userId)) {
        activeUserId = null;
        clearVerifiedSubscriptionCache(options?.storage);
        return { status: EMPTY_SUBSCRIPTION_STATUS, seq };
      }
      if (activeUserId && activeUserId !== userId) {
        clearVerifiedSubscriptionCache(options?.storage);
      }
      activeUserId = userId;
      const status = normalizeSubscriptionStatus(rawStatus, nowMs);
      writeVerifiedSubscriptionCache(userId, status, { storage: options?.storage, nowMs });
      return { status, seq };
    },

    resolveRequest({ seq: reqSeq, userId, currentStatus, result, storage, nowMs = Date.now() }) {
      if (reqSeq !== seq || !activeUserId || activeUserId !== userId) {
        return { applied: false, status: currentStatus };
      }

      if (result.kind === 'ok') {
        const normalized = normalizeSubscriptionStatus(result.status, nowMs);
        writeVerifiedSubscriptionCache(userId, normalized, { storage, nowMs });
        return { applied: true, status: normalized };
      }

      if (result.kind === 'unauthorized') {
        clearVerifiedSubscriptionCache(storage);
        return { applied: true, status: EMPTY_SUBSCRIPTION_STATUS };
      }

      // Transient error (offline, timeout, 5xx, dbConfigured: false): NEVER lock an unexpired verified subscription.
      const revalidatedCurrent = normalizeSubscriptionStatus(currentStatus, nowMs);
      if (currentStatus.isActive && !revalidatedCurrent.isActive) {
        writeVerifiedSubscriptionCache(userId, revalidatedCurrent, { storage, nowMs });
        return { applied: true, status: revalidatedCurrent };
      }
      return { applied: false, status: currentStatus };
    },

    reset(options) {
      seq += 1;
      activeUserId = null;
      clearVerifiedSubscriptionCache(options?.storage);
      return seq;
    },
  };
}

function encodeCanvasAsJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), 'image/jpeg', quality);
    } catch {
      resolve(null);
    }
  });
}

function drawScaledToCanvas(
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  maxDim: number,
): HTMLCanvasElement | null {
  let w = Math.max(1, srcW);
  let h = Math.max(1, srcH);
  if (w > maxDim || h > maxDim) {
    const scale = Math.min(maxDim / w, maxDim / h);
    w = Math.max(1, Math.round(w * scale));
    h = Math.max(1, Math.round(h * scale));
  }
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(source, 0, 0, w, h);
  return canvas;
}

async function decodeImageSource(
  file: Blob,
): Promise<{ source: CanvasImageSource; width: number; height: number; cleanup: () => void } | null> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close?.(),
      };
    } catch {
      // Fall back to HTMLImageElement
    }
  }

  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    const timer = window.setTimeout(() => {
      URL.revokeObjectURL(url);
      resolve(null);
    }, 10_000);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve({
        source: img,
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        cleanup: () => URL.revokeObjectURL(url),
      });
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });
}

/**
 * Aggressively downscale and compress phone receipt photos (2–15 MB) client-side:
 * - Pass 1: max 1280px, JPEG quality 0.72
 * - Pass 2 (if > 500 KB): max 1280px, JPEG quality 0.55
 * - Pass 3 (if still > 500 KB): max 960px, JPEG quality 0.55
 * Guarantees fast mobile uploads well under Vercel's payload limits.
 */
export async function compressReceiptImage(file: Blob): Promise<Blob> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return file;
  }
  if (file.size <= TARGET_RECEIPT_BYTES && (file.type === 'image/jpeg' || file.type === 'image/webp')) {
    return file;
  }

  const decoded = await decodeImageSource(file);
  if (!decoded) {
    return file;
  }

  try {
    const passes: Array<{ maxDim: number; quality: number }> = [
      { maxDim: 1280, quality: 0.72 },
      { maxDim: 1280, quality: 0.55 },
      { maxDim: 960, quality: 0.55 },
    ];
    let bestBlob: Blob | null = null;
    for (const pass of passes) {
      const canvas = drawScaledToCanvas(decoded.source, decoded.width, decoded.height, pass.maxDim);
      if (!canvas) break;
      const encoded = await encodeCanvasAsJpeg(canvas, pass.quality);
      if (encoded && (!bestBlob || encoded.size < bestBlob.size)) {
        bestBlob = encoded;
      }
      if (bestBlob && bestBlob.size <= TARGET_RECEIPT_BYTES) {
        break;
      }
    }
    if (bestBlob && (bestBlob.size < file.size || file.size > TARGET_RECEIPT_BYTES)) {
      return bestBlob;
    }
    return file;
  } finally {
    decoded.cleanup();
  }
}

/** Map HTTP status codes (including non-JSON platform errors like Vercel 413) to clear Uzbek messages. */
export function mapReceiptHttpErrorToUz(status: number, serverErrorUz?: string | null): string {
  const cleanServerMsg = typeof serverErrorUz === 'string' ? serverErrorUz.trim() : '';
  if (cleanServerMsg) {
    return cleanServerMsg;
  }
  if (status === 413) {
    return 'Rasm hajmi juda katta (413). Iltimos, kichikroq skrinshot yuklang.';
  }
  if (status === 401) {
    return 'Sessiya muddati tugagan (401). Qaytadan hisobingizga kiring.';
  }
  if (status === 403) {
    return 'So‘rov rad etildi (403). Sahifani yangilab qayta urinib ko‘ring.';
  }
  if (status === 400) {
    return 'Chek rasmi yoki ma’lumoti noto‘g‘ri formatda (400). Boshqa rasm tanlab ko‘ring.';
  }
  if (status === 429) {
    return 'Juda ko‘p chek yuborildi (429). Biroz kutib qaytadan urinib ko‘ring.';
  }
  if (status === 502 || status === 503 || status === 504) {
    return `Server yoki Telegram vaqtincha band (${status}). Birozdan so‘ng qayta urinib ko‘ring yoki @dasturchiotabek ga yozing.`;
  }
  if (status >= 500) {
    return `Serverda ichki xatolik yuz berdi (${status}). Qayta urinib ko‘ring yoki @dasturchiotabek ga yozing.`;
  }
  return `Chekni yuborishda xatolik yuz berdi (${status}). Qaytadan urinib ko‘ring.`;
}

export async function fetchSubscriptionStatusDetailed(options?: {
  timeoutMs?: number;
  nowMs?: number;
}): Promise<SubscriptionStatusFetchResult> {
  const timeoutMs = options?.timeoutMs ?? 10_000;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timerId =
    controller && timeoutMs > 0 ? setTimeout(() => controller.abort(), timeoutMs) : null;

  try {
    const res = await fetch('/api/notifications?action=subscription-status', {
      credentials: 'include',
      cache: 'no-store',
      signal: controller?.signal,
    });
    if (res.status === 401) {
      return { kind: 'unauthorized' };
    }
    if (!res.ok) {
      return { kind: 'transient_error', httpStatus: res.status, reason: `http_${res.status}` };
    }
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      dbConfigured?: boolean;
      subscription?: unknown;
    } | null;
    if (
      !data ||
      !data.ok ||
      data.dbConfigured === false ||
      !data.subscription ||
      typeof data.subscription !== 'object'
    ) {
      return { kind: 'transient_error', httpStatus: res.status, reason: 'invalid_payload' };
    }
    return {
      kind: 'ok',
      status: normalizeSubscriptionStatus(data.subscription, options?.nowMs),
    };
  } catch (err) {
    const reason = err instanceof Error && err.name === 'AbortError' ? 'timeout' : 'network_error';
    return { kind: 'transient_error', reason };
  } finally {
    if (timerId !== null) {
      clearTimeout(timerId);
    }
  }
}

export async function fetchSubscriptionStatusApi(): Promise<SubscriptionStatus | null> {
  const res = await fetchSubscriptionStatusDetailed();
  return res.kind === 'ok' ? res.status : null;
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
  file: Blob;
  promoCode?: string | null;
}): Promise<
  | { ok: true; requestId: string; amountUzs: number; subscription: SubscriptionStatus }
  | { ok: false; code?: string; errorUz: string }
> {
  try {
    const preparedBlob =
      params.file.size <= TARGET_RECEIPT_BYTES &&
      (params.file.type === 'image/jpeg' || params.file.type === 'image/webp')
        ? params.file
        : await compressReceiptImage(params.file);
    if (preparedBlob.size > MAX_RECEIPT_UPLOAD_BYTES) {
      return {
        ok: false,
        code: 'file_too_large',
        errorUz: 'Rasm hajmi siqilgandan keyin ham 2 MB dan katta. Iltimos, skrinshot olib yuklang.',
      };
    }

    const form = new FormData();
    form.set('planId', params.planId);
    if (params.promoCode) {
      form.set('promoCode', params.promoCode);
    }
    const ext =
      preparedBlob.type === 'image/png'
        ? 'png'
        : preparedBlob.type === 'image/webp'
          ? 'webp'
          : 'jpg';
    form.set('receipt', preparedBlob, `chek.${ext}`);

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId =
      controller && typeof window !== 'undefined'
        ? window.setTimeout(() => controller.abort(), 25_000)
        : null;

    let res: Response;
    try {
      res = await fetch('/api/notifications?action=subscription-receipt', {
        method: 'POST',
        credentials: 'include',
        body: form,
        signal: controller?.signal,
      });
    } finally {
      if (timeoutId !== null) {
        window.clearTimeout(timeoutId);
      }
    }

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
        code: data?.code ?? `http_${res.status}`,
        errorUz: mapReceiptHttpErrorToUz(res.status, data?.errorUz),
      };
    }

    return {
      ok: true,
      requestId: data.requestId,
      amountUzs: typeof data.amountUzs === 'number' ? data.amountUzs : 0,
      subscription: normalizeSubscriptionStatus(data.subscription),
    };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return {
        ok: false,
        code: 'timeout',
        errorUz: 'Yuklash vaqti tugadi. Internet tezligini tekshirib qaytadan urinib ko‘ring.',
      };
    }
    return {
      ok: false,
      code: 'network_error',
      errorUz: 'Server bilan bog‘lanib bo‘lmadi. Internetni tekshiring.',
    };
  }
}
