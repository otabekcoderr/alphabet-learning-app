import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '../../..');

interface VercelHeaderItem {
  key: string;
  value: string;
}

interface VercelHeaderRule {
  source: string;
  headers: VercelHeaderItem[];
}

interface VercelConfig {
  headers: VercelHeaderRule[];
}

function readVercelConfig(): VercelConfig {
  return JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8')) as VercelConfig;
}

function parseCspDirectives(policy: string): Map<string, string[]> {
  const directives = new Map<string, string[]>();
  for (const rawPart of policy.split(';')) {
    const part = rawPart.trim();
    if (!part) continue;
    const tokens = part.split(/\s+/).filter(Boolean);
    const name = tokens[0]?.toLowerCase();
    if (!name) continue;
    directives.set(name, tokens.slice(1));
  }
  return directives;
}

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

describe('S2-3 — Telegram-safe CSP-Report-Only & security headers', () => {
  it('defines all required global security headers in vercel.json and stays in report-only mode', () => {
    const config = readVercelConfig();
    const globalRule = config.headers.find((rule) => rule.source === '/(.*)');
    expect(globalRule).toBeDefined();

    const headerMap = new Map<string, string>();
    for (const h of globalRule?.headers ?? []) {
      headerMap.set(h.key.toLowerCase(), h.value);
    }

    const cspReportOnly = headerMap.get('content-security-policy-report-only');
    expect(cspReportOnly).toBeTruthy();
    expect(headerMap.has('content-security-policy')).toBe(false);

    expect(headerMap.get('x-content-type-options')).toBe('nosniff');
    expect(headerMap.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
    expect(headerMap.get('permissions-policy')).toBe(
      'microphone=(self), camera=(), geolocation=(), payment=()',
    );
  });

  it('never sets X-Frame-Options (Telegram Web iframes rely on frame-ancestors instead)', () => {
    const config = readVercelConfig();
    for (const rule of config.headers) {
      for (const h of rule.headers) {
        expect(h.key.toLowerCase()).not.toBe('x-frame-options');
      }
    }
  });

  it('configures strict CSP directives allowing Telegram WebApp, Umami, Google Fonts, and AudioWorklet blob:', () => {
    const config = readVercelConfig();
    const globalRule = config.headers.find((rule) => rule.source === '/(.*)');
    const cspValue =
      globalRule?.headers.find(
        (h) => h.key.toLowerCase() === 'content-security-policy-report-only',
      )?.value ?? '';

    const directives = parseCspDirectives(cspValue);

    expect(directives.get('default-src')).toEqual(expect.arrayContaining(["'self'"]));

    const scriptSrc = directives.get('script-src') ?? [];
    expect(scriptSrc).toEqual(
      expect.arrayContaining(["'self'", 'blob:', 'https://telegram.org', 'https://cloud.umami.is']),
    );
    expect(scriptSrc).not.toContain("'unsafe-inline'");
    expect(scriptSrc).not.toContain("'unsafe-eval'");
    expect(scriptSrc).not.toContain('*');

    expect(directives.get('style-src')).toEqual(
      expect.arrayContaining(["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com']),
    );
    expect(directives.get('font-src')).toEqual(
      expect.arrayContaining(["'self'", 'https://fonts.gstatic.com']),
    );
    expect(directives.get('img-src')).toEqual(
      expect.arrayContaining(["'self'", 'data:', 'blob:']),
    );
    expect(directives.get('media-src')).toEqual(expect.arrayContaining(["'self'", 'blob:']));
    expect(directives.get('connect-src')).toEqual(
      expect.arrayContaining([
        "'self'",
        'https://cloud.umami.is',
        'https://api-gateway.umami.dev',
      ]),
    );
    expect(directives.get('worker-src')).toEqual(expect.arrayContaining(["'self'", 'blob:']));
    expect(directives.get('base-uri')).toEqual(expect.arrayContaining(["'self'"]));
    expect(directives.get('form-action')).toEqual(expect.arrayContaining(["'self'"]));
    expect(directives.get('frame-ancestors')).toEqual(
      expect.arrayContaining([
        "'self'",
        'https://web.telegram.org',
        'https://webk.telegram.org',
        'https://webz.telegram.org',
        'https://t.me',
      ]),
    );
  });

  it('contains no executable inline <script> tags in index.html', () => {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const scriptTags = html.match(/<script\b[^>]*>/gi) ?? [];
    expect(scriptTags.length).toBeGreaterThan(0);

    for (const tag of scriptTags) {
      const hasSrc = /\bsrc\s*=/i.test(tag);
      const isJsonLd = /\btype\s*=\s*["']application\/ld\+json["']/i.test(tag);
      expect(hasSrc || isJsonLd).toBe(true);
    }
  });

  it('preserves existing Cache-Control header rules and keeps api/ at 8 endpoints', () => {
    const config = readVercelConfig();
    const indexHdr = config.headers.find((h) => h.source === '/index.html');
    const swHdr = config.headers.find((h) => h.source === '/sw.js');
    const assetsHdr = config.headers.find((h) => h.source === '/assets/(.*)');

    expect(indexHdr?.headers[0]?.value).toBe('no-cache, no-store, must-revalidate');
    expect(swHdr?.headers[0]?.value).toBe('no-cache, no-store, must-revalidate');
    expect(assetsHdr?.headers[0]?.value).toBe('public, max-age=31536000, immutable');

    expect(countApiEndpoints(path.join(ROOT, 'api'))).toBe(8);
  });
});
