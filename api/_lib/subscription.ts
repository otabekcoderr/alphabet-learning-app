import { randomUUID } from 'node:crypto';
import { formatAccountPublicId } from './crypto.js';
import { ensureSchema, getSql, isDbConfigured, type UserRow } from './db.js';
import type { TelegramInlineButton } from './telegramBot.js';

export type SubscriptionPlanId = '1m' | '3m' | '6m';

export interface SubscriptionPlanDef {
  id: SubscriptionPlanId;
  titleUz: string;
  durationDays: number;
  amountUzs: number;
  savingsPct: number;
}

export const SUBSCRIPTION_PLANS: Record<SubscriptionPlanId, SubscriptionPlanDef> = {
  '1m': {
    id: '1m',
    titleUz: '1 oylik',
    durationDays: 30,
    amountUzs: 29_000,
    savingsPct: 0,
  },
  '3m': {
    id: '3m',
    titleUz: '3 oylik',
    durationDays: 90,
    amountUzs: 69_000,
    savingsPct: 20,
  },
  '6m': {
    id: '6m',
    titleUz: '6 oylik',
    durationDays: 180,
    amountUzs: 119_000,
    savingsPct: 32,
  },
};

export const DEFAULT_SUBSCRIPTION_ADMIN_ID = '7746735371';
export const MAX_RECEIPT_BYTES = 2 * 1024 * 1024; // 2 MB

export interface SubscriptionPendingRequestDto {
  id: string;
  planId: SubscriptionPlanId;
  amountUzs: number;
  promoCode: string | null;
  discountPercent: number;
  createdAt: string;
}

export interface SubscriptionSummaryDto {
  isActive: boolean;
  planId: SubscriptionPlanId | null;
  expiresAt: string | null;
  pendingRequest: SubscriptionPendingRequestDto | null;
}

export interface PromoCodeRow {
  code: string;
  discount_percent: number;
  active: boolean;
  uses_count: number;
  created_by: string | null;
  created_at: string | Date;
  updated_at: string | Date;
}

export interface SubscriptionRequestRow {
  id: string;
  user_id: string;
  plan_id: string;
  amount_uzs: number;
  duration_days: number;
  promo_code: string | null;
  discount_percent: number;
  status: string;
  telegram_file_id: string | null;
  telegram_message_id: string | number | null;
  created_at: string | Date;
  reviewed_at: string | Date | null;
  reviewed_by: string | null;
}

export function isSubscriptionPlanId(value: unknown): value is SubscriptionPlanId {
  return value === '1m' || value === '3m' || value === '6m';
}

export function normalizePromoCode(raw: string): string {
  return (raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 24);
}

export function isValidPromoCodeFormat(code: string): boolean {
  return /^[A-Z0-9_-]{3,24}$/.test(code);
}

export function calculateDiscountedAmountUzs(
  baseAmountUzs: number,
  discountPercent: number,
): number {
  const safeBase = Math.max(0, Math.round(baseAmountUzs));
  const safePct = Number.isFinite(discountPercent)
    ? Math.min(95, Math.max(0, Math.round(discountPercent)))
    : 0;
  return Math.max(0, Math.round((safeBase * (100 - safePct)) / 100));
}

export function formatUzsAmount(amount: number): string {
  return Math.max(0, Math.round(amount))
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

export function getAuthorizedAdminIds(): Set<string> {
  const ids = new Set<string>([DEFAULT_SUBSCRIPTION_ADMIN_ID]);
  const rawList = [
    process.env.TELEGRAM_ADMIN_CHAT_ID || '',
    process.env.TELEGRAM_CHAT_ID || '',
  ];
  for (const raw of rawList) {
    for (const part of raw.split(',')) {
      const clean = part.trim();
      if (clean) ids.add(clean);
    }
  }
  return ids;
}

export function getPrimaryAdminChatId(): string {
  return (
    process.env.TELEGRAM_ADMIN_CHAT_ID?.trim() ||
    process.env.TELEGRAM_CHAT_ID?.trim() ||
    DEFAULT_SUBSCRIPTION_ADMIN_ID
  );
}

export function isAuthorizedTelegramAdmin(
  fromId: number | string | undefined,
  chatId?: number | string | undefined,
): boolean {
  const allowed = getAuthorizedAdminIds();
  if (fromId !== undefined && allowed.has(String(fromId))) {
    return true;
  }
  if (chatId !== undefined && allowed.has(String(chatId))) {
    return true;
  }
  return false;
}

/** Strict positive Telegram user ID check for Web Admin & Mini App auth. */
export function isAuthorizedAdminTelegramUserId(
  telegramUserId: number | string | null | undefined,
): boolean {
  if (telegramUserId === null || telegramUserId === undefined) return false;
  const clean = String(telegramUserId).trim();
  if (!/^\d+$/.test(clean)) return false;
  const allowed = getAuthorizedAdminIds();
  return allowed.has(clean);
}

export function detectReceiptImageFormat(
  buf: Buffer,
): { ext: 'jpg' | 'png' | 'webp'; mime: 'image/jpeg' | 'image/png' | 'image/webp' } | null {
  if (!buf || buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { ext: 'png', mime: 'image/png' };
  }
  // WEBP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: 'webp', mime: 'image/webp' };
  }
  return null;
}

export function buildUserSubscriptionFromRow(
  row: Pick<UserRow, 'subscription_plan' | 'subscription_expires_at'>,
  pendingRow?: SubscriptionRequestRow | null,
  nowMs: number = Date.now(),
): SubscriptionSummaryDto {
  const rawExpires = row.subscription_expires_at;
  const expiresAt =
    rawExpires instanceof Date
      ? rawExpires.toISOString()
      : typeof rawExpires === 'string' && rawExpires.trim()
        ? rawExpires
        : null;
  const expiresMs = expiresAt ? Date.parse(expiresAt) : Number.NaN;
  const isActive = Number.isFinite(expiresMs) && expiresMs > nowMs;
  const planId = isSubscriptionPlanId(row.subscription_plan) ? row.subscription_plan : null;

  const pendingRequest: SubscriptionPendingRequestDto | null =
    pendingRow && isSubscriptionPlanId(pendingRow.plan_id)
      ? {
          id: pendingRow.id,
          planId: pendingRow.plan_id,
          amountUzs: pendingRow.amount_uzs,
          promoCode: pendingRow.promo_code ?? null,
          discountPercent: Number.isFinite(pendingRow.discount_percent)
            ? pendingRow.discount_percent
            : 0,
          createdAt:
            pendingRow.created_at instanceof Date
              ? pendingRow.created_at.toISOString()
              : String(pendingRow.created_at),
        }
      : null;

  return {
    isActive,
    planId: isActive ? planId : null,
    expiresAt: isActive ? expiresAt : null,
    pendingRequest,
  };
}

export async function fetchUserSubscriptionSummaryForRow(
  userId: string,
  row: Partial<Pick<UserRow, 'subscription_plan' | 'subscription_expires_at'>>,
): Promise<SubscriptionSummaryDto> {
  const safeRow: Pick<UserRow, 'subscription_plan' | 'subscription_expires_at'> = {
    subscription_plan: row?.subscription_plan ?? null,
    subscription_expires_at: row?.subscription_expires_at ?? null,
  };
  if (!isDbConfigured()) {
    return buildUserSubscriptionFromRow(safeRow, null);
  }
  await ensureSchema();
  const sql = getSql();
  const pendingRows = (await sql`
    SELECT *
    FROM subscription_requests
    WHERE user_id = ${userId} AND status = 'pending'
    ORDER BY created_at DESC
    LIMIT 1
  `) as SubscriptionRequestRow[] | undefined;

  const pendingRow = Array.isArray(pendingRows) ? (pendingRows[0] ?? null) : null;
  return buildUserSubscriptionFromRow(safeRow, pendingRow);
}

export async function fetchUserSubscriptionSummary(
  userId: string,
): Promise<SubscriptionSummaryDto | null> {
  if (!isDbConfigured()) return null;
  await ensureSchema();
  const sql = getSql();
  const userRows = (await sql`
    SELECT subscription_plan, subscription_expires_at
    FROM users
    WHERE id = ${userId}
    LIMIT 1
  `) as Array<Pick<UserRow, 'subscription_plan' | 'subscription_expires_at'>>;
  const user = userRows[0];
  if (!user) return null;

  return fetchUserSubscriptionSummaryForRow(userId, user);
}

export async function lookupActivePromoCode(
  rawCode: string,
): Promise<{ code: string; discountPercent: number } | null> {
  const code = normalizePromoCode(rawCode);
  if (!isValidPromoCodeFormat(code) || !isDbConfigured()) {
    return null;
  }
  await ensureSchema();
  const sql = getSql();
  const rows = (await sql`
    SELECT code, discount_percent
    FROM promo_codes
    WHERE code = ${code} AND active = TRUE
    LIMIT 1
  `) as Array<{ code: string; discount_percent: number }>;
  const row = rows[0];
  if (!row) return null;
  return {
    code: row.code,
    discountPercent: Math.min(95, Math.max(1, Math.round(row.discount_percent))),
  };
}

export async function upsertPromoCode(params: {
  rawCode: string;
  discountPercent: number;
  createdBy: string;
}): Promise<{ ok: true; code: string; discountPercent: number } | { ok: false; errorUz: string }> {
  const code = normalizePromoCode(params.rawCode);
  if (!isValidPromoCodeFormat(code)) {
    return {
      ok: false,
      errorUz: 'Promokod 3–24 ta harf/raqamdan iborat bo‘lishi kerak (masalan: YANGIYIL20).',
    };
  }
  const pct = Math.round(params.discountPercent);
  if (!Number.isFinite(pct) || pct < 1 || pct > 95) {
    return {
      ok: false,
      errorUz: 'Chegirma foizi 1 dan 95 gacha bo‘lishi kerak.',
    };
  }
  if (!isDbConfigured()) {
    return { ok: false, errorUz: "Ma’lumotlar bazasi ulanmagan." };
  }
  await ensureSchema();
  const sql = getSql();
  await sql`
    INSERT INTO promo_codes (code, discount_percent, active, created_by, created_at, updated_at)
    VALUES (${code}, ${pct}, TRUE, ${params.createdBy}, NOW(), NOW())
    ON CONFLICT (code)
    DO UPDATE SET
      discount_percent = EXCLUDED.discount_percent,
      active = TRUE,
      updated_at = NOW()
  `;
  return { ok: true, code, discountPercent: pct };
}

export async function deactivatePromoCode(
  rawCode: string,
): Promise<{ ok: true; code: string; found: boolean } | { ok: false; errorUz: string }> {
  const code = normalizePromoCode(rawCode);
  if (!isValidPromoCodeFormat(code)) {
    return { ok: false, errorUz: 'Promokod formati noto‘g‘ri.' };
  }
  if (!isDbConfigured()) {
    return { ok: false, errorUz: "Ma’lumotlar bazasi ulanmagan." };
  }
  await ensureSchema();
  const sql = getSql();
  const rows = (await sql`
    UPDATE promo_codes
    SET active = FALSE, updated_at = NOW()
    WHERE code = ${code}
    RETURNING code
  `) as Array<{ code: string }>;
  return { ok: true, code, found: rows.length > 0 };
}

export async function listActivePromoCodes(): Promise<PromoCodeRow[]> {
  if (!isDbConfigured()) return [];
  await ensureSchema();
  const sql = getSql();
  return (await sql`
    SELECT *
    FROM promo_codes
    WHERE active = TRUE
    ORDER BY created_at DESC
    LIMIT 30
  `) as PromoCodeRow[];
}

export async function listAllPromoCodes(): Promise<PromoCodeRow[]> {
  if (!isDbConfigured()) return [];
  await ensureSchema();
  const sql = getSql();
  return (await sql`
    SELECT *
    FROM promo_codes
    ORDER BY active DESC, created_at DESC
    LIMIT 50
  `) as PromoCodeRow[];
}

export async function setPromoCodeActive(
  rawCode: string,
  active: boolean,
): Promise<{ ok: true; code: string; active: boolean; found: boolean } | { ok: false; errorUz: string }> {
  const code = normalizePromoCode(rawCode);
  if (!isValidPromoCodeFormat(code)) {
    return { ok: false, errorUz: 'Promokod formati noto‘g‘ri.' };
  }
  if (!isDbConfigured()) {
    return { ok: false, errorUz: "Ma’lumotlar bazasi ulanmagan." };
  }
  await ensureSchema();
  const sql = getSql();
  const rows = (await sql`
    UPDATE promo_codes
    SET active = ${active}, updated_at = NOW()
    WHERE code = ${code}
    RETURNING code, active
  `) as Array<{ code: string; active: boolean }>;
  return { ok: true, code, active, found: rows.length > 0 };
}

export interface PendingSubscriptionSummaryRow {
  id: string;
  plan_id: string;
  amount_uzs: number;
  duration_days: number;
  promo_code: string | null;
  created_at: string | Date;
  public_id: string | null;
  child_name: string | null;
}

export async function listPendingSubscriptionRequests(
  limit = 8,
): Promise<PendingSubscriptionSummaryRow[]> {
  if (!isDbConfigured()) return [];
  await ensureSchema();
  const sql = getSql();
  const safeLimit = Math.min(20, Math.max(1, Math.round(limit)));
  return (await sql`
    SELECT
      sr.id,
      sr.plan_id,
      sr.amount_uzs,
      sr.duration_days,
      sr.promo_code,
      sr.created_at,
      u.public_id,
      u.child_name
    FROM subscription_requests sr
    LEFT JOIN users u ON u.id = sr.user_id
    WHERE sr.status = 'pending'
    ORDER BY sr.created_at DESC
    LIMIT ${safeLimit}
  `) as PendingSubscriptionSummaryRow[];
}

export async function sendTelegramPhotoToAdmin(params: {
  botToken: string;
  chatId: string;
  photoBuf: Buffer;
  filename: string;
  mime: string;
  captionHtml: string;
  inlineKeyboard: TelegramInlineButton[][];
}): Promise<{
  ok: boolean;
  fileId: string | null;
  messageId: number | null;
  status?: number;
  errorDescription?: string;
}> {
  try {
    const safeTokenPath = params.botToken.split(':').map(encodeURIComponent).join(':');
    const form = new FormData();
    form.set('chat_id', params.chatId);
    form.set('caption', params.captionHtml);
    form.set('parse_mode', 'HTML');
    form.set('reply_markup', JSON.stringify({ inline_keyboard: params.inlineKeyboard }));
    const uint8 = new Uint8Array(params.photoBuf);
    form.set('photo', new Blob([uint8], { type: params.mime }), params.filename);

    const resp = await fetch(`https://api.telegram.org/bot${safeTokenPath}/sendPhoto`, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(15_000),
    });
    const json = (await resp.json().catch(() => null)) as {
      ok?: boolean;
      description?: string;
      result?: {
        message_id?: number;
        photo?: Array<{ file_id?: string }>;
      };
    } | null;
    if (!resp.ok || !json?.ok) {
      const desc = json?.description || `HTTP ${resp.status}`;
      console.error('Telegram sendPhoto failed:', resp.status, desc);
      return {
        ok: false,
        fileId: null,
        messageId: null,
        status: resp.status,
        errorDescription: desc,
      };
    }
    const photos = json.result?.photo ?? [];
    const largest = photos.length > 0 ? photos[photos.length - 1] : undefined;
    return {
      ok: true,
      fileId: largest?.file_id ?? null,
      messageId: typeof json.result?.message_id === 'number' ? json.result.message_id : null,
      status: resp.status,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'network_error';
    console.error('Telegram sendPhoto exception:', msg);
    return { ok: false, fileId: null, messageId: null, errorDescription: msg };
  }
}

export async function clearTelegramInlineKeyboard(
  botToken: string,
  chatId: number | string,
  messageId: number,
): Promise<void> {
  try {
    const safeTokenPath = botToken.split(':').map(encodeURIComponent).join(':');
    await fetch(`https://api.telegram.org/bot${safeTokenPath}/editMessageReplyMarkup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        message_id: messageId,
        reply_markup: { inline_keyboard: [] },
      }),
      signal: AbortSignal.timeout(4000),
    });
  } catch {
    // Best-effort markup cleanup
  }
}

export async function reviewSubscriptionRequest(params: {
  requestId: string;
  decision: 'approved' | 'rejected';
  reviewerId: string;
}): Promise<
  | {
      ok: true;
      request: SubscriptionRequestRow;
      user: UserRow | null;
    }
  | { ok: false; reason: 'db_unconfigured' | 'already_processed_or_not_found' }
> {
  if (!isDbConfigured()) {
    return { ok: false, reason: 'db_unconfigured' };
  }
  await ensureSchema();
  const sql = getSql();

  const updatedReqs = (await sql`
    UPDATE subscription_requests
    SET
      status = ${params.decision},
      reviewed_at = NOW(),
      reviewed_by = ${params.reviewerId}
    WHERE id = ${params.requestId} AND status = 'pending'
    RETURNING *
  `) as SubscriptionRequestRow[];

  const req = updatedReqs[0];
  if (!req) {
    return { ok: false, reason: 'already_processed_or_not_found' };
  }

  let user: UserRow | null = null;
  if (params.decision === 'approved') {
    const updatedUsers = (await sql`
      UPDATE users
      SET
        subscription_plan = ${req.plan_id},
        subscription_expires_at = GREATEST(COALESCE(subscription_expires_at, NOW()), NOW()) + (${req.duration_days} * INTERVAL '1 day'),
        subscription_updated_at = NOW(),
        updated_at = NOW()
      WHERE id = ${req.user_id}
      RETURNING *
    `) as UserRow[];
    user = updatedUsers[0] ?? null;

    if (req.promo_code) {
      await sql`
        UPDATE promo_codes
        SET uses_count = uses_count + 1, updated_at = NOW()
        WHERE code = ${req.promo_code}
      `;
    }

    await sql`
      INSERT INTO parent_notifications (id, user_id, kind, title_uz, body_uz)
      VALUES (
        ${`notif_${randomUUID()}`},
        ${req.user_id},
        'subscription_approved',
        'Obunangiz faollashtirildi!',
        ${`${req.duration_days} kunlik ZukkoKids obunangiz tasdiqlandi. Barcha 5 ta olam va o‘yinlar ochildi!`}
      )
    `;
  } else {
    const fetchedUsers = (await sql`
      SELECT * FROM users WHERE id = ${req.user_id} LIMIT 1
    `) as UserRow[];
    user = fetchedUsers[0] ?? null;

    await sql`
      INSERT INTO parent_notifications (id, user_id, kind, title_uz, body_uz)
      VALUES (
        ${`notif_${randomUUID()}`},
        ${req.user_id},
        'subscription_rejected',
        'To‘lov cheki tasdiqlanmadi',
        'Yuborilgan chek tasdiqlanmadi. Iltimos, aniqroq chek yuklang yoki @dasturchiotabek ga yozing.'
      )
    `;
  }

  return { ok: true, request: req, user };
}

export async function grantSubscriptionByPublicId(params: {
  publicIdRaw: string;
  durationDays: number;
  reviewerId: string;
}): Promise<
  | { ok: true; user: UserRow; formattedPublicId: string }
  | { ok: false; errorUz: string }
> {
  const digits = (params.publicIdRaw || '').replace(/\D/g, '');
  if (!/^\d{8}$/.test(digits)) {
    return { ok: false, errorUz: '8 xonali foydalanuvchi ID kiriting (masalan: 48291034).' };
  }
  const days = Math.round(params.durationDays);
  if (!Number.isFinite(days) || days < 1 || days > 3650) {
    return { ok: false, errorUz: 'Kunlar soni 1 dan 3650 gacha bo‘lishi kerak.' };
  }
  if (!isDbConfigured()) {
    return { ok: false, errorUz: "Ma’lumotlar bazasi ulanmagan." };
  }

  await ensureSchema();
  const sql = getSql();
  const planId: SubscriptionPlanId = days >= 150 ? '6m' : days >= 75 ? '3m' : '1m';

  const updatedUsers = (await sql`
    UPDATE users
    SET
      subscription_plan = ${planId},
      subscription_expires_at = GREATEST(COALESCE(subscription_expires_at, NOW()), NOW()) + (${days} * INTERVAL '1 day'),
      subscription_updated_at = NOW(),
      updated_at = NOW()
    WHERE public_id = ${digits}
    RETURNING *
  `) as UserRow[];

  const user = updatedUsers[0];
  if (!user) {
    return {
      ok: false,
      errorUz: `ID ${formatAccountPublicId(digits)} bo‘yicha foydalanuvchi topilmadi.`,
    };
  }

  await sql`
    INSERT INTO parent_notifications (id, user_id, kind, title_uz, body_uz)
    VALUES (
      ${`notif_${randomUUID()}`},
      ${user.id},
      'subscription_approved',
      'Obunangiz faollashtirildi!',
      ${`Admin tomonidan ${days} kunlik ZukkoKids obunasi faollashtirildi. Barcha 5 ta olam ochildi!`}
    )
  `;

  return {
    ok: true,
    user,
    formattedPublicId: formatAccountPublicId(digits),
  };
}
