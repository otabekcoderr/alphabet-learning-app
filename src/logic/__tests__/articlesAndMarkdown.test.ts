import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildDynamicSitemapXml,
  estimateReadMinutes,
  normalizeArticleSlug,
  SEED_ARTICLE_SITEMAP_ENTRIES,
  validateArticlePayload,
} from '../../../api/_lib/articles';
import {
  ARTICLE_COVER_CATALOG,
  NEVER_DO_SIX_ITEMS,
  SCIENCE_PILLARS,
  SEED_ARTICLES,
  SEED_FACTS,
  type ArticleRecord,
} from '../../data/seedArticles';
import {
  isSafeArticleUrl,
  parseInlineTokens,
  parseMarkdownBlocks,
} from '../articleMarkdown';
import {
  buildArticlesIndexUrl,
  mergeSeedAndRemoteArticles,
  resolveArticlesRoute,
  resolveArticlesTabFromSearch,
} from '../articles';

const ROOT = path.resolve(__dirname, '../../..');

describe('Articles Markdown XSS safety & parsing', () => {
  it('blocks javascript:, data:, vbscript: and protocol-relative URLs', () => {
    expect(isSafeArticleUrl('https://www.zukkokids.uz/maqolalar')).toBe(true);
    expect(isSafeArticleUrl('/maqolalar/test')).toBe(true);
    expect(isSafeArticleUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeArticleUrl('JAVASCRIPT:alert(1)')).toBe(false);
    expect(isSafeArticleUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isSafeArticleUrl('vbscript:msgbox(1)')).toBe(false);
    expect(isSafeArticleUrl('//evil.example/x')).toBe(false);
  });

  it('neutralizes malicious links and preserves plain text for raw HTML tags', () => {
    const tokens = parseInlineTokens('Click [bad](javascript:alert(1)) and **bold** and <script>x()</script>');
    expect(tokens.some((t) => t.type === 'link')).toBe(false);
    expect(tokens.some((t) => t.type === 'strong' && t.value === 'bold')).toBe(true);
    expect(tokens.some((t) => t.type === 'text' && t.value.includes('<script>'))).toBe(true);
  });

  it('parses headings, lists, blockquotes, and paragraphs cleanly', () => {
    const md = [
      '## Birinchi bo‘lim',
      'Oddiy **qalin** matn.',
      '- Band 1',
      '- Band 2',
      '> Muhim eslatma',
    ].join('\n');
    const blocks = parseMarkdownBlocks(md);
    expect(blocks.map((b) => b.type)).toEqual(['h2', 'paragraph', 'ul', 'blockquote']);
  });
});

describe('Articles routing, seed suppression & cover assets', () => {
  it('resolves /maqolalar and /maqolalar/:slug routes accurately', () => {
    expect(resolveArticlesRoute('/maqolalar')).toEqual({ view: 'index' });
    expect(resolveArticlesRoute('/maqolalar/')).toEqual({ view: 'index' });
    expect(resolveArticlesRoute('/maqolalar/bolani-boginlab-oqishga-qanday-orgatish-kerak')).toEqual({
      view: 'detail',
      slug: 'bolani-boginlab-oqishga-qanday-orgatish-kerak',
    });
    expect(resolveArticlesRoute('/obuna')).toBeNull();
    expect(resolveArticlesRoute('/')).toBeNull();

    expect(resolveArticlesTabFromSearch('')).toBe('articles');
    expect(resolveArticlesTabFromSearch('?tab=faktlar')).toBe('facts');
    expect(buildArticlesIndexUrl('articles')).toBe('/maqolalar');
    expect(buildArticlesIndexUrl('facts')).toBe('/maqolalar?tab=faktlar');
  });

  it('never resurrects a seed article when its slug is suppressed (drafted or deleted in DB)', () => {
    const firstSeed = SEED_ARTICLES[0]!;
    const merged = mergeSeedAndRemoteArticles(SEED_ARTICLES, [], [firstSeed.slug]);
    expect(merged.some((a) => a.slug === firstSeed.slug)).toBe(false);
    expect(merged.length).toBe(SEED_ARTICLES.length - 1);
  });

  it('overrides seed article with DB version when admin updates it and appends new DB articles', () => {
    const firstSeed = SEED_ARTICLES[0]!;
    const editedSeed: ArticleRecord = {
      ...firstSeed,
      title: 'Yangilangan sarlavha',
      isSeed: false,
    };
    const brandNew: ArticleRecord = {
      id: 'art_new_1',
      slug: 'yangi-maqola-2027',
      title: 'Yangi maqola',
      excerpt: 'Yangi maqola qisqa tavsifi.',
      body: 'Bu yangi maqola matni bo‘lib, ota-onalar uchun foydali maslahatlarni o‘z ichiga oladi.',
      category: 'parent_tips',
      coverKey: 'zukko_reading',
      readMinutes: 3,
      isPublished: true,
      publishedAt: '2026-12-30T10:00:00.000Z',
      createdAt: '2026-12-30T10:00:00.000Z',
      updatedAt: '2026-12-30T10:00:00.000Z',
    };

    const merged = mergeSeedAndRemoteArticles(SEED_ARTICLES, [editedSeed, brandNew], []);
    expect(merged[0]?.slug).toBe('yangi-maqola-2027');
    expect(merged.find((a) => a.slug === firstSeed.slug)?.title).toBe('Yangilangan sarlavha');
    expect(merged.length).toBe(SEED_ARTICLES.length + 1);
  });

  it('verifies all curated cover assets exist locally under public/images/ (CSP img-src self)', () => {
    expect(SEED_ARTICLES.length).toBe(5);
    expect(SEED_FACTS.length).toBe(3);
    for (const fact of SEED_FACTS) {
      expect(fact.contentType).toBe('fact');
      expect(Boolean(fact.sourceLabel && fact.sourceLabel.trim())).toBe(true);
    }
    expect(NEVER_DO_SIX_ITEMS.length).toBe(6);
    expect(SCIENCE_PILLARS.length).toBe(3);

    for (const cover of Object.values(ARTICLE_COVER_CATALOG)) {
      expect(cover.imageSrc.startsWith('/images/')).toBe(true);
      const absPath = path.join(ROOT, 'public', cover.imageSrc.replace(/^\//, ''));
      expect(fs.existsSync(absPath), `Missing cover asset ${cover.imageSrc}`).toBe(true);
    }
  });

  it('validates article payloads and computes read minutes on backend helper', () => {
    expect(normalizeArticleSlug('O‘zbek Alifbosi: 1-qadam!')).toBe('ozbek-alifbosi-1-qadam');
    expect(estimateReadMinutes('soz '.repeat(400))).toBe(3);

    const invalid = validateArticlePayload({ title: 'ab', excerpt: 'x', body: 'y' });
    expect(invalid.ok).toBe(false);

    const valid = validateArticlePayload({
      title: 'Bolalar uchun qisqa dars rejasi',
      excerpt: 'Kuniga 15 daqiqa mashq qilish bo‘yicha amaliy tavsiyalar.',
      body: 'Bu yerda ota-onalar uchun batafsil va foydali amaliy ko‘rsatmalar keltirilgan.',
      category: 'screen_time',
      coverKey: 'clock_soat',
      isPublished: true,
    });
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.data.slug).toBe('bolalar-uchun-qisqa-dars-rejasi');
      expect(valid.data.coverKey).toBe('clock_soat');
      expect(valid.data.contentType).toBe('article');
    }

    const validFact = validateArticlePayload({
      contentType: 'fact',
      title: 'Harf tovushi bilan o‘qish',
      body: 'Bolaga harf nomini emas, qisqa tovushini o‘rgatish bo‘g‘inlarni qo‘shishni osonlashtiradi.',
      category: 'science',
      sourceLabel: 'Muter va hamkasblari, 2004',
      isPublished: true,
    });
    expect(validFact.ok).toBe(true);
    if (validFact.ok) {
      expect(validFact.data.contentType).toBe('fact');
      expect(validFact.data.slug).toBe('fakt-harf-tovushi-bilan-oqish');
      expect(validFact.data.sourceLabel).toBe('Muter va hamkasblari, 2004');
      expect(validFact.data.coverUrl).toBeNull();
      expect(validFact.data.readMinutes).toBe(1);
      expect(validFact.data.excerpt.length).toBeGreaterThan(10);
    }
  });
});

describe('Dynamic /sitemap.xml builder & ParentCorner structure', () => {
  it('keeps SEED_ARTICLE_SITEMAP_ENTRIES in sync with SEED_ARTICLES', () => {
    expect(SEED_ARTICLE_SITEMAP_ENTRIES.map((e) => e.slug)).toEqual(
      SEED_ARTICLES.map((a) => a.slug),
    );
  });

  it('builds valid XML with canonical /obuna, merges published DB articles, excludes facts and suppressedSlugs', () => {
    const firstSeed = SEED_ARTICLES[0]!;
    const xml = buildDynamicSitemapXml(
      [
        {
          slug: 'yangi-db-maqola-2027',
          contentType: 'article',
          isPublished: true,
          publishedAt: '2027-01-15T10:00:00.000Z',
          updatedAt: '2027-01-16T10:00:00.000Z',
        },
        {
          slug: 'fakt-sitemapga-tushmasin',
          contentType: 'fact',
          isPublished: true,
          publishedAt: '2027-01-15T10:00:00.000Z',
          updatedAt: '2027-01-16T10:00:00.000Z',
        },
        {
          slug: 'draft-yashirin-maqola',
          contentType: 'article',
          isPublished: false,
          publishedAt: null,
          updatedAt: '2027-01-16T10:00:00.000Z',
        },
      ],
      [firstSeed.slug],
    );

    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xml).toContain('<loc>https://www.zukkokids.uz/</loc>');
    expect(xml).toContain('<loc>https://www.zukkokids.uz/maqolalar</loc>');
    expect(xml).toContain('<loc>https://www.zukkokids.uz/obuna</loc>');
    expect(xml).not.toContain('/tariflar</loc>');
    expect(xml).toContain('<loc>https://www.zukkokids.uz/maxfiylik</loc>');
    expect(xml).toContain('<loc>https://www.zukkokids.uz/shartlar</loc>');
    expect(xml).toContain('<loc>https://www.zukkokids.uz/maqolalar/yangi-db-maqola-2027</loc>');
    expect(xml).not.toContain('fakt-sitemapga-tushmasin');
    expect(xml).not.toContain('draft-yashirin-maqola');
    expect(xml).not.toContain(firstSeed.slug);
    expect(xml).toContain('<lastmod>2027-01-16</lastmod>');
  });

  it('wires /sitemap.xml rewrite in vercel.json and excludes sitemap.xml from no-cache catch-all', () => {
    const vercelJson = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'),
    ) as {
      headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
      rewrites: Array<{ source: string; destination: string }>;
    };

    const sitemapRewrite = vercelJson.rewrites.find((r) => r.source === '/sitemap.xml');
    expect(sitemapRewrite?.destination).toBe('/api/state?action=sitemap');

    const catchAllNoCache = vercelJson.headers.find((h) => h.source.includes('api/|assets/'));
    expect(catchAllNoCache?.source).toContain('sitemap\\.xml$');
  });

  it('organizes ParentCorner with dedicated parentCorner.css, 3 Settings groups, and clean legal footer', () => {
    const parentSrc = fs.readFileSync(path.join(ROOT, 'src/components/ParentCorner.tsx'), 'utf8');
    expect(parentSrc).toContain("import '../styles/parentCorner.css'");
    expect(parentSrc).toContain('1. Bola va Dars');
    expect(parentSrc).toContain('2. Obuna va Hisob');
    expect(parentSrc).toContain('3. Ilova va Xavfsizlik');
    expect(parentSrc).toContain('parent-articles-feature-card');
    expect(parentSrc).toContain('parent-inline-tab-articles');
  });
});
