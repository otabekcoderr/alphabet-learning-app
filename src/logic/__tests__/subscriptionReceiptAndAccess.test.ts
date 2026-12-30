import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { deriveTelegramWebhookSecret } from '../../../api/_lib/telegramBot';
import { handleTelegramWebhook } from '../../../api/_lib/telegramWebhookHandler';
import {
  calculateDiscountedAmountUzs,
  DEFAULT_SUBSCRIPTION_ADMIN_ID,
  detectReceiptImageFormat,
  isAuthorizedTelegramAdmin,
  isValidPromoCodeFormat,
  normalizePromoCode,
} from '../../../api/_lib/subscription';
import {
  computeDiscountedPriceUzs,
  FREE_DAILY_ROUNDS_LIMIT,
  FREE_DAILY_SECONDS_LIMIT,
  isFreeDailyLimitReached,
  isWorldLockedForUser,
  mapReceiptHttpErrorToUz,
  normalizePromoCodeInput,
  submitSubscriptionReceiptApi,
} from '../subscription';

const ROOT = path.resolve(__dirname, '../../..');

describe('Subscription Access, Promo Codes, Receipt Validation & API Cap', () => {
  it('locks Worlds 2–5 for free users while keeping World 1 free and all 5 unlocked for subscribers', () => {
    expect(isWorldLockedForUser(1, false)).toBe(false);
    expect(isWorldLockedForUser(2, false)).toBe(true);
    expect(isWorldLockedForUser(3, false)).toBe(true);
    expect(isWorldLockedForUser(4, false)).toBe(true);
    expect(isWorldLockedForUser(5, false)).toBe(true);

    for (const worldId of [1, 2, 3, 4, 5]) {
      expect(isWorldLockedForUser(worldId, true)).toBe(false);
    }
  });

  it('enforces free daily cap at 2 rounds or 10 minutes and bypasses it for active subscribers', () => {
    expect(FREE_DAILY_ROUNDS_LIMIT).toBe(2);
    expect(FREE_DAILY_SECONDS_LIMIT).toBe(600);

    // Under limits
    expect(
      isFreeDailyLimitReached({
        hasActiveSubscription: false,
        dailyPracticeDate: '2026-12-29',
        todayDateStr: '2026-12-29',
        todayPracticedSeconds: 300,
        dailyRoundsDate: '2026-12-29',
        dailyRoundsCompleted: 1,
      }),
    ).toBe(false);

    // Reached 2 full rounds
    expect(
      isFreeDailyLimitReached({
        hasActiveSubscription: false,
        dailyPracticeDate: '2026-12-29',
        todayDateStr: '2026-12-29',
        todayPracticedSeconds: 240,
        dailyRoundsDate: '2026-12-29',
        dailyRoundsCompleted: 2,
      }),
    ).toBe(true);

    // Reached 10 practiced minutes
    expect(
      isFreeDailyLimitReached({
        hasActiveSubscription: false,
        dailyPracticeDate: '2026-12-29',
        todayDateStr: '2026-12-29',
        todayPracticedSeconds: 600,
        dailyRoundsDate: '2026-12-29',
        dailyRoundsCompleted: 1,
      }),
    ).toBe(true);

    // New calendar day resets free limit
    expect(
      isFreeDailyLimitReached({
        hasActiveSubscription: false,
        dailyPracticeDate: '2026-12-28',
        todayDateStr: '2026-12-29',
        todayPracticedSeconds: 900,
        dailyRoundsDate: '2026-12-28',
        dailyRoundsCompleted: 5,
      }),
    ).toBe(false);

    // Active subscriber is never blocked by free cap
    expect(
      isFreeDailyLimitReached({
        hasActiveSubscription: true,
        dailyPracticeDate: '2026-12-29',
        todayDateStr: '2026-12-29',
        todayPracticedSeconds: 900,
        dailyRoundsDate: '2026-12-29',
        dailyRoundsCompleted: 5,
      }),
    ).toBe(false);
  });

  it('normalizes promo codes and computes discounted prices identically on client and server', () => {
    expect(normalizePromoCode('  zukko-20! ')).toBe('ZUKKO-20');
    expect(normalizePromoCodeInput('  zukko-20! ')).toBe('ZUKKO-20');
    expect(isValidPromoCodeFormat('ZUKKO20')).toBe(true);
    expect(isValidPromoCodeFormat('AB')).toBe(false);

    expect(calculateDiscountedAmountUzs(69_000, 20)).toBe(55_200);
    expect(computeDiscountedPriceUzs(69_000, 20)).toBe(55_200);
    expect(calculateDiscountedAmountUzs(119_000, 10)).toBe(107_100);
    expect(computeDiscountedPriceUzs(29_000, 0)).toBe(29_000);
  });

  it('validates receipt image magic bytes for JPEG, PNG, WebP and rejects non-images', () => {
    const jpegBuf = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const pngBuf = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    const webpBuf = Buffer.from('RIFF\x00\x00\x00\x00WEBP', 'ascii');
    const txtBuf = Buffer.from('hello world, not an image', 'utf8');

    expect(detectReceiptImageFormat(jpegBuf)).toEqual({ ext: 'jpg', mime: 'image/jpeg' });
    expect(detectReceiptImageFormat(pngBuf)).toEqual({ ext: 'png', mime: 'image/png' });
    expect(detectReceiptImageFormat(webpBuf)).toEqual({ ext: 'webp', mime: 'image/webp' });
    expect(detectReceiptImageFormat(txtBuf)).toBeNull();
  });

  it('authorizes admin Telegram ID 7746735371 and rejects unauthorized users', () => {
    expect(DEFAULT_SUBSCRIPTION_ADMIN_ID).toBe('7746735371');
    expect(isAuthorizedTelegramAdmin(7746735371)).toBe(true);
    expect(isAuthorizedTelegramAdmin('7746735371')).toBe(true);
    expect(isAuthorizedTelegramAdmin(123456789)).toBe(false);
  });

  it('keeps Vercel api/ serverless function count strictly at 8 (<= 12 Hobby limit)', () => {
    const apiDir = path.join(ROOT, 'api');
    const collectTsFiles = (dir: string): string[] => {
      const results: string[] = [];
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name.startsWith('_')) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          results.push(...collectTsFiles(full));
        } else if (entry.name.endsWith('.ts')) {
          results.push(full);
        }
      }
      return results;
    };

    const functions = collectTsFiles(apiDir);
    expect(functions.length).toBe(8);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    delete process.env.TELEGRAM_BOT_TOKEN;
    delete process.env.DATABASE_URL;
  });

  it('handles /promo and /promo_off in Telegram webhook for admin 7746735371 and blocks non-admins', async () => {
    const botToken = '123456:TEST_BOT_TOKEN_FOR_PROMO_UNIT_TEST';
    process.env.TELEGRAM_BOT_TOKEN = botToken;
    delete process.env.DATABASE_URL;

    const sentMessages: Array<{ chat_id: number | string; text: string }> = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      if (init?.body && typeof init.body === 'string') {
        const parsed = JSON.parse(init.body) as { chat_id?: number | string; text?: string };
        if (parsed.chat_id !== undefined && typeof parsed.text === 'string') {
          sentMessages.push({ chat_id: parsed.chat_id, text: parsed.text });
        }
      }
      return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const secret = deriveTelegramWebhookSecret(botToken);
    const makeWebhookReq = (fromId: number, text: string) =>
      new Request('https://www.zukkokids.uz/api/telegram-webhook', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-telegram-bot-api-secret-token': secret,
        },
        body: JSON.stringify({
          message: {
            message_id: 42,
            from: { id: fromId, first_name: 'Admin' },
            chat: { id: fromId, type: 'private' },
            text,
          },
        }),
      });

    // Non-admin is rejected cleanly
    const resNonAdmin = await handleTelegramWebhook(makeWebhookReq(999999, '/promo ZUKKO20 20'));
    expect(resNonAdmin.status).toBe(200);
    expect(sentMessages.at(-1)?.text).toContain('faqat administrator uchun');

    // Admin 7746735371 with valid percentage including trailing % passes validation and reaches DB check
    const resAdminPromo = await handleTelegramWebhook(
      makeWebhookReq(7746735371, '/promo ZUKKO20 20%'),
    );
    expect(resAdminPromo.status).toBe(200);
    expect(sentMessages.at(-1)?.text).toContain('Ma’lumotlar bazasi ulanmagan');

    // Admin 7746735371 with missing args gets usage hint
    const resAdminHint = await handleTelegramWebhook(makeWebhookReq(7746735371, '/promo'));
    expect(resAdminHint.status).toBe(200);
    expect(sentMessages.at(-1)?.text).toContain('/promo KOD FOIZ');

    // Admin 7746735371 /promo_off without code gets usage hint
    const resAdminOffHint = await handleTelegramWebhook(makeWebhookReq(7746735371, '/promo_off'));
    expect(resAdminOffHint.status).toBe(200);
    expect(sentMessages.at(-1)?.text).toContain('/promo_off KOD');
  });

  it('maps HTTP 413/401/400/429/500 non-JSON responses to clear Uzbek errors instead of network error', async () => {
    expect(mapReceiptHttpErrorToUz(413)).toContain('413');
    expect(mapReceiptHttpErrorToUz(401)).toContain('401');
    expect(mapReceiptHttpErrorToUz(400)).toContain('400');
    expect(mapReceiptHttpErrorToUz(429)).toContain('429');
    expect(mapReceiptHttpErrorToUz(500)).toContain('500');
    expect(mapReceiptHttpErrorToUz(500, 'Aniq server xatosi')).toBe('Aniq server xatosi');

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response('FUNCTION_PAYLOAD_TOO_LARGE', {
        status: 413,
        headers: { 'Content-Type': 'text/plain' },
      }),
    );

    const tinyJpeg = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0])], {
      type: 'image/jpeg',
    });
    const res = await submitSubscriptionReceiptApi({
      planId: '3m',
      file: tinyJpeg,
    });

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.errorUz).toContain('413');
      expect(res.errorUz).not.toContain('Internetni tekshiring');
    }
  });
});
