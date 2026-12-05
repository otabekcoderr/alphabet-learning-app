import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  formatAccountPublicId,
  generateAccountPublicId as generateServerAccountPublicId,
  isValidAccountPublicId as isValidServerAccountPublicId,
} from '../../../api/_lib/crypto';
import {
  analyzeWavSilence,
  detectAudioFormat,
  evaluateSttMatch,
  normalizeUzbekServer,
  SttUpstreamError,
  transcribeAudioBuffer,
  VoiceLabSttCreditsError,
} from '../../../api/_lib/stt';
import { POST as sttPost } from '../../../api/stt';
import { handleHealthCheck as healthGet } from '../../../api/_lib/health';
import { resetMemoryRateLimits } from '../../../api/_lib/rateLimit';
import {
  computeNextSttFailureCount,
  STT_FALLBACK_FAILURE_THRESHOLD,
} from '../../components/LessonPlayer';
import {
  isSttTerminalOrLimitedError,
  startMicRecording,
  SttRequestError,
  verifyAudioWithStt,
} from '../../utils/audioRecorder';
import { resetMemoryTelegramAuthStore } from '../../../api/_lib/telegramAuthStore';
import {
  createTelegramLoginToken,
  deriveTelegramWebhookSecret,
  generateSixDigitCode,
  hashTelegramAuthCode,
  isPublicHttpsOrigin,
  resolveTelegramBotUsernameAsync,
  verifyTelegramLoginToken,
} from '../../../api/_lib/telegramBot';
import {
  DELETE as authSessionDelete,
  GET as authSessionGet,
  POST as authSessionPost,
} from '../../../api/auth/session';
import {
  GET as telegramAuthGet,
  POST as telegramAuthPost,
} from '../../../api/auth/telegram';
import {
  GET as telegramWebhookGet,
  POST as telegramWebhookPost,
} from '../../../api/telegram-webhook';

function buildPcm16MonoWav(samples: Int16Array, sampleRate = 16_000): Buffer {
  const dataBytes = samples.length * 2;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8, 'ascii');
  buf.write('fmt ', 12, 'ascii');
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36, 'ascii');
  buf.writeUInt32LE(dataBytes, 40);
  for (let i = 0; i < samples.length; i++) {
    buf.writeInt16LE(samples[i] ?? 0, 44 + i * 2);
  }
  return buf;
}

describe('Cloud STT, Server Public IDs, and Telegram Bot Auth helpers', () => {
  const originalEnv = {
    TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN,
    TELEGRAM_BOT_USERNAME: process.env.TELEGRAM_BOT_USERNAME,
    VITE_TELEGRAM_BOT_USERNAME: process.env.VITE_TELEGRAM_BOT_USERNAME,
    TELEGRAM_WEBHOOK_SECRET: process.env.TELEGRAM_WEBHOOK_SECRET,
    DATABASE_URL: process.env.DATABASE_URL,
    VERCEL: process.env.VERCEL,
    SESSION_SECRET: process.env.SESSION_SECRET,
    VOICELAB_API_KEY: process.env.VOICELAB_API_KEY,
    UZBEKVOICE_API_KEY: process.env.UZBEKVOICE_API_KEY,
    STT_BACKEND_URL: process.env.STT_BACKEND_URL,
    ENABLE_CLOUD_STT_FALLBACK: process.env.ENABLE_CLOUD_STT_FALLBACK,
    STT_PROXY_TIMEOUT_MS: process.env.STT_PROXY_TIMEOUT_MS,
    STT_HEALTH_TIMEOUT_MS: process.env.STT_HEALTH_TIMEOUT_MS,
  };

  afterEach(() => {
    resetMemoryTelegramAuthStore();
    resetMemoryRateLimits();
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
  it('detects pure-silence WAV, non-silent sine WAV, and skips non-WAV buffers', () => {
    const silentSamples = new Int16Array(8000);
    const silentWav = buildPcm16MonoWav(silentSamples);
    const silentRes = analyzeWavSilence(silentWav);
    expect(silentRes.isWav).toBe(true);
    expect(silentRes.isSilence).toBe(true);
    expect(silentRes.origMs).toBe(500);
    expect(silentRes.trimmedMs).toBe(0);

    const sineSamples = new Int16Array(8000);
    for (let i = 0; i < sineSamples.length; i++) {
      sineSamples[i] = Math.round(Math.sin((2 * Math.PI * 440 * i) / 16_000) * 0.3 * 32767);
    }
    const sineWav = buildPcm16MonoWav(sineSamples);
    const sineRes = analyzeWavSilence(sineWav);
    expect(sineRes.isWav).toBe(true);
    expect(sineRes.isSilence).toBe(false);
    expect(sineRes.trimmedMs).toBeGreaterThan(0);

    const mp3Buf = Buffer.from('ID3\x04\x00\x00\x00\x00\x00\x00mock-mp3-data', 'binary');
    const mp3Res = analyzeWavSilence(mp3Buf);
    expect(mp3Res).toEqual({
      isWav: false,
      isSilence: false,
      origMs: 0,
      trimmedMs: 0,
      maxRms: 0,
    });
    expect(detectAudioFormat(silentWav)).toEqual({ mime: 'audio/wav', ext: 'wav' });
    expect(detectAudioFormat(mp3Buf)).toEqual({ mime: 'audio/mpeg', ext: 'mp3' });
  });

  it('normalizes Uzbek STT transcripts and matches expected words, spaced syllables, and apostrophes', () => {
    expect(normalizeUzbekServer('Anor!')).toBe('anor');
    expect(normalizeUzbekServer('O‘rdak')).toBe("o'rdak");

    expect(evaluateSttMatch('Anor.', 'anor', ['anor'])).toEqual({
      normalized: 'anor',
      accepted: true,
    });
    expect(evaluateSttMatch('O na', 'ona', ['ona'])).toEqual({
      normalized: 'o na',
      accepted: true,
    });
    expect(evaluateSttMatch('O‘rdak!', "o'rdak", ['ordak'])).toEqual({
      normalized: "o'rdak",
      accepted: true,
    });
    expect(evaluateSttMatch('kitob', 'anor', ['anor'])).toEqual({
      normalized: 'kitob',
      accepted: false,
    });
  });

  it('generates collision-free 8-digit numeric server public account IDs', () => {
    const generated = new Set<string>();
    for (let i = 0; i < 100; i++) {
      const id = generateServerAccountPublicId();
      expect(isValidServerAccountPublicId(id)).toBe(true);
      expect(id).toMatch(/^[1-9]\d{7}$/);
      expect(formatAccountPublicId(id)).toMatch(/^[1-9]\d{3}-\d{4}$/);
      generated.add(id);
    }
    expect(generated.size).toBe(100);
    expect(isValidServerAccountPublicId('ALF-2345-6789')).toBe(false);
    expect(formatAccountPublicId('48291034')).toBe('4829-1034');
  });

  it('creates and verifies HMAC-signed Telegram deep-link login tokens within Telegram 64-char limit', () => {
    const botToken = '9100660571:sample_bot_token';
    for (let i = 0; i < 50; i++) {
      const token = createTelegramLoginToken(botToken);
      expect(`auth_${token}`.length).toBeLessThanOrEqual(64);
      expect(verifyTelegramLoginToken(token, botToken)).toBe(true);
      expect(verifyTelegramLoginToken(`${token}x`, botToken)).toBe(false);
      expect(verifyTelegramLoginToken(token, '9100660571:wrong_token')).toBe(false);
    }
    expect(verifyTelegramLoginToken('invalid', botToken)).toBe(false);
  });

  it('runs end-to-end Telegram Bot Deep-Link start -> webhook approval -> status polling -> replay protection', async () => {
    const botToken = '9100660571:sample_bot_token';
    process.env.TELEGRAM_BOT_TOKEN = botToken;
    process.env.TELEGRAM_BOT_USERNAME = 'zukkokidsuz_bot';
    process.env.SESSION_SECRET = 'test_alifbo_session_secret';
    delete process.env.TELEGRAM_WEBHOOK_SECRET;
    delete process.env.DATABASE_URL;
    delete process.env.VERCEL;

    const sentTelegramMessages: Array<{
      chat_id: number | string;
      text: string;
      reply_markup?: { inline_keyboard?: Array<Array<{ text?: string; url?: string }>> };
    }> = [];
    const fetchStub = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/sendMessage') && typeof init?.body === 'string') {
        sentTelegramMessages.push(
          JSON.parse(init.body) as {
            chat_id: number | string;
            text: string;
            reply_markup?: { inline_keyboard?: Array<Array<{ text?: string; url?: string }>> };
          },
        );
      }
      return new Response(JSON.stringify({ ok: true, result: {} }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchStub);

    // 1. Start deep-link auth flow
    const startRes = await telegramAuthPost(
      new Request('http://localhost:5173/api/auth/telegram?action=start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ childName: 'Madina', avatarId: 'owl' }),
      }),
    );
    expect(startRes.status).toBe(200);
    const startJson = (await startRes.json()) as {
      ok: boolean;
      token: string;
      deepLink: string;
      botUsername: string;
    };
    expect(startJson.ok).toBe(true);
    expect(startJson.botUsername).toBe('zukkokidsuz_bot');
    expect(startJson.deepLink).toBe(
      `https://t.me/zukkokidsuz_bot?start=auth_${encodeURIComponent(startJson.token)}`,
    );

    // 2. Status before user taps Start in Telegram -> pending
    const pendingRes = await telegramAuthGet(
      new Request(
        `http://localhost:5173/api/auth/telegram?action=status&token=${encodeURIComponent(startJson.token)}`,
      ),
    );
    expect(pendingRes.status).toBe(200);
    expect(await pendingRes.json()).toEqual({ ok: true, status: 'pending' });

    // 3. Reject webhook call with invalid secret token
    const badWebhookRes = await telegramWebhookPost(
      new Request('http://localhost:5173/api/telegram-webhook', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-telegram-bot-api-secret-token': 'wrong-secret',
        },
        body: JSON.stringify({}),
      }),
    );
    expect(badWebhookRes.status).toBe(403);

    // 4. Valid webhook update `/start auth_<token>` approves session and sends confirmation text
    const webhookSecret = deriveTelegramWebhookSecret(botToken);
    const webhookRes = await telegramWebhookPost(
      new Request('https://alifbo-eight.vercel.app/api/telegram-webhook', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-telegram-bot-api-secret-token': webhookSecret,
        },
        body: JSON.stringify({
          update_id: 1001,
          message: {
            message_id: 12,
            chat: { id: 987654321, type: 'private' },
            from: {
              id: 987654321,
              is_bot: false,
              first_name: 'Aziza',
              username: 'aziza_uz',
            },
            text: `/start auth_${startJson.token}`,
          },
        }),
      }),
    );
    expect(webhookRes.status).toBe(200);
    expect(sentTelegramMessages).toHaveLength(1);
    expect(sentTelegramMessages[0]?.chat_id).toBe(987654321);
    expect(sentTelegramMessages[0]?.text).toBe(
      '✅ Kirish tasdiqlandi! Endi saytga qaytishingiz mumkin.\n\n⏰ Eslatma: Har kuni Toshkent vaqti bilan soat <b>19:00</b> da (agar o‘sha kuni mashq qilinmagan bo‘lsa) kunlik mashq eslatmasi yuboriladi.',
    );
    expect(sentTelegramMessages[0]?.reply_markup?.inline_keyboard?.[0]?.[0]?.url).toContain(
      `?tg_auth=${encodeURIComponent(startJson.token)}`,
    );

    // 5. Polling /api/auth/telegram?action=status returns approved session + Set-Cookie + 8-digit publicId
    const approvedRes = await telegramAuthGet(
      new Request(
        `http://localhost:5173/api/auth/telegram?action=status&token=${encodeURIComponent(startJson.token)}`,
      ),
    );
    expect(approvedRes.status).toBe(200);
    expect(approvedRes.headers.get('set-cookie')).toContain('alifbo_session=');
    const approvedJson = (await approvedRes.json()) as {
      ok: boolean;
      status: string;
      childName: string;
      avatarId: string;
      session: { id: string; publicId: string; contact: string; provider: string };
    };
    expect(approvedJson.ok).toBe(true);
    expect(approvedJson.status).toBe('approved');
    expect(approvedJson.childName).toBe('Madina');
    expect(approvedJson.avatarId).toBe('owl');
    expect(approvedJson.session.provider).toBe('telegram');
    expect(approvedJson.session.contact).toBe('@aziza_uz');
    expect(approvedJson.session.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(approvedJson.session.publicId).toMatch(/^[1-9]\d{7}$/);

    // 6. Replaying the same token after consumption is blocked (`expired`)
    const replayRes = await telegramAuthGet(
      new Request(
        `http://localhost:5173/api/auth/telegram?action=status&token=${encodeURIComponent(startJson.token)}`,
      ),
    );
    expect(replayRes.status).toBe(200);
    expect(await replayRes.json()).toEqual({ ok: true, status: 'expired' });
  });

  it('generates valid 6-digit Telegram OTP codes, deterministic hashes, and valid webhook secrets', () => {
    for (let i = 0; i < 50; i++) {
      const code = generateSixDigitCode();
      expect(code).toMatch(/^\d{6}$/);
      const num = Number(code);
      expect(num).toBeGreaterThanOrEqual(100_000);
      expect(num).toBeLessThanOrEqual(999_999);
    }

    const hashA = hashTelegramAuthCode('123456', '9100:tokenA');
    const hashB = hashTelegramAuthCode('123456', '9100:tokenA');
    const hashDiffCode = hashTelegramAuthCode('654321', '9100:tokenA');
    const hashDiffToken = hashTelegramAuthCode('123456', '9100:tokenB');
    expect(hashA).toBe(hashB);
    expect(hashA).not.toBe(hashDiffCode);
    expect(hashA).not.toBe(hashDiffToken);

    const secret = deriveTelegramWebhookSecret('9100660571:sample_bot_token');
    expect(secret).toMatch(/^[A-Za-z0-9_-]{1,256}$/);

    expect(isPublicHttpsOrigin('https://www.zukkokids.uz')).toBe(true);
    expect(isPublicHttpsOrigin('https://zukkokids.uz')).toBe(true);
    expect(isPublicHttpsOrigin('http://localhost:5173')).toBe(false);
    expect(isPublicHttpsOrigin('https://127.0.0.1:8765')).toBe(false);
  });

  it('resolves Telegram bot username dynamically via getMe when env is unset and falls back safely', async () => {
    delete process.env.TELEGRAM_BOT_USERNAME;
    delete process.env.VITE_TELEGRAM_BOT_USERNAME;

    const getMeFetch = vi.fn(async () =>
      new Response(JSON.stringify({ ok: true, result: { username: 'zukkokidsuz_bot' } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', getMeFetch);

    const dynamicUsername = await resolveTelegramBotUsernameAsync('9100660571:dynamic_token_a');
    expect(dynamicUsername).toBe('zukkokidsuz_bot');
    expect(getMeFetch).toHaveBeenCalledTimes(1);

    // Cached for same bot token
    const cachedUsername = await resolveTelegramBotUsernameAsync('9100660571:dynamic_token_a');
    expect(cachedUsername).toBe('zukkokidsuz_bot');
    expect(getMeFetch).toHaveBeenCalledTimes(1);

    // Network failure falls back to default username
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('network error');
      }),
    );
    const fallbackUsername = await resolveTelegramBotUsernameAsync('9100660571:dynamic_token_b');
    expect(fallbackUsername).toBe('zukkokidsuz_bot');
  });

  it('routes consolidated telegram, session, and webhook handlers properly', async () => {
    process.env.TELEGRAM_BOT_TOKEN = '9100660571:sample_bot_token';
    process.env.TELEGRAM_BOT_USERNAME = 'zukkokidsuz_bot';
    delete process.env.DATABASE_URL;
    delete process.env.VERCEL;

    // Telegram auth consolidated GET/POST validation & GET ?action=start
    const tgGetBad = await telegramAuthGet(
      new Request('http://localhost:5173/api/auth/telegram?action=unknown'),
    );
    expect(tgGetBad.status).toBe(400);

    const tgPostBad = await telegramAuthPost(
      new Request('http://localhost:5173/api/auth/telegram?action=unknown', {
        method: 'POST',
      }),
    );
    expect(tgPostBad.status).toBe(400);

    const tgStartGet = await telegramAuthGet(
      new Request('http://localhost:5173/api/auth/telegram?action=start&childName=Ali&avatarId=fox'),
    );
    expect(tgStartGet.status).toBe(200);
    const tgStartGetJson = (await tgStartGet.json()) as {
      ok: boolean;
      deepLink: string;
      token: string;
    };
    expect(tgStartGetJson.ok).toBe(true);
    expect(tgStartGetJson.deepLink).toContain(`?start=auth_${encodeURIComponent(tgStartGetJson.token)}`);

    // Session consolidated endpoint: providers, me (explicit + default), logout (POST + DELETE), invalid action
    const providersRes = await authSessionGet(
      new Request('http://localhost:5173/api/auth/session?action=providers'),
    );
    expect(providersRes.status).toBe(200);
    const providersJson = (await providersRes.json()) as {
      ok: boolean;
      dbConfigured: boolean;
      telegram: boolean;
      telegramBotUsername: string | null;
    };
    expect(providersJson.ok).toBe(true);
    expect(providersJson.dbConfigured).toBe(false);
    expect(providersJson.telegram).toBe(true);
    expect(providersJson.telegramBotUsername).toBe('zukkokidsuz_bot');

    const meDefaultRes = await authSessionGet(
      new Request('http://localhost:5173/api/auth/session'),
    );
    expect(meDefaultRes.status).toBe(200);
    expect(await meDefaultRes.json()).toEqual({
      ok: true,
      authenticated: false,
      dbConfigured: false,
    });

    const meExplicitRes = await authSessionGet(
      new Request('http://localhost:5173/api/auth/session?action=me'),
    );
    expect(meExplicitRes.status).toBe(200);
    expect(await meExplicitRes.json()).toEqual({
      ok: true,
      authenticated: false,
      dbConfigured: false,
    });

    const sessionGetBad = await authSessionGet(
      new Request('http://localhost:5173/api/auth/session?action=invalid'),
    );
    expect(sessionGetBad.status).toBe(400);

    const sessionPostBad = await authSessionPost(
      new Request('http://localhost:5173/api/auth/session?action=invalid', {
        method: 'POST',
      }),
    );
    expect(sessionPostBad.status).toBe(400);

    const logoutPostRes = await authSessionPost(
      new Request('http://localhost:5173/api/auth/session?action=logout', {
        method: 'POST',
      }),
    );
    expect(logoutPostRes.status).toBe(200);
    expect(logoutPostRes.headers.get('set-cookie')).toContain('alifbo_session=;');

    const logoutDeleteRes = await authSessionDelete(
      new Request('http://localhost:5173/api/auth/session', {
        method: 'DELETE',
      }),
    );
    expect(logoutDeleteRes.status).toBe(200);
    expect(logoutDeleteRes.headers.get('set-cookie')).toContain('alifbo_session=;');

    // Telegram webhook GET setup returns 503 when TELEGRAM_BOT_TOKEN is unset
    delete process.env.TELEGRAM_BOT_TOKEN;
    const setupUnconfiguredRes = await telegramWebhookGet(
      new Request('http://localhost:5173/api/telegram-webhook'),
    );
    expect(setupUnconfiguredRes.status).toBe(503);
  });

  it('reports accurate STT/TTS readiness in /api/health and handles STT failover cleanly', async () => {
    delete process.env.STT_BACKEND_URL;
    delete process.env.UZBEKVOICE_API_KEY;
    delete process.env.VOICELAB_API_KEY;

    const unconfiguredRes = await healthGet();
    expect(unconfiguredRes.status).toBe(503);
    expect(await unconfiguredRes.json()).toEqual({
      ok: false,
      status: 'unconfigured',
      stt_provider: 'none',
      tts_ready: false,
      configured_providers: { proxy: false, uzbekvoice: false, voicelab: false },
    });

    process.env.VOICELAB_API_KEY = 'vlk_test_key';
    const voiceLabOnlyRes = await healthGet();
    expect(voiceLabOnlyRes.status).toBe(200);
    expect(await voiceLabOnlyRes.json()).toEqual({
      ok: true,
      status: 'ready',
      stt_provider: 'voicelab',
      tts_ready: true,
      configured_providers: { proxy: false, uzbekvoice: false, voicelab: true },
    });

    process.env.UZBEKVOICE_API_KEY = 'uzv_test_key';
    const bothRes = await healthGet();
    expect(bothRes.status).toBe(200);
    expect(await bothRes.json()).toEqual({
      ok: true,
      status: 'ready',
      stt_provider: 'uzbekvoice',
      tts_ready: true,
      configured_providers: { proxy: false, uzbekvoice: true, voicelab: true },
    });

    delete process.env.VOICELAB_API_KEY;
    const uzbekVoiceOnlyRes = await healthGet();
    expect(uzbekVoiceOnlyRes.status).toBe(200);
    expect(await uzbekVoiceOnlyRes.json()).toEqual({
      ok: true,
      status: 'ready',
      stt_provider: 'uzbekvoice',
      tts_ready: false,
      configured_providers: { proxy: false, uzbekvoice: true, voicelab: false },
    });

    // Failover: UzbekVoice HTTP 500 -> VoiceLab HTTP 200
    process.env.UZBEKVOICE_API_KEY = 'uzv_test_key';
    process.env.VOICELAB_API_KEY = 'vlk_test_key';
    const sampleWav = buildPcm16MonoWav(new Int16Array(1600).fill(500));
    const fetchFailover = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('uzbekvoice')) {
        return new Response('upstream error', { status: 500 });
      }
      return new Response(JSON.stringify({ transcript: 'anor' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchFailover);

    const failoverResult = await transcribeAudioBuffer(sampleWav, { contentType: 'audio/wav' });
    expect(failoverResult).toEqual({ transcript: 'anor', provider: 'voicelab' });
    expect(fetchFailover).toHaveBeenCalledTimes(2);

    // VoiceLab HTTP 402 throws VoiceLabSttCreditsError immediately without retrying
    delete process.env.UZBEKVOICE_API_KEY;
    const fetchCredits402 = vi.fn(async () => {
      return new Response(JSON.stringify({ error: { code: 'insufficient_credits' } }), {
        status: 402,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchCredits402);
    await expect(
      transcribeAudioBuffer(sampleWav, { contentType: 'audio/wav' }),
    ).rejects.toBeInstanceOf(VoiceLabSttCreditsError);
    expect(fetchCredits402).toHaveBeenCalledTimes(1);
  });

  it('locks STT and /api/health strictly to STT_BACKEND_URL unless ENABLE_CLOUD_STT_FALLBACK=1', async () => {
    process.env.STT_BACKEND_URL = 'https://demo-alifbo-stt.hf.space';
    process.env.UZBEKVOICE_API_KEY = 'uzv_test_key';
    process.env.VOICELAB_API_KEY = 'vlk_test_key';
    delete process.env.ENABLE_CLOUD_STT_FALLBACK;

    const sampleWav = buildPcm16MonoWav(new Int16Array(1600).fill(500));

    // 1. Proxy healthy -> 200 ready on proxy
    const fetchHealthyProxy = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      expect(url).toBe('https://demo-alifbo-stt.hf.space/api/health');
      return new Response(JSON.stringify({ ok: true, status: 'ready' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchHealthyProxy);
    const okHealth = await healthGet();
    expect(okHealth.status).toBe(200);
    expect(await okHealth.json()).toMatchObject({
      ok: true,
      status: 'ready',
      stt_provider: 'proxy',
    });

    // 2. Proxy failing + ENABLE_CLOUD_STT_FALLBACK unset -> never calls UzbekVoice/VoiceLab
    const fetchBrokenProxy = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (!url.includes('hf.space')) {
        throw new Error(`Unexpected fallback call to ${url}`);
      }
      return new Response('Service Unavailable', { status: 503 });
    });
    vi.stubGlobal('fetch', fetchBrokenProxy);

    const offlineHealth = await healthGet();
    expect(offlineHealth.status).toBe(503);
    expect(await offlineHealth.json()).toMatchObject({
      ok: false,
      status: 'offline',
      stt_provider: 'proxy',
    });
    expect(fetchBrokenProxy).toHaveBeenCalledTimes(1);

    fetchBrokenProxy.mockClear();
    await expect(
      transcribeAudioBuffer(sampleWav, { contentType: 'audio/wav' }),
    ).rejects.toMatchObject({
      provider: 'proxy',
      reason: 'upstream_error',
      upstreamStatus: 503,
    });
    expect(fetchBrokenProxy).toHaveBeenCalledTimes(1);

    // 3. Explicit ENABLE_CLOUD_STT_FALLBACK=1 allows fallback to UzbekVoice
    process.env.ENABLE_CLOUD_STT_FALLBACK = '1';
    const fetchWithFallback = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('hf.space')) {
        return new Response('Service Unavailable', { status: 503 });
      }
      if (url.includes('uzbekvoice')) {
        return new Response(JSON.stringify({ status: 'SUCCESS', result: { text: 'kitob' } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      throw new Error(`Unexpected URL ${url}`);
    });
    vi.stubGlobal('fetch', fetchWithFallback);

    const fallbackHealth = await healthGet();
    expect(fallbackHealth.status).toBe(200);
    expect(await fallbackHealth.json()).toMatchObject({
      ok: true,
      status: 'ready',
      stt_provider: 'uzbekvoice',
    });

    const fallbackResult = await transcribeAudioBuffer(sampleWav, { contentType: 'audio/wav' });
    expect(fallbackResult).toEqual({ transcript: 'kitob', provider: 'uzbekvoice' });
  });

  it('handles UzbekVoice synchronous 200 OK and async PENDING -> /api/v1/tasks?id=... polling in /api/stt', async () => {
    delete process.env.STT_BACKEND_URL;
    delete process.env.VOICELAB_API_KEY;
    process.env.UZBEKVOICE_API_KEY = 'uzv_test_key';

    const sampleWav = buildPcm16MonoWav(new Int16Array(1600).fill(500));

    // 1. Synchronous SUCCESS response
    let capturedAuth = '';
    let capturedHasFile = false;
    const syncFetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const headers = init?.headers as Record<string, string> | undefined;
      capturedAuth = headers?.Authorization ?? '';
      capturedHasFile = init?.body instanceof FormData && init.body.has('file');
      return new Response(
        JSON.stringify({
          id: 'stt/org/task-sync',
          status: 'SUCCESS',
          result: { text: 'Shar.' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });
    vi.stubGlobal('fetch', syncFetch);

    const syncRes = await sttPost(
      new Request('https://alifbo-eight.vercel.app/api/stt?expected=SHAR&accept=shar', {
        method: 'POST',
        headers: { 'Content-Type': 'audio/wav' },
        body: new Uint8Array(sampleWav),
      }),
    );
    expect(syncRes.status).toBe(200);
    expect(capturedAuth).toBe('uzv_test_key');
    expect(capturedHasFile).toBe(true);
    const syncJson = (await syncRes.json()) as Record<string, unknown>;
    expect(syncJson).toMatchObject({
      ok: true,
      provider: 'uzbekvoice',
      transcript: 'Shar.',
      normalized: 'shar',
      accepted: true,
      is_silence: false,
    });

    // 2. Async PENDING -> GET /api/v1/tasks?id=... polling
    const calledUrls: string[] = [];
    const asyncFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      calledUrls.push(url);
      if (calledUrls.length === 1) {
        return new Response(
          JSON.stringify({
            id: 'stt/org/task-async-42',
            status: 'PENDING',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({
          id: 'stt/org/task-async-42',
          status: 'SUCCESS',
          result: { text: 'shar' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });
    vi.stubGlobal('fetch', asyncFetch);

    const asyncRes = await sttPost(
      new Request('https://alifbo-eight.vercel.app/api/stt?expected=SHAR&accept=shar', {
        method: 'POST',
        headers: { 'Content-Type': 'audio/wav' },
        body: new Uint8Array(sampleWav),
      }),
    );
    expect(asyncRes.status).toBe(200);
    expect(calledUrls).toEqual([
      'https://uzbekvoice.ai/api/v1/stt',
      'https://uzbekvoice.ai/api/v1/tasks?id=stt%2Forg%2Ftask-async-42',
    ]);
    const asyncJson = (await asyncRes.json()) as Record<string, unknown>;
    expect(asyncJson).toMatchObject({
      ok: true,
      provider: 'uzbekvoice',
      transcript: 'shar',
      normalized: 'shar',
      accepted: true,
    });
  });

  it('exposes explicit upstreamStatus, provider, and reason on 401, 402, 404, and timeout without leaking raw upstream text or audio', async () => {
    delete process.env.STT_BACKEND_URL;
    const sampleWav = buildPcm16MonoWav(new Int16Array(1600).fill(500));

    // 401 Unauthorized on UzbekVoice
    delete process.env.VOICELAB_API_KEY;
    process.env.UZBEKVOICE_API_KEY = 'bad_key';
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('<html>401 secret_leak_shar</html>', { status: 401 })),
    );
    await expect(
      transcribeAudioBuffer(sampleWav, { contentType: 'audio/wav' }),
    ).rejects.toBeInstanceOf(SttUpstreamError);

    const res401 = await sttPost(
      new Request('https://alifbo-eight.vercel.app/api/stt?expected=SHAR&accept=shar', {
        method: 'POST',
        headers: { 'Content-Type': 'audio/wav' },
        body: new Uint8Array(sampleWav),
      }),
    );
    expect(res401.status).toBe(503);
    const json401 = (await res401.json()) as Record<string, unknown>;
    expect(json401).toMatchObject({
      ok: false,
      code: 'stt_uzbekvoice_unauthorized',
      provider: 'uzbekvoice',
      reason: 'unauthorized',
      upstreamStatus: 401,
    });
    expect(JSON.stringify(json401)).not.toContain('secret_leak_shar');
    expect(JSON.stringify(json401)).not.toContain('RIFF');

    // 404 Endpoint Not Found on UzbekVoice
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('Not Found', { status: 404 })),
    );
    const res404 = await sttPost(
      new Request('https://alifbo-eight.vercel.app/api/stt?expected=SHAR&accept=shar', {
        method: 'POST',
        headers: { 'Content-Type': 'audio/wav' },
        body: new Uint8Array(sampleWav),
      }),
    );
    expect(res404.status).toBe(503);
    expect(await res404.json()).toMatchObject({
      ok: false,
      code: 'stt_uzbekvoice_endpoint_not_found',
      provider: 'uzbekvoice',
      reason: 'endpoint_not_found',
      upstreamStatus: 404,
    });

    // 402 Insufficient Credits on VoiceLab
    delete process.env.UZBEKVOICE_API_KEY;
    process.env.VOICELAB_API_KEY = 'vlk_test_key';
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ error: 'no credits' }), {
            status: 402,
            headers: { 'Content-Type': 'application/json' },
          }),
      ),
    );
    const res402 = await sttPost(
      new Request('https://alifbo-eight.vercel.app/api/stt?expected=SHAR&accept=shar', {
        method: 'POST',
        headers: { 'Content-Type': 'audio/wav' },
        body: new Uint8Array(sampleWav),
      }),
    );
    expect(res402.status).toBe(503);
    expect(await res402.json()).toMatchObject({
      ok: false,
      code: 'voicelab_insufficient_credits',
      provider: 'voicelab',
      reason: 'insufficient_credits',
      upstreamStatus: 402,
    });

    // TimeoutError on VoiceLab -> 504 with reason: 'timeout'
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        const err = new Error('The operation was aborted due to timeout');
        err.name = 'TimeoutError';
        throw err;
      }),
    );
    const resTimeout = await sttPost(
      new Request('https://alifbo-eight.vercel.app/api/stt?expected=SHAR&accept=shar', {
        method: 'POST',
        headers: { 'Content-Type': 'audio/wav' },
        body: new Uint8Array(sampleWav),
      }),
    );
    expect(resTimeout.status).toBe(504);
    expect(await resTimeout.json()).toMatchObject({
      ok: false,
      code: 'stt_voicelab_timeout',
      provider: 'voicelab',
      reason: 'timeout',
      upstreamStatus: null,
    });
  });

  it('verifyAudioWithStt surfaces typed SttRequestError and LessonPlayer triggers 4-picture fallback cleanly after 2 errors', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            ok: false,
            code: 'stt_uzbekvoice_unauthorized',
            provider: 'uzbekvoice',
            reason: 'unauthorized',
            upstreamStatus: 401,
            error: 'Ovozli tekshiruv xizmati kaliti noto‘g‘ri.',
          }),
          { status: 503, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    );

    const blob = new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/wav' });
    let caught: unknown = null;
    try {
      await verifyAudioWithStt(blob, 'SHAR', ['shar'], '');
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(SttRequestError);
    const typed = caught as SttRequestError;
    expect(typed.status).toBe(503);
    expect(typed.provider).toBe('uzbekvoice');
    expect(typed.reason).toBe('unauthorized');
    expect(typed.upstreamStatus).toBe(401);

    // Non-JSON 502 HTML fallback
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('<html>502 Bad Gateway</html>', { status: 502 })),
    );
    let caughtHtml: unknown = null;
    try {
      await verifyAudioWithStt(blob, 'SHAR', ['shar'], '');
    } catch (err) {
      caughtHtml = err;
    }
    expect(caughtHtml).toBeInstanceOf(SttRequestError);
    expect((caughtHtml as SttRequestError).status).toBe(502);
    expect((caughtHtml as SttRequestError).reason).toBe('invalid_response');

    // 429 rate-limited response parses Retry-After and sets rate_limited reason
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            ok: false,
            code: 'stt_rate_limited',
            provider: 'uzbekvoice',
            reason: 'rate_limited',
            upstreamStatus: null,
            error: 'Ovozli tekshiruv so‘rovlari me’yordan oshdi.',
          }),
          {
            status: 429,
            headers: { 'Content-Type': 'application/json', 'Retry-After': '120' },
          },
        ),
      ),
    );
    let caught429: unknown = null;
    try {
      await verifyAudioWithStt(blob, 'KITOB', ['kitob'], '');
    } catch (err) {
      caught429 = err;
    }
    expect(caught429).toBeInstanceOf(SttRequestError);
    const rateLimitedErr = caught429 as SttRequestError;
    expect(rateLimitedErr.status).toBe(429);
    expect(rateLimitedErr.reason).toBe('rate_limited');
    expect(rateLimitedErr.retryAfterSec).toBe(120);

    // Consecutive failure threshold checks
    expect(STT_FALLBACK_FAILURE_THRESHOLD).toBe(2);
    const transientErr = new SttRequestError('network', {
      status: 502,
      reason: 'network_error',
      upstreamStatus: null,
    });
    expect(isSttTerminalOrLimitedError(transientErr)).toBe(false);
    expect(isSttTerminalOrLimitedError(new Error('generic'))).toBe(false);
    expect(isSttTerminalOrLimitedError(typed)).toBe(true);
    expect(isSttTerminalOrLimitedError(rateLimitedErr)).toBe(true);
    expect(
      isSttTerminalOrLimitedError(
        new SttRequestError('credits', {
          status: 503,
          reason: 'insufficient_credits',
          upstreamStatus: 402,
        }),
      ),
    ).toBe(true);

    expect(computeNextSttFailureCount(0, transientErr)).toBe(1);
    expect(computeNextSttFailureCount(1, transientErr)).toBe(2);
    expect(computeNextSttFailureCount(0, new Error('generic'))).toBe(1);
    expect(computeNextSttFailureCount(1, new Error('generic'))).toBe(2);

    // Permanent configuration errors and 429 rate limits jump straight to fallback threshold
    expect(computeNextSttFailureCount(0, typed)).toBe(2);
    expect(computeNextSttFailureCount(0, rateLimitedErr)).toBe(2);
  });

  it('startMicRecording uses AudioWorkletNode when supported and falls back to ScriptProcessorNode if AudioWorklet fails', async () => {
    const createScriptProcessorSpy = vi.fn(() => ({
      connect: vi.fn(),
      disconnect: vi.fn(),
      onaudioprocess: null as ((event: { inputBuffer: { getChannelData: (ch: number) => Float32Array } }) => void) | null,
    }));

    const addModuleSuccess = vi.fn(async () => undefined);
    const trackStop = vi.fn();

    class FakeAudioContextWorklet {
      sampleRate = 16_000;
      state = 'running';
      destination = {};
      audioWorklet = { addModule: addModuleSuccess };
      resume = vi.fn(async () => undefined);
      close = vi.fn(async () => undefined);
      createMediaStreamSource = vi.fn(() => ({ connect: vi.fn(), disconnect: vi.fn() }));
      createGain = vi.fn(() => ({ gain: { value: 1 }, connect: vi.fn(), disconnect: vi.fn() }));
      createScriptProcessor = createScriptProcessorSpy;
    }

    let createdWorklet: FakeAudioWorkletNode | null = null;
    class FakeAudioWorkletNode {
      port: { onmessage: ((event: MessageEvent<unknown>) => void) | null } = { onmessage: null };
      connect = vi.fn();
      disconnect = vi.fn();
      constructor() {
        createdWorklet = this;
      }
    }

    vi.stubGlobal('navigator', {
      mediaDevices: {
        getUserMedia: vi.fn(async () => ({
          getTracks: () => [{ stop: trackStop }],
        })),
      },
    });
    vi.stubGlobal('window', { AudioContext: FakeAudioContextWorklet });
    vi.stubGlobal('AudioWorkletNode', FakeAudioWorkletNode);

    const sessionWorklet = await startMicRecording(() => undefined);
    expect(addModuleSuccess).toHaveBeenCalledTimes(1);
    expect(createScriptProcessorSpy).not.toHaveBeenCalled();
    expect(createdWorklet).not.toBeNull();

    const chunk = new Float32Array(2048).fill(0.15);
    createdWorklet!.port.onmessage?.({ data: chunk } as MessageEvent<unknown>);
    const recWorklet = await sessionWorklet.stop();
    expect(recWorklet).not.toBeNull();
    expect(recWorklet!.wavBlob.size).toBeGreaterThan(44);
    expect(recWorklet!.durationMs).toBeGreaterThan(0);
    expect(trackStop).toHaveBeenCalledTimes(1);

    // Fallback test when addModule rejects
    const addModuleFail = vi.fn(async () => {
      throw new Error('worklet unavailable');
    });
    const fallbackProcessor = {
      connect: vi.fn(),
      disconnect: vi.fn(),
      onaudioprocess: null as
        | ((event: { inputBuffer: { getChannelData: (ch: number) => Float32Array } }) => void)
        | null,
    };
    const createScriptProcessorFallback = vi.fn(() => fallbackProcessor);

    class FakeAudioContextFallback {
      sampleRate = 16_000;
      state = 'running';
      destination = {};
      audioWorklet = { addModule: addModuleFail };
      resume = vi.fn(async () => undefined);
      close = vi.fn(async () => undefined);
      createMediaStreamSource = vi.fn(() => ({ connect: vi.fn(), disconnect: vi.fn() }));
      createGain = vi.fn(() => ({ gain: { value: 1 }, connect: vi.fn(), disconnect: vi.fn() }));
      createScriptProcessor = createScriptProcessorFallback;
    }

    vi.stubGlobal('window', { AudioContext: FakeAudioContextFallback });

    const sessionFallback = await startMicRecording(() => undefined);
    expect(addModuleFail).toHaveBeenCalledTimes(1);
    expect(createScriptProcessorFallback).toHaveBeenCalledWith(2048, 1, 1);
    fallbackProcessor.onaudioprocess?.({
      inputBuffer: { getChannelData: () => new Float32Array(2048).fill(0.15) },
    });
    const recFallback = await sessionFallback.stop();
    expect(recFallback).not.toBeNull();
    expect(recFallback!.wavBlob.size).toBeGreaterThan(44);
  });
});
