import { createHash, randomUUID } from 'node:crypto';
import { ensureSchema, getSql, isDbConfigured } from './db.js';

export const MAX_ARTICLE_MEDIA_BYTES = 512 * 1024; // 512 KB hard cap for compressed stored image
export const MAX_ARTICLE_MEDIA_REQUEST_BYTES = 2 * 1024 * 1024; // 2 MB multipart request cap
export const ARTICLE_MEDIA_ID_REGEX = /^med_[a-z0-9]{12,32}$/;
export const ARTICLE_MEDIA_URL_REGEX = /^\/api\/media\/(med_[a-z0-9]{12,32})$/;

export type AllowedArticleMediaMime =
  | 'image/jpeg'
  | 'image/png'
  | 'image/webp'
  | 'image/avif';

export interface DetectedArticleMediaFormat {
  ext: 'jpg' | 'png' | 'webp' | 'avif';
  mime: AllowedArticleMediaMime;
}

/**
 * Strictly detect allowed raster image formats by magic bytes.
 * Rejects SVG, HTML, scripts, and spoofed Content-Type headers.
 */
export function detectArticleMediaFormat(buf: Buffer): DetectedArticleMediaFormat | null {
  if (!buf || buf.length < 12) return null;

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { ext: 'png', mime: 'image/png' };
  }

  // WebP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: 'webp', mime: 'image/webp' };
  }

  // AVIF: ISO BMFF box with 'ftyp' at offset 4..8 and 'avif' or 'avis' brand
  if (buf.subarray(4, 8).toString('ascii') === 'ftyp') {
    const boxSize = Math.min(buf.length, Math.max(12, buf.readUInt32BE(0)));
    const majorBrand = buf.subarray(8, 12).toString('ascii');
    if (majorBrand === 'avif' || majorBrand === 'avis') {
      return { ext: 'avif', mime: 'image/avif' };
    }
    // Check compatible brands starting at offset 16 (4-byte chunks)
    for (let offset = 16; offset + 4 <= Math.min(boxSize, 64); offset += 4) {
      const brand = buf.subarray(offset, offset + 4).toString('ascii');
      if (brand === 'avif' || brand === 'avis') {
        return { ext: 'avif', mime: 'image/avif' };
      }
    }
  }

  return null;
}

export function isAllowedArticleMediaMime(mime: string): mime is AllowedArticleMediaMime {
  return (
    mime === 'image/jpeg' ||
    mime === 'image/png' ||
    mime === 'image/webp' ||
    mime === 'image/avif'
  );
}

export function isValidArticleCoverUrl(raw: unknown): boolean {
  if (raw === null || raw === undefined || raw === '') return true;
  if (typeof raw !== 'string') return false;
  return ARTICLE_MEDIA_URL_REGEX.test(raw.trim());
}

export function extractMediaIdFromCoverUrl(coverUrl: string | null | undefined): string | null {
  if (!coverUrl) return null;
  const match = ARTICLE_MEDIA_URL_REGEX.exec(coverUrl.trim());
  return match?.[1] ?? null;
}

export interface StoredArticleMediaRow {
  id: string;
  sha256: string;
  mime_type: string;
  size_bytes: number;
  data_base64: string;
}

export interface SavedArticleMediaResult {
  id: string;
  url: string;
  mimeType: AllowedArticleMediaMime;
  sizeBytes: number;
  deduplicated: boolean;
}

export async function saveArticleMediaToDb(params: {
  buf: Buffer;
  mime: AllowedArticleMediaMime;
  uploadedBy: string;
}): Promise<SavedArticleMediaResult> {
  await ensureSchema();
  const sql = getSql();
  const sha256 = createHash('sha256').update(params.buf).digest('hex');

  const existing = (await sql`
    SELECT id, mime_type, size_bytes
    FROM article_media
    WHERE sha256 = ${sha256}
    LIMIT 1
  `) as Array<{ id: string; mime_type: string; size_bytes: number }>;

  if (existing[0]) {
    const mimeType = isAllowedArticleMediaMime(existing[0].mime_type)
      ? existing[0].mime_type
      : params.mime;
    return {
      id: existing[0].id,
      url: `/api/media/${existing[0].id}`,
      mimeType,
      sizeBytes: existing[0].size_bytes,
      deduplicated: true,
    };
  }

  const id = `med_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const dataBase64 = params.buf.toString('base64');

  const inserted = (await sql`
    INSERT INTO article_media (id, sha256, mime_type, size_bytes, data_base64, uploaded_by)
    VALUES (${id}, ${sha256}, ${params.mime}, ${params.buf.byteLength}, ${dataBase64}, ${params.uploadedBy})
    ON CONFLICT (sha256)
    DO UPDATE SET uploaded_by = COALESCE(article_media.uploaded_by, EXCLUDED.uploaded_by)
    RETURNING id, mime_type, size_bytes
  `) as Array<{ id: string; mime_type: string; size_bytes: number }>;

  const row = inserted[0]!;
  const mimeType = isAllowedArticleMediaMime(row.mime_type) ? row.mime_type : params.mime;

  // Best-effort cleanup of stale (>24h) unreferenced media so abandoned drafts don't accumulate
  void cleanupStaleOrphanMedia();

  return {
    id: row.id,
    url: `/api/media/${row.id}`,
    mimeType,
    sizeBytes: row.size_bytes,
    deduplicated: row.id !== id,
  };
}

export async function getArticleMediaByIdFromDb(idRaw: string): Promise<{
  id: string;
  sha256: string;
  mimeType: AllowedArticleMediaMime;
  buffer: Buffer;
} | null> {
  const id = (idRaw || '').trim();
  if (!ARTICLE_MEDIA_ID_REGEX.test(id) || !isDbConfigured()) {
    return null;
  }
  await ensureSchema();
  const sql = getSql();
  const rows = (await sql`
    SELECT id, sha256, mime_type, size_bytes, data_base64
    FROM article_media
    WHERE id = ${id}
    LIMIT 1
  `) as StoredArticleMediaRow[];

  const row = rows[0];
  if (!row || !isAllowedArticleMediaMime(row.mime_type)) {
    return null;
  }
  return {
    id: row.id,
    sha256: row.sha256,
    mimeType: row.mime_type,
    buffer: Buffer.from(row.data_base64, 'base64'),
  };
}

/**
 * Delete a specific media row if and only if no non-deleted article references it.
 */
export async function cleanupOrphanMediaByUrl(
  coverUrl: string | null | undefined,
): Promise<void> {
  const mediaId = extractMediaIdFromCoverUrl(coverUrl);
  if (!mediaId || !isDbConfigured()) return;
  try {
    await ensureSchema();
    const sql = getSql();
    const normalizedUrl = `/api/media/${mediaId}`;
    await sql`
      DELETE FROM article_media
      WHERE id = ${mediaId}
        AND NOT EXISTS (
          SELECT 1
          FROM articles
          WHERE cover_url = ${normalizedUrl}
            AND is_deleted = FALSE
        )
    `;
  } catch {
    // Best-effort cleanup; never fail article save/delete
  }
}

/**
 * Delete orphan media rows older than 24h that are not referenced by any non-deleted article.
 */
export async function cleanupStaleOrphanMedia(): Promise<void> {
  if (!isDbConfigured()) return;
  try {
    await ensureSchema();
    const sql = getSql();
    await sql`
      DELETE FROM article_media
      WHERE created_at < NOW() - INTERVAL '24 hours'
        AND NOT EXISTS (
          SELECT 1
          FROM articles
          WHERE cover_url = '/api/media/' || article_media.id
            AND is_deleted = FALSE
        )
    `;
  } catch {
    // Best-effort background cleanup
  }
}
