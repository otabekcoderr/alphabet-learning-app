import { timingSafeEqual } from 'node:crypto';
import { DYNAMIC_WORD_POOL } from '../../src/data/curriculum.js';
import {
  buildParentThreeSentenceSummary,
  getIsoWeekKeyFromDateStr,
  type ParentSummaryStateInput,
  type ParentThreeSentenceSummary,
} from '../../src/logic/parentSummary.js';
import { ensureSchema, getSql, isDbConfigured, type UserRow } from './db.js';
import { consumeRateLimit, isAllowedAppOrigin } from './rateLimit.js';
import { dbUnavailableResponse, getSessionUserId, jsonResponse } from './session.js';
import {
  getTashkentDateString,
  isPublicHttpsOrigin,
  resolvePublicAppOrigin,
  sendTelegramMessageDetailed,
  type TelegramInlineButton,
} from './telegramBot.js';

export const WEEKLY_TEST_COOLDOWN_SEC = 600; // 10 minutes
export const WEEKLY_TEST_DAILY_CAP = 3; // max 3 test sends per 24h
const MAX_CRON_BATCH_MS = 45_000;
const CRON_BATCH_SIZE = 15;
const CRON_USER_LIMIT = 300;
const MAX_CONSECUTIVE_IDLE_WEEKS = 3;

interface WeeklyReportCandidateRow {
  id: string;
  telegram_chat_id: string | null;
  child_name: string;
  last_weekly_report_iso_week: string | null;
  last_weekly_mastered_count: number | null;
  last_weekly_w0_count: number | null;
  consecutive_idle_weekly_reports: number;
  state_json: unknown;
}

export function escapeTelegramHtml(raw: string): string {
  return (raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** Return day-of-week in Asia/Tashkent (0 = Sunday .. 6 = Saturday). */
export function getTashkentWeekday(now: Date = new Date()): number {
  const dateStr = getTashkentDateString(now);
  const year = Number(dateStr.slice(0, 4));
  const month = Number(dateStr.slice(5, 7));
  const day = Number(dateStr.slice(8, 10));
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

function isValidWeeklyCronAuth(request: Request): { configured: boolean; authorized: boolean } {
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

function coerceStateInput(
  rawState: unknown,
  fallbackChildName: string | null | undefined,
): ParentSummaryStateInput {
  const base =
    rawState && typeof rawState === 'object' && !Array.isArray(rawState)
      ? (rawState as ParentSummaryStateInput)
      : {};
  const existingName = typeof base.profile?.name === 'string' ? base.profile.name.trim() : '';
  const resolvedName = existingName || (fallbackChildName || '').trim() || 'Bolajon';
  return {
    ...base,
    profile: {
      ...base.profile,
      name: resolvedName,
    },
  };
}

export function formatWeeklyReportTelegramHtml(
  summary: ParentThreeSentenceSummary,
  options?: { isTest?: boolean },
): string {
  const safeChild = escapeTelegramHtml(summary.childLabel);
  const header = options?.isTest
    ? `🦊 <b>ZukkoKids — Sinov hisoboti (${safeChild})</b>`
    : `🦊 <b>ZukkoKids — Haftalik hisobot (${safeChild})</b>`;

  const icons: Record<'growth' | 'support' | 'home_game', string> = {
    growth: '📈',
    support: '💛',
    home_game: '🏡',
  };

  const blocks = summary.sentences.map(
    (s) =>
      `${icons[s.key]} <b>${escapeTelegramHtml(s.headingUz)}</b>\n${escapeTelegramHtml(s.bodyUz)}`,
  );

  return [header, '', ...blocks].join('\n\n').replace(`${header}\n\n\n\n`, `${header}\n\n`);
}

export function buildWeeklyReportKeyboard(
  appOrigin: string,
  options?: { includeDisable?: boolean },
): TelegramInlineButton[][] {
  const rows: TelegramInlineButton[][] = [];
  if (isPublicHttpsOrigin(appOrigin)) {
    const cleanOrigin = appOrigin.replace(/\/+$/, '');
    rows.push([
      {
        text: '🦊 Hozir o‘qishni boshlash',
        web_app: { url: `${cleanOrigin}/?source=tg_weekly_report` },
      },
    ]);
  }
  if (options?.includeDisable) {
    rows.push([{ text: '🔕 Haftalik hisobotni o‘chirish', callback_data: 'weekly_off' }]);
  }
  return rows;
}

function formatCooldownErrorUz(retryAfterSec: number): string {
  if (retryAfterSec >= 3600) {
    const hours = Math.ceil(retryAfterSec / 3600);
    return `Bugungi sinov hisoboti limiti to‘ldi (kuniga maksimum ${WEEKLY_TEST_DAILY_CAP} marta). Taxminan ${hours} soatdan so‘ng qayta urinib ko‘ring.`;
  }
  const mins = Math.max(1, Math.ceil(retryAfterSec / 60));
  return `Sinov hisoboti yaqinda yuborilgan. Iltimos, ${mins} daqiqadan so‘ng qayta urinib ko‘ring.`;
}

/**
 * Send an on-demand preview of the parent's own "3-sentence" weekly report to their linked Telegram chat.
 * Strict security: reads state solely from Postgres `user_states`, enforces origin + session + 2-tier cooldown.
 */
export async function handleWeeklyReportTest(request: Request): Promise<Response> {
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
    return jsonResponse({ ok: false, errorUz: 'Avval tizimga kiring.' }, 401);
  }

  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim() || '';
  if (!botToken) {
    return jsonResponse(
      {
        ok: false,
        code: 'telegram_not_configured',
        errorUz: 'Telegram bot hali sozlanmagan.',
      },
      503,
    );
  }

  try {
    await ensureSchema();
    const sql = getSql();

    const userRows = (await sql`
      SELECT * FROM users WHERE id = ${userId} LIMIT 1
    `) as UserRow[];
    const user = userRows[0];
    if (!user) {
      return jsonResponse({ ok: false, errorUz: 'Foydalanuvchi topilmadi.' }, 404);
    }

    const chatId = (user.telegram_chat_id || user.telegram_id || '').trim();
    if (!chatId) {
      return jsonResponse(
        {
          ok: false,
          code: 'telegram_not_linked',
          errorUz: 'Avval Telegram botni ulang, so‘ng sinov hisobotini yuboring.',
        },
        400,
      );
    }
    if (user.tg_bot_blocked) {
      return jsonResponse(
        {
          ok: false,
          code: 'telegram_bot_blocked',
          errorUz: 'Telegram bot bloklangan ko‘rinadi. Botni qayta ochib «Start» bosing.',
        },
        409,
      );
    }

    const shortRl = await consumeRateLimit({
      scope: 'weekly_report_test_10m',
      key: userId,
      limit: 1,
      windowSec: WEEKLY_TEST_COOLDOWN_SEC,
    });
    if (!shortRl.allowed) {
      return jsonResponse(
        {
          ok: false,
          code: 'rate_limited',
          retryAfterSec: shortRl.retryAfterSec,
          errorUz: formatCooldownErrorUz(shortRl.retryAfterSec),
        },
        429,
        { 'Retry-After': String(shortRl.retryAfterSec) },
      );
    }

    const dayRl = await consumeRateLimit({
      scope: 'weekly_report_test_day',
      key: userId,
      limit: WEEKLY_TEST_DAILY_CAP,
      windowSec: 86_400,
    });
    if (!dayRl.allowed) {
      return jsonResponse(
        {
          ok: false,
          code: 'rate_limited',
          retryAfterSec: dayRl.retryAfterSec,
          errorUz: formatCooldownErrorUz(dayRl.retryAfterSec),
        },
        429,
        { 'Retry-After': String(dayRl.retryAfterSec) },
      );
    }

    const stateRows = (await sql`
      SELECT state_json FROM user_states WHERE user_id = ${userId} LIMIT 1
    `) as Array<{ state_json: unknown }>;

    const todayUz = getTashkentDateString();
    const stateInput = coerceStateInput(stateRows[0]?.state_json, user.child_name);
    const summary = buildParentThreeSentenceSummary({
      state: stateInput,
      wordCatalog: DYNAMIC_WORD_POOL,
      todayDateStr: todayUz,
      weeklyBaseline: {
        prevMasteredWordsCount: user.last_weekly_mastered_count ?? null,
        prevWorld0CompletedCount: user.last_weekly_w0_count ?? null,
      },
    });

    const appOrigin = resolvePublicAppOrigin(request);
    const htmlText = formatWeeklyReportTelegramHtml(summary, { isTest: true });
    const keyboard = buildWeeklyReportKeyboard(appOrigin, { includeDisable: false });

    const sendRes = await sendTelegramMessageDetailed(botToken, chatId, htmlText, keyboard);
    if (sendRes.blockedByUser) {
      await sql`
        UPDATE users
        SET
          tg_bot_blocked = TRUE,
          tg_reminder_enabled = FALSE,
          tg_weekly_report_enabled = FALSE,
          updated_at = NOW()
        WHERE id = ${userId}
      `;
      return jsonResponse(
        {
          ok: false,
          code: 'telegram_bot_blocked',
          errorUz: 'Telegram bot to‘xtatilgan ko‘rinadi. Botni ochib «Start» bosing va qayta urinib ko‘ring.',
        },
        409,
      );
    }
    if (!sendRes.ok) {
      return jsonResponse(
        {
          ok: false,
          code: 'upstream_error',
          errorUz: 'Telegramga yuborishda vaqtinchalik xatolik yuz berdi. Birozdan so‘ng qayta urinib ko‘ring.',
        },
        502,
      );
    }

    return jsonResponse({
      ok: true,
      sent: true,
      cooldownSec: WEEKLY_TEST_COOLDOWN_SEC,
    });
  } catch (err) {
    console.error('Weekly report test error:', err instanceof Error ? err.message : 'err');
    return jsonResponse(
      { ok: false, errorUz: 'Sinov hisobotini yuborishda xatolik yuz berdi.' },
      500,
    );
  }
}

/**
 * Sunday evening cron job (20:00 Tashkent / 15:00 UTC) sending the 3-sentence weekly report
 * to parents who explicitly opted in (`tg_weekly_report_enabled = TRUE`).
 * Strictly idempotent per ISO week (`last_weekly_report_iso_week`).
 */
export async function handleCronWeeklyReport(request: Request): Promise<Response> {
  const auth = isValidWeeklyCronAuth(request);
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

  const todayUz = getTashkentDateString();
  const isoWeek = getIsoWeekKeyFromDateStr(todayUz);
  const appOrigin = resolvePublicAppOrigin(request);
  const startedAtMs = Date.now();

  try {
    await ensureSchema();
    const sql = getSql();

    const candidates = (await sql`
      SELECT
        u.id,
        u.telegram_chat_id,
        u.child_name,
        u.last_weekly_report_iso_week,
        u.last_weekly_mastered_count,
        u.last_weekly_w0_count,
        u.consecutive_idle_weekly_reports,
        s.state_json
      FROM users u
      LEFT JOIN user_states s ON s.user_id = u.id
      WHERE u.tg_weekly_report_enabled = TRUE
        AND u.tg_bot_blocked = FALSE
        AND u.telegram_chat_id IS NOT NULL
        AND (u.last_weekly_report_iso_week IS NULL OR u.last_weekly_report_iso_week <> ${isoWeek})
      LIMIT ${CRON_USER_LIMIT}
    `) as WeeklyReportCandidateRow[];

    let sent = 0;
    let paused = 0;
    let blocked = 0;
    let failed = 0;
    let skipped = 0;

    for (let i = 0; i < candidates.length; i += CRON_BATCH_SIZE) {
      if (Date.now() - startedAtMs > MAX_CRON_BATCH_MS) {
        skipped += candidates.length - i;
        break;
      }

      const batch = candidates.slice(i, i + CRON_BATCH_SIZE);
      await Promise.allSettled(
        batch.map(async (user) => {
          if (!user.telegram_chat_id) {
            skipped += 1;
            return;
          }

          // Atomic per-ISO-week idempotency claim
          const claimed = (await sql`
            UPDATE users
            SET
              last_weekly_report_iso_week = ${isoWeek},
              updated_at = NOW()
            WHERE id = ${user.id}
              AND (last_weekly_report_iso_week IS NULL OR last_weekly_report_iso_week <> ${isoWeek})
            RETURNING id
          `) as Array<{ id: string }>;

          if (!claimed[0]) {
            skipped += 1;
            return;
          }

          const stateInput = coerceStateInput(user.state_json, user.child_name);
          const summary = buildParentThreeSentenceSummary({
            state: stateInput,
            wordCatalog: DYNAMIC_WORD_POOL,
            todayDateStr: todayUz,
            weeklyBaseline: {
              prevMasteredWordsCount: user.last_weekly_mastered_count,
              prevWorld0CompletedCount: user.last_weekly_w0_count,
            },
          });

          const isIdleWeek = summary.stats.activeDaysLast7 === 0;
          const nextIdleWeeks = isIdleWeek
            ? (user.consecutive_idle_weekly_reports || 0) + 1
            : 0;

          if (nextIdleWeeks >= MAX_CONSECUTIVE_IDLE_WEEKS) {
            await sql`
              UPDATE users
              SET
                tg_weekly_report_enabled = FALSE,
                consecutive_idle_weekly_reports = ${nextIdleWeeks},
                updated_at = NOW()
              WHERE id = ${user.id}
            `;

            const safeChild = escapeTelegramHtml(summary.childLabel);
            const pauseKeyboard: TelegramInlineButton[][] = [
              [{ text: '🔔 Haftalik hisobotni qayta yoqish', callback_data: 'weekly_on' }],
            ];
            if (isPublicHttpsOrigin(appOrigin)) {
              pauseKeyboard.unshift([
                {
                  text: '🦊 Hozir o‘qishni boshlash',
                  web_app: { url: `${appOrigin.replace(/\/+$/, '')}/?source=tg_weekly_report` },
                },
              ]);
            }

            const pauseRes = await sendTelegramMessageDetailed(
              botToken,
              user.telegram_chat_id,
              `🦊 Assalomu alaykum! Sizni bezovta qilmaslik uchun <b>${safeChild}</b> bo‘yicha haftalik hisobotlarni vaqtincha to‘xtatib turdik.\n\nIstalgan payt quyidagi tugma orqali qayta yoqishingiz mumkin:`,
              pauseKeyboard,
            );

            if (pauseRes.blockedByUser) {
              await sql`
                UPDATE users
                SET
                  tg_bot_blocked = TRUE,
                  tg_reminder_enabled = FALSE,
                  tg_weekly_report_enabled = FALSE,
                  updated_at = NOW()
                WHERE id = ${user.id}
              `;
              blocked += 1;
            } else if (pauseRes.ok) {
              paused += 1;
            } else {
              await sql`
                UPDATE users
                SET
                  tg_weekly_report_enabled = TRUE,
                  last_weekly_report_iso_week = ${user.last_weekly_report_iso_week},
                  consecutive_idle_weekly_reports = ${user.consecutive_idle_weekly_reports},
                  updated_at = NOW()
                WHERE id = ${user.id}
              `;
              failed += 1;
            }
            return;
          }

          const htmlText = formatWeeklyReportTelegramHtml(summary, { isTest: false });
          const keyboard = buildWeeklyReportKeyboard(appOrigin, { includeDisable: true });

          const sendRes = await sendTelegramMessageDetailed(
            botToken,
            user.telegram_chat_id,
            htmlText,
            keyboard,
          );

          if (sendRes.blockedByUser) {
            await sql`
              UPDATE users
              SET
                tg_bot_blocked = TRUE,
                tg_reminder_enabled = FALSE,
                tg_weekly_report_enabled = FALSE,
                updated_at = NOW()
              WHERE id = ${user.id}
            `;
            blocked += 1;
          } else if (sendRes.ok) {
            await sql`
              UPDATE users
              SET
                last_weekly_mastered_count = ${summary.stats.masteredWordsCount},
                last_weekly_w0_count = ${summary.stats.world0CompletedCount},
                consecutive_idle_weekly_reports = ${nextIdleWeeks},
                updated_at = NOW()
              WHERE id = ${user.id}
            `;
            sent += 1;
          } else {
            await sql`
              UPDATE users
              SET
                last_weekly_report_iso_week = ${user.last_weekly_report_iso_week},
                updated_at = NOW()
              WHERE id = ${user.id}
            `;
            failed += 1;
          }
        }),
      );
    }

    return jsonResponse({
      ok: true,
      todayUz,
      isoWeek,
      scanned: candidates.length,
      sent,
      paused,
      blocked,
      failed,
      skipped,
    });
  } catch (err) {
    console.error('Cron weekly report error:', err instanceof Error ? err.message : 'err');
    return jsonResponse({ ok: false, errorUz: 'Haftalik hisobot yuborishda xatolik.' }, 500);
  }
}
