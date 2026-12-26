import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  POST as notificationsPost,
  sanitizeServerErrorPayload,
} from '../../../api/notifications';
import { resetMemoryRateLimits } from '../../../api/_lib/rateLimit';
import { ErrorBoundary } from '../../components/ErrorBoundary';
import {
  buildSanitizedErrorPayload,
  CLIENT_DEDUP_WINDOW_MS,
  MAX_SESSION_ERROR_REPORTS,
  reportClientError,
  resetErrorMonitoringState,
  sanitizeErrorMessage,
  sanitizeRoute,
  shouldSendErrorReports,
} from '../../services/errorMonitoring';

const ROOT = path.resolve(__dirname, '../../..');

function countApiEndpoints(dir: string): number {
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (entry.name === '_lib') continue;
      total += countApiEndpoints(path.join(dir, entry.name));
    } else if (entry.isFile() && entry.name.endsWith('.ts')) {
      total++;
    }
  }
  return total;
}

describe('S2-4 — PII-free Telegram error monitoring', () => {
  const originalEnv = {
    DATABASE_URL: process.env.DATABASE_URL,
    TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN,
    TELEGRAM_ADMIN_CHAT_ID: process.env.TELEGRAM_ADMIN_CHAT_ID,
  };

  beforeEach(() => {
    resetErrorMonitoringState();
    resetMemoryRateLimits();
    delete process.env.DATABASE_URL;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    for (const [key, val] of Object.entries(originalEnv)) {
      if (val === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = val;
      }
    }
  });

  it('strips all PII (email, phone, token, JWT, childName, publicId, cookie, transcript, audio, query) on client and server', () => {
    const dirtyMessage =
      'Failed fetch https://www.zukkokids.uz/api/state?tg_auth=secret123&email=parent@example.uz ' +
      'bot 9100660571:AAHTestSecretBotToken1234567890 ' +
      'jwt eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3OCJ9.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c ' +
      'Bearer mySecretBearerToken99 ' +
      'childName=Ali publicId=12345678 phone=+998901234567 cookie=sid_abc transcript=olma audio=YWJjZGVmZ2hpamtsbW5vcHFyc3R1dnd4eXowMTIzNDU2Nzg5MDEyMzQ1Njc4OQ==';

    const cleanedClient = sanitizeErrorMessage(dirtyMessage);
    for (const leaked of [
      'tg_auth=secret123',
      'parent@example.uz',
      '9100660571:AAHTestSecretBotToken1234567890',
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9',
      'mySecretBearerToken99',
      'Ali',
      '12345678',
      '+998901234567',
      'sid_abc',
      'transcript=olma',
      'YWJjZGVmZ2hpamtsbW5vcHFyc3R1dnd4eXowMTIzNDU2Nzg5MDEyMzQ1Njc4OQ==',
    ]) {
      expect(cleanedClient).not.toContain(leaked);
    }

    expect(sanitizeRoute('https://www.zukkokids.uz/maxfiylik?token=abc#section')).toBe(
      '/maxfiylik',
    );

    const clientPayload = buildSanitizedErrorPayload({
      errorCode: 'TypeError',
      message: dirtyMessage,
      route: '/dars?childName=Ali&publicId=12345678',
      appVersion: '2.4.0',
      userAgent: 'Mozilla/5.0 email=parent@example.uz',
      timestamp: '2026-12-26T08:00:00.000Z',
    });
    expect(Object.keys(clientPayload).sort()).toEqual([
      'appVersion',
      'errorCode',
      'message',
      'route',
      'timestamp',
      'userAgent',
    ]);
    expect(clientPayload.route).toBe('/dars');
    expect(clientPayload.userAgent).not.toContain('parent@example.uz');

    const serverPayload = sanitizeServerErrorPayload({
      ...clientPayload,
      childName: 'Madina',
      publicId: '87654321',
      email: 'parent@example.uz',
      phone: '+998901234567',
      token: 'secret',
      cookie: 'session=abc',
      audio: 'base64wav',
      transcript: 'anor',
      stack: 'at secret/file.ts:10:5',
    });
    expect(serverPayload).not.toBeNull();
    expect(Object.keys(serverPayload ?? {}).sort()).toEqual([
      'appVersion',
      'errorCode',
      'message',
      'route',
      'timestamp',
      'userAgent',
    ]);
    expect(serverPayload?.message).not.toContain('parent@example.uz');
    expect(serverPayload?.message).not.toContain('12345678');
  });

  it('deduplicates repeated fingerprints and caps total reports per session on the client', () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));

    // Same error within dedup window -> sent only once
    expect(
      reportClientError(
        { errorCode: 'TypeError', message: 'Cannot read x', route: '/' },
        { isProd: true, hostname: 'www.zukkokids.uz', nowMs: 1_000, fetchImpl: fetchMock },
      ),
    ).toBe(true);
    expect(
      reportClientError(
        { errorCode: 'TypeError', message: 'Cannot read x', route: '/' },
        { isProd: true, hostname: 'www.zukkokids.uz', nowMs: 5_000, fetchImpl: fetchMock },
      ),
    ).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Same error after dedup window -> allowed again
    expect(
      reportClientError(
        { errorCode: 'TypeError', message: 'Cannot read x', route: '/' },
        {
          isProd: true,
          hostname: 'www.zukkokids.uz',
          nowMs: 1_000 + CLIENT_DEDUP_WINDOW_MS + 1,
          fetchImpl: fetchMock,
        },
      ),
    ).toBe(true);

    // Distinct errors stop at MAX_SESSION_ERROR_REPORTS
    for (let i = 0; i < MAX_SESSION_ERROR_REPORTS + 3; i++) {
      reportClientError(
        { errorCode: 'Error', message: `Distinct error ${i}`, route: `/r${i}` },
        { isProd: true, hostname: 'www.zukkokids.uz', nowMs: 2_000 + i, fetchImpl: fetchMock },
      );
    }
    expect(fetchMock).toHaveBeenCalledTimes(MAX_SESSION_ERROR_REPORTS);
  });

  it('gates sending in dev and localhost hostnames', () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));

    expect(shouldSendErrorReports({ isProd: false, hostname: 'www.zukkokids.uz' })).toBe(false);
    expect(shouldSendErrorReports({ isProd: true, hostname: 'localhost' })).toBe(false);
    expect(shouldSendErrorReports({ isProd: true, hostname: '127.0.0.1' })).toBe(false);
    expect(shouldSendErrorReports({ isProd: true, hostname: '[::1]' })).toBe(false);
    expect(shouldSendErrorReports({ isProd: true, hostname: 'www.zukkokids.uz' })).toBe(true);

    expect(
      reportClientError(
        { errorCode: 'Error', message: 'Dev error' },
        { isProd: false, hostname: 'www.zukkokids.uz', fetchImpl: fetchMock },
      ),
    ).toBe(false);
    expect(
      reportClientError(
        { errorCode: 'Error', message: 'Localhost error' },
        { isProd: true, hostname: 'localhost', fetchImpl: fetchMock },
      ),
    ).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('never throws when fetch fails synchronously, rejects, or inside ErrorBoundary.componentDidCatch', () => {
    const throwingFetch = vi.fn(() => {
      throw new Error('network down');
    });
    expect(() =>
      reportClientError(
        { errorCode: 'Error', message: 'Boom 1' },
        { isProd: true, hostname: 'www.zukkokids.uz', fetchImpl: throwingFetch },
      ),
    ).not.toThrow();

    const rejectingFetch = vi.fn(async () => {
      throw new Error('rejected');
    });
    expect(() =>
      reportClientError(
        { errorCode: 'Error', message: 'Boom 2' },
        { isProd: true, hostname: 'www.zukkokids.uz', fetchImpl: rejectingFetch },
      ),
    ).not.toThrow();

    const boundary = new ErrorBoundary({ children: null });
    expect(() =>
      boundary.componentDidCatch(new Error('Render crash'), { componentStack: '' }),
    ).not.toThrow();
  });

  it('handles POST /api/notifications?action=error with origin guard, size cap, dedup, rate limit, and PII-free Telegram alert', async () => {
    process.env.TELEGRAM_BOT_TOKEN = '9100660571:sample_bot_token';
    process.env.TELEGRAM_ADMIN_CHAT_ID = '-100123456';

    // Cross-origin blocked
    const evilRes = await notificationsPost(
      new Request('https://www.zukkokids.uz/api/notifications?action=error', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://evil.example',
        },
        body: JSON.stringify({ errorCode: 'Error', message: 'Probe' }),
      }),
    );
    expect(evilRes.status).toBe(403);

    // Oversized body (> 4 KB) blocked
    const bigRes = await notificationsPost(
      new Request('https://www.zukkokids.uz/api/notifications?action=error', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://www.zukkokids.uz',
        },
        body: JSON.stringify({ errorCode: 'Error', message: 'x'.repeat(5000) }),
      }),
    );
    expect(bigRes.status).toBe(413);

    const telegramBodies: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
        if (typeof init?.body === 'string') {
          telegramBodies.push(init.body);
        }
        return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }),
    );

    const makeReq = (msg: string, ip = '203.0.113.40') =>
      new Request('https://www.zukkokids.uz/api/notifications?action=error', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://www.zukkokids.uz',
          'x-forwarded-for': ip,
        },
        body: JSON.stringify({
          errorCode: 'TypeError',
          message: msg,
          route: '/dars?secret=abc',
          appVersion: '2.4.0',
          userAgent: 'TestBrowser/1.0',
          timestamp: '2026-12-26T08:00:00.000Z',
          childName: 'Ali',
          publicId: '12345678',
          email: 'parent@example.uz',
          phone: '+998901234567',
          token: 'secret_tok',
        }),
      });

    // First report forwards sanitized message to Telegram
    const first = await notificationsPost(makeReq('Crash for email=parent@example.uz publicId=12345678'));
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ ok: true, sent: true });
    expect(telegramBodies).toHaveLength(1);
    expect(telegramBodies[0]).not.toContain('parent@example.uz');
    expect(telegramBodies[0]).not.toContain('12345678');
    expect(telegramBodies[0]).not.toContain('secret=abc');
    expect(telegramBodies[0]).not.toContain('Ali');
    expect(telegramBodies[0]).not.toContain('secret_tok');
    expect(telegramBodies[0]).not.toContain('+998901234567');

    // Duplicate report within window is deduplicated without calling Telegram again
    const dup = await notificationsPost(makeReq('Crash for email=parent@example.uz publicId=12345678'));
    expect(dup.status).toBe(200);
    expect(await dup.json()).toEqual({ ok: true, deduplicated: true });
    expect(telegramBodies).toHaveLength(1);

    // Burst from same IP hits 429 after 6 requests total (2 already used)
    for (let i = 0; i < 4; i++) {
      const ok = await notificationsPost(makeReq(`Unique error ${i}`));
      expect(ok.status).toBe(200);
    }
    const limited = await notificationsPost(makeReq('Unique error overflow'));
    expect(limited.status).toBe(429);
    expect(limited.headers.get('retry-after')).toBeTruthy();
  });

  it('keeps api/ at 8 endpoints and wires initErrorMonitoring + ErrorBoundary in src/main.tsx', () => {
    expect(countApiEndpoints(path.join(ROOT, 'api'))).toBe(8);
    const mainSrc = fs.readFileSync(path.join(ROOT, 'src/main.tsx'), 'utf8');
    expect(mainSrc).toContain('initErrorMonitoring()');
    expect(mainSrc).toContain('<ErrorBoundary>');
    expect(mainSrc).toContain('</ErrorBoundary>');
  });
});
