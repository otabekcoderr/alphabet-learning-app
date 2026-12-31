import { useEffect, type MouseEvent } from 'react';
import {
  SEED_ARTICLES,
  type ArticleCategoryId,
  type ArticleRecord,
} from '../data/seedArticles';

export const ARTICLES_BASE_PATH = '/maqolalar';

export type ArticlesTab = 'articles' | 'facts';

export type ArticlesRoute =
  | { view: 'index' }
  | { view: 'detail'; slug: string };

export function resolveArticlesTabFromSearch(search: string): ArticlesTab {
  const params = new URLSearchParams(search || '');
  const tab = (params.get('tab') || '').trim().toLowerCase();
  return tab === 'faktlar' || tab === 'facts' ? 'facts' : 'articles';
}

export function buildArticlesIndexUrl(tab: ArticlesTab): string {
  return tab === 'facts' ? `${ARTICLES_BASE_PATH}?tab=faktlar` : ARTICLES_BASE_PATH;
}

export function resolveArticlesRoute(pathname: string): ArticlesRoute | null {
  const normalized = (pathname || '').trim().toLowerCase().replace(/\/+$/, '') || '/';
  if (normalized === ARTICLES_BASE_PATH) {
    return { view: 'index' };
  }
  if (normalized.startsWith(`${ARTICLES_BASE_PATH}/`)) {
    const slug = decodeURIComponent(normalized.slice(ARTICLES_BASE_PATH.length + 1)).trim();
    if (slug && !slug.includes('/')) {
      return { view: 'detail', slug };
    }
  }
  return null;
}

export function buildArticlePath(slug?: string): string {
  if (!slug) return ARTICLES_BASE_PATH;
  return `${ARTICLES_BASE_PATH}/${encodeURIComponent(slug)}`;
}

export function createArticlesLinkHandler(
  onOpenArticles?: (slug?: string) => void,
  slug?: string,
  onBeforeOpen?: () => void,
): (event: MouseEvent<HTMLAnchorElement>) => void {
  return (event) => {
    if (!onOpenArticles) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
      return;
    }
    event.preventDefault();
    onBeforeOpen?.();
    onOpenArticles(slug);
  };
}

/**
 * Merge static seed articles with remote Neon DB articles.
 * - Remote DB articles override seed articles with the same slug.
 * - Any slug present in `suppressedSlugs` (drafted or deleted in DB by admin) is NEVER resurrected.
 */
export function mergeSeedAndRemoteArticles(
  seedArticles: readonly ArticleRecord[],
  remoteArticles: readonly ArticleRecord[],
  suppressedSlugs: readonly string[] = [],
): ArticleRecord[] {
  const suppressedSet = new Set(suppressedSlugs.map((s) => s.trim().toLowerCase()).filter(Boolean));
  const bySlug = new Map<string, ArticleRecord>();

  for (const seed of seedArticles) {
    const slug = seed.slug.trim().toLowerCase();
    if (!seed.isPublished || suppressedSet.has(slug)) continue;
    bySlug.set(slug, seed);
  }

  for (const remote of remoteArticles) {
    const slug = remote.slug.trim().toLowerCase();
    if (!remote.isPublished || suppressedSet.has(slug)) {
      bySlug.delete(slug);
      continue;
    }
    bySlug.set(slug, { ...remote, isSeed: false });
  }

  return Array.from(bySlug.values()).sort((a, b) => {
    const aTime = Date.parse(a.publishedAt || a.createdAt || '') || 0;
    const bTime = Date.parse(b.publishedAt || b.createdAt || '') || 0;
    return bTime - aTime;
  });
}

export function formatArticleDateUz(iso: string | null | undefined): string {
  if (!iso) return '';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  const d = new Date(ts);
  const months = [
    'yanvar',
    'fevral',
    'mart',
    'aprel',
    'may',
    'iyun',
    'iyul',
    'avgust',
    'sentabr',
    'oktabr',
    'noyabr',
    'dekabr',
  ];
  return `${d.getUTCDate()}-${months[d.getUTCMonth()] ?? ''}, ${d.getUTCFullYear()}`;
}

export async function fetchPublishedArticlesApi(category?: ArticleCategoryId): Promise<{
  ok: boolean;
  articles: ArticleRecord[];
  suppressedSlugs: string[];
}> {
  try {
    const qs = category ? `?category=${encodeURIComponent(category)}` : '';
    const resp = await fetch(`/api/articles${qs}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!resp.ok) {
      return { ok: false, articles: [], suppressedSlugs: [] };
    }
    const json = (await resp.json()) as {
      ok?: boolean;
      articles?: ArticleRecord[];
      suppressedSlugs?: string[];
    };
    if (!json?.ok || !Array.isArray(json.articles)) {
      return { ok: false, articles: [], suppressedSlugs: [] };
    }
    return {
      ok: true,
      articles: json.articles,
      suppressedSlugs: Array.isArray(json.suppressedSlugs) ? json.suppressedSlugs : [],
    };
  } catch {
    return { ok: false, articles: [], suppressedSlugs: [] };
  }
}

export async function fetchPublishedArticleBySlugApi(slug: string): Promise<{
  ok: boolean;
  article: ArticleRecord | null;
  suppressed: boolean;
}> {
  try {
    const resp = await fetch(`/api/articles/${encodeURIComponent(slug)}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!resp.ok) {
      return { ok: false, article: null, suppressed: false };
    }
    const json = (await resp.json()) as {
      ok?: boolean;
      article?: ArticleRecord | null;
      suppressed?: boolean;
    };
    if (!json?.ok) {
      return { ok: false, article: null, suppressed: false };
    }
    return {
      ok: true,
      article: json.article ?? null,
      suppressed: Boolean(json.suppressed),
    };
  } catch {
    return { ok: false, article: null, suppressed: false };
  }
}

export function getInitialSeedArticles(): ArticleRecord[] {
  return [...SEED_ARTICLES];
}

const DEFAULT_TITLE = 'ZukkoKids — Bolalar uchun o‘zbek alifbosi va o‘qish o‘yini';
const DEFAULT_DESCRIPTION =
  'ZukkoKids — 5–7 yoshli bolalar uchun o‘zbek alifbosi va bo‘g‘inlab o‘qishni o‘rgatuvchi bepul o‘yin. Zukko tulki bilan harflar, bo‘g‘inlar va ovozli AI mashqlar.';
const DEFAULT_CANONICAL = 'https://www.zukkokids.uz/';
const DEFAULT_OG_IMAGE = 'https://www.zukkokids.uz/icons/icon-512.png';

export function useDocumentMeta(meta: {
  title: string;
  description: string;
  canonicalPath: string;
  imagePath?: string;
}) {
  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.title = meta.title;

    const descEl = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    if (descEl) descEl.content = meta.description;

    const ogTitle = document.querySelector<HTMLMetaElement>('meta[property="og:title"]');
    if (ogTitle) ogTitle.content = meta.title;

    const ogDesc = document.querySelector<HTMLMetaElement>('meta[property="og:description"]');
    if (ogDesc) ogDesc.content = meta.description;

    const fullCanonical = `https://www.zukkokids.uz${meta.canonicalPath.startsWith('/') ? meta.canonicalPath : `/${meta.canonicalPath}`}`;
    const canonicalEl = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (canonicalEl) canonicalEl.href = fullCanonical;

    const ogUrl = document.querySelector<HTMLMetaElement>('meta[property="og:url"]');
    if (ogUrl) ogUrl.content = fullCanonical;

    const fullImageUrl = meta.imagePath
      ? meta.imagePath.startsWith('http')
        ? meta.imagePath
        : `https://www.zukkokids.uz${meta.imagePath.startsWith('/') ? meta.imagePath : `/${meta.imagePath}`}`
      : DEFAULT_OG_IMAGE;

    const ogImage = document.querySelector<HTMLMetaElement>('meta[property="og:image"]');
    if (ogImage) ogImage.content = fullImageUrl;

    const twImage = document.querySelector<HTMLMetaElement>('meta[name="twitter:image"]');
    if (twImage) twImage.content = fullImageUrl;

    return () => {
      document.title = DEFAULT_TITLE;
      if (descEl) descEl.content = DEFAULT_DESCRIPTION;
      if (ogTitle) ogTitle.content = DEFAULT_TITLE;
      if (ogDesc) ogDesc.content = DEFAULT_DESCRIPTION;
      if (canonicalEl) canonicalEl.href = DEFAULT_CANONICAL;
      if (ogUrl) ogUrl.content = DEFAULT_CANONICAL;
      if (ogImage) ogImage.content = DEFAULT_OG_IMAGE;
      if (twImage) twImage.content = DEFAULT_OG_IMAGE;
    };
  }, [meta.title, meta.description, meta.canonicalPath, meta.imagePath]);
}
