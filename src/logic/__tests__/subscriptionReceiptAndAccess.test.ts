import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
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
  normalizePromoCodeInput,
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
});
