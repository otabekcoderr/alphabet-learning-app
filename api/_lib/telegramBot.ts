import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { getRequestOrigin } from './session.js';

export const DEFAULT_TELEGRAM_BOT_USERNAME = 'zukkokidsuz_bot';
export const DEFAULT_PUBLIC_APP_URL = 'https://www.zukkokids.uz';
export const TELEGRAM_LOGIN_TOKEN_TTL_SEC = 300;
export const TELEGRAM_WEBAPP_MAX_AGE_SEC = 24 * 60 * 60;

export interface TelegramInlineButton {
  text: string;
  callback_data?: string;
  url?: string;
  web_app?: { url: string };
}

export interface VerifiedTelegramWebAppData {
  ok: true;
  authDateSec: number;
  user: {
    id: string;
    firstName: string;
    lastName: string;
    username: string | null;
  };
}

export interface InvalidTelegramWebAppData {
  ok: false;
  reason: 'empty' | 'missing_hash' | 'invalid_hash' | 'expired' | 'invalid_user';
}

export interface TelegramSendDetailedResult {
  ok: boolean;
  status: number;
  blockedByUser: boolean;
  retryAfterSec: number | null;
}

let _registeredWebhookKey: string | null = null;
const _botUsernameCache = new Map<string, string>();

/** Format a Date in Asia/Tashkent (UTC+5) as YYYY-MM-DD. */
export function getTashkentDateString(now: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Tashkent',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
  } catch {
    const tashkentMs = now.getTime() + 5 * 60 * 60 * 1000;
    return new Date(tashkentMs).toISOString().slice(0, 10);
  }
}

/** Get the current hour (0..23) in Asia/Tashkent (UTC+5). */
export function getTashkentHour(now: Date = new Date()): number {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Tashkent',
      hour: '2-digit',
      hour12: false,
    }).formatToParts(now);
    const hourVal = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
    return Number.isFinite(hourVal) ? hourVal % 24 : 0;
  } catch {
    const tashkentMs = now.getTime() + 5 * 60 * 60 * 1000;
    return new Date(tashkentMs).getUTCHours();
  }
}

export function sanitizeBotUsername(raw: string | undefined): string {
  return (raw || '').trim().replace(/^@+/, '');
}

export function resolveTelegramBotUsername(): string {
  return sanitizeBotUsername(
    process.env.TELEGRAM_BOT_USERNAME ||
      process.env.VITE_TELEGRAM_BOT_USERNAME ||
      DEFAULT_TELEGRAM_BOT_USERNAME,
  );
}

/**
 * Resolve the Telegram bot username, preferring explicit env config, then
 * dynamically querying Telegram `getMe` (cached per bot token), and falling
 * back to `DEFAULT_TELEGRAM_BOT_USERNAME`.
 */
export async function resolveTelegramBotUsernameAsync(botToken?: string): Promise<string> {
  const configured = sanitizeBotUsername(
    process.env.TELEGRAM_BOT_USERNAME || process.env.VITE_TELEGRAM_BOT_USERNAME,
  );
  if (configured) {
    return configured;
  }

  const cleanToken = (botToken || '').trim();
  if (!cleanToken) {
    return DEFAULT_TELEGRAM_BOT_USERNAME;
  }

  const cached = _botUsernameCache.get(cleanToken);
  if (cached) {
    return cached;
  }

  try {
    const resp = await fetch(`https://api.telegram.org/bot${cleanToken}/getMe`, {
      signal: AbortSignal.timeout(2500),
    });
    if (resp.ok) {
      const data = (await resp.json()) as {
        ok?: boolean;
        result?: { username?: string };
      };
      const resolved = sanitizeBotUsername(data.result?.username);
      if (data.ok && resolved) {
        _botUsernameCache.set(cleanToken, resolved);
        return resolved;
      }
    }
  } catch {
    // Fall back to default username on network/timeout errors
  }

  return DEFAULT_TELEGRAM_BOT_USERNAME;
}

function getLoginTokenSigningKey(botToken: string): string {
  return process.env.SESSION_SECRET?.trim() || botToken;
}

/**
 * Create an HMAC-signed, URL-safe Telegram deep-link login token (`<nonce>_<sig>`).
 * Total length is 39 chars (`auth_<token>` = 44 chars), safely within Telegram's 64-char limit.
 */
export function createTelegramLoginToken(botToken: string): string {
  const nonce = randomBytes(16).toString('base64url');
  const sig = createHmac('sha256', getLoginTokenSigningKey(botToken))
    .update(`tg-login:${nonce}`)
    .digest('base64url')
    .slice(0, 16);
  return `${nonce}_${sig}`;
}

/** Verify the format and HMAC signature of a Telegram deep-link login token. */
export function verifyTelegramLoginToken(token: string, botToken: string): boolean {
  if (!/^[A-Za-z0-9_-]{16,32}_[A-Za-z0-9_-]{16}$/.test(token)) {
    return false;
  }
  const splitIdx = token.length - 17;
  if (splitIdx <= 0 || token[splitIdx] !== '_') return false;
  const nonce = token.slice(0, splitIdx);
  const sig = token.slice(splitIdx + 1);
  const expectedSig = createHmac('sha256', getLoginTokenSigningKey(botToken))
    .update(`tg-login:${nonce}`)
    .digest('base64url')
    .slice(0, 16);

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  return sigBuf.length === expectedBuf.length && timingSafeEqual(sigBuf, expectedBuf);
}

/** Deterministic SHA-256 HMAC digest of a deep-link login token for database/KV storage. */
export function hashTelegramLoginToken(token: string, botToken: string): string {
  return createHmac('sha256', botToken).update(`tg-login-hash:${token}`).digest('hex');
}

/** Deterministic UUID + 8-digit numeric public ID for KV-only fallback when Postgres is absent. */
export function deriveStatelessTelegramIdentity(
  telegramId: string,
  botToken: string,
): { id: string; publicId: string } {
  const digest = createHmac('sha256', getLoginTokenSigningKey(botToken))
    .update(`tg-identity:${telegramId}`)
    .digest();
  const uuidBytes = Buffer.from(digest.subarray(0, 16));
  uuidBytes[6] = ((uuidBytes[6] ?? 0) & 0x0f) | 0x40;
  uuidBytes[8] = ((uuidBytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = uuidBytes.toString('hex');
  const id = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
  const numVal = digest.readUInt32BE(16);
  const publicId = String(10_000_000 + (numVal % 90_000_000));
  return { id, publicId };
}

export function deriveTelegramWebhookSecret(botToken: string): string {
  const configured = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
  if (configured) {
    return configured;
  }
  const signingKey = getLoginTokenSigningKey(botToken);
  return createHmac('sha256', signingKey)
    .update(`alifbo-telegram-webhook-secret-v1:${botToken}`)
    .digest('hex')
    .slice(0, 48);
}

export function hashTelegramAuthCode(code: string, botToken: string): string {
  return createHmac('sha256', botToken).update(`tg-code:${code}`).digest('hex');
}

export function generateSixDigitCode(): string {
  return String(randomInt(100_000, 1_000_000));
}

/**
 * Verify Telegram Mini App `window.Telegram.WebApp.initData` cryptographically using
 * HMAC-SHA256("WebAppData", botToken) and timing-safe digest comparison.
 */
export function verifyTelegramWebAppInitData(
  rawInitData: string,
  botToken: string,
  nowSec: number = Math.floor(Date.now() / 1000),
): VerifiedTelegramWebAppData | InvalidTelegramWebAppData {
  const trimmed = (rawInitData || '').trim();
  if (!trimmed || !botToken) {
    return { ok: false, reason: 'empty' };
  }

  let params: URLSearchParams;
  try {
    params = new URLSearchParams(trimmed);
  } catch {
    return { ok: false, reason: 'empty' };
  }

  const receivedHash = (params.get('hash') || '').trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(receivedHash)) {
    return { ok: false, reason: 'missing_hash' };
  }

  const pairs: Array<[string, string]> = [];
  for (const [key, value] of params.entries()) {
    if (key === 'hash') continue;
    pairs.push([key, value]);
  }
  pairs.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const dataCheckString = pairs.map(([k, v]) => `${k}=${v}`).join('\n');

  const secretKey = createHmac('sha256', 'WebAppData').update(botToken).digest();
  const expectedHash = createHmac('sha256', secretKey)
    .update(dataCheckString)
    .digest('hex')
    .toLowerCase();

  const receivedBuf = Buffer.from(receivedHash, 'hex');
  const expectedBuf = Buffer.from(expectedHash, 'hex');
  if (
    receivedBuf.length !== expectedBuf.length ||
    !timingSafeEqual(receivedBuf, expectedBuf)
  ) {
    return { ok: false, reason: 'invalid_hash' };
  }

  const authDateRaw = params.get('auth_date') || '';
  const authDateSec = Number(authDateRaw);
  if (
    !Number.isInteger(authDateSec) ||
    authDateSec <= 0 ||
    authDateSec > nowSec + 300 ||
    nowSec - authDateSec > TELEGRAM_WEBAPP_MAX_AGE_SEC
  ) {
    return { ok: false, reason: 'expired' };
  }

  const userJsonRaw = params.get('user');
  if (!userJsonRaw) {
    return { ok: false, reason: 'invalid_user' };
  }

  let parsedUser: unknown;
  try {
    parsedUser = JSON.parse(userJsonRaw);
  } catch {
    return { ok: false, reason: 'invalid_user' };
  }

  if (!parsedUser || typeof parsedUser !== 'object') {
    return { ok: false, reason: 'invalid_user' };
  }

  const u = parsedUser as {
    id?: unknown;
    is_bot?: unknown;
    first_name?: unknown;
    last_name?: unknown;
    username?: unknown;
  };
  if (u.is_bot === true) {
    return { ok: false, reason: 'invalid_user' };
  }

  const idStr =
    typeof u.id === 'number' && Number.isSafeInteger(u.id) && u.id > 0
      ? String(u.id)
      : typeof u.id === 'string' && /^\d+$/.test(u.id)
        ? u.id
        : '';
  if (!idStr) {
    return { ok: false, reason: 'invalid_user' };
  }

  const firstName = typeof u.first_name === 'string' ? u.first_name.trim() : '';
  const lastName = typeof u.last_name === 'string' ? u.last_name.trim() : '';
  const username =
    typeof u.username === 'string' ? u.username.trim().replace(/^@+/, '') || null : null;

  return {
    ok: true,
    authDateSec,
    user: {
      id: idStr,
      firstName,
      lastName,
      username,
    },
  };
}

export function resolvePublicAppOrigin(request: Request): string {
  const configured = process.env.PUBLIC_APP_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, '');
  }
  return getRequestOrigin(request).replace(/\/+$/, '');
}

export function isPublicHttpsOrigin(origin: string): boolean {
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return host !== 'localhost' && host !== '127.0.0.1' && host !== '::1';
  } catch {
    return false;
  }
}

/**
 * Guard webhook auto-registration so Preview Vercel deployments never hijack
 * the live production @zukkokidsuz_bot webhook URL.
 */
export function canRegisterWebhookForOrigin(appOrigin: string): boolean {
  if (!isPublicHttpsOrigin(appOrigin)) return false;
  const configuredOrigin = process.env.PUBLIC_APP_URL?.trim().replace(/\/+$/, '');
  if (configuredOrigin) {
    return appOrigin.replace(/\/+$/, '') === configuredOrigin;
  }
  if (process.env.VERCEL) {
    return process.env.VERCEL_ENV === 'production';
  }
  return true;
}

export async function sendTelegramMessageDetailed(
  botToken: string,
  chatId: number | string,
  text: string,
  inlineKeyboard?: TelegramInlineButton[][],
): Promise<TelegramSendDetailedResult> {
  try {
    const body: Record<string, unknown> = {
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
    };
    if (inlineKeyboard && inlineKeyboard.length > 0) {
      body.reply_markup = { inline_keyboard: inlineKeyboard };
    }
    const resp = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    });

    if (resp.ok) {
      return { ok: true, status: resp.status, blockedByUser: false, retryAfterSec: null };
    }

    let description = '';
    let retryAfterSec: number | null = null;
    try {
      const errJson = (await resp.json()) as {
        description?: string;
        parameters?: { retry_after?: number };
      };
      description = (errJson.description || '').toLowerCase();
      if (typeof errJson.parameters?.retry_after === 'number') {
        retryAfterSec = errJson.parameters.retry_after;
      }
    } catch {
      // Ignore non-JSON error body
    }

    const blockedByUser =
      resp.status === 403 ||
      (resp.status === 400 &&
        (description.includes('chat not found') || description.includes('user is deactivated')));

    return {
      ok: false,
      status: resp.status,
      blockedByUser,
      retryAfterSec,
    };
  } catch {
    return { ok: false, status: 0, blockedByUser: false, retryAfterSec: null };
  }
}

export async function sendTelegramMessage(
  botToken: string,
  chatId: number | string,
  text: string,
  inlineKeyboard?: TelegramInlineButton[][],
): Promise<boolean> {
  const res = await sendTelegramMessageDetailed(botToken, chatId, text, inlineKeyboard);
  return res.ok;
}

export async function answerTelegramCallbackQuery(
  botToken: string,
  callbackQueryId: string,
  text?: string,
): Promise<void> {
  try {
    const body: Record<string, unknown> = { callback_query_id: callbackQueryId };
    if (text) {
      body.text = text;
    }
    await fetch(`https://api.telegram.org/bot${botToken}/answerCallbackQuery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(4000),
    });
  } catch {
    // Ignore callback answer failures
  }
}

export async function ensureTelegramWebhookRegistered(
  botToken: string,
  appOrigin: string,
  forceCheck = false,
): Promise<{
  ok: boolean;
  webhookUrl: string | null;
  updated: boolean;
  reason?: string;
}> {
  if (!botToken) {
    return { ok: false, webhookUrl: null, updated: false, reason: 'missing_bot_token' };
  }
  if (!isPublicHttpsOrigin(appOrigin)) {
    return { ok: false, webhookUrl: null, updated: false, reason: 'non_public_origin' };
  }
  if (!canRegisterWebhookForOrigin(appOrigin)) {
    return { ok: false, webhookUrl: null, updated: false, reason: 'preview_env_skipped' };
  }

  const expectedUrl = `${appOrigin}/api/telegram-webhook`;
  const cacheKey = `${botToken}::${expectedUrl}`;
  if (!forceCheck && _registeredWebhookKey === cacheKey) {
    return { ok: true, webhookUrl: expectedUrl, updated: false };
  }

  try {
    const infoResp = await fetch(`https://api.telegram.org/bot${botToken}/getWebhookInfo`, {
      signal: AbortSignal.timeout(4000),
    });
    if (infoResp.ok) {
      const infoJson = (await infoResp.json()) as {
        ok?: boolean;
        result?: { url?: string };
      };
      if (!forceCheck && infoJson.ok && infoJson.result?.url === expectedUrl) {
        _registeredWebhookKey = cacheKey;
        return { ok: true, webhookUrl: expectedUrl, updated: false };
      }
    }

    const setResp = await fetch(`https://api.telegram.org/bot${botToken}/setWebhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: expectedUrl,
        secret_token: deriveTelegramWebhookSecret(botToken),
        allowed_updates: ['message', 'callback_query'],
        drop_pending_updates: false,
      }),
      signal: AbortSignal.timeout(5000),
    });

    if (!setResp.ok) {
      return { ok: false, webhookUrl: expectedUrl, updated: false, reason: 'set_webhook_failed' };
    }
    const setJson = (await setResp.json()) as { ok?: boolean };
    if (setJson.ok) {
      _registeredWebhookKey = cacheKey;
      return { ok: true, webhookUrl: expectedUrl, updated: true };
    }
    return { ok: false, webhookUrl: expectedUrl, updated: false, reason: 'set_webhook_failed' };
  } catch {
    return { ok: false, webhookUrl: expectedUrl, updated: false, reason: 'network_error' };
  }
}
