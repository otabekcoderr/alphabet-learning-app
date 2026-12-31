import type {
  ArticleCategoryId,
  ArticleContentType,
  ArticleCoverKey,
  ArticleRecord,
} from '../data/seedArticles';
import { getTelegramWebAppInitData } from '../utils/telegramWebApp';

export const ADMIN_PATH = '/admin';

export function isAdminPath(pathname: string): boolean {
  const normalized = (pathname || '').trim().toLowerCase().replace(/\/+$/, '') || '/';
  return normalized === ADMIN_PATH;
}

export interface AdminStatsDto {
  totalUsers: number;
  activeSubscriptions: number;
  pendingReceipts: number;
  activePromos: number;
  publishedDbArticles: number;
  draftDbArticles: number;
}

export interface AdminPromoDto {
  code: string;
  discountPercent: number;
  active: boolean;
  usesCount: number;
  createdAt: string;
}

export type AdminOverviewResponse =
  | {
      ok: true;
      authMethod: 'cookie' | 'telegram_webapp';
      stats: AdminStatsDto;
      promos: AdminPromoDto[];
      articles: ArticleRecord[];
      deletedSlugs: string[];
    }
  | {
      ok: false;
      status: number;
      code: 'auth_required' | 'forbidden_admin' | 'db_not_configured' | 'network_error';
      errorUz: string;
    };

function buildAdminHeaders(hasJsonBody = false): HeadersInit {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (hasJsonBody) {
    headers['Content-Type'] = 'application/json';
  }
  const initData = getTelegramWebAppInitData();
  if (initData) {
    headers['X-Telegram-Init-Data'] = initData;
  }
  return headers;
}

export async function fetchAdminOverviewApi(): Promise<AdminOverviewResponse> {
  try {
    const resp = await fetch('/api/admin/overview', {
      method: 'GET',
      credentials: 'include',
      headers: buildAdminHeaders(false),
    });
    const json = (await resp.json().catch(() => null)) as {
      ok?: boolean;
      code?: string;
      errorUz?: string;
      authMethod?: 'cookie' | 'telegram_webapp';
      stats?: AdminStatsDto;
      promos?: AdminPromoDto[];
      articles?: ArticleRecord[];
      deletedSlugs?: string[];
    } | null;

    if (resp.ok && json?.ok && json.stats) {
      return {
        ok: true,
        authMethod: json.authMethod ?? 'cookie',
        stats: json.stats,
        promos: Array.isArray(json.promos) ? json.promos : [],
        articles: Array.isArray(json.articles) ? json.articles : [],
        deletedSlugs: Array.isArray(json.deletedSlugs) ? json.deletedSlugs : [],
      };
    }

    const code =
      resp.status === 401 || json?.code === 'auth_required'
        ? 'auth_required'
        : resp.status === 403 || json?.code === 'forbidden_admin'
          ? 'forbidden_admin'
          : resp.status === 503 || json?.code === 'db_not_configured'
            ? 'db_not_configured'
            : 'network_error';

    return {
      ok: false,
      status: resp.status,
      code,
      errorUz: json?.errorUz || 'Admin paneliga kirishda xatolik yuz berdi.',
    };
  } catch {
    return {
      ok: false,
      status: 0,
      code: 'network_error',
      errorUz: 'Server bilan bog‘lanib bo‘lmadi.',
    };
  }
}

export interface SaveAdminArticlePayload {
  slug: string;
  title: string;
  excerpt: string;
  body: string;
  category: ArticleCategoryId;
  contentType: ArticleContentType;
  sourceLabel?: string | null;
  coverKey: ArticleCoverKey;
  coverUrl?: string | null;
  readMinutes: number;
  isPublished: boolean;
}

export async function saveAdminArticleApi(
  payload: SaveAdminArticlePayload,
  isUpdate: boolean,
): Promise<{ ok: true; article: ArticleRecord } | { ok: false; errorUz: string }> {
  try {
    const resp = await fetch('/api/admin/articles', {
      method: isUpdate ? 'PUT' : 'POST',
      credentials: 'include',
      headers: buildAdminHeaders(true),
      body: JSON.stringify(payload),
    });
    const json = (await resp.json().catch(() => null)) as {
      ok?: boolean;
      article?: ArticleRecord;
      errorUz?: string;
    } | null;
    if (resp.ok && json?.ok && json.article) {
      return { ok: true, article: json.article };
    }
    return { ok: false, errorUz: json?.errorUz || 'Maqolani saqlashda xatolik yuz berdi.' };
  } catch {
    return { ok: false, errorUz: 'Server bilan bog‘lanib bo‘lmadi.' };
  }
}

export async function deleteAdminArticleApi(
  slug: string,
): Promise<{ ok: true } | { ok: false; errorUz: string }> {
  try {
    const resp = await fetch(`/api/admin/articles?slug=${encodeURIComponent(slug)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: buildAdminHeaders(false),
    });
    const json = (await resp.json().catch(() => null)) as {
      ok?: boolean;
      errorUz?: string;
    } | null;
    if (resp.ok && json?.ok) {
      return { ok: true };
    }
    return { ok: false, errorUz: json?.errorUz || 'Maqolani o‘chirishda xatolik yuz berdi.' };
  } catch {
    return { ok: false, errorUz: 'Server bilan bog‘lanib bo‘lmadi.' };
  }
}

export async function upsertAdminPromoApi(params: {
  code: string;
  discountPercent: number;
}): Promise<{ ok: true } | { ok: false; errorUz: string }> {
  try {
    const resp = await fetch('/api/admin/promos', {
      method: 'POST',
      credentials: 'include',
      headers: buildAdminHeaders(true),
      body: JSON.stringify(params),
    });
    const json = (await resp.json().catch(() => null)) as {
      ok?: boolean;
      errorUz?: string;
    } | null;
    if (resp.ok && json?.ok) {
      return { ok: true };
    }
    return { ok: false, errorUz: json?.errorUz || 'Promokodni saqlashda xatolik yuz berdi.' };
  } catch {
    return { ok: false, errorUz: 'Server bilan bog‘lanib bo‘lmadi.' };
  }
}

export async function toggleAdminPromoApi(params: {
  code: string;
  active: boolean;
}): Promise<{ ok: true } | { ok: false; errorUz: string }> {
  try {
    const resp = await fetch('/api/admin/promos', {
      method: 'PUT',
      credentials: 'include',
      headers: buildAdminHeaders(true),
      body: JSON.stringify(params),
    });
    const json = (await resp.json().catch(() => null)) as {
      ok?: boolean;
      errorUz?: string;
    } | null;
    if (resp.ok && json?.ok) {
      return { ok: true };
    }
    return { ok: false, errorUz: json?.errorUz || 'Promokod holatini o‘zgartirib bo‘lmadi.' };
  } catch {
    return { ok: false, errorUz: 'Server bilan bog‘lanib bo‘lmadi.' };
  }
}

export function slugifyUzbekTitle(title: string): string {
  return (title || '')
    .trim()
    .toLowerCase()
    .replace(/[ʻ’'`´]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}
