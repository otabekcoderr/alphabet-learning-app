import { getTelegramWebAppInitData } from '../utils/telegramWebApp';

export const MAX_RAW_COVER_INPUT_BYTES = 5 * 1024 * 1024; // 5 MB raw input
export const TARGET_COVER_COMPRESSED_BYTES = 250 * 1024; // 250 KB WebP target
export const MAX_SERVER_COVER_BYTES = 512 * 1024; // 512 KB hard server cap
export const MAX_COVER_WIDTH = 1200;
export const MAX_COVER_HEIGHT = 800;

const ALLOWED_COVER_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
]);

const ALLOWED_COVER_EXT_REGEX = /\.(jpe?g|png|webp|avif)$/i;

export function validateCoverInputFile(
  file: Pick<File, 'name' | 'type' | 'size'>,
): { ok: true } | { ok: false; errorUz: string } {
  const mime = (file.type || '').trim().toLowerCase();
  const name = (file.name || '').trim().toLowerCase();

  if (mime === 'image/svg+xml' || name.endsWith('.svg')) {
    return {
      ok: false,
      errorUz: 'SVG fayllarni yuklash taqiqlangan. JPG, PNG, WebP yoki AVIF rasm tanlang.',
    };
  }

  const mimeOk = mime ? ALLOWED_COVER_MIMES.has(mime) : ALLOWED_COVER_EXT_REGEX.test(name);
  if (!mimeOk) {
    return {
      ok: false,
      errorUz: 'Faqat JPG, PNG, WebP yoki AVIF rasm fayllari qabul qilinadi.',
    };
  }

  if (file.size <= 0) {
    return { ok: false, errorUz: 'Bo‘sh rasm faylini yuklab bo‘lmaydi.' };
  }

  if (file.size > MAX_RAW_COVER_INPUT_BYTES) {
    return {
      ok: false,
      errorUz: 'Rasm hajmi 5 MB dan oshmasligi kerak. Kichikroq rasm tanlang.',
    };
  }

  return { ok: true };
}

export function computeProportionalCoverSize(
  srcWidth: number,
  srcHeight: number,
  maxWidth = MAX_COVER_WIDTH,
  maxHeight = MAX_COVER_HEIGHT,
): { width: number; height: number } {
  const safeW = Math.max(1, Math.round(srcWidth));
  const safeH = Math.max(1, Math.round(srcHeight));
  const scale = Math.min(1, maxWidth / safeW, maxHeight / safeH);
  return {
    width: Math.max(1, Math.round(safeW * scale)),
    height: Math.max(1, Math.round(safeH * scale)),
  };
}

function encodeCanvasBlob(
  canvas: HTMLCanvasElement,
  mime: 'image/webp' | 'image/jpeg',
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), mime, quality);
    } catch {
      resolve(null);
    }
  });
}

async function decodeCoverImageWithExif(
  file: Blob,
): Promise<{ source: CanvasImageSource; width: number; height: number; cleanup: () => void } | null> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close?.(),
      };
    } catch {
      try {
        const bitmap = await createImageBitmap(file);
        return {
          source: bitmap,
          width: bitmap.width,
          height: bitmap.height,
          cleanup: () => bitmap.close?.(),
        };
      } catch {
        // Fall through to HTMLImageElement
      }
    }
  }

  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return null;
  }

  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    const timer = window.setTimeout(() => {
      URL.revokeObjectURL(url);
      resolve(null);
    }, 10_000);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve({
        source: img,
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        cleanup: () => URL.revokeObjectURL(url),
      });
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });
}

export type CompressCoverResult =
  | {
      ok: true;
      blob: Blob;
      filename: string;
      mimeType: string;
      originalBytes: number;
      compressedBytes: number;
    }
  | { ok: false; errorUz: string };

/**
 * Proportionally resize (max 1200x800, EXIF orientation preserved, no cropping)
 * and compress to <= 250 KB WebP (with JPEG fallback for older Safari).
 */
export async function compressArticleCoverImage(file: File): Promise<CompressCoverResult> {
  const validation = validateCoverInputFile(file);
  if (!validation.ok) return validation;

  const decoded = await decodeCoverImageWithExif(file);
  if (!decoded || typeof document === 'undefined') {
    if (file.size <= MAX_SERVER_COVER_BYTES) {
      return {
        ok: true,
        blob: file,
        filename: file.name || 'cover.webp',
        mimeType: file.type || 'image/webp',
        originalBytes: file.size,
        compressedBytes: file.size,
      };
    }
    return {
      ok: false,
      errorUz: 'Rasmni brauzerda siqib bo‘lmadi. 512 KB dan kichikroq rasm yuklang.',
    };
  }

  try {
    const { width, height } = computeProportionalCoverSize(decoded.width, decoded.height);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { ok: false, errorUz: 'Brauzer rasmni qayta ishlay olmadi.' };
    }
    ctx.drawImage(decoded.source, 0, 0, width, height);

    // 1) Try WebP first
    let bestBlob: Blob | null = null;
    let bestExt: 'webp' | 'jpg' = 'webp';
    for (const q of [0.84, 0.72, 0.6, 0.48]) {
      const candidate = await encodeCanvasBlob(canvas, 'image/webp', q);
      if (candidate && candidate.type === 'image/webp') {
        bestBlob = candidate;
        bestExt = 'webp';
        if (candidate.size <= TARGET_COVER_COMPRESSED_BYTES) {
          break;
        }
      } else {
        // Browser does not support canvas WebP encoding (e.g., older Safari)
        bestBlob = null;
        break;
      }
    }

    // 2) JPEG fallback if WebP encoding unavailable or still over server cap
    if (!bestBlob || bestBlob.size > MAX_SERVER_COVER_BYTES) {
      ctx.fillStyle = '#FFFFFF';
      ctx.globalCompositeOperation = 'destination-over';
      ctx.fillRect(0, 0, width, height);
      ctx.globalCompositeOperation = 'source-over';
      for (const q of [0.82, 0.7, 0.56, 0.44]) {
        const candidate = await encodeCanvasBlob(canvas, 'image/jpeg', q);
        if (candidate && (!bestBlob || candidate.size < bestBlob.size)) {
          bestBlob = candidate;
          bestExt = 'jpg';
        }
        if (candidate && candidate.size <= TARGET_COVER_COMPRESSED_BYTES) {
          break;
        }
      }
    }

    if (!bestBlob) {
      return { ok: false, errorUz: 'Rasmni siqishda xatolik yuz berdi.' };
    }

    if (bestBlob.size > MAX_SERVER_COVER_BYTES) {
      return {
        ok: false,
        errorUz: 'Rasm juda batafsil — 512 KB dan kichikroq yoki oddiyroq rasm tanlang.',
      };
    }

    return {
      ok: true,
      blob: bestBlob,
      filename: `cover.${bestExt}`,
      mimeType: bestBlob.type || (bestExt === 'webp' ? 'image/webp' : 'image/jpeg'),
      originalBytes: file.size,
      compressedBytes: bestBlob.size,
    };
  } finally {
    decoded.cleanup();
  }
}

export type UploadCoverApiResult =
  | {
      ok: true;
      id: string;
      url: string;
      mimeType: string;
      sizeBytes: number;
    }
  | { ok: false; errorUz: string };

/**
 * Upload compressed cover image via multipart/form-data.
 * Intentionally does NOT set Content-Type manually so browser sets the multipart boundary.
 */
export async function uploadAdminArticleCoverApi(
  blob: Blob,
  filename: string,
): Promise<UploadCoverApiResult> {
  try {
    const form = new FormData();
    form.append('file', blob, filename);

    const headers: Record<string, string> = {
      Accept: 'application/json',
    };
    const initData = getTelegramWebAppInitData();
    if (initData) {
      headers['X-Telegram-Init-Data'] = initData;
    }

    const resp = await fetch('/api/admin/media', {
      method: 'POST',
      credentials: 'include',
      headers,
      body: form,
    });
    const json = (await resp.json().catch(() => null)) as {
      ok?: boolean;
      id?: string;
      url?: string;
      mimeType?: string;
      sizeBytes?: number;
      errorUz?: string;
    } | null;

    if (resp.ok && json?.ok && typeof json.url === 'string' && typeof json.id === 'string') {
      return {
        ok: true,
        id: json.id,
        url: json.url,
        mimeType: json.mimeType || blob.type || 'image/webp',
        sizeBytes: typeof json.sizeBytes === 'number' ? json.sizeBytes : blob.size,
      };
    }

    return {
      ok: false,
      errorUz: json?.errorUz || `Rasmni yuklashda xatolik (HTTP ${resp.status}).`,
    };
  } catch {
    return { ok: false, errorUz: 'Server bilan bog‘lanib bo‘lmadi.' };
  }
}

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
