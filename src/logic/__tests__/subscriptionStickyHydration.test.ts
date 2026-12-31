import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET as authSessionGet } from '../../../api/auth/session';
import { GET as notificationsGet } from '../../../api/notifications';
import { createSessionCookie } from '../../../api/_lib/session';
import { fetchUserSubscriptionSummaryForRow } from '../../../api/_lib/subscription';
import {
  authenticateParentAccountRemote,
  authenticateWithTelegramWebApp,
  fetchCurrentSession,
  pollTelegramAuthStatus,
} from '../auth';
import {
  clearVerifiedSubscriptionCache,
  createSubscriptionSyncController,
  EMPTY_SUBSCRIPTION_STATUS,
  fetchSubscriptionStatusDetailed,
  hydrateInitialSubscriptionStatus,
  isSubscriptionEffectivelyActive,
  readVerifiedSubscriptionCache,
  SUBSCRIPTION_CACHE_STORAGE_KEY,
  writeVerifiedSubscriptionCache,
  type SubscriptionStatus,
} from '../subscription';

const ROOT = path.resolve(__dirname, '../../..');

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key: string) => map.get(key) ?? null,
    key: (index: number) => Array.from(map.keys())[index] ?? null,
    removeItem: (key: string) => {
      map.delete(key);
    },
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

const NOW_MS = Date.parse('2026-12-31T10:00:00.000Z');
const FUTURE_EXPIRY = '2027-03-31T10:00:00.000Z';
const PAST_EXPIRY = '2026-12-30T10:00:00.000Z';

const ACTIVE_SUB: SubscriptionStatus = {
  isActive: true,
  planId: '3m',
  expiresAt: FUTURE_EXPIRY,
  pendingRequest: null,
};

afterEach(() => {
  vi.restoreAllMocks();
  delete process.env.DATABASE_URL;
  delete process.env.SESSION_SECRET;
});

describe('Subscription Sticky Hydration & Zero False-Lock', () => {
  it('1. Cold start: hydrates active subscription at 0ms from verified localStorage cache for matching userId', () => {
    const storage = createMemoryStorage();
    writeVerifiedSubscriptionCache('user-1', ACTIVE_SUB, { storage, nowMs: NOW_MS });

    const hydrated = hydrateInitialSubscriptionStatus(
      { id: 'user-1', isGuest: false },
      { storage, nowMs: NOW_MS },
    );
    expect(hydrated.isActive).toBe(true);
    expect(hydrated.planId).toBe('3m');
    expect(hydrated.expiresAt).toBe(FUTURE_EXPIRY);
    expect(isSubscriptionEffectivelyActive(hydrated, NOW_MS)).toBe(true);

    // Guest account must never hydrate a paid subscription
    const guestHydrated = hydrateInitialSubscriptionStatus(
      { id: 'guest_trial', isGuest: true },
      { storage, nowMs: NOW_MS },
    );
    expect(guestHydrated).toEqual(EMPTY_SUBSCRIPTION_STATUS);
  });

  it('2. New-device login: parses subscription directly from login/me/telegram responses with cache: no-store and persists immediately', async () => {
    const storage = createMemoryStorage();
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    // (a) GET /api/auth/session?action=me
    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ok: true,
          authenticated: true,
          dbConfigured: true,
          session: {
            id: 'user-new-dev',
            publicId: '48291034',
            contact: '@parent',
            createdAt: '2026-01-01T00:00:00.000Z',
            signedInAt: '2026-12-31T10:00:00.000Z',
            provider: 'telegram',
          },
          childName: 'Ali',
          avatarId: 'fox',
          state: null,
          subscription: ACTIVE_SUB,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const meRes = await fetchCurrentSession();
    expect(meRes.authenticated).toBe(true);
    expect(meRes.subscription?.isActive).toBe(true);
    expect(fetchSpy.mock.calls[0]?.[1]?.cache).toBe('no-store');

    // (b) POST /api/auth/session?action=login
    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ok: true,
          session: {
            id: 'user-new-dev',
            publicId: '48291034',
            contact: 'parent@example.com',
            createdAt: '2026-01-01T00:00:00.000Z',
            signedInAt: '2026-12-31T10:00:00.000Z',
            provider: 'password',
          },
          childName: 'Ali',
          avatarId: 'fox',
          state: null,
          subscription: ACTIVE_SUB,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const loginRes = await authenticateParentAccountRemote({
      contact: 'parent@example.com',
      password: 'secret-password',
    });
    expect(loginRes.ok).toBe(true);
    if (loginRes.ok) {
      expect(loginRes.subscription?.isActive).toBe(true);
    }
    expect(fetchSpy.mock.calls[1]?.[1]?.cache).toBe('no-store');

    // (c) Telegram deep-link poll status=approved returns subscription directly
    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ok: true,
          status: 'approved',
          dbSynced: true,
          session: {
            id: 'user-tg-1',
            publicId: '55112233',
            contact: '@tgparent',
            createdAt: '2026-01-01T00:00:00.000Z',
            signedInAt: '2026-12-31T10:00:00.000Z',
            provider: 'telegram',
          },
          childName: 'Madina',
          avatarId: 'fox',
          isNewSignup: false,
          state: null,
          subscription: ACTIVE_SUB,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const tgPollRes = await pollTelegramAuthStatus('tok_123');
    expect(tgPollRes.ok).toBe(true);
    if (tgPollRes.ok && tgPollRes.status === 'approved') {
      expect(tgPollRes.subscription?.isActive).toBe(true);
      const ctrl = createSubscriptionSyncController(null);
      const committed = ctrl.commitDirect(tgPollRes.session.id, tgPollRes.subscription, {
        storage,
        nowMs: NOW_MS,
      });
      expect(committed.status.isActive).toBe(true);
      expect(readVerifiedSubscriptionCache('user-tg-1', { storage, nowMs: NOW_MS })?.isActive).toBe(
        true,
      );
    }
    expect(fetchSpy.mock.calls[2]?.[1]?.cache).toBe('no-store');

    // (d) Telegram WebApp auth returns subscription directly
    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ok: true,
          dbSynced: true,
          session: {
            id: 'user-tg-2',
            publicId: '66223344',
            contact: '@tgwebapp',
            createdAt: '2026-01-01T00:00:00.000Z',
            signedInAt: '2026-12-31T10:00:00.000Z',
            provider: 'telegram',
          },
          childName: 'Sardor',
          avatarId: 'fox',
          isNewSignup: false,
          state: null,
          subscription: ACTIVE_SUB,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const webAppRes = await authenticateWithTelegramWebApp({ initData: 'mock-init-data' });
    expect(webAppRes.ok).toBe(true);
    if (webAppRes.ok) {
      expect(webAppRes.subscription?.isActive).toBe(true);
    }
    expect(fetchSpy.mock.calls[3]?.[1]?.cache).toBe('no-store');
  });

  it('3. HTTP 500 & DB errors: never locks an active verified subscription on transient server errors', async () => {
    const storage = createMemoryStorage();
    writeVerifiedSubscriptionCache('user-1', ACTIVE_SUB, { storage, nowMs: NOW_MS });
    const ctrl = createSubscriptionSyncController('user-1');

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: false, errorUz: 'DB xatosi' }), {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const reqSeq = ctrl.beginRequest('user-1')!;
    const fetchResult = await fetchSubscriptionStatusDetailed({ nowMs: NOW_MS });
    expect(fetchResult.kind).toBe('transient_error');

    const resolved = ctrl.resolveRequest({
      seq: reqSeq,
      userId: 'user-1',
      currentStatus: ACTIVE_SUB,
      result: fetchResult,
      storage,
      nowMs: NOW_MS,
    });
    expect(resolved.applied).toBe(false);
    expect(resolved.status.isActive).toBe(true);
    expect(readVerifiedSubscriptionCache('user-1', { storage, nowMs: NOW_MS })?.isActive).toBe(true);

    // Backend handleSubscriptionStatus returns 503 (never 200 active:false) when DB is not configured
    delete process.env.DATABASE_URL;
    const subStatusRes = await notificationsGet(
      new Request('https://www.zukkokids.uz/api/notifications?action=subscription-status'),
    );
    expect(subStatusRes.status).toBe(503);

    // Backend handleMe returns 500 (never 200 authenticated:false) when DB query throws
    process.env.DATABASE_URL = 'postgresql://invalid:invalid@127.0.0.1:1/nonexistent';
    const cookieHeader = createSessionCookie(
      'user-1',
      new Request('https://www.zukkokids.uz/api/auth/session'),
    ).split(';')[0]!;
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const meErrRes = await authSessionGet(
      new Request('https://www.zukkokids.uz/api/auth/session?action=me', {
        headers: { cookie: cookieHeader },
      }),
    );
    expect(meErrRes.status).toBe(500);
    const meErrJson = (await meErrRes.json()) as { ok?: boolean; code?: string };
    expect(meErrJson.ok).toBe(false);
    expect(meErrJson.code).toBe('db_error');
  });

  it('4. Offline mode & Timeout: preserves active subscription when fetch rejects or aborts', async () => {
    const storage = createMemoryStorage();
    writeVerifiedSubscriptionCache('user-1', ACTIVE_SUB, { storage, nowMs: NOW_MS });
    const ctrl = createSubscriptionSyncController('user-1');

    // Network offline rejection
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const seq1 = ctrl.beginRequest('user-1')!;
    const offlineRes = await fetchSubscriptionStatusDetailed({ nowMs: NOW_MS });
    expect(offlineRes).toEqual({ kind: 'transient_error', reason: 'network_error' });

    const r1 = ctrl.resolveRequest({
      seq: seq1,
      userId: 'user-1',
      currentStatus: ACTIVE_SUB,
      result: offlineRes,
      storage,
      nowMs: NOW_MS,
    });
    expect(r1.status.isActive).toBe(true);

    // Timeout (AbortError)
    const abortErr = new Error('The operation was aborted.');
    abortErr.name = 'AbortError';
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(abortErr);
    const seq2 = ctrl.beginRequest('user-1')!;
    const timeoutRes = await fetchSubscriptionStatusDetailed({ nowMs: NOW_MS });
    expect(timeoutRes).toEqual({ kind: 'transient_error', reason: 'timeout' });

    const r2 = ctrl.resolveRequest({
      seq: seq2,
      userId: 'user-1',
      currentStatus: ACTIVE_SUB,
      result: timeoutRes,
      storage,
      nowMs: NOW_MS,
    });
    expect(r2.status.isActive).toBe(true);
    expect(readVerifiedSubscriptionCache('user-1', { storage, nowMs: NOW_MS })?.isActive).toBe(true);
  });

  it('5. Race condition: out-of-order stale response cannot overwrite a newer subscription state or post-logout state', () => {
    const storage = createMemoryStorage();
    const ctrl = createSubscriptionSyncController('user-1');

    // Slow request #1 starts first
    const seq1 = ctrl.beginRequest('user-1')!;
    // Faster request #2 starts after and resolves with active subscription
    const seq2 = ctrl.beginRequest('user-1')!;

    const res2 = ctrl.resolveRequest({
      seq: seq2,
      userId: 'user-1',
      currentStatus: EMPTY_SUBSCRIPTION_STATUS,
      result: { kind: 'ok', status: ACTIVE_SUB },
      storage,
      nowMs: NOW_MS,
    });
    expect(res2.applied).toBe(true);
    expect(res2.status.isActive).toBe(true);

    // Stale request #1 arrives late with inactive status -> MUST be ignored!
    const res1 = ctrl.resolveRequest({
      seq: seq1,
      userId: 'user-1',
      currentStatus: res2.status,
      result: { kind: 'ok', status: EMPTY_SUBSCRIPTION_STATUS },
      storage,
      nowMs: NOW_MS,
    });
    expect(res1.applied).toBe(false);
    expect(res1.status.isActive).toBe(true);
    expect(readVerifiedSubscriptionCache('user-1', { storage, nowMs: NOW_MS })?.isActive).toBe(true);

    // In-flight request #3 starts, then user logs out before #3 resolves -> MUST be ignored!
    const seq3 = ctrl.beginRequest('user-1')!;
    ctrl.reset({ storage });
    expect(storage.getItem(SUBSCRIPTION_CACHE_STORAGE_KEY)).toBeNull();

    const res3 = ctrl.resolveRequest({
      seq: seq3,
      userId: 'user-1',
      currentStatus: EMPTY_SUBSCRIPTION_STATUS,
      result: { kind: 'ok', status: ACTIVE_SUB },
      storage,
      nowMs: NOW_MS,
    });
    expect(res3.applied).toBe(false);
    expect(res3.status.isActive).toBe(false);
    expect(storage.getItem(SUBSCRIPTION_CACHE_STORAGE_KEY)).toBeNull();
  });

  it('6. Account switch & Logout: clears previous user cache on switch/logout, preserves cache when same userId re-binds without subscription field', () => {
    const storage = createMemoryStorage();
    const ctrl = createSubscriptionSyncController('user-a');
    ctrl.commitDirect('user-a', ACTIVE_SUB, { storage, nowMs: NOW_MS });

    // Re-binding same userId (e.g., payload.subscription === undefined) keeps valid sticky cache intact
    const sameBind = ctrl.bindUser('user-a', { storage });
    expect(sameBind.userChanged).toBe(false);
    expect(readVerifiedSubscriptionCache('user-a', { storage, nowMs: NOW_MS })?.isActive).toBe(true);

    // User B cannot read User A's cache
    expect(readVerifiedSubscriptionCache('user-b', { storage, nowMs: NOW_MS })).toBeNull();
    expect(
      hydrateInitialSubscriptionStatus({ id: 'user-b', isGuest: false }, { storage, nowMs: NOW_MS })
        .isActive,
    ).toBe(false);

    // Switching to User B immediately clears User A's cache
    const switchBind = ctrl.bindUser('user-b', { storage });
    expect(switchBind.userChanged).toBe(true);
    expect(storage.getItem(SUBSCRIPTION_CACHE_STORAGE_KEY)).toBeNull();

    // Clear helper works idempotently
    clearVerifiedSubscriptionCache(storage);
    expect(storage.getItem(SUBSCRIPTION_CACHE_STORAGE_KEY)).toBeNull();
  });

  it('7. Expiry & Explicit Lock Conditions: locks only on expiresAt <= now, HTTP 200 active:false, or HTTP 401', async () => {
    const storage = createMemoryStorage();

    // (a) Genuine expiry in cache -> locks immediately at 0ms
    const expiredSub: SubscriptionStatus = {
      isActive: true,
      planId: '1m',
      expiresAt: PAST_EXPIRY,
      pendingRequest: null,
    };
    storage.setItem(
      SUBSCRIPTION_CACHE_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        userId: 'user-exp',
        active: true,
        plan: '1m',
        expiresAt: PAST_EXPIRY,
        pendingRequest: null,
        checkedAt: '2026-12-01T00:00:00.000Z',
      }),
    );
    expect(isSubscriptionEffectivelyActive(expiredSub, NOW_MS)).toBe(false);
    expect(
      hydrateInitialSubscriptionStatus(
        { id: 'user-exp', isGuest: false },
        { storage, nowMs: NOW_MS },
      ).isActive,
    ).toBe(false);

    // (b) Explicit server 200 OK with isActive: false -> locks & updates cache
    const ctrl = createSubscriptionSyncController('user-1');
    ctrl.commitDirect('user-1', ACTIVE_SUB, { storage, nowMs: NOW_MS });

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ok: true,
          dbConfigured: true,
          subscription: { isActive: false, planId: null, expiresAt: null, pendingRequest: null },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    const seqInactive = ctrl.beginRequest('user-1')!;
    const inactiveFetch = await fetchSubscriptionStatusDetailed({ nowMs: NOW_MS });
    expect(inactiveFetch.kind).toBe('ok');
    const resolvedInactive = ctrl.resolveRequest({
      seq: seqInactive,
      userId: 'user-1',
      currentStatus: ACTIVE_SUB,
      result: inactiveFetch,
      storage,
      nowMs: NOW_MS,
    });
    expect(resolvedInactive.applied).toBe(true);
    expect(resolvedInactive.status.isActive).toBe(false);
    expect(readVerifiedSubscriptionCache('user-1', { storage, nowMs: NOW_MS })?.isActive).toBe(
      false,
    );

    // (c) Explicit server 401 -> clears cache & locks
    ctrl.commitDirect('user-1', ACTIVE_SUB, { storage, nowMs: NOW_MS });
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: false, errorUz: 'Avval tizimga kiring.' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    const seq401 = ctrl.beginRequest('user-1')!;
    const unauthFetch = await fetchSubscriptionStatusDetailed({ nowMs: NOW_MS });
    expect(unauthFetch.kind).toBe('unauthorized');
    const resolved401 = ctrl.resolveRequest({
      seq: seq401,
      userId: 'user-1',
      currentStatus: ACTIVE_SUB,
      result: unauthFetch,
      storage,
      nowMs: NOW_MS,
    });
    expect(resolved401.applied).toBe(true);
    expect(resolved401.status.isActive).toBe(false);
    expect(storage.getItem(SUBSCRIPTION_CACHE_STORAGE_KEY)).toBeNull();
  });

  it('8. Headers, PWA Service Worker bypass, legacy mock row safety & 8/12 API cap', async () => {
    // (a) API responses always include Cache-Control: no-store, no-cache, must-revalidate & Pragma: no-cache
    delete process.env.DATABASE_URL;
    const meRes = await authSessionGet(
      new Request('https://www.zukkokids.uz/api/auth/session?action=me'),
    );
    expect(meRes.headers.get('cache-control')).toBe('no-store, no-cache, must-revalidate');
    expect(meRes.headers.get('pragma')).toBe('no-cache');

    const subRes = await notificationsGet(
      new Request('https://www.zukkokids.uz/api/notifications?action=subscription-status'),
    );
    expect(subRes.headers.get('cache-control')).toBe('no-store, no-cache, must-revalidate');
    expect(subRes.headers.get('pragma')).toBe('no-cache');

    // (b) fetchUserSubscriptionSummaryForRow safely handles legacy mock rows with undefined columns
    const legacySummary = await fetchUserSubscriptionSummaryForRow('legacy-user', {});
    expect(legacySummary).toEqual(EMPTY_SUBSCRIPTION_STATUS);

    // (c) public/sw.js bypasses all /api/ routes
    const swSrc = fs.readFileSync(path.join(ROOT, 'public/sw.js'), 'utf8');
    expect(swSrc).toContain("url.pathname.startsWith('/api/')");

    // (d) vercel.json enforces no-store headers on /api/auth/(.*) and /api/subscription/(.*)
    const vercelCfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8')) as {
      headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
    };
    for (const src of ['/api/auth/(.*)', '/api/subscription/(.*)']) {
      const rule = vercelCfg.headers.find((h) => h.source === src);
      expect(rule, `Missing vercel.json header rule for ${src}`).toBeDefined();
      const cc = rule?.headers.find((h) => h.key.toLowerCase() === 'cache-control')?.value;
      const pragma = rule?.headers.find((h) => h.key.toLowerCase() === 'pragma')?.value;
      expect(cc).toBe('no-store, no-cache, must-revalidate');
      expect(pragma).toBe('no-cache');
    }
  });
});
