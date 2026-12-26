export const ERROR_REPORT_ENDPOINT = '/api/notifications?action=error';
export const APP_VERSION = '2.4.0';
export const MAX_SESSION_ERROR_REPORTS = 5;
export const CLIENT_DEDUP_WINDOW_MS = 10 * 60 * 1000;

export interface SanitizedErrorReport {
  errorCode: string;
  message: string;
  route: string;
  appVersion: string;
  userAgent: string;
  timestamp: string;
}

export interface ClientErrorInput {
  errorCode?: unknown;
  message?: unknown;
  route?: string;
  appVersion?: string;
  userAgent?: string;
  timestamp?: string;
}

export interface ErrorMonitoringOptions {
  isProd?: boolean;
  hostname?: string;
  nowMs?: number;
  fetchImpl?: typeof fetch;
}

const reportedFingerprints = new Map<string, number>();
let sessionReportCount = 0;
let listenersInitialized = false;

function isLocalHostname(hostname: string): boolean {
  const clean = hostname.trim().toLowerCase();
  return (
    clean === 'localhost' ||
    clean === '127.0.0.1' ||
    clean === '::1' ||
    clean === '[::1]' ||
    clean === '0.0.0.0' ||
    clean.endsWith('.local')
  );
}

/**
 * Only send client error reports in production builds on non-local hostnames.
 */
export function shouldSendErrorReports(params: {
  isProd: boolean;
  hostname?: string;
}): boolean {
  if (!params.isProd) return false;
  if (params.hostname && isLocalHostname(params.hostname)) return false;
  return true;
}

/**
 * Remove emails, phones, tokens, JWTs, query strings, PII key=value pairs,
 * 8-digit IDs, and long base64-like blobs before any error text leaves the device.
 */
export function sanitizeErrorMessage(raw: unknown): string {
  const text =
    typeof raw === 'string'
      ? raw
      : raw instanceof Error
        ? raw.message
        : raw !== null && raw !== undefined
          ? String(raw)
          : '';

  return text
    .replace(/https?:\/\/([^\s?#]+)[?#][^\s]*/gi, 'https://$1')
    .replace(/\b\d{6,12}:[A-Za-z0-9_-]{20,}\b/g, '[token]')
    .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, '[token]')
    .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '[email]')
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [redacted]')
    .replace(
      /\b(token|secret|password|cookie|authorization|api_key|apikey|session|initData|childName|publicId|fullName|username|phone|email|transcript|audio|name)\s*[:=]\s*(?:"[^"]*"|'[^']*'|[^\s,&;]+)/gi,
      '$1=[redacted]',
    )
    .replace(/(?:\+?\d[\s\-()]{0,2}){9,15}/g, '[phone]')
    .replace(/\b\d{8}\b/g, '[id]')
    .replace(/[A-Za-z0-9+/=_-]{48,}/g, '[blob]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 220);
}

/**
 * Keep only the sanitized pathname (no origin, no query string, no hash).
 */
export function sanitizeRoute(rawRoute?: string): string {
  let candidate = (rawRoute ?? '').trim();
  if (!candidate) return '/';
  try {
    if (/^https?:\/\//i.test(candidate)) {
      candidate = new URL(candidate).pathname;
    }
  } catch {
    // Fall back to string stripping
  }
  const withoutQuery = candidate.split(/[?#]/)[0] || '/';
  const cleaned = sanitizeErrorMessage(withoutQuery).replace(/[\r\n]/g, '').slice(0, 80);
  if (!cleaned) return '/';
  return cleaned.startsWith('/') ? cleaned : `/${cleaned}`;
}

export function shortenUserAgent(rawUa?: string): string {
  const cleaned = sanitizeErrorMessage(rawUa ?? '');
  return cleaned.slice(0, 100) || 'unknown';
}

export function buildSanitizedErrorPayload(input: ClientErrorInput): SanitizedErrorReport {
  const rawCode = typeof input.errorCode === 'string' ? input.errorCode.trim() : '';
  const errorCode =
    rawCode.replace(/[^A-Za-z0-9_.:-]/g, '').slice(0, 64) || 'UNKNOWN_ERROR';

  const message = sanitizeErrorMessage(input.message) || 'Unknown error';

  const defaultRoute =
    typeof window !== 'undefined' && window.location ? window.location.pathname : '/';
  const route = sanitizeRoute(input.route ?? defaultRoute);

  const rawVersion = typeof input.appVersion === 'string' ? input.appVersion.trim() : APP_VERSION;
  const appVersion = rawVersion.replace(/[^A-Za-z0-9._+-]/g, '').slice(0, 32) || APP_VERSION;

  const defaultUa =
    typeof navigator !== 'undefined' && typeof navigator.userAgent === 'string'
      ? navigator.userAgent
      : 'unknown';
  const userAgent = shortenUserAgent(input.userAgent ?? defaultUa);

  const parsedTs = input.timestamp ? Date.parse(input.timestamp) : Number.NaN;
  const timestamp = Number.isFinite(parsedTs)
    ? new Date(parsedTs).toISOString()
    : new Date().toISOString();

  return {
    errorCode,
    message,
    route,
    appVersion,
    userAgent,
    timestamp,
  };
}

export function computeErrorFingerprint(
  payload: Pick<SanitizedErrorReport, 'errorCode' | 'message' | 'route'>,
): string {
  return `${payload.errorCode}|${payload.route}|${payload.message.toLowerCase()}`;
}

export function resetErrorMonitoringState(): void {
  reportedFingerprints.clear();
  sessionReportCount = 0;
  listenersInitialized = false;
}

/**
 * Fire-and-forget, PII-free error reporter.
 * Never throws and never interrupts the child's learning session.
 */
export function reportClientError(
  input: ClientErrorInput,
  options?: ErrorMonitoringOptions,
): boolean {
  try {
    const isProd = options?.isProd ?? Boolean(import.meta.env.PROD);
    const hostname =
      options?.hostname ?? (typeof window !== 'undefined' ? window.location?.hostname : '');

    if (!shouldSendErrorReports({ isProd, hostname })) {
      return false;
    }

    if (sessionReportCount >= MAX_SESSION_ERROR_REPORTS) {
      return false;
    }

    const payload = buildSanitizedErrorPayload(input);
    const nowMs = options?.nowMs ?? Date.now();
    const fingerprint = computeErrorFingerprint(payload);
    const lastSentMs = reportedFingerprints.get(fingerprint);
    if (lastSentMs !== undefined && nowMs - lastSentMs < CLIENT_DEDUP_WINDOW_MS) {
      return false;
    }

    const fetchFn =
      options?.fetchImpl ?? (typeof fetch === 'function' ? fetch : undefined);
    if (!fetchFn) {
      return false;
    }

    reportedFingerprints.set(fingerprint, nowMs);
    sessionReportCount += 1;

    const reqPromise = fetchFn(ERROR_REPORT_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    });
    if (reqPromise && typeof reqPromise.catch === 'function') {
      void reqPromise.catch(() => undefined);
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Idempotently register global window error and unhandledrejection listeners.
 */
export function initErrorMonitoring(options?: ErrorMonitoringOptions): void {
  try {
    if (listenersInitialized || typeof window === 'undefined') return;
    if (typeof window.addEventListener !== 'function') return;

    listenersInitialized = true;

    window.addEventListener('error', (event: ErrorEvent) => {
      try {
        const err = event.error as Error | undefined;
        reportClientError(
          {
            errorCode: err?.name || 'WINDOW_ERROR',
            message: err?.message || event.message || 'Unhandled window error',
          },
          options,
        );
      } catch {
        // Never throw from global error handler
      }
    });

    window.addEventListener('unhandledrejection', (event: PromiseRejectionEvent) => {
      try {
        const reason = event.reason;
        const errorCode =
          reason instanceof Error && reason.name ? reason.name : 'UNHANDLED_REJECTION';
        const message =
          reason instanceof Error
            ? reason.message
            : typeof reason === 'string'
              ? reason
              : 'Unhandled promise rejection';
        reportClientError({ errorCode, message }, options);
      } catch {
        // Never throw from global rejection handler
      }
    });
  } catch {
    // Monitoring setup must never break app startup
  }
}
