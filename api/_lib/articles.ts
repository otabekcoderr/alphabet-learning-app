import { randomUUID } from 'node:crypto';
import { ensureSchema, getSql, isDbConfigured } from './db.js';
import { cleanupOrphanMediaByUrl, isValidArticleCoverUrl } from './media.js';

export type ArticleCategoryId = 'reading_method' | 'screen_time' | 'parent_tips' | 'science';

export const ARTICLE_CATEGORY_IDS: readonly ArticleCategoryId[] = [
  'reading_method',
  'screen_time',
  'parent_tips',
  'science',
] as const;

export type ArticleContentType = 'article' | 'fact';

export const ARTICLE_CONTENT_TYPES: readonly ArticleContentType[] = ['article', 'fact'] as const;

export function isArticleContentType(value: unknown): value is ArticleContentType {
  return typeof value === 'string' && (ARTICLE_CONTENT_TYPES as readonly string[]).includes(value);
}

export type ArticleCoverKey =
  | 'zukko_reading'
  | 'world_forest'
  | 'world_valley'
  | 'world_digraphs'
  | 'world_castle'
  | 'world_space'
  | 'book_kitob'
  | 'clock_soat'
  | 'pencil_qalam';

export const ARTICLE_COVER_KEYS: readonly ArticleCoverKey[] = [
  'zukko_reading',
  'world_forest',
  'world_valley',
  'world_digraphs',
  'world_castle',
  'world_space',
  'book_kitob',
  'clock_soat',
  'pencil_qalam',
] as const;

export interface ArticleRow {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  body: string;
  category: string;
  content_type?: string | null;
  source_label?: string | null;
  cover_key: string;
  cover_url?: string | null;
  read_minutes: number;
  is_published: boolean;
  is_deleted: boolean;
  author_id: string | null;
  published_at: string | Date | null;
  created_at: string | Date;
  updated_at: string | Date;
}

export interface ArticleDto {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  body: string;
  category: ArticleCategoryId;
  contentType: ArticleContentType;
  sourceLabel: string | null;
  coverKey: ArticleCoverKey;
  coverUrl: string | null;
  readMinutes: number;
  isPublished: boolean;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export function isArticleCategoryId(value: unknown): value is ArticleCategoryId {
  return typeof value === 'string' && (ARTICLE_CATEGORY_IDS as readonly string[]).includes(value);
}

export function isArticleCoverKey(value: unknown): value is ArticleCoverKey {
  return typeof value === 'string' && (ARTICLE_COVER_KEYS as readonly string[]).includes(value);
}

export function normalizeArticleSlug(raw: string): string {
  return (raw || '')
    .trim()
    .toLowerCase()
    .replace(/[ʻ’'`´]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export function isValidArticleSlug(slug: string): boolean {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) && slug.length >= 3 && slug.length <= 80;
}

export function estimateReadMinutes(body: string): number {
  const words = (body || '').trim().split(/\s+/).filter(Boolean).length;
  return Math.min(30, Math.max(1, Math.ceil(words / 180)));
}

function toIso(value: string | Date | null | undefined): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  const str = String(value).trim();
  return str || null;
}

export function articleRowToDto(row: ArticleRow): ArticleDto {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    excerpt: row.excerpt,
    body: row.body,
    category: isArticleCategoryId(row.category) ? row.category : 'reading_method',
    contentType: isArticleContentType(row.content_type) ? row.content_type : 'article',
    sourceLabel:
      typeof row.source_label === 'string' && row.source_label.trim()
        ? row.source_label.trim()
        : null,
    coverKey: isArticleCoverKey(row.cover_key) ? row.cover_key : 'zukko_reading',
    coverUrl:
      typeof row.cover_url === 'string' && isValidArticleCoverUrl(row.cover_url) && row.cover_url.trim()
        ? row.cover_url.trim()
        : null,
    readMinutes:
      typeof row.read_minutes === 'number' && Number.isFinite(row.read_minutes)
        ? Math.min(30, Math.max(1, Math.round(row.read_minutes)))
        : estimateReadMinutes(row.body),
    isPublished: Boolean(row.is_published),
    publishedAt: toIso(row.published_at),
    createdAt: toIso(row.created_at) ?? new Date().toISOString(),
    updatedAt: toIso(row.updated_at) ?? new Date().toISOString(),
  };
}

export interface ValidatedArticleInput {
  slug: string;
  title: string;
  excerpt: string;
  body: string;
  category: ArticleCategoryId;
  contentType: ArticleContentType;
  sourceLabel: string | null;
  coverKey: ArticleCoverKey;
  coverUrl: string | null;
  readMinutes: number;
  isPublished: boolean;
}

export function validateArticlePayload(
  raw: Record<string, unknown>,
): { ok: true; data: ValidatedArticleInput } | { ok: false; errorUz: string } {
  const contentType: ArticleContentType = isArticleContentType(raw.contentType)
    ? raw.contentType
    : 'article';

  const title = typeof raw.title === 'string' ? raw.title.trim() : '';
  if (title.length < 4 || title.length > 140) {
    return { ok: false, errorUz: 'Sarlavha 4 dan 140 tagacha belgidan iborat bo‘lishi kerak.' };
  }

  const rawSlug =
    typeof raw.slug === 'string' && raw.slug.trim()
      ? raw.slug
      : contentType === 'fact'
        ? `fakt ${title}`
        : title;
  const slug = normalizeArticleSlug(rawSlug);
  if (!isValidArticleSlug(slug)) {
    return {
      ok: false,
      errorUz: 'Slug 3–80 ta kichik lotin harfi, raqam va chiziqchadan iborat bo‘lishi kerak.',
    };
  }

  const rawSourceLabel = typeof raw.sourceLabel === 'string' ? raw.sourceLabel.trim() : '';
  if (rawSourceLabel.length > 140) {
    return {
      ok: false,
      errorUz: 'Manba nomi 140 ta belgidan oshmasligi kerak.',
    };
  }
  const sourceLabel = rawSourceLabel || null;

  const body = typeof raw.body === 'string' ? raw.body.trim() : '';
  if (contentType === 'fact') {
    if (body.length < 20 || body.length > 1500) {
      return {
        ok: false,
        errorUz: 'Qisqa fakt matni 20 dan 1 500 tagacha belgidan iborat bo‘lishi kerak.',
      };
    }
  } else if (body.length < 30 || body.length > 25_000) {
    return {
      ok: false,
      errorUz: 'Maqola matni 30 dan 25 000 tagacha belgidan iborat bo‘lishi kerak.',
    };
  }

  const rawExcerpt = typeof raw.excerpt === 'string' ? raw.excerpt.trim() : '';
  let excerpt = rawExcerpt;
  if (contentType === 'fact') {
    excerpt = (rawExcerpt || body.replace(/\s+/g, ' ').trim()).slice(0, 220);
  } else if (excerpt.length < 10 || excerpt.length > 320) {
    return {
      ok: false,
      errorUz: 'Qisqa tavsif (excerpt) 10 dan 320 tagacha belgidan iborat bo‘lishi kerak.',
    };
  }

  const category: ArticleCategoryId = isArticleCategoryId(raw.category)
    ? raw.category
    : 'reading_method';
  const coverKey: ArticleCoverKey = isArticleCoverKey(raw.coverKey)
    ? raw.coverKey
    : 'zukko_reading';

  if (raw.coverUrl !== undefined && !isValidArticleCoverUrl(raw.coverUrl)) {
    return {
      ok: false,
      errorUz: 'Muqova rasm manzili noto‘g‘ri (faqat yuklangan lokal media ruxsat etiladi).',
    };
  }
  const coverUrl =
    contentType === 'fact'
      ? null
      : typeof raw.coverUrl === 'string' && raw.coverUrl.trim()
        ? raw.coverUrl.trim()
        : null;

  const rawMinutes = typeof raw.readMinutes === 'number' ? raw.readMinutes : Number(raw.readMinutes);
  const readMinutes =
    contentType === 'fact'
      ? 1
      : Number.isFinite(rawMinutes) && rawMinutes >= 1 && rawMinutes <= 30
        ? Math.round(rawMinutes)
        : estimateReadMinutes(body);

  const isPublished = Boolean(raw.isPublished);

  return {
    ok: true,
    data: {
      slug,
      title,
      excerpt,
      body,
      category,
      contentType,
      sourceLabel,
      coverKey,
      coverUrl,
      readMinutes,
      isPublished,
    },
  };
}

export async function listPublishedArticlesFromDb(
  category?: string,
  contentType?: ArticleContentType,
): Promise<{
  articles: ArticleDto[];
  suppressedSlugs: string[];
}> {
  if (!isDbConfigured()) {
    return { articles: [], suppressedSlugs: [] };
  }
  await ensureSchema();
  const sql = getSql();

  const validCategory = category && isArticleCategoryId(category) ? category : null;
  const validType = contentType && isArticleContentType(contentType) ? contentType : null;

  const publishedRows = (
    validCategory && validType
      ? await sql`
          SELECT *
          FROM articles
          WHERE is_published = TRUE AND is_deleted = FALSE
            AND category = ${validCategory}
            AND content_type = ${validType}
          ORDER BY COALESCE(published_at, created_at) DESC
          LIMIT 100
        `
      : validCategory
        ? await sql`
            SELECT *
            FROM articles
            WHERE is_published = TRUE AND is_deleted = FALSE AND category = ${validCategory}
            ORDER BY COALESCE(published_at, created_at) DESC
            LIMIT 100
          `
        : validType
          ? await sql`
              SELECT *
              FROM articles
              WHERE is_published = TRUE AND is_deleted = FALSE AND content_type = ${validType}
              ORDER BY COALESCE(published_at, created_at) DESC
              LIMIT 100
            `
          : await sql`
              SELECT *
              FROM articles
              WHERE is_published = TRUE AND is_deleted = FALSE
              ORDER BY COALESCE(published_at, created_at) DESC
              LIMIT 100
            `
  ) as ArticleRow[];

  const suppressedRows = (await sql`
    SELECT slug
    FROM articles
    WHERE is_published = FALSE OR is_deleted = TRUE
  `) as Array<{ slug: string }>;

  return {
    articles: publishedRows.map(articleRowToDto),
    suppressedSlugs: suppressedRows.map((r) => r.slug),
  };
}

export async function getPublishedArticleBySlugFromDb(slugRaw: string): Promise<{
  article: ArticleDto | null;
  suppressed: boolean;
}> {
  const slug = normalizeArticleSlug(slugRaw);
  if (!isValidArticleSlug(slug) || !isDbConfigured()) {
    return { article: null, suppressed: false };
  }
  await ensureSchema();
  const sql = getSql();

  const rows = (await sql`
    SELECT *
    FROM articles
    WHERE slug = ${slug}
    LIMIT 1
  `) as ArticleRow[];

  const row = rows[0];
  if (!row) {
    return { article: null, suppressed: false };
  }
  if (row.is_deleted || !row.is_published) {
    return { article: null, suppressed: true };
  }
  return { article: articleRowToDto(row), suppressed: false };
}

export async function listAdminArticlesFromDb(): Promise<{
  articles: ArticleDto[];
  deletedSlugs: string[];
}> {
  if (!isDbConfigured()) {
    return { articles: [], deletedSlugs: [] };
  }
  await ensureSchema();
  const sql = getSql();

  const rows = (await sql`
    SELECT *
    FROM articles
    WHERE is_deleted = FALSE
    ORDER BY updated_at DESC
    LIMIT 200
  `) as ArticleRow[];

  const deletedRows = (await sql`
    SELECT slug
    FROM articles
    WHERE is_deleted = TRUE
  `) as Array<{ slug: string }>;

  return {
    articles: rows.map(articleRowToDto),
    deletedSlugs: deletedRows.map((r) => r.slug),
  };
}

export async function upsertArticleForAdmin(params: {
  input: ValidatedArticleInput;
  authorId: string;
}): Promise<ArticleDto> {
  await ensureSchema();
  const sql = getSql();
  const { input, authorId } = params;
  const newId = `art_${randomUUID().replace(/-/g, '').slice(0, 16)}`;

  const prevRows = (await sql`
    SELECT cover_url FROM articles WHERE slug = ${input.slug} LIMIT 1
  `) as Array<{ cover_url: string | null }>;
  const previousCoverUrl = prevRows[0]?.cover_url ?? null;

  const rows = (await sql`
    INSERT INTO articles (
      id, slug, title, excerpt, body, category, content_type, source_label, cover_key, cover_url, read_minutes,
      is_published, is_deleted, author_id, published_at, created_at, updated_at
    )
    VALUES (
      ${newId},
      ${input.slug},
      ${input.title},
      ${input.excerpt},
      ${input.body},
      ${input.category},
      ${input.contentType},
      ${input.sourceLabel},
      ${input.coverKey},
      ${input.coverUrl},
      ${input.readMinutes},
      ${input.isPublished},
      FALSE,
      ${authorId},
      CASE WHEN ${input.isPublished} THEN NOW() ELSE NULL END,
      NOW(),
      NOW()
    )
    ON CONFLICT (slug)
    DO UPDATE SET
      title = EXCLUDED.title,
      excerpt = EXCLUDED.excerpt,
      body = EXCLUDED.body,
      category = EXCLUDED.category,
      content_type = EXCLUDED.content_type,
      source_label = EXCLUDED.source_label,
      cover_key = EXCLUDED.cover_key,
      cover_url = EXCLUDED.cover_url,
      read_minutes = EXCLUDED.read_minutes,
      is_published = EXCLUDED.is_published,
      is_deleted = FALSE,
      author_id = EXCLUDED.author_id,
      published_at = CASE
        WHEN EXCLUDED.is_published THEN COALESCE(articles.published_at, NOW())
        ELSE articles.published_at
      END,
      updated_at = NOW()
    RETURNING *
  `) as ArticleRow[];

  if (previousCoverUrl && previousCoverUrl !== input.coverUrl) {
    void cleanupOrphanMediaByUrl(previousCoverUrl);
  }

  return articleRowToDto(rows[0]!);
}

export async function softDeleteArticleBySlugForAdmin(params: {
  slugRaw: string;
  authorId: string;
}): Promise<{ ok: true; slug: string } | { ok: false; errorUz: string }> {
  const slug = normalizeArticleSlug(params.slugRaw);
  if (!isValidArticleSlug(slug)) {
    return { ok: false, errorUz: 'Maqola slug manzili noto‘g‘ri.' };
  }
  await ensureSchema();
  const sql = getSql();

  const prevRows = (await sql`
    SELECT cover_url FROM articles WHERE slug = ${slug} LIMIT 1
  `) as Array<{ cover_url: string | null }>;
  const previousCoverUrl = prevRows[0]?.cover_url ?? null;

  const tombstoneId = `art_del_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
  await sql`
    INSERT INTO articles (
      id, slug, title, excerpt, body, category, cover_key, cover_url, read_minutes,
      is_published, is_deleted, author_id, created_at, updated_at
    )
    VALUES (
      ${tombstoneId},
      ${slug},
      'O‘chirilgan maqola',
      'O‘chirilgan',
      'O‘chirilgan maqola',
      'reading_method',
      'zukko_reading',
      NULL,
      1,
      FALSE,
      TRUE,
      ${params.authorId},
      NOW(),
      NOW()
    )
    ON CONFLICT (slug)
    DO UPDATE SET
      cover_url = NULL,
      is_published = FALSE,
      is_deleted = TRUE,
      updated_at = NOW()
  `;

  if (previousCoverUrl) {
    void cleanupOrphanMediaByUrl(previousCoverUrl);
  }

  return { ok: true, slug };
}

export interface SitemapArticleSeed {
  slug: string;
  lastmod: string;
}

export const SITE_ORIGIN = 'https://www.zukkokids.uz';

export const SEED_ARTICLE_SITEMAP_ENTRIES: readonly SitemapArticleSeed[] = [
  { slug: 'bolani-boginlab-oqishga-qanday-orgatish-kerak', lastmod: '2026-12-26' },
  { slug: 'kuniga-15-daqiqa-soglom-ekran-vaqti-qoidasi', lastmod: '2026-12-26' },
  { slug: 'ozbek-alifbosida-o-g-sh-ch-ng-harflarini-orgatish', lastmod: '2026-12-26' },
  { slug: 'ovoz-chiqarib-oqish-bola-nutqi-va-xotirasiga-tasiri', lastmod: '2026-12-26' },
  { slug: '1-sinfga-tayyorgarlik-ota-ona-uchun-cheklis', lastmod: '2026-12-26' },
] as const;

function escapeXml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function toSitemapDate(isoOrDate: string | null | undefined, fallback = '2026-12-30'): string {
  if (!isoOrDate) return fallback;
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(isoOrDate.trim());
  return match?.[1] ?? fallback;
}

export function buildDynamicSitemapXml(
  dbArticles: readonly (Pick<ArticleDto, 'slug' | 'updatedAt' | 'publishedAt' | 'isPublished'> & {
    contentType?: ArticleContentType;
  })[] = [],
  suppressedSlugs: readonly string[] = [],
): string {
  const suppressedSet = new Set(suppressedSlugs.map((s) => s.trim().toLowerCase()).filter(Boolean));
  const mergedArticles = new Map<string, string>();

  for (const seed of SEED_ARTICLE_SITEMAP_ENTRIES) {
    if (!suppressedSet.has(seed.slug)) {
      mergedArticles.set(seed.slug, seed.lastmod);
    }
  }

  for (const art of dbArticles) {
    if (!art.isPublished || art.contentType === 'fact') continue;
    const slug = normalizeArticleSlug(art.slug);
    if (!isValidArticleSlug(slug) || suppressedSet.has(slug)) continue;
    const lastmod = toSitemapDate(art.updatedAt || art.publishedAt);
    mergedArticles.set(slug, lastmod);
  }

  let latestArticleDate = '2026-12-30';
  for (const dateStr of mergedArticles.values()) {
    if (dateStr > latestArticleDate) {
      latestArticleDate = dateStr;
    }
  }

  const urls: Array<{ loc: string; lastmod: string; changefreq: string; priority: string }> = [
    { loc: `${SITE_ORIGIN}/`, lastmod: '2026-12-30', changefreq: 'weekly', priority: '1.0' },
    {
      loc: `${SITE_ORIGIN}/maqolalar`,
      lastmod: latestArticleDate,
      changefreq: 'weekly',
      priority: '0.8',
    },
  ];

  for (const [slug, lastmod] of mergedArticles.entries()) {
    urls.push({
      loc: `${SITE_ORIGIN}/maqolalar/${slug}`,
      lastmod,
      changefreq: 'monthly',
      priority: '0.7',
    });
  }

  urls.push(
    { loc: `${SITE_ORIGIN}/obuna`, lastmod: '2026-12-30', changefreq: 'monthly', priority: '0.6' },
    { loc: `${SITE_ORIGIN}/maxfiylik`, lastmod: '2026-12-26', changefreq: 'monthly', priority: '0.4' },
    { loc: `${SITE_ORIGIN}/shartlar`, lastmod: '2026-12-26', changefreq: 'monthly', priority: '0.4' },
  );

  const itemsXml = urls
    .map(
      (u) =>
        `  <url>\n    <loc>${escapeXml(u.loc)}</loc>\n    <lastmod>${escapeXml(u.lastmod)}</lastmod>\n    <changefreq>${u.changefreq}</changefreq>\n    <priority>${u.priority}</priority>\n  </url>`,
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${itemsXml}\n</urlset>\n`;
}
