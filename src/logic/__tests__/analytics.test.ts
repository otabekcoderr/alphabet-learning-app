import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ALLOWED_ANALYTICS_EVENTS,
  initAnalytics,
  sanitizeAnalyticsEvent,
  shouldLoadUmamiScript,
  trackEvent,
  UMAMI_SCRIPT_SRC,
} from '../../services/analytics';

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

describe('S2-2 — Cookieless Umami analytics & PII-safe event taxonomy', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('allows only the 10 approved event names and rejects unknown events', () => {
    expect(ALLOWED_ANALYTICS_EVENTS.size).toBe(10);
    expect(sanitizeAnalyticsEvent('app_open', { provider: 'telegram' })).toEqual({
      name: 'app_open',
      props: { provider: 'telegram' },
    });
    expect(sanitizeAnalyticsEvent('onboarding_complete')).toEqual({ name: 'onboarding_complete' });
    expect(sanitizeAnalyticsEvent('lesson_started', { world: 2, kind: 'syllable' })).toEqual({
      name: 'lesson_started',
      props: { world: 2, kind: 'syllable' },
    });
    expect(
      sanitizeAnalyticsEvent('lesson_completed', { world: 5, stars: 9, durationSec: 120 }),
    ).toEqual({
      name: 'lesson_completed',
      props: { world: 5, stars: 9, durationSec: 120 },
    });
    expect(sanitizeAnalyticsEvent('lesson_abandoned', { world: 1, stepIndex: 3 })).toEqual({
      name: 'lesson_abandoned',
      props: { world: 1, stepIndex: 3 },
    });
    expect(
      sanitizeAnalyticsEvent('voice_attempt', { result: 'fail', reason: 'mic_blocked' }),
    ).toEqual({
      name: 'voice_attempt',
      props: { result: 'fail', reason: 'mic_blocked' },
    });
    expect(sanitizeAnalyticsEvent('pwa_install', { result: 'accepted' })).toEqual({
      name: 'pwa_install',
      props: { result: 'accepted' },
    });
    expect(sanitizeAnalyticsEvent('guest_registered')).toEqual({ name: 'guest_registered' });
    expect(sanitizeAnalyticsEvent('parent_corner_opened')).toEqual({
      name: 'parent_corner_opened',
    });
    expect(sanitizeAnalyticsEvent('feedback_sent')).toEqual({ name: 'feedback_sent' });

    expect(sanitizeAnalyticsEvent('unknown_event', { foo: 'bar' })).toBeNull();
    expect(sanitizeAnalyticsEvent('user_typed_word', { word: 'ANOR' })).toBeNull();
  });

  it('strips all PII keys and drops invalid enum values', () => {
    const dirty = sanitizeAnalyticsEvent('voice_attempt', {
      result: 'ok',
      reason: 'no_speech', // reason should be ignored when result === 'ok'
      name: 'Ali',
      childName: 'Ali',
      publicId: '12345678',
      contact: '+998901234567',
      phone: '+998901234567',
      email: 'parent@example.uz',
      transcript: 'olma',
      audio: 'base64data',
      expected: 'OLMA',
      word: 'OLMA',
      ip: '127.0.0.1',
      state: { totalStars: 10 },
      token: 'secret',
    });
    expect(dirty).toEqual({ name: 'voice_attempt', props: { result: 'ok' } });

    const dirtyNoProps = sanitizeAnalyticsEvent('feedback_sent', {
      childName: 'Madina',
      publicId: '87654321',
      note: 'secret message',
    });
    expect(dirtyNoProps).toEqual({ name: 'feedback_sent' });
  });

  it('loads Umami script only in production with non-empty website ID on non-local hostnames', () => {
    expect(
      shouldLoadUmamiScript({ websiteId: 'abc-123', isProd: true, hostname: 'www.zukkokids.uz' }),
    ).toBe(true);
    expect(
      shouldLoadUmamiScript({ websiteId: '', isProd: true, hostname: 'www.zukkokids.uz' }),
    ).toBe(false);
    expect(
      shouldLoadUmamiScript({ websiteId: '   ', isProd: true, hostname: 'www.zukkokids.uz' }),
    ).toBe(false);
    expect(
      shouldLoadUmamiScript({ websiteId: 'abc-123', isProd: false, hostname: 'www.zukkokids.uz' }),
    ).toBe(false);
    expect(
      shouldLoadUmamiScript({ websiteId: 'abc-123', isProd: true, hostname: 'localhost' }),
    ).toBe(false);
    expect(
      shouldLoadUmamiScript({ websiteId: 'abc-123', isProd: true, hostname: '127.0.0.1' }),
    ).toBe(false);
  });

  it('injects Umami script idempotently with defer and data-do-not-track="true"', () => {
    const appended: Array<{
      defer: boolean;
      src: string;
      attrs: Record<string, string>;
    }> = [];

    const mockDoc = {
      head: {
        appendChild: (node: { defer: boolean; src: string; attrs: Record<string, string> }) => {
          appended.push(node);
        },
      },
      querySelector: () => (appended.length > 0 ? appended[0] : null),
      createElement: () => {
        const el = {
          defer: false,
          src: '',
          attrs: {} as Record<string, string>,
          setAttribute(k: string, v: string) {
            el.attrs[k] = v;
          },
        };
        return el;
      },
    };

    vi.stubGlobal('document', mockDoc);
    initAnalytics({ websiteId: '', isProd: true, hostname: 'www.zukkokids.uz' });
    expect(appended).toHaveLength(0);

    initAnalytics({ websiteId: 'test-site-id', isProd: true, hostname: 'www.zukkokids.uz' });
    initAnalytics({ websiteId: 'test-site-id', isProd: true, hostname: 'www.zukkokids.uz' });
    expect(appended).toHaveLength(1);
    expect(appended[0]?.defer).toBe(true);
    expect(appended[0]?.src).toBe(UMAMI_SCRIPT_SRC);
    expect(appended[0]?.attrs['data-website-id']).toBe('test-site-id');
    expect(appended[0]?.attrs['data-do-not-track']).toBe('true');
  });

  it('never throws when Umami is blocked by adblock or throws at runtime', () => {
    vi.stubGlobal('window', {});
    expect(() => trackEvent('app_open', { provider: 'guest' })).not.toThrow();

    vi.stubGlobal('window', {
      umami: {
        track: () => {
          throw new Error('blocked');
        },
      },
    });
    expect(() => trackEvent('lesson_started', { world: 1, kind: 'word' })).not.toThrow();

    const calls: Array<{ name: string; data?: Record<string, string | number> }> = [];
    vi.stubGlobal('window', {
      umami: {
        track: (name: string, data?: Record<string, string | number>) => {
          calls.push({ name, data });
        },
      },
    });
    trackEvent('voice_attempt', { result: 'fail', reason: 'no_speech' });
    expect(calls).toEqual([
      { name: 'voice_attempt', data: { result: 'fail', reason: 'no_speech' } },
    ]);
  });

  it('keeps api/ at 8 endpoints and does not hardcode a website ID in source files', () => {
    expect(countApiEndpoints(path.join(ROOT, 'api'))).toBe(8);
    const analyticsSrc = fs.readFileSync(path.join(ROOT, 'src/services/analytics.ts'), 'utf8');
    expect(analyticsSrc).toContain('import.meta.env.VITE_UMAMI_WEBSITE_ID');
    expect(analyticsSrc).not.toContain('a7eb9e9a-7b8d-4f0f-9711-7c9dc4e3c96c');
    const envExample = fs.readFileSync(path.join(ROOT, '.env.example'), 'utf8');
    expect(envExample).toContain('VITE_UMAMI_WEBSITE_ID=');
    expect(envExample).not.toContain('a7eb9e9a-7b8d-4f0f-9711-7c9dc4e3c96c');
  });
});
