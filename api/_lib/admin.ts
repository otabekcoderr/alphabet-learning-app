import { ensureSchema, getSql, isDbConfigured } from './db.js';
import {
  listAdminArticlesFromDb,
  softDeleteArticleBySlugForAdmin,
  upsertArticleForAdmin,
  validateArticlePayload,
} from './articles.js';
import { consumeRateLimit, isAllowedAppOrigin } from './rateLimit.js';
import { dbUnavailableResponse, getSessionUserId, jsonResponse } from './session.js';
import {
  deactivatePromoCode,
  isAuthorizedAdminTelegramUserId,
  listAllPromoCodes,
  setPromoCodeActive,
  upsertPromoCode,
} from './subscription.js';
import { verifyTelegramWebAppInitData } from './telegramBot.js';

export type AdminAuthResult =
  | {
      ok: true;
      adminTelegramId: string;
      authMethod: 'cookie' | 'telegram_webapp';
    }
  | {
      ok: false;
      status: 401 | 403 | 503;
      code: 'db_not_configured' | 'auth_required' | 'forbidden_admin';
      errorUz: string;
    };

export async function resolveAdminRequestAuth(request: Request): Promise<AdminAuthResult> {
  if (!isDbConfigured()) {
    return {
      ok: false,
      status: 503,
      code: 'db_not_configured',
      errorUz: "Ma’lumotlar bazasi ulanmagan.",
    };
  }

  // 1) Telegram Mini App initData header (when opened from /admin bot button)
  const rawInitData = (request.headers.get('x-telegram-init-data') || '').trim();
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim() || '';
  if (rawInitData && botToken) {
    const verified = verifyTelegramWebAppInitData(rawInitData, botToken);
    if (verified.ok) {
      if (isAuthorizedAdminTelegramUserId(verified.user.id)) {
        return {
          ok: true,
          adminTelegramId: verified.user.id,
          authMethod: 'telegram_webapp',
        };
      }
      return {
        ok: false,
        status: 403,
        code: 'forbidden_admin',
        errorUz: 'Bu bo‘lim faqat ZukkoKids administratori uchun.',
      };
    }
  }

  // 2) Existing HttpOnly session cookie -> verify users.telegram_id in Postgres
  const userId = getSessionUserId(request);
  if (!userId) {
    return {
      ok: false,
      status: 401,
      code: 'auth_required',
      errorUz: 'Admin paneliga kirish uchun Telegram orqali kiring.',
    };
  }

  await ensureSchema();
  const sql = getSql();
  const rows = (await sql`
    SELECT telegram_id FROM users WHERE id = ${userId} LIMIT 1
  `) as Array<{ telegram_id: string | null }>;

  const tgId = rows[0]?.telegram_id ?? null;
  if (!isAuthorizedAdminTelegramUserId(tgId)) {
    return {
      ok: false,
      status: 403,
      code: 'forbidden_admin',
      errorUz: 'Bu bo‘lim faqat ZukkoKids administratori uchun.',
    };
  }

  return {
    ok: true,
    adminTelegramId: String(tgId),
    authMethod: 'cookie',
  };
}

export interface AdminStatsSummary {
  totalUsers: number;
  activeSubscriptions: number;
  pendingReceipts: number;
  activePromos: number;
  publishedDbArticles: number;
  draftDbArticles: number;
}

export async function fetchAdminStatsSummary(): Promise<AdminStatsSummary> {
  if (!isDbConfigured()) {
    return {
      totalUsers: 0,
      activeSubscriptions: 0,
      pendingReceipts: 0,
      activePromos: 0,
      publishedDbArticles: 0,
      draftDbArticles: 0,
    };
  }
  await ensureSchema();
  const sql = getSql();
  const rows = (await sql`
    SELECT
      (SELECT COUNT(*)::int FROM users) AS total_users,
      (SELECT COUNT(*)::int FROM users WHERE subscription_expires_at > NOW()) AS active_subs,
      (SELECT COUNT(*)::int FROM subscription_requests WHERE status = 'pending') AS pending_reqs,
      (SELECT COUNT(*)::int FROM promo_codes WHERE active = TRUE) AS active_promos,
      (SELECT COUNT(*)::int FROM articles WHERE is_published = TRUE AND is_deleted = FALSE) AS pub_articles,
      (SELECT COUNT(*)::int FROM articles WHERE is_published = FALSE AND is_deleted = FALSE) AS draft_articles
  `) as Array<{
    total_users: number;
    active_subs: number;
    pending_reqs: number;
    active_promos: number;
    pub_articles: number;
    draft_articles: number;
  }>;

  const r = rows[0];
  return {
    totalUsers: r?.total_users ?? 0,
    activeSubscriptions: r?.active_subs ?? 0,
    pendingReceipts: r?.pending_reqs ?? 0,
    activePromos: r?.active_promos ?? 0,
    publishedDbArticles: r?.pub_articles ?? 0,
    draftDbArticles: r?.draft_articles ?? 0,
  };
}

function checkMutatingAdminOrigin(request: Request): Response | null {
  if (!isAllowedAppOrigin(request)) {
    return jsonResponse(
      { ok: false, code: 'forbidden_origin', errorUz: 'Ruxsat etilmagan manba.' },
      403,
    );
  }
  return null;
}

export async function handleAdminOverview(request: Request): Promise<Response> {
  const auth = await resolveAdminRequestAuth(request);
  if (!auth.ok) {
    return jsonResponse({ ok: false, code: auth.code, errorUz: auth.errorUz }, auth.status);
  }

  try {
    const [stats, promos, articleData] = await Promise.all([
      fetchAdminStatsSummary(),
      listAllPromoCodes(),
      listAdminArticlesFromDb(),
    ]);

    return jsonResponse({
      ok: true,
      authMethod: auth.authMethod,
      stats,
      promos: promos.map((p) => ({
        code: p.code,
        discountPercent: p.discount_percent,
        active: Boolean(p.active),
        usesCount: p.uses_count ?? 0,
        createdAt:
          p.created_at instanceof Date ? p.created_at.toISOString() : String(p.created_at),
      })),
      articles: articleData.articles,
      deletedSlugs: articleData.deletedSlugs,
    });
  } catch (err) {
    console.error('Admin overview error:', err instanceof Error ? err.message : 'err');
    return jsonResponse({ ok: false, errorUz: 'Admin ma’lumotlarini yuklashda xatolik.' }, 500);
  }
}

export async function handleAdminArticlesMutation(request: Request): Promise<Response> {
  const originErr = checkMutatingAdminOrigin(request);
  if (originErr) return originErr;

  const auth = await resolveAdminRequestAuth(request);
  if (!auth.ok) {
    return jsonResponse({ ok: false, code: auth.code, errorUz: auth.errorUz }, auth.status);
  }

  const rl = await consumeRateLimit({
    scope: 'admin_api_write',
    key: auth.adminTelegramId,
    limit: 60,
    windowSec: 60,
  });
  if (!rl.allowed) {
    return jsonResponse(
      { ok: false, code: 'rate_limited', errorUz: 'Juda ko‘p so‘rov. Biroz kuting.' },
      429,
      { 'Retry-After': String(rl.retryAfterSec) },
    );
  }

  if (request.method === 'DELETE') {
    const url = new URL(request.url);
    let slug = (url.searchParams.get('slug') || '').trim();
    if (!slug) {
      try {
        const body = (await request.json()) as Record<string, unknown>;
        if (typeof body.slug === 'string') slug = body.slug.trim();
      } catch {
        // ignore empty body
      }
    }
    const delRes = await softDeleteArticleBySlugForAdmin({
      slugRaw: slug,
      authorId: auth.adminTelegramId,
    });
    if (!delRes.ok) {
      return jsonResponse({ ok: false, errorUz: delRes.errorUz }, 400);
    }
    return jsonResponse({ ok: true, slug: delRes.slug });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ ok: false, errorUz: "Noto‘g‘ri JSON formati." }, 400);
  }

  const validated = validateArticlePayload(body);
  if (!validated.ok) {
    return jsonResponse({ ok: false, errorUz: validated.errorUz }, 400);
  }

  try {
    const saved = await upsertArticleForAdmin({
      input: validated.data,
      authorId: auth.adminTelegramId,
    });
    return jsonResponse({ ok: true, article: saved }, request.method === 'POST' ? 201 : 200);
  } catch (err) {
    console.error('Admin article save error:', err instanceof Error ? err.message : 'err');
    return jsonResponse({ ok: false, errorUz: 'Maqolani saqlashda xatolik yuz berdi.' }, 500);
  }
}

export async function handleAdminPromosMutation(request: Request): Promise<Response> {
  const originErr = checkMutatingAdminOrigin(request);
  if (originErr) return originErr;

  const auth = await resolveAdminRequestAuth(request);
  if (!auth.ok) {
    return jsonResponse({ ok: false, code: auth.code, errorUz: auth.errorUz }, auth.status);
  }

  const rl = await consumeRateLimit({
    scope: 'admin_api_write',
    key: auth.adminTelegramId,
    limit: 60,
    windowSec: 60,
  });
  if (!rl.allowed) {
    return jsonResponse(
      { ok: false, code: 'rate_limited', errorUz: 'Juda ko‘p so‘rov. Biroz kuting.' },
      429,
      { 'Retry-After': String(rl.retryAfterSec) },
    );
  }

  if (!isDbConfigured()) {
    return dbUnavailableResponse();
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ ok: false, errorUz: "Noto‘g‘ri JSON formati." }, 400);
  }

  if (request.method === 'DELETE') {
    const code = typeof body.code === 'string' ? body.code : '';
    const res = await deactivatePromoCode(code);
    if (!res.ok) {
      return jsonResponse({ ok: false, errorUz: res.errorUz }, 400);
    }
    return jsonResponse({ ok: true, code: res.code, found: res.found });
  }

  if (typeof body.active === 'boolean' && body.discountPercent === undefined) {
    const code = typeof body.code === 'string' ? body.code : '';
    const res = await setPromoCodeActive(code, body.active);
    if (!res.ok) {
      return jsonResponse({ ok: false, errorUz: res.errorUz }, 400);
    }
    return jsonResponse({ ok: true, code: res.code, active: res.active, found: res.found });
  }

  const rawCode = typeof body.code === 'string' ? body.code : '';
  const discountPercent = Number(body.discountPercent);
  const res = await upsertPromoCode({
    rawCode,
    discountPercent,
    createdBy: auth.adminTelegramId,
  });
  if (!res.ok) {
    return jsonResponse({ ok: false, errorUz: res.errorUz }, 400);
  }
  return jsonResponse({ ok: true, code: res.code, discountPercent: res.discountPercent }, 201);
}
