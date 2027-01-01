import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { formatAccountPublicId } from './_lib/crypto.js';
import { ensureSchema, ensureUserPublicId, getSql, isDbConfigured, type UserRow } from './_lib/db.js';
import {
  calculateDiscountedAmountUzs,
  detectReceiptImageFormat,
  fetchUserSubscriptionSummary,
  formatUzsAmount,
  getPrimaryAdminChatId,
  isSubscriptionPlanId,
  isValidPromoCodeFormat,
  lookupActivePromoCode,
  MAX_RECEIPT_BYTES,
  normalizePromoCode,
  sendTelegramPhotoToAdmin,
  SUBSCRIPTION_PLANS,
} from './_lib/subscription.js';
import {
  consumeRateLimit,
  getClientIp,
  isAllowedAppOrigin,
  resetMemoryRateLimits,
} from './_lib/rateLimit.js';
import { dbUnavailableResponse, getSessionUserId, jsonResponse } from './_lib/session.js';
import {
  createPendingTelegramLinkSession,
  isTelegramAuthStoreConfigured,
} from './_lib/telegramAuthStore.js';
import {
  createTelegramLoginToken,
  ensureTelegramWebhookRegistered,
  getTashkentDateString,
  getTashkentHour,
  hashTelegramLoginToken,
  isPublicHttpsOrigin,
  resolvePublicAppOrigin,
  resolveTelegramBotUsernameAsync,
  sendTelegramMessageDetailed,
  TELEGRAM_LOGIN_TOKEN_TTL_SEC,
  type TelegramInlineButton,
} from './_lib/telegramBot.js';
import {
  getTashkentWeekday,
  handleCronWeeklyReport,
  handleWeeklyReportTest,
} from './_lib/weeklyReport.js';

interface ParentNotificationRow {
  id: string;
  user_id: string;
  kind: string;
  title_uz: string;
  body_uz: string;
  read_at: string | Date | null;
  created_at: string | Date;
}

interface ReminderCandidateRow {
  id: string;
  telegram_chat_id: string | null;
  child_name: string;
  current_streak_days: number;
  mastered_words_count: number;
  consecutive_missed_reminders: number;
  last_reminded_date: string | null;
}

export function resetAdminAlertRateLimiter(): void {
  resetMemoryRateLimits();
}

export function buildDailyReminderMessageText(): string {
  return (
    '🦊 Assalomu alaykum! Bugun farzandingiz bilan 10 daqiqa o‘qish mashqini bajaramizmi?\n\n' +
    'Zukko tulki yangi harf va so‘zlar bilan kutmoqda!'
  );
}

export function buildDailyReminderKeyboard(appOrigin: string): TelegramInlineButton[][] {
  if (!isPublicHttpsOrigin(appOrigin)) {
    return [];
  }
  const cleanOrigin = appOrigin.replace(/\/+$/, '');
  return [[{ text: '🦊 Mashqni boshlash', web_app: { url: `${cleanOrigin}/?source=tg_reminder` } }]];
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function clampReminderHour(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 19;
  return Math.min(23, Math.max(6, Math.round(raw)));
}

function resolveAction(request: Request): string {
  const url = new URL(request.url);
  const queryAction = (url.searchParams.get('action') || '').trim().toLowerCase();
  if (queryAction) return queryAction;
  if (url.pathname.endsWith('/daily-reminder')) return 'cron-daily-reminder';
  if (url.pathname.endsWith('/weekly-report')) return 'cron-weekly-report';
  if (url.pathname.endsWith('/weekly-report-test')) return 'weekly-report-test';
  if (url.pathname.endsWith('/settings')) return 'settings';
  if (url.pathname.endsWith('/telegram-link')) return 'telegram-link';
  if (url.pathname.endsWith('/telegram-unlink')) return 'telegram-unlink';
  if (url.pathname.endsWith('/admin-alert')) return 'admin-alert';
  if (url.pathname.endsWith('/subscription/status')) return 'subscription-status';
  if (url.pathname.endsWith('/subscription/promo')) return 'subscription-promo';
  if (url.pathname.endsWith('/subscription/receipt')) return 'subscription-receipt';
  return 'list';
}

function isValidCronAuthorization(request: Request): {
  configured: boolean;
  authorized: boolean;
} {
  const cronSecret = process.env.CRON_SECRET?.trim() || '';
  if (!cronSecret) {
    return { configured: false, authorized: false };
  }
  const authHeader = request.headers.get('authorization') || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!bearer) {
    return { configured: true, authorized: false };
  }
  const expectedBuf = Buffer.from(cronSecret, 'utf8');
  const providedBuf = Buffer.from(bearer, 'utf8');
  const authorized =
    expectedBuf.length === providedBuf.length && timingSafeEqual(expectedBuf, providedBuf);
  return { configured: true, authorized };
}

async function handleList(request: Request): Promise<Response> {
  if (!isDbConfigured()) {
    return jsonResponse({
      ok: true,
      dbConfigured: false,
      notifications: [],
      settings: null,
    });
  }

  const userId = getSessionUserId(request);
  if (!userId) {
    return jsonResponse({ ok: false, errorUz: 'Avval tizimga kiring.' }, 401);
  }

  try {
    await ensureSchema();
    const sql = getSql();
    const userRows = (await sql`
      SELECT * FROM users WHERE id = ${userId} LIMIT 1
    `) as UserRow[];
    const user = userRows[0];
    if (!user) {
      return jsonResponse({ ok: false, errorUz: 'Foydalanuvchi topilmadi.' }, 401);
    }

    const notifRows = (await sql`
      SELECT id, user_id, kind, title_uz, body_uz, read_at, created_at
      FROM parent_notifications
      WHERE user_id = ${userId}
      ORDER BY created_at DESC
      LIMIT 20
    `) as ParentNotificationRow[];

    const botUsername = await resolveTelegramBotUsernameAsync(
      process.env.TELEGRAM_BOT_TOKEN?.trim() || '',
    );
    const telegramLinked = Boolean(user.telegram_chat_id || user.telegram_id);
    return jsonResponse({
      ok: true,
      dbConfigured: true,
      notifications: notifRows.map((row) => ({
        id: row.id,
        kind: row.kind,
        titleUz: row.title_uz,
        bodyUz: row.body_uz,
        readAt:
          row.read_at instanceof Date
            ? row.read_at.toISOString()
            : row.read_at
              ? String(row.read_at)
              : null,
        createdAt:
          row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
      })),
      settings: {
        telegramLinked,
        telegramUsername: user.telegram_username ? `@${user.telegram_username}` : null,
        reminderEnabled: Boolean(user.tg_reminder_enabled),
        weeklyReportEnabled: Boolean(user.tg_weekly_report_enabled),
        reminderHour: Number.isFinite(user.tg_reminder_hour) ? user.tg_reminder_hour : 19,
        botBlocked: Boolean(user.tg_bot_blocked),
        botUsername,
      },
    });
  } catch (err) {
    console.error('Notifications list error:', err instanceof Error ? err.message : 'err');
    return jsonResponse({ ok: false, errorUz: "Bildirishnomalarni o‘qishda xatolik." }, 500);
  }
}

async function handleSettings(request: Request): Promise<Response> {
  if (!isAllowedAppOrigin(request)) {
    return jsonResponse({ ok: false, code: 'forbidden_origin', errorUz: 'Ruxsat etilmagan manba.' }, 403);
  }
  if (!isDbConfigured()) {
    return dbUnavailableResponse();
  }

  const userId = getSessionUserId(request);
  if (!userId) {
    return jsonResponse({ ok: false, errorUz: 'Avval tizimga kiring.' }, 401);
  }

  const rl = await consumeRateLimit({
    scope: 'notif_settings_user',
    key: userId,
    limit: 20,
    windowSec: 60,
  });
  if (!rl.allowed) {
    return jsonResponse(
      { ok: false, code: 'rate_limited', errorUz: "Juda ko‘p so‘rov yuborildi. Biroz kuting." },
      429,
      { 'Retry-After': String(rl.retryAfterSec) },
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ ok: false, errorUz: "Noto‘g‘ri JSON formati." }, 400);
  }

  try {
    await ensureSchema();
    const sql = getSql();

    const hasReminderEnabled = typeof body.reminderEnabled === 'boolean';
    const hasWeeklyReportEnabled = typeof body.weeklyReportEnabled === 'boolean';
    const hasReminderHour = typeof body.reminderHour === 'number';
    const nextEnabled = hasReminderEnabled ? (body.reminderEnabled as boolean) : null;
    const nextWeeklyEnabled = hasWeeklyReportEnabled
      ? (body.weeklyReportEnabled as boolean)
      : null;
    const nextHour = hasReminderHour ? clampReminderHour(body.reminderHour) : null;

    const updatedUsers = (await sql`
      UPDATE users
      SET
        tg_reminder_enabled = COALESCE(${nextEnabled}, tg_reminder_enabled),
        tg_weekly_report_enabled = COALESCE(${nextWeeklyEnabled}, tg_weekly_report_enabled),
        tg_reminder_hour = COALESCE(${nextHour}, tg_reminder_hour),
        consecutive_missed_reminders = CASE
          WHEN ${nextEnabled === true} THEN 0
          ELSE consecutive_missed_reminders
        END,
        consecutive_idle_weekly_reports = CASE
          WHEN ${nextWeeklyEnabled === true} THEN 0
          ELSE consecutive_idle_weekly_reports
        END,
        updated_at = NOW()
      WHERE id = ${userId}
      RETURNING *
    `) as UserRow[];

    const user = updatedUsers[0];
    if (!user) {
      return jsonResponse({ ok: false, errorUz: 'Foydalanuvchi topilmadi.' }, 404);
    }

    if (body.markAllRead === true) {
      await sql`
        UPDATE parent_notifications
        SET read_at = COALESCE(read_at, NOW())
        WHERE user_id = ${userId} AND read_at IS NULL
      `;
    } else if (Array.isArray(body.markReadIds)) {
      const ids = body.markReadIds
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .slice(0, 50);
      if (ids.length > 0) {
        await sql`
          UPDATE parent_notifications
          SET read_at = COALESCE(read_at, NOW())
          WHERE user_id = ${userId}
            AND id = ANY(${ids}::text[])
            AND read_at IS NULL
        `;
      }
    }

    const botUsername = await resolveTelegramBotUsernameAsync(
      process.env.TELEGRAM_BOT_TOKEN?.trim() || '',
    );
    return jsonResponse({
      ok: true,
      settings: {
        telegramLinked: Boolean(user.telegram_chat_id || user.telegram_id),
        telegramUsername: user.telegram_username ? `@${user.telegram_username}` : null,
        reminderEnabled: Boolean(user.tg_reminder_enabled),
        weeklyReportEnabled: Boolean(user.tg_weekly_report_enabled),
        reminderHour: Number.isFinite(user.tg_reminder_hour) ? user.tg_reminder_hour : 19,
        botBlocked: Boolean(user.tg_bot_blocked),
        botUsername,
      },
    });
  } catch (err) {
    console.error('Notifications settings error:', err instanceof Error ? err.message : 'err');
    return jsonResponse({ ok: false, errorUz: 'Sozlamalarni saqlashda xatolik.' }, 500);
  }
}

async function handleTelegramLink(request: Request): Promise<Response> {
  if (!isAllowedAppOrigin(request)) {
    return jsonResponse({ ok: false, code: 'forbidden_origin', errorUz: 'Ruxsat etilmagan manba.' }, 403);
  }
  if (!isDbConfigured()) {
    return dbUnavailableResponse();
  }

  const userId = getSessionUserId(request);
  if (!userId) {
    return jsonResponse({ ok: false, errorUz: 'Avval tizimga kiring.' }, 401);
  }

  const rl = await consumeRateLimit({
    scope: 'tg_link_user',
    key: userId,
    limit: 6,
    windowSec: 600,
  });
  if (!rl.allowed) {
    return jsonResponse(
      { ok: false, code: 'rate_limited', errorUz: "Juda ko‘p ulanish urinishi. Biroz kuting." },
      429,
      { 'Retry-After': String(rl.retryAfterSec) },
    );
  }

  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim() || '';
  if (!botToken) {
    return jsonResponse(
      {
        ok: false,
        code: 'telegram_not_configured',
        errorUz: 'Telegram bot hali sozlanmagan (TELEGRAM_BOT_TOKEN kerak).',
      },
      503,
    );
  }

  if (!isTelegramAuthStoreConfigured()) {
    return jsonResponse(
      {
        ok: false,
        code: 'db_not_configured',
        errorUz: "Ma’lumotlar bazasi yoki token xotirasi ulanmagan.",
      },
      503,
    );
  }

  const origin = resolvePublicAppOrigin(request);
  try {
    await Promise.race([
      ensureTelegramWebhookRegistered(botToken, origin),
      new Promise<void>((resolve) => setTimeout(resolve, 1500)),
    ]);
  } catch {
    // Best-effort webhook check
  }

  try {
    const linkToken = createTelegramLoginToken(botToken);
    const tokenHash = hashTelegramLoginToken(linkToken, botToken);
    const botUsername = await resolveTelegramBotUsernameAsync(botToken);

    const { expiresAt } = await createPendingTelegramLinkSession({
      tokenHash,
      userId,
      ttlSec: TELEGRAM_LOGIN_TOKEN_TTL_SEC,
    });

    const deepLink = `https://t.me/${encodeURIComponent(botUsername)}?start=link_${encodeURIComponent(linkToken)}`;
    return jsonResponse({
      ok: true,
      deepLink,
      botUsername,
      expiresAt,
    });
  } catch (err) {
    console.error('Telegram link create error:', err instanceof Error ? err.message : 'err');
    return jsonResponse(
      { ok: false, errorUz: 'Telegram ulash havolasini yaratishda xatolik yuz berdi.' },
      500,
    );
  }
}

async function handleTelegramUnlink(request: Request): Promise<Response> {
  if (!isAllowedAppOrigin(request)) {
    return jsonResponse({ ok: false, code: 'forbidden_origin', errorUz: 'Ruxsat etilmagan manba.' }, 403);
  }
  if (!isDbConfigured()) {
    return dbUnavailableResponse();
  }

  const userId = getSessionUserId(request);
  if (!userId) {
    return jsonResponse({ ok: false, errorUz: 'Avval tizimga kiring.' }, 401);
  }

  try {
    await ensureSchema();
    const sql = getSql();
    await sql`
      UPDATE users
      SET
        tg_reminder_enabled = FALSE,
        tg_weekly_report_enabled = FALSE,
        telegram_chat_id = CASE WHEN provider = 'telegram' THEN telegram_chat_id ELSE NULL END,
        telegram_id = CASE WHEN provider = 'telegram' THEN telegram_id ELSE NULL END,
        updated_at = NOW()
      WHERE id = ${userId}
    `;

    return jsonResponse({ ok: true });
  } catch (err) {
    console.error('Telegram unlink error:', err instanceof Error ? err.message : 'err');
    return jsonResponse({ ok: false, errorUz: 'Ulanishni uzishda xatolik yuz berdi.' }, 500);
  }
}

async function handleAdminAlert(request: Request): Promise<Response> {
  if (!isAllowedAppOrigin(request)) {
    return jsonResponse({ ok: false, code: 'forbidden_origin', errorUz: 'Ruxsat etilmagan manba.' }, 403);
  }

  const rl = await consumeRateLimit({
    scope: 'admin_alert_ip',
    key: getClientIp(request),
    limit: 8,
    windowSec: 600,
  });
  if (!rl.allowed) {
    return jsonResponse(
      { ok: false, code: 'rate_limited', errorUz: "Juda ko‘p so‘rov yuborildi. Biroz kuting." },
      429,
      { 'Retry-After': String(rl.retryAfterSec) },
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ ok: false, errorUz: "Noto‘g‘ri JSON formati." }, 400);
  }

  const text = typeof body.text === 'string' ? body.text.trim() : '';
  if (text.length < 5 || text.length > 2500) {
    return jsonResponse({ ok: false, errorUz: 'Xabar matni noto‘g‘ri.' }, 400);
  }

  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim() || '';
  const adminChatId =
    process.env.TELEGRAM_ADMIN_CHAT_ID?.trim() || process.env.TELEGRAM_CHAT_ID?.trim() || '';

  if (!botToken || !adminChatId) {
    return jsonResponse(
      {
        ok: false,
        code: 'admin_tg_not_configured',
        errorUz: 'Admin Telegram kanali hali sozlanmagan.',
      },
      503,
    );
  }

  try {
    const safeTokenPath = botToken.split(':').map(encodeURIComponent).join(':');
    const resp = await fetch(`https://api.telegram.org/bot${safeTokenPath}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: adminChatId,
        text,
        disable_web_page_preview: true,
      }),
      signal: AbortSignal.timeout(6000),
    });

    if (!resp.ok) {
      return jsonResponse(
        { ok: false, code: 'upstream_error', errorUz: 'Telegramga yuborishda xatolik.' },
        502,
      );
    }

    const respJson = (await resp.json().catch(() => null)) as { ok?: boolean } | null;
    if (respJson && respJson.ok === false) {
      return jsonResponse(
        { ok: false, code: 'upstream_error', errorUz: 'Telegram xabarni rad etdi.' },
        502,
      );
    }

    return jsonResponse({ ok: true });
  } catch {
    return jsonResponse(
      { ok: false, code: 'network_error', errorUz: 'Telegram serveri bilan bog‘lanib bo‘lmadi.' },
      502,
    );
  }
}

export async function handleCronDailyReminder(request: Request): Promise<Response> {
  const auth = isValidCronAuthorization(request);
  if (!auth.configured) {
    return jsonResponse(
      { ok: false, code: 'cron_secret_not_configured', errorUz: 'CRON_SECRET sozlanmagan.' },
      503,
    );
  }
  if (!auth.authorized) {
    return jsonResponse({ ok: false, errorUz: 'Ruxsat etilmagan so‘rov.' }, 401);
  }

  if (!isDbConfigured()) {
    return dbUnavailableResponse();
  }

  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim() || '';
  if (!botToken) {
    return jsonResponse(
      { ok: false, code: 'telegram_not_configured', errorUz: 'TELEGRAM_BOT_TOKEN sozlanmagan.' },
      503,
    );
  }

  const url = new URL(request.url);
  const respectHour = url.searchParams.get('respectHour') === '1';
  const todayUz = getTashkentDateString();
  const hourUz = getTashkentHour();
  const isSundayUz = getTashkentWeekday() === 0;
  const appOrigin = resolvePublicAppOrigin(request);
  const hasPublicUrl = isPublicHttpsOrigin(appOrigin);

  try {
    await ensureSchema();
    const sql = getSql();

    const candidates = (
      respectHour
        ? await sql`
            SELECT id, telegram_chat_id, child_name, current_streak_days, mastered_words_count, consecutive_missed_reminders, last_reminded_date
            FROM users
            WHERE tg_reminder_enabled = TRUE
              AND tg_bot_blocked = FALSE
              AND telegram_chat_id IS NOT NULL
              AND tg_reminder_hour = ${hourUz}
              AND (NOT ${isSundayUz} OR tg_weekly_report_enabled = FALSE)
              AND (last_practice_date IS NULL OR last_practice_date < ${todayUz})
              AND (last_reminded_date IS NULL OR last_reminded_date < ${todayUz})
            LIMIT 500
          `
        : await sql`
            SELECT id, telegram_chat_id, child_name, current_streak_days, mastered_words_count, consecutive_missed_reminders, last_reminded_date
            FROM users
            WHERE tg_reminder_enabled = TRUE
              AND tg_bot_blocked = FALSE
              AND telegram_chat_id IS NOT NULL
              AND (NOT ${isSundayUz} OR tg_weekly_report_enabled = FALSE)
              AND (last_practice_date IS NULL OR last_practice_date < ${todayUz})
              AND (last_reminded_date IS NULL OR last_reminded_date < ${todayUz})
            LIMIT 500
          `
    ) as ReminderCandidateRow[];

    let sent = 0;
    let paused = 0;
    let blocked = 0;
    let failed = 0;

    const BATCH_SIZE = 20;
    for (let i = 0; i < candidates.length; i += BATCH_SIZE) {
      const batch = candidates.slice(i, i + BATCH_SIZE);
      await Promise.allSettled(
        batch.map(async (user) => {
          if (!user.telegram_chat_id) return;

          const claimed = (await sql`
            UPDATE users
            SET
              last_reminded_date = ${todayUz},
              consecutive_missed_reminders = consecutive_missed_reminders + 1,
              updated_at = NOW()
            WHERE id = ${user.id}
              AND (last_reminded_date IS NULL OR last_reminded_date < ${todayUz})
            RETURNING consecutive_missed_reminders
          `) as Array<{ consecutive_missed_reminders: number }>;

          if (!claimed[0]) return;

          const missedCount = claimed[0].consecutive_missed_reminders;
          const childLabel = escapeHtml((user.child_name || 'Bolajon').trim());

          if (missedCount >= 5) {
            await sql`
              UPDATE users
              SET tg_reminder_enabled = FALSE, updated_at = NOW()
              WHERE id = ${user.id}
            `;
            const pauseKeyboard: TelegramInlineButton[][] = [
              [{ text: '🔔 Eslatmani qayta yoqish', callback_data: 'rem_on' }],
            ];
            if (hasPublicUrl) {
              pauseKeyboard.unshift([
                {
                  text: '🦊 Mashqni boshlash',
                  web_app: { url: `${appOrigin.replace(/\/+$/, '')}/?source=tg_reminder` },
                },
              ]);
            }
            const pauseRes = await sendTelegramMessageDetailed(
              botToken,
              user.telegram_chat_id,
              `🦊 Assalomu alaykum! Sizni bezovta qilmaslik uchun <b>${childLabel}</b> uchun kunlik eslatmalarni vaqtincha to‘xtatib turdik.\n\nIstalgan payt quyidagi tugma orqali yana yoqishingiz mumkin:`,
              pauseKeyboard,
            );
            if (pauseRes.blockedByUser) {
              await sql`
                UPDATE users
                SET tg_bot_blocked = TRUE, tg_reminder_enabled = FALSE, updated_at = NOW()
                WHERE id = ${user.id}
              `;
              blocked++;
            } else if (pauseRes.ok) {
              paused++;
            } else {
              await sql`
                UPDATE users
                SET
                  tg_reminder_enabled = TRUE,
                  last_reminded_date = ${user.last_reminded_date},
                  consecutive_missed_reminders = ${user.consecutive_missed_reminders},
                  updated_at = NOW()
                WHERE id = ${user.id}
              `;
              failed++;
            }
            return;
          }

          const text = buildDailyReminderMessageText();
          const keyboard = buildDailyReminderKeyboard(appOrigin);

          const sendRes = await sendTelegramMessageDetailed(
            botToken,
            user.telegram_chat_id,
            text,
            keyboard,
          );

          if (sendRes.blockedByUser) {
            await sql`
              UPDATE users
              SET tg_bot_blocked = TRUE, tg_reminder_enabled = FALSE, updated_at = NOW()
              WHERE id = ${user.id}
            `;
            blocked++;
          } else if (sendRes.ok) {
            sent++;
          } else {
            await sql`
              UPDATE users
              SET
                last_reminded_date = ${user.last_reminded_date},
                consecutive_missed_reminders = ${user.consecutive_missed_reminders},
                updated_at = NOW()
              WHERE id = ${user.id}
            `;
            failed++;
          }
        }),
      );
    }

    return jsonResponse({
      ok: true,
      todayUz,
      hourUz,
      scanned: candidates.length,
      sent,
      paused,
      blocked,
      failed,
    });
  } catch (err) {
    console.error('Cron daily reminder error:', err instanceof Error ? err.message : 'err');
    return jsonResponse({ ok: false, errorUz: 'Kunlik eslatma yuborishda xatolik.' }, 500);
  }
}

export interface SanitizedServerErrorPayload {
  errorCode: string;
  message: string;
  route: string;
  appVersion: string;
  userAgent: string;
  timestamp: string;
}

const MAX_ERROR_BODY_BYTES = 4096;

function redactErrorText(raw: string): string {
  return raw
    .replace(/https?:\/\/([^\s?#]+)[?#][^\s]*/gi, 'https://$1')
    .replace(/\b\d{6,12}:[A-Za-z0-9_-]{20,}\b/g, '[token]')
    .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, '[token]')
    .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '[email]')
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [redacted]')
    .replace(
      /\b(token|secret|password|cookie|authorization|api_key|apikey|session|initData|childName|publicId|fullName|username|phone|email|transcript|audio|name)\s*[:=]\s*(?:"[^"]*"|'[^']*'|[^\s,&;]+)/gi,
      '$1=[redacted]',
    )
    .replace(/(?:\+?\d[\s\-()]{0,2}){9,15}/g, '[phone]')
    .replace(/\b\d{8}\b/g, '[id]')
    .replace(/[A-Za-z0-9+/=_-]{48,}/g, '[blob]')
    .replace(/\s+/g, ' ')
    .trim();
}

function sanitizeServerRoute(raw: unknown): string {
  if (typeof raw !== 'string') return '/';
  let candidate = raw.trim();
  if (!candidate) return '/';
  try {
    if (/^https?:\/\//i.test(candidate)) {
      candidate = new URL(candidate).pathname;
    }
  } catch {
    // Fall back to string stripping
  }
  const withoutQuery = candidate.split(/[?#]/)[0] || '/';
  const cleaned = redactErrorText(withoutQuery)
    .replace(/[\r\n]/g, '')
    .slice(0, 80);
  if (!cleaned) return '/';
  return cleaned.startsWith('/') ? cleaned : `/${cleaned}`;
}

export function sanitizeServerErrorPayload(raw: unknown): SanitizedServerErrorPayload | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;

  const rawCode = typeof obj.errorCode === 'string' ? obj.errorCode.trim() : '';
  const errorCode =
    rawCode.replace(/[^A-Za-z0-9_.:-]/g, '').slice(0, 64) || 'UNKNOWN_ERROR';

  const rawMessage = typeof obj.message === 'string' ? obj.message : '';
  const message = redactErrorText(rawMessage).slice(0, 220);
  if (message.length < 2) {
    return null;
  }

  const route = sanitizeServerRoute(obj.route);

  const rawVersion = typeof obj.appVersion === 'string' ? obj.appVersion.trim() : '';
  const appVersion = rawVersion.replace(/[^A-Za-z0-9._+-]/g, '').slice(0, 32) || '2.4';

  const rawUa = typeof obj.userAgent === 'string' ? obj.userAgent : '';
  const userAgent = redactErrorText(rawUa).slice(0, 120) || 'unknown';

  const rawTs = typeof obj.timestamp === 'string' ? obj.timestamp.trim() : '';
  const parsedTs = rawTs ? Date.parse(rawTs) : Number.NaN;
  const timestamp = Number.isFinite(parsedTs)
    ? new Date(parsedTs).toISOString().slice(0, 40)
    : new Date().toISOString();

  return {
    errorCode,
    message,
    route,
    appVersion,
    userAgent,
    timestamp,
  };
}

async function handleErrorReport(request: Request): Promise<Response> {
  if (!isAllowedAppOrigin(request)) {
    return jsonResponse(
      { ok: false, code: 'forbidden_origin', errorUz: 'Ruxsat etilmagan manba.' },
      403,
    );
  }

  let rawText = '';
  try {
    rawText = await request.text();
  } catch {
    return jsonResponse({ ok: false, errorUz: "So‘rovni o‘qib bo‘lmadi." }, 400);
  }

  if (Buffer.byteLength(rawText, 'utf8') > MAX_ERROR_BODY_BYTES) {
    return jsonResponse(
      { ok: false, code: 'payload_too_large', errorUz: "So‘rov hajmi juda katta." },
      413,
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return jsonResponse({ ok: false, errorUz: "Noto‘g‘ri JSON formati." }, 400);
  }

  const payload = sanitizeServerErrorPayload(parsed);
  if (!payload) {
    return jsonResponse({ ok: false, errorUz: 'Xato ma’lumoti noto‘g‘ri.' }, 400);
  }

  const ipRl = await consumeRateLimit({
    scope: 'client_error_ip',
    key: getClientIp(request),
    limit: 6,
    windowSec: 300,
  });
  if (!ipRl.allowed) {
    return jsonResponse(
      { ok: false, code: 'rate_limited', errorUz: "Juda ko‘p xato hisoboti yuborildi." },
      429,
      { 'Retry-After': String(ipRl.retryAfterSec) },
    );
  }

  const fpHash = createHash('sha256')
    .update(`${payload.errorCode}|${payload.route}|${payload.message.toLowerCase()}`)
    .digest('hex')
    .slice(0, 24);
  const fpRl = await consumeRateLimit({
    scope: 'client_error_fp',
    key: fpHash,
    limit: 1,
    windowSec: 600,
  });
  if (!fpRl.allowed) {
    return jsonResponse({ ok: true, deduplicated: true });
  }

  const globalRl = await consumeRateLimit({
    scope: 'client_error_global',
    key: 'all',
    limit: 30,
    windowSec: 3600,
  });
  if (!globalRl.allowed) {
    return jsonResponse(
      { ok: false, code: 'rate_limited', errorUz: 'Global xato limiti to‘ldi.' },
      429,
      { 'Retry-After': String(globalRl.retryAfterSec) },
    );
  }

  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim() || '';
  const adminChatId =
    process.env.TELEGRAM_ADMIN_CHAT_ID?.trim() || process.env.TELEGRAM_CHAT_ID?.trim() || '';

  if (!botToken || !adminChatId) {
    return jsonResponse(
      {
        ok: false,
        code: 'admin_tg_not_configured',
        errorUz: 'Admin Telegram kanali hali sozlanmagan.',
      },
      503,
    );
  }

  const alertText = [
    '🚨 ZUKKO KIDS — CLIENT ERROR (PII-free)',
    `Code: ${payload.errorCode}`,
    `Route: ${payload.route}`,
    `Message: ${payload.message}`,
    `Version: ${payload.appVersion}`,
    `UA: ${payload.userAgent}`,
    `Time: ${payload.timestamp}`,
  ].join('\n');

  try {
    const safeTokenPath = botToken.split(':').map(encodeURIComponent).join(':');
    const resp = await fetch(`https://api.telegram.org/bot${safeTokenPath}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: adminChatId,
        text: alertText,
        disable_web_page_preview: true,
      }),
      signal: AbortSignal.timeout(5000),
    });

    if (!resp.ok) {
      return jsonResponse(
        { ok: false, code: 'upstream_error', errorUz: 'Telegramga yuborishda xatolik.' },
        502,
      );
    }

    const respJson = (await resp.json().catch(() => null)) as { ok?: boolean } | null;
    if (respJson && respJson.ok === false) {
      return jsonResponse(
        { ok: false, code: 'upstream_error', errorUz: 'Telegram xabarni rad etdi.' },
        502,
      );
    }

    return jsonResponse({ ok: true, sent: true });
  } catch {
    return jsonResponse(
      { ok: false, code: 'network_error', errorUz: 'Telegram serveri bilan bog‘lanib bo‘lmadi.' },
      502,
    );
  }
}

async function handleSubscriptionStatus(request: Request): Promise<Response> {
  if (!isDbConfigured()) {
    return dbUnavailableResponse();
  }

  const userId = getSessionUserId(request);
  if (!userId) {
    return jsonResponse({ ok: false, errorUz: 'Avval tizimga kiring.' }, 401);
  }

  try {
    const subscription = await fetchUserSubscriptionSummary(userId);
    if (!subscription) {
      return jsonResponse({ ok: false, errorUz: 'Foydalanuvchi topilmadi.' }, 404);
    }
    return jsonResponse({
      ok: true,
      dbConfigured: true,
      subscription,
    });
  } catch (err) {
    console.error('Subscription status error:', err instanceof Error ? err.message : 'err');
    return jsonResponse({ ok: false, errorUz: 'Obuna holatini o‘qishda xatolik.' }, 500);
  }
}

async function handleSubscriptionPromo(request: Request): Promise<Response> {
  if (!isAllowedAppOrigin(request)) {
    return jsonResponse(
      { ok: false, code: 'forbidden_origin', errorUz: 'Ruxsat etilmagan manba.' },
      403,
    );
  }

  const rl = await consumeRateLimit({
    scope: 'sub_promo_ip',
    key: getClientIp(request),
    limit: 20,
    windowSec: 600,
  });
  if (!rl.allowed) {
    return jsonResponse(
      { ok: false, code: 'rate_limited', errorUz: "Juda ko‘p urinish. Biroz kuting." },
      429,
      { 'Retry-After': String(rl.retryAfterSec) },
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ ok: false, errorUz: "Noto‘g‘ri JSON formati." }, 400);
  }

  const rawCode = typeof body.code === 'string' ? body.code : '';
  const code = normalizePromoCode(rawCode);
  if (!isValidPromoCodeFormat(code)) {
    return jsonResponse(
      { ok: false, errorUz: 'Promokod noto‘g‘ri formatda kiritildi.' },
      400,
    );
  }

  if (!isDbConfigured()) {
    return dbUnavailableResponse();
  }

  try {
    const promo = await lookupActivePromoCode(code);
    if (!promo) {
      return jsonResponse(
        { ok: false, errorUz: 'Bunday faol promokod topilmadi yoki muddati tugagan.' },
        404,
      );
    }
    return jsonResponse({
      ok: true,
      code: promo.code,
      discountPercent: promo.discountPercent,
    });
  } catch (err) {
    console.error('Subscription promo lookup error:', err instanceof Error ? err.message : 'err');
    return jsonResponse(
      { ok: false, errorUz: 'Promokodni tekshirishda xatolik yuz berdi.' },
      500,
    );
  }
}

async function handleSubscriptionReceipt(request: Request): Promise<Response> {
  const MAX_MULTIPART_BODY_BYTES = 4 * 1024 * 1024; // 4 MB Vercel-safe cap
  const contentLen = Number(request.headers.get('content-length') || '0');
  if (Number.isFinite(contentLen) && contentLen > MAX_MULTIPART_BODY_BYTES) {
    return jsonResponse(
      {
        ok: false,
        code: 'payload_too_large',
        errorUz: 'Rasm hajmi juda katta (4 MB dan oshmasligi kerak). Iltimos, skrinshot yuklang.',
      },
      413,
    );
  }

  if (!isAllowedAppOrigin(request)) {
    return jsonResponse(
      { ok: false, code: 'forbidden_origin', errorUz: 'Ruxsat etilmagan manba.' },
      403,
    );
  }
  if (!isDbConfigured()) {
    return dbUnavailableResponse();
  }

  const userId = getSessionUserId(request);
  if (!userId) {
    return jsonResponse(
      { ok: false, code: 'auth_required', errorUz: 'Chek yuborish uchun avval hisobingizga kiring.' },
      401,
    );
  }

  const userRl = await consumeRateLimit({
    scope: 'sub_receipt_user',
    key: userId,
    limit: 3,
    windowSec: 3600,
  });
  const ipRl = userRl.allowed
    ? await consumeRateLimit({
        scope: 'sub_receipt_ip',
        key: getClientIp(request),
        limit: 6,
        windowSec: 3600,
      })
    : userRl;
  if (!userRl.allowed || !ipRl.allowed) {
    const retryAfterSec = !userRl.allowed ? userRl.retryAfterSec : ipRl.retryAfterSec;
    return jsonResponse(
      {
        ok: false,
        code: 'rate_limited',
        errorUz: 'Juda ko‘p chek yuborildi. Iltimos, biroz kutib qaytadan urinib ko‘ring.',
      },
      429,
      { 'Retry-After': String(retryAfterSec) },
    );
  }

  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim() || '';
  const adminChatId = getPrimaryAdminChatId();
  if (!botToken || !adminChatId) {
    return jsonResponse(
      {
        ok: false,
        code: 'admin_tg_not_configured',
        errorUz: 'Admin Telegram kanali hali sozlanmagan. Iltimos, @dasturchiotabek ga yozing.',
      },
      503,
    );
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch (err) {
    console.error('Subscription receipt formData parse error:', err instanceof Error ? err.message : 'err');
    return jsonResponse(
      {
        ok: false,
        code: 'invalid_multipart',
        errorUz: 'Chek faylini o‘qib bo‘lmadi. Iltimos, boshqa rasm tanlab qayta urinib ko‘ring.',
      },
      400,
    );
  }

  const rawPlanId = form.get('planId');
  if (!isSubscriptionPlanId(rawPlanId)) {
    return jsonResponse({ ok: false, errorUz: 'Tanlangan tarif noto‘g‘ri.' }, 400);
  }
  const plan = SUBSCRIPTION_PLANS[rawPlanId];

  const filePart = form.get('receipt') ?? form.get('file');
  if (!(filePart instanceof Blob)) {
    return jsonResponse({ ok: false, errorUz: 'Chek rasmini yuklang.' }, 400);
  }
  if (filePart.size <= 0 || filePart.size > MAX_RECEIPT_BYTES) {
    return jsonResponse(
      { ok: false, errorUz: 'Rasm hajmi 2 MB dan oshmasligi kerak.' },
      413,
    );
  }

  const photoBuf = Buffer.from(await filePart.arrayBuffer());
  const detected = detectReceiptImageFormat(photoBuf);
  if (!detected) {
    return jsonResponse(
      { ok: false, errorUz: 'Faqat JPG, PNG yoki WebP rasm fayllari qabul qilinadi.' },
      400,
    );
  }

  const rawPromo = typeof form.get('promoCode') === 'string' ? String(form.get('promoCode')) : '';
  const normalizedPromo = normalizePromoCode(rawPromo);
  let appliedPromoCode: string | null = null;
  let discountPercent = 0;

  try {
    await ensureSchema();
    const sql = getSql();

    if (normalizedPromo) {
      const promo = await lookupActivePromoCode(normalizedPromo);
      if (!promo) {
        return jsonResponse(
          { ok: false, errorUz: 'Kiritilgan promokod faol emas. Promokodni tekshiring yoki o‘chiring.' },
          400,
        );
      }
      appliedPromoCode = promo.code;
      discountPercent = promo.discountPercent;
    }

    const userRows = (await sql`
      SELECT * FROM users WHERE id = ${userId} LIMIT 1
    `) as UserRow[];
    const userRow = userRows[0];
    if (!userRow) {
      return jsonResponse({ ok: false, errorUz: 'Foydalanuvchi topilmadi.' }, 404);
    }
    const user = await ensureUserPublicId(userRow);

    const finalAmountUzs = calculateDiscountedAmountUzs(plan.amountUzs, discountPercent);
    const requestId = `sub_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const formattedPublicId = formatAccountPublicId(user.public_id);

    const promoLine = appliedPromoCode
      ? `\n🏷 Promokod: <code>${escapeHtml(appliedPromoCode)}</code> (-${discountPercent}%)`
      : '';

    const captionHtml = [
      '💳 <b>YANGI OBUNA CHEKI — ZukkoKids</b>',
      '',
      `🆔 Hisob ID: <code>${escapeHtml(formattedPublicId || user.id)}</code>`,
      `🦊 Bola: <b>${escapeHtml((user.child_name || 'Bolajon').trim())}</b>`,
      `👤 Kontakt: ${escapeHtml(user.contact_display || '-')}`,
      `📦 Tarif: <b>${escapeHtml(plan.titleUz)}</b> (${plan.durationDays} kun)`,
      `💰 Summa: <b>${formatUzsAmount(finalAmountUzs)} so‘m</b>${promoLine}`,
      `🔖 So‘rov: <code>${escapeHtml(requestId)}</code>`,
    ].join('\n');

    const inlineKeyboard: TelegramInlineButton[][] = [
      [
        {
          text: `✅ Tasdiqlash (+${plan.durationDays} kun)`,
          callback_data: `sub_ok:${requestId}`,
        },
        {
          text: '❌ Rad etish',
          callback_data: `sub_no:${requestId}`,
        },
      ],
    ];

    const tgSend = await sendTelegramPhotoToAdmin({
      botToken,
      chatId: adminChatId,
      photoBuf,
      filename: `chek_${requestId}.${detected.ext}`,
      mime: detected.mime,
      captionHtml,
      inlineKeyboard,
    });

    if (!tgSend.ok) {
      console.error(
        'Subscription receipt Telegram delivery failed:',
        tgSend.status ?? 0,
        tgSend.errorDescription ?? 'unknown',
      );
      return jsonResponse(
        {
          ok: false,
          code: 'upstream_error',
          errorUz:
            'Chekni adminga yuborishda vaqtinchalik xatolik yuz berdi. Bir necha soniyadan so‘ng qayta urinib ko‘ring yoki @dasturchiotabek ga yozing.',
        },
        502,
      );
    }

    await sql`
      INSERT INTO subscription_requests (
        id, user_id, plan_id, amount_uzs, duration_days, promo_code, discount_percent, status, telegram_file_id, telegram_message_id
      )
      VALUES (
        ${requestId},
        ${user.id},
        ${plan.id},
        ${finalAmountUzs},
        ${plan.durationDays},
        ${appliedPromoCode},
        ${discountPercent},
        'pending',
        ${tgSend.fileId},
        ${tgSend.messageId}
      )
    `;

    const summary = await fetchUserSubscriptionSummary(user.id);
    return jsonResponse({
      ok: true,
      requestId,
      amountUzs: finalAmountUzs,
      subscription: summary,
    });
  } catch (err) {
    console.error('Subscription receipt submit error:', err instanceof Error ? err.message : 'err');
    return jsonResponse(
      { ok: false, errorUz: 'Chekni saqlashda xatolik yuz berdi.' },
      500,
    );
  }
}

export async function GET(request: Request): Promise<Response> {
  const action = resolveAction(request);
  if (action === 'list') {
    return handleList(request);
  }
  if (action === 'subscription-status') {
    return handleSubscriptionStatus(request);
  }
  if (action === 'cron-daily-reminder') {
    return handleCronDailyReminder(request);
  }
  if (action === 'cron-weekly-report') {
    return handleCronWeeklyReport(request);
  }
  return jsonResponse({ ok: false, code: 'invalid_action', errorUz: "Noto‘g‘ri action parametri." }, 400);
}

export async function POST(request: Request): Promise<Response> {
  const action = resolveAction(request);
  if (action === 'settings') {
    return handleSettings(request);
  }
  if (action === 'telegram-link') {
    return handleTelegramLink(request);
  }
  if (action === 'telegram-unlink') {
    return handleTelegramUnlink(request);
  }
  if (action === 'weekly-report-test') {
    return handleWeeklyReportTest(request);
  }
  if (action === 'admin-alert') {
    return handleAdminAlert(request);
  }
  if (action === 'error') {
    return handleErrorReport(request);
  }
  if (action === 'subscription-promo') {
    return handleSubscriptionPromo(request);
  }
  if (action === 'subscription-receipt') {
    return handleSubscriptionReceipt(request);
  }
  if (action === 'cron-daily-reminder') {
    return handleCronDailyReminder(request);
  }
  if (action === 'cron-weekly-report') {
    return handleCronWeeklyReport(request);
  }
  return jsonResponse({ ok: false, code: 'invalid_action', errorUz: "Noto‘g‘ri action parametri." }, 400);
}
