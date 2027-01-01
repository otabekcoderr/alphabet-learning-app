import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DYNAMIC_WORD_POOL } from '../../data/curriculum';
import {
  buildParentThreeSentenceSummary,
  formatGraphemeLabel,
  formatLearningToken,
  getIsoWeekKeyFromDateStr,
  type ParentSummaryStateInput,
} from '../parentSummary';
import { GET as notificationsGet, POST as notificationsPost } from '../../../api/notifications';
import {
  buildWeeklyReportKeyboard,
  escapeTelegramHtml,
  formatWeeklyReportTelegramHtml,
  getTashkentWeekday,
  WEEKLY_TEST_COOLDOWN_SEC,
} from '../../../api/_lib/weeklyReport';
import { resetMemoryRateLimits } from '../../../api/_lib/rateLimit';

const ROOT = path.resolve(__dirname, '../../..');
const FORBIDDEN_NEGATIVE_WORDS = /\b(xato|qoloq|zaif|yomon|yutqaz|non emas)\b/i;

describe('ParentCorner 3-Sentence Summary & Weekly Telegram Report', () => {
  const originalEnv = {
    CRON_SECRET: process.env.CRON_SECRET,
    TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN,
    DATABASE_URL: process.env.DATABASE_URL,
    SESSION_SECRET: process.env.SESSION_SECRET,
  };

  afterEach(() => {
    resetMemoryRateLimits();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    for (const [k, v] of Object.entries(originalEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  it('keeps src/logic/parentSummary.ts strictly zero-import for safe src/ + api/ ESM sharing', () => {
    const src = fs.readFileSync(path.join(ROOT, 'src/logic/parentSummary.ts'), 'utf8');
    expect(src).not.toMatch(/^\s*import\s+/m);
  });

  it('generates clean, warm 3-sentence summary for cold-start (0 lessons) without draft or negative phrasing', () => {
    const summary = buildParentThreeSentenceSummary({
      state: { profile: { name: 'Yulduzcha' }, scriptMode: 'new_2027' },
      wordCatalog: DYNAMIC_WORD_POOL,
      todayDateStr: '2027-01-03',
    });

    expect(summary.stage).toBe('cold_start');
    expect(summary.sentences).toHaveLength(3);
    expect(summary.stats.activeDaysLast7).toBe(0);
    expect(summary.stats.masteredWordsCount).toBe(0);
    for (const s of summary.sentences) {
      expect(s.bodyUz.trim().length).toBeGreaterThan(20);
      expect(s.bodyUz).not.toMatch(FORBIDDEN_NEGATIVE_WORDS);
    }
  });

  it('generates accurate 0-olam (World 0) summary for in-progress and graduated children', () => {
    const inProgress = buildParentThreeSentenceSummary({
      state: {
        profile: { name: 'Zukko' },
        world0Active: true,
        world0Progress: { completedLessonIds: [1, 2, 3], unlockedLessonId: 4, graduatedAt: null },
        practiceDates: ['2027-01-01', '2027-01-02', '2027-01-03'],
        completedSessionsCount: 3,
      },
      wordCatalog: DYNAMIC_WORD_POOL,
      todayDateStr: '2027-01-03',
      weeklyBaseline: { prevMasteredWordsCount: 0, prevWorld0CompletedCount: 1 },
    });

    expect(inProgress.stage).toBe('world0');
    expect(inProgress.stats.world0CompletedCount).toBe(3);
    expect(inProgress.stats.weeklyNewWorld0Delta).toBe(2);
    expect(inProgress.stats.streakDays).toBe(3);
    expect(inProgress.sentences[0].bodyUz).toContain('3/6');
    expect(inProgress.sentences[0].bodyUz).toContain('shundan 2 tasi shu hafta');
    expect(inProgress.sentences[1].bodyUz).toContain('«M»');

    const graduated = buildParentThreeSentenceSummary({
      state: {
        profile: { name: 'Zukko' },
        world0Active: true,
        world0Progress: {
          completedLessonIds: [1, 2, 3, 4, 5, 6],
          unlockedLessonId: 6,
          graduatedAt: '2027-01-03T10:00:00.000Z',
        },
        practiceDates: ['2027-01-03'],
        completedSessionsCount: 6,
      },
      wordCatalog: DYNAMIC_WORD_POOL,
      todayDateStr: '2027-01-03',
    });

    expect(graduated.stage).toBe('world0');
    expect(graduated.sentences[1].bodyUz).toContain('1-olam');
  });

  it('handles Worlds 1-4 problem graphemes, reading speed gain, weekly delta, and scriptMode cleanly', () => {
    const baseState: ParentSummaryStateInput = {
      profile: { name: 'Madina' },
      activeWorldId: 3,
      practiceDates: ['2026-12-30', '2027-01-01', '2027-01-02', '2027-01-03'],
      completedSessionsCount: 8,
      recentReadingTimesMs: [3400, 3200, 3100, 2200, 2100, 2000],
      wordProgress: {
        ona: { status: 'mastered', attemptCount: 2, assistedCount: 0 },
        non: { status: 'mastered', attemptCount: 1, assistedCount: 0 },
        olma: { status: 'mastered', attemptCount: 1, assistedCount: 0 },
        kitob: { status: 'mastered', attemptCount: 1, assistedCount: 0 },
        shar: { status: 'assisted', attemptCount: 2, assistedCount: 2 },
        mushuk: { status: 'assisted', attemptCount: 2, assistedCount: 1 },
        tosh: { status: 'assisted', attemptCount: 1, assistedCount: 1 },
      },
      scriptMode: 'new_2027',
    };

    const newScript = buildParentThreeSentenceSummary({
      state: baseState,
      wordCatalog: DYNAMIC_WORD_POOL,
      todayDateStr: '2027-01-03',
      weeklyBaseline: { prevMasteredWordsCount: 1, prevWorld0CompletedCount: 0 },
    });

    expect(newScript.stage).toBe('worlds_1_4');
    expect(newScript.stats.activeDaysLast7).toBe(4);
    expect(newScript.stats.streakDays).toBe(3);
    expect(newScript.stats.weeklyNewMasteredDelta).toBe(3);
    expect(newScript.stats.speedGainSec).toBeGreaterThanOrEqual(1.0);
    expect(newScript.focusGrapheme).toBe('sh');
    expect(newScript.focusDisplayToken).toBe('Ş');
    expect(newScript.sentences[0].bodyUz).toContain('shu hafta 3 ta yangi so‘zni');
    expect(newScript.sentences[1].bodyUz).toContain('«Ş»');
    expect(newScript.sentences[2].bodyUz).toContain('Oshxonada «Ş»');
    // Ordinary Uzbek prose should NOT be mangled to "Oşxonada"
    expect(newScript.sentences[2].bodyUz).not.toContain('Oşxonada');

    const legacyScript = buildParentThreeSentenceSummary({
      state: { ...baseState, scriptMode: 'legacy_1995' },
      wordCatalog: DYNAMIC_WORD_POOL,
      todayDateStr: '2027-01-03',
    });

    expect(legacyScript.focusDisplayToken).toBe('Sh');
    expect(legacyScript.sentences[1].bodyUz).toContain('«Sh»');
    expect(legacyScript.sentences[2].bodyUz).toContain('Oshxonada «Sh»');
    expect(formatGraphemeLabel('oʻ', 'new_2027')).toBe('Ö');
    expect(formatGraphemeLabel('oʻ', 'legacy_1995')).toBe('Oʻ');
    expect(formatLearningToken('O‘RDAK', 'new_2027')).toBe('ÖRDAK');
    expect(formatLearningToken('O‘RDAK', 'legacy_1995')).toBe('OʻRDAK');
  });

  it('handles World 5 sentences and dormant (0 active days in last 7) states gracefully', () => {
    const world5 = buildParentThreeSentenceSummary({
      state: {
        profile: { name: 'Ali' },
        activeWorldId: 5,
        practiceDates: ['2027-01-02', '2027-01-03'],
        completedSessionsCount: 10,
        wordProgress: {
          gap_olma_shirin: { status: 'mastered', attemptCount: 1, assistedCount: 0 },
          gap_bola_kitob: { status: 'mastered', attemptCount: 1, assistedCount: 0 },
        },
      },
      wordCatalog: DYNAMIC_WORD_POOL,
      todayDateStr: '2027-01-03',
    });

    expect(world5.stage).toBe('world5');
    expect(world5.stats.world5MasteredCount).toBe(2);
    expect(world5.sentences[0].bodyUz).toContain('5-olamda 2 ta qisqa gap');
    expect(world5.sentences[2].bodyUz).toContain('3 so‘zli ertak');

    const dormant = buildParentThreeSentenceSummary({
      state: {
        profile: { name: 'Ali' },
        activeWorldId: 2,
        practiceDates: ['2026-12-10'],
        completedSessionsCount: 4,
        wordProgress: {
          ona: { status: 'mastered', attemptCount: 1, assistedCount: 0 },
        },
      },
      wordCatalog: DYNAMIC_WORD_POOL,
      todayDateStr: '2027-01-03',
    });

    expect(dormant.stage).toBe('dormant');
    expect(dormant.stats.activeDaysLast7).toBe(0);
    expect(dormant.sentences[0].bodyUz).toContain('tanaffus');
    for (const s of dormant.sentences) {
      expect(s.bodyUz).not.toMatch(FORBIDDEN_NEGATIVE_WORDS);
    }
  });

  it('escapes HTML safely in Telegram weekly report and formats ISO week + Tashkent weekday', () => {
    const summary = buildParentThreeSentenceSummary({
      state: { profile: { name: '<b>Bob & A<1></b>' } },
      wordCatalog: DYNAMIC_WORD_POOL,
      todayDateStr: '2027-01-03',
    });

    const html = formatWeeklyReportTelegramHtml(summary, { isTest: true });
    expect(html).toContain('&lt;b&gt;Bob &amp; A&lt;1&gt;&lt;/b&gt;');
    expect(html).not.toContain('<b>Bob & A');
    expect(escapeTelegramHtml('a < b & c > d')).toBe('a &lt; b &amp; c &gt; d');

    const keyboard = buildWeeklyReportKeyboard('https://www.zukkokids.uz', { includeDisable: true });
    expect(keyboard).toHaveLength(2);
    expect(keyboard[0]?.[0]?.web_app?.url).toBe('https://www.zukkokids.uz/?source=tg_weekly_report');
    expect(keyboard[1]?.[0]?.callback_data).toBe('weekly_off');

    expect(getIsoWeekKeyFromDateStr('2027-01-03')).toBe('2026-W53');
    expect(getIsoWeekKeyFromDateStr('2027-01-04')).toBe('2027-W01');
    // 2027-01-03 15:00 UTC = 2027-01-03 20:00 Tashkent (Sunday = 0)
    expect(getTashkentWeekday(new Date('2027-01-03T15:00:00.000Z'))).toBe(0);
  });

  it('enforces CRON_SECRET on cron-weekly-report and origin + auth guards on weekly-report-test', async () => {
    delete process.env.CRON_SECRET;
    const unconfiguredRes = await notificationsGet(
      new Request('https://www.zukkokids.uz/api/notifications?action=cron-weekly-report'),
    );
    expect(unconfiguredRes.status).toBe(503);

    process.env.CRON_SECRET = 'weekly_cron_secret_2027';
    const unauthorizedRes = await notificationsGet(
      new Request('https://www.zukkokids.uz/api/notifications?action=cron-weekly-report', {
        headers: { Authorization: 'Bearer wrong' },
      }),
    );
    expect(unauthorizedRes.status).toBe(401);

    const evilOriginTest = await notificationsPost(
      new Request('https://www.zukkokids.uz/api/notifications?action=weekly-report-test', {
        method: 'POST',
        headers: { Origin: 'https://evil.example' },
      }),
    );
    expect(evilOriginTest.status).toBe(403);

    process.env.DATABASE_URL = 'postgres://user:pass@localhost:5432/alifbo';
    process.env.TELEGRAM_BOT_TOKEN = '123456:test_token';
    const unauthTest = await notificationsPost(
      new Request('https://www.zukkokids.uz/api/notifications?action=weekly-report-test', {
        method: 'POST',
        headers: { Origin: 'https://www.zukkokids.uz' },
      }),
    );
    expect(unauthTest.status).toBe(401);
    expect(WEEKLY_TEST_COOLDOWN_SEC).toBe(600);
  });

  it('registers Sunday 20:00 UZ cron and rewrites in vercel.json while keeping 8/12 endpoints', () => {
    const vercelConfig = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'),
    ) as {
      rewrites: Array<{ source: string; destination: string }>;
      crons: Array<{ path: string; schedule: string }>;
    };

    expect(vercelConfig.rewrites).toEqual(
      expect.arrayContaining([
        {
          source: '/api/notifications/weekly-report-test',
          destination: '/api/notifications?action=weekly-report-test',
        },
        {
          source: '/api/cron/weekly-report',
          destination: '/api/notifications?action=cron-weekly-report',
        },
      ]),
    );
    expect(vercelConfig.crons).toEqual(
      expect.arrayContaining([
        { path: '/api/cron/daily-reminder', schedule: '0 14 * * *' },
        { path: '/api/cron/weekly-report', schedule: '0 15 * * 0' },
      ]),
    );
    expect(vercelConfig.crons.length).toBeLessThanOrEqual(2);
  });
});
