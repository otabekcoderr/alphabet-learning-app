export type AnalyticsAuthProvider = 'guest' | 'google' | 'telegram' | 'password';
export type AnalyticsWorldId = 1 | 2 | 3 | 4 | 5;
export type AnalyticsLessonKind = 'letter' | 'syllable' | 'word' | 'sentence';
export type AnalyticsVoiceFailReason = 'mic_blocked' | 'no_speech' | 'server';

export interface AnalyticsEventMap {
  app_open: { provider: AnalyticsAuthProvider };
  onboarding_complete: Record<string, never>;
  lesson_started: { world: AnalyticsWorldId; kind: AnalyticsLessonKind };
  lesson_completed: { world: AnalyticsWorldId; stars: number; durationSec: number };
  lesson_abandoned: { world: AnalyticsWorldId; stepIndex: number };
  voice_attempt: { result: 'ok' | 'fail'; reason?: AnalyticsVoiceFailReason };
  pwa_install: { result: 'accepted' | 'dismissed' };
  guest_registered: Record<string, never>;
  parent_corner_opened: Record<string, never>;
  feedback_sent: Record<string, never>;
}

export type AnalyticsEventName = keyof AnalyticsEventMap;

export const UMAMI_SCRIPT_SRC = 'https://cloud.umami.is/script.js';
const UMAMI_SCRIPT_MARKER = 'data-alifbo-umami';

export const ALLOWED_ANALYTICS_EVENTS: ReadonlySet<string> = new Set<AnalyticsEventName>([
  'app_open',
  'onboarding_complete',
  'lesson_started',
  'lesson_completed',
  'lesson_abandoned',
  'voice_attempt',
  'pwa_install',
  'guest_registered',
  'parent_corner_opened',
  'feedback_sent',
]);

export const ALLOWED_EVENT_PROP_KEYS: Record<AnalyticsEventName, readonly string[]> = {
  app_open: ['provider'],
  onboarding_complete: [],
  lesson_started: ['world', 'kind'],
  lesson_completed: ['world', 'stars', 'durationSec'],
  lesson_abandoned: ['world', 'stepIndex'],
  voice_attempt: ['result', 'reason'],
  pwa_install: ['result'],
  guest_registered: [],
  parent_corner_opened: [],
  feedback_sent: [],
};

const VALID_PROVIDERS = new Set<string>(['guest', 'google', 'telegram', 'password']);
const VALID_KINDS = new Set<string>(['letter', 'syllable', 'word', 'sentence']);
const VALID_VOICE_REASONS = new Set<string>(['mic_blocked', 'no_speech', 'server']);
const VALID_INSTALL_RESULTS = new Set<string>(['accepted', 'dismissed']);

declare global {
  interface Window {
    umami?: {
      track?: (
        eventName: string,
        eventData?: Record<string, string | number>,
      ) => void;
    };
  }
}

function isLocalHostname(hostname: string): boolean {
  const clean = hostname.trim().toLowerCase();
  return (
    clean === 'localhost' ||
    clean === '127.0.0.1' ||
    clean === '::1' ||
    clean === '[::1]'
  );
}

/**
 * Only load the cookieless Umami script in production builds with a configured
 * website ID on a non-local hostname.
 */
export function shouldLoadUmamiScript(params: {
  websiteId?: string;
  isProd: boolean;
  hostname?: string;
}): boolean {
  if (!params.isProd) return false;
  if (!(params.websiteId ?? '').trim()) return false;
  if (params.hostname && isLocalHostname(params.hostname)) return false;
  return true;
}

function clampNonNegativeInt(value: unknown, max: number): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return Math.max(0, Math.min(max, Math.round(value)));
}

function clampWorldId(value: unknown): AnalyticsWorldId | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const rounded = Math.round(value);
  if (rounded < 1 || rounded > 5) return null;
  return rounded as AnalyticsWorldId;
}

/**
 * Validate event name against the strict 10-event taxonomy and strip every
 * non-whitelisted key so no PII (names, IDs, transcripts, audio, contacts)
 * can ever leave the browser.
 */
export function sanitizeAnalyticsEvent(
  name: string,
  rawProps?: Record<string, unknown>,
): { name: AnalyticsEventName; props?: Record<string, string | number> } | null {
  if (!ALLOWED_ANALYTICS_EVENTS.has(name)) {
    return null;
  }

  const eventName = name as AnalyticsEventName;
  const allowedKeys = ALLOWED_EVENT_PROP_KEYS[eventName];
  if (allowedKeys.length === 0 || !rawProps) {
    return { name: eventName };
  }

  const safe: Record<string, string | number> = {};

  switch (eventName) {
    case 'app_open': {
      const provider = rawProps.provider;
      if (typeof provider === 'string' && VALID_PROVIDERS.has(provider)) {
        safe.provider = provider;
      }
      break;
    }
    case 'lesson_started': {
      const world = clampWorldId(rawProps.world);
      const kind = rawProps.kind;
      if (world !== null) safe.world = world;
      if (typeof kind === 'string' && VALID_KINDS.has(kind)) safe.kind = kind;
      break;
    }
    case 'lesson_completed': {
      const world = clampWorldId(rawProps.world);
      const stars = clampNonNegativeInt(rawProps.stars, 100);
      const durationSec = clampNonNegativeInt(rawProps.durationSec, 7200);
      if (world !== null) safe.world = world;
      if (stars !== null) safe.stars = stars;
      if (durationSec !== null) safe.durationSec = durationSec;
      break;
    }
    case 'lesson_abandoned': {
      const world = clampWorldId(rawProps.world);
      const stepIndex = clampNonNegativeInt(rawProps.stepIndex, 100);
      if (world !== null) safe.world = world;
      if (stepIndex !== null) safe.stepIndex = stepIndex;
      break;
    }
    case 'voice_attempt': {
      const result = rawProps.result;
      if (result === 'ok' || result === 'fail') {
        safe.result = result;
      }
      const reason = rawProps.reason;
      if (result === 'fail' && typeof reason === 'string' && VALID_VOICE_REASONS.has(reason)) {
        safe.reason = reason;
      }
      break;
    }
    case 'pwa_install': {
      const result = rawProps.result;
      if (typeof result === 'string' && VALID_INSTALL_RESULTS.has(result)) {
        safe.result = result;
      }
      break;
    }
    default:
      break;
  }

  return Object.keys(safe).length > 0 ? { name: eventName, props: safe } : { name: eventName };
}

/**
 * Idempotently inject the cookieless Umami Cloud script when enabled.
 */
export function initAnalytics(options?: {
  websiteId?: string;
  isProd?: boolean;
  hostname?: string;
}): void {
  try {
    if (typeof document === 'undefined' || !document.head) return;

    const websiteId = (options?.websiteId ?? import.meta.env.VITE_UMAMI_WEBSITE_ID ?? '').trim();
    const isProd = options?.isProd ?? Boolean(import.meta.env.PROD);
    const hostname =
      options?.hostname ?? (typeof window !== 'undefined' ? window.location.hostname : '');

    if (!shouldLoadUmamiScript({ websiteId, isProd, hostname })) return;
    if (document.querySelector(`script[${UMAMI_SCRIPT_MARKER}="1"]`)) return;

    const script = document.createElement('script');
    script.defer = true;
    script.src = UMAMI_SCRIPT_SRC;
    script.setAttribute('data-website-id', websiteId);
    script.setAttribute('data-do-not-track', 'true');
    script.setAttribute(UMAMI_SCRIPT_MARKER, '1');
    document.head.appendChild(script);
  } catch {
    // Analytics must never interrupt the app
  }
}

type EventsWithoutProps =
  | 'onboarding_complete'
  | 'guest_registered'
  | 'parent_corner_opened'
  | 'feedback_sent';

type EventsWithProps = Exclude<AnalyticsEventName, EventsWithoutProps>;

/**
 * Fire-and-forget, PII-safe event emitter for Umami Cloud.
 * Never throws when blocked by ad blockers or offline.
 */
export function trackEvent<K extends EventsWithoutProps>(name: K): void;
export function trackEvent<K extends EventsWithProps>(
  name: K,
  props: AnalyticsEventMap[K],
): void;
export function trackEvent(
  name: AnalyticsEventName,
  props?: Record<string, unknown>,
): void {
  try {
    if (typeof window === 'undefined') return;
    const tracker = window.umami?.track;
    if (typeof tracker !== 'function') return;

    const sanitized = sanitizeAnalyticsEvent(name, props);
    if (!sanitized) return;

    if (sanitized.props) {
      tracker(sanitized.name, sanitized.props);
    } else {
      tracker(sanitized.name);
    }
  } catch {
    // Ignore ad-blocker or SDK errors silently
  }
}
