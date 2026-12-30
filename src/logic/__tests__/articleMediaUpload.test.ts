import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  handleAdminMediaUpload,
  handlePublicMediaGet,
} from '../../../api/_lib/admin';
import { validateArticlePayload } from '../../../api/_lib/articles';
import {
  detectArticleMediaFormat,
  isValidArticleCoverUrl,
  MAX_ARTICLE_MEDIA_REQUEST_BYTES,
} from '../../../api/_lib/media';
import {
  computeProportionalCoverSize,
  MAX_RAW_COVER_INPUT_BYTES,
  validateCoverInputFile,
} from '../articleImageUpload';

const ROOT = path.resolve(__dirname, '../../..');

describe('Article media magic-bytes validation & XSS/SVG protection', () => {
  it('accepts genuine JPEG, PNG, WebP, and AVIF magic bytes', () => {
    const jpegBuf = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
    expect(detectArticleMediaFormat(jpegBuf)).toEqual({ ext: 'jpg', mime: 'image/jpeg' });

    const pngBuf = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
    expect(detectArticleMediaFormat(pngBuf)).toEqual({ ext: 'png', mime: 'image/png' });

    const webpBuf = Buffer.from('RIFF\x24\x00\x00\x00WEBPVP8 ', 'latin1');
    expect(detectArticleMediaFormat(webpBuf)).toEqual({ ext: 'webp', mime: 'image/webp' });

    const avifBuf = Buffer.concat([
      Buffer.from([0x00, 0x00, 0x00, 0x18]),
      Buffer.from('ftypavif', 'ascii'),
      Buffer.from([0x00, 0x00, 0x00, 0x00]),
      Buffer.from('mif1avif', 'ascii'),
    ]);
    expect(detectArticleMediaFormat(avifBuf)).toEqual({ ext: 'avif', mime: 'image/avif' });
  });

  it('rejects SVG, HTML, spoofed text, and tiny/empty buffers', () => {
    const svgBuf = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', 'utf8');
    expect(detectArticleMediaFormat(svgBuf)).toBeNull();

    const htmlBuf = Buffer.from('<!doctype html><html><body>hi</body></html>', 'utf8');
    expect(detectArticleMediaFormat(htmlBuf)).toBeNull();

    expect(detectArticleMediaFormat(Buffer.from('plain text fake webp', 'utf8'))).toBeNull();
    expect(detectArticleMediaFormat(Buffer.alloc(4))).toBeNull();
  });

  it('strictly validates coverUrl in articles payload (only same-origin /api/media/med_...)', () => {
    expect(isValidArticleCoverUrl(null)).toBe(true);
    expect(isValidArticleCoverUrl('')).toBe(true);
    expect(isValidArticleCoverUrl('/api/media/med_abcdef1234567890')).toBe(true);

    expect(isValidArticleCoverUrl('https://evil.example/pic.webp')).toBe(false);
    expect(isValidArticleCoverUrl('javascript:alert(1)')).toBe(false);
    expect(isValidArticleCoverUrl('data:image/svg+xml,<svg/>')).toBe(false);
    expect(isValidArticleCoverUrl('/api/media/../secret')).toBe(false);

    const badArticle = validateArticlePayload({
      title: 'Test maqola sarlavhasi',
      excerpt: 'Test maqola qisqa tavsifi yetarli uzunlikda.',
      body: 'Bu test maqolasining asosiy matni kamida ottizta belgidan iborat bolishi kerak.',
      coverUrl: 'https://evil.example/x.png',
    });
    expect(badArticle.ok).toBe(false);

    const okArticle = validateArticlePayload({
      title: 'Test maqola sarlavhasi',
      excerpt: 'Test maqola qisqa tavsifi yetarli uzunlikda.',
      body: 'Bu test maqolasining asosiy matni kamida ottizta belgidan iborat bolishi kerak.',
      coverUrl: '/api/media/med_abcdef1234567890',
    });
    expect(okArticle.ok).toBe(true);
    if (okArticle.ok) {
      expect(okArticle.data.coverUrl).toBe('/api/media/med_abcdef1234567890');
    }
  });
});

describe('Client cover file validation & proportional resize', () => {
  it('blocks SVG and >5MB files on client and accepts JPG/PNG/WebP/AVIF', () => {
    expect(validateCoverInputFile({ name: 'x.svg', type: 'image/svg+xml', size: 1024 }).ok).toBe(false);
    expect(validateCoverInputFile({ name: 'x.svg', type: '', size: 1024 }).ok).toBe(false);
    expect(
      validateCoverInputFile({ name: 'huge.jpg', type: 'image/jpeg', size: MAX_RAW_COVER_INPUT_BYTES + 1 }).ok,
    ).toBe(false);
    expect(validateCoverInputFile({ name: 'empty.png', type: 'image/png', size: 0 }).ok).toBe(false);

    expect(validateCoverInputFile({ name: 'photo.jpg', type: 'image/jpeg', size: 2_000_000 }).ok).toBe(true);
    expect(validateCoverInputFile({ name: 'photo.webp', type: 'image/webp', size: 300_000 }).ok).toBe(true);
    expect(validateCoverInputFile({ name: 'photo.avif', type: 'image/avif', size: 300_000 }).ok).toBe(true);
  });

  it('scales dimensions proportionally inside 1200x800 without cropping or upscaling', () => {
    // 4000x3000 (4:3) -> height-constrained to 800 -> 1067x800
    expect(computeProportionalCoverSize(4000, 3000)).toEqual({ width: 1067, height: 800 });
    // 2400x1200 (2:1) -> width-constrained to 1200 -> 1200x600
    expect(computeProportionalCoverSize(2400, 1200)).toEqual({ width: 1200, height: 600 });
    // Portrait phone photo 1500x3000 (1:2) -> height-constrained to 800 -> 400x800
    expect(computeProportionalCoverSize(1500, 3000)).toEqual({ width: 400, height: 800 });
    // Small image 600x400 -> never upscaled
    expect(computeProportionalCoverSize(600, 400)).toEqual({ width: 600, height: 400 });
  });
});

describe('Admin media upload security & public media headers', () => {
  it('blocks cross-origin POST /api/admin/media with 403 and oversized Content-Length with 413', async () => {
    const crossOriginReq = new Request('https://www.zukkokids.uz/api/state?action=admin-media', {
      method: 'POST',
      headers: { Origin: 'https://evil.example' },
    });
    const crossRes = await handleAdminMediaUpload(crossOriginReq);
    expect(crossRes.status).toBe(403);

    const hugeReq = new Request('https://www.zukkokids.uz/api/state?action=admin-media', {
      method: 'POST',
      headers: {
        Origin: 'https://www.zukkokids.uz',
        'Content-Length': String(MAX_ARTICLE_MEDIA_REQUEST_BYTES + 100),
      },
    });
    const hugeRes = await handleAdminMediaUpload(hugeReq);
    expect(hugeRes.status).toBe(413);
  });

  it('returns 404 with nosniff and no Set-Cookie for invalid /api/media/:id requests', async () => {
    const req = new Request('https://www.zukkokids.uz/api/state?action=media&id=invalid_id', {
      method: 'GET',
    });
    const res = await handlePublicMediaGet(req);
    expect(res.status).toBe(404);
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('set-cookie')).toBeNull();
  });

  it('wires /api/admin/media and /api/media/:id in vercel.json without breaking CSP or Edge cache', () => {
    const vercel = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8')) as {
      headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
      rewrites: Array<{ source: string; destination: string }>;
    };

    expect(vercel.rewrites).toContainEqual({
      source: '/api/admin/media',
      destination: '/api/state?action=admin-media',
    });
    expect(vercel.rewrites).toContainEqual({
      source: '/api/media/:id',
      destination: '/api/state?action=media&id=:id',
    });

    // Ensure no-store catch-all header excludes /api/ so /api/media/:id keeps immutable Edge cache
    const noStoreRule = vercel.headers.find((h) => h.source.includes('(?!api/'));
    expect(noStoreRule).toBeDefined();
  });
});
