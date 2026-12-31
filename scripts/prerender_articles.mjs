import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');
const distDir = path.join(projectRoot, 'dist');
const distIndexPath = path.join(distDir, 'index.html');
const seedArticlesPath = path.join(projectRoot, 'src', 'data', 'seedArticles.ts');

const SITE_ORIGIN = 'https://www.zukkokids.uz';

function escapeHtmlAttr(raw) {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeHtmlText(raw) {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

const COVER_IMAGE_MAP = {
  zukko_reading: '/images/zukko.webp',
  world_forest: '/images/worlds/world-1-forest.webp',
  world_valley: '/images/worlds/world-2-valley.webp',
  world_digraphs: '/images/worlds/world-3-digraphs.webp',
  world_castle: '/images/worlds/world-4-castle.webp',
  world_space: '/images/worlds/world-5-space.webp',
  book_kitob: '/images/words/kitob.webp',
  clock_soat: '/images/words/soat.webp',
  pencil_qalam: '/images/words/qalam.webp',
};

/** Extract static seed articles metadata (slug, title, excerpt, coverKey, publishedAt, updatedAt) from seedArticles.ts. */
function extractSeedArticlesMeta(tsSource) {
  const articles = [];
  const startIdx = tsSource.indexOf('export const SEED_ARTICLES');
  if (startIdx === -1) return articles;
  const endIdx = tsSource.indexOf('export const SEED_FACTS', startIdx);
  const slice = endIdx === -1 ? tsSource.slice(startIdx) : tsSource.slice(startIdx, endIdx);
  const blockRegex =
    /slug:\s*'([^']+)'[\s\S]*?title:\s*'([^']+)'[\s\S]*?excerpt:\s*(?:'([^']+)'|\n\s*'([^']+)')[\s\S]*?coverKey:\s*'([^']+)'[\s\S]*?publishedAt:\s*'([^']+)'[\s\S]*?updatedAt:\s*'([^']+)'/g;

  let m;
  while ((m = blockRegex.exec(slice)) !== null) {
    const coverKey = m[5] || 'zukko_reading';
    articles.push({
      slug: m[1],
      title: m[2],
      excerpt: m[3] || m[4] || '',
      coverImagePath: COVER_IMAGE_MAP[coverKey] || '/icons/icon-512.png',
      publishedAt: m[6],
      updatedAt: m[7],
    });
  }
  return articles;
}

function applySeoHead(baseHtml, { title, description, canonicalUrl, ogType, imageUrl, jsonLd, noscriptHtml }) {
  let html = baseHtml;

  html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtmlText(title)}</title>`);
  html = html.replace(
    /<meta\s+name="description"\s+content="[\s\S]*?"\s*\/>/i,
    `<meta name="description" content="${escapeHtmlAttr(description)}" />`,
  );
  html = html.replace(
    /<link\s+rel="canonical"\s+href="[^"]*"\s*\/>/i,
    `<link rel="canonical" href="${escapeHtmlAttr(canonicalUrl)}" />`,
  );
  html = html.replace(
    /<meta\s+property="og:type"\s+content="[^"]*"\s*\/>/i,
    `<meta property="og:type" content="${escapeHtmlAttr(ogType)}" />`,
  );
  html = html.replace(
    /<meta\s+property="og:url"\s+content="[^"]*"\s*\/>/i,
    `<meta property="og:url" content="${escapeHtmlAttr(canonicalUrl)}" />`,
  );
  html = html.replace(
    /<meta\s+property="og:title"\s+content="[\s\S]*?"\s*\/>/i,
    `<meta property="og:title" content="${escapeHtmlAttr(title)}" />`,
  );
  html = html.replace(
    /<meta\s+property="og:description"\s+content="[\s\S]*?"\s*\/>/i,
    `<meta property="og:description" content="${escapeHtmlAttr(description)}" />`,
  );
  html = html.replace(
    /<meta\s+name="twitter:url"\s+content="[^"]*"\s*\/>/i,
    `<meta name="twitter:url" content="${escapeHtmlAttr(canonicalUrl)}" />`,
  );
  html = html.replace(
    /<meta\s+name="twitter:title"\s+content="[\s\S]*?"\s*\/>/i,
    `<meta name="twitter:title" content="${escapeHtmlAttr(title)}" />`,
  );
  html = html.replace(
    /<meta\s+name="twitter:description"\s+content="[\s\S]*?"\s*\/>/i,
    `<meta name="twitter:description" content="${escapeHtmlAttr(description)}" />`,
  );

  if (imageUrl) {
    html = html.replace(
      /<meta\s+property="og:image"\s+content="[^"]*"\s*\/>/i,
      `<meta property="og:image" content="${escapeHtmlAttr(imageUrl)}" />`,
    );
    html = html.replace(
      /<meta\s+name="twitter:image"\s+content="[^"]*"\s*\/>/i,
      `<meta name="twitter:image" content="${escapeHtmlAttr(imageUrl)}" />`,
    );
  }

  if (jsonLd) {
    const ldScript = `    <script type="application/ld+json">${JSON.stringify(jsonLd)}</script>\n  </head>`;
    html = html.replace(/<\/head>/i, ldScript);
  }

  if (noscriptHtml) {
    html = html.replace(
      /<div id="root"><\/div>/i,
      `<div id="root"></div>\n    <noscript>${noscriptHtml}</noscript>`,
    );
  }

  return html;
}

if (!fs.existsSync(distIndexPath)) {
  console.error('prerender_articles: dist/index.html not found. Run vite build first.');
  process.exit(1);
}

const baseHtml = fs.readFileSync(distIndexPath, 'utf8');
const seedSrc = fs.readFileSync(seedArticlesPath, 'utf8');
const articles = extractSeedArticlesMeta(seedSrc);

if (articles.length === 0) {
  console.error('prerender_articles: failed to parse seed articles.');
  process.exit(1);
}

// 1) Emit dist/maqolalar/index.html
const indexOutDir = path.join(distDir, 'maqolalar');
fs.mkdirSync(indexOutDir, { recursive: true });
const indexListLinks = articles
  .map((a) => `<li><a href="/maqolalar/${escapeHtmlAttr(a.slug)}">${escapeHtmlText(a.title)}</a></li>`)
  .join('');
const indexHtml = applySeoHead(baseHtml, {
  title: 'Ota-onalar uchun maqolalar va ilmiy asoslar — ZukkoKids',
  description:
    '5–7 yoshli bolalarni bo‘g‘inlab o‘qishga o‘rgatish, sog‘lom ekran vaqti, o‘zbek alifbosi uslubiyati va ZukkoKids ilmiy asoslari.',
  canonicalUrl: `${SITE_ORIGIN}/maqolalar`,
  ogType: 'website',
  jsonLd: {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: 'ZukkoKids — Ota-onalar uchun maqolalar',
    url: `${SITE_ORIGIN}/maqolalar`,
    inLanguage: 'uz',
  },
  noscriptHtml: `<main><h1>ZukkoKids — Ota-onalar uchun maqolalar</h1><ul>${indexListLinks}</ul></main>`,
});
fs.writeFileSync(path.join(indexOutDir, 'index.html'), indexHtml, 'utf8');

// 2) Emit dist/maqolalar/<slug>/index.html
for (const art of articles) {
  const artDir = path.join(indexOutDir, art.slug);
  fs.mkdirSync(artDir, { recursive: true });
  const canonicalUrl = `${SITE_ORIGIN}/maqolalar/${art.slug}`;
  const imageUrl = `${SITE_ORIGIN}${art.coverImagePath}`;
  const artHtml = applySeoHead(baseHtml, {
    title: `${art.title} — ZukkoKids Maqolalar`,
    description: art.excerpt,
    canonicalUrl,
    ogType: 'article',
    imageUrl,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: art.title,
      description: art.excerpt,
      image: imageUrl,
      inLanguage: 'uz',
      datePublished: art.publishedAt,
      dateModified: art.updatedAt,
      mainEntityOfPage: canonicalUrl,
      publisher: {
        '@type': 'Organization',
        name: 'ZukkoKids',
        url: SITE_ORIGIN,
      },
    },
    noscriptHtml: `<article><h1>${escapeHtmlText(art.title)}</h1><p>${escapeHtmlText(art.excerpt)}</p><p><a href="/maqolalar">Barcha maqolalar</a></p></article>`,
  });
  fs.writeFileSync(path.join(artDir, 'index.html'), artHtml, 'utf8');
}

// 3) Remove copied static dist/sitemap.xml so Vercel rewrites /sitemap.xml -> /api/state?action=sitemap
// (public/sitemap.xml stays in git as a static backup and for unit tests).
const distSitemapPath = path.join(distDir, 'sitemap.xml');
if (fs.existsSync(distSitemapPath)) {
  fs.rmSync(distSitemapPath, { force: true });
}

console.log(`prerender_articles: emitted /maqolalar + ${articles.length} article SEO shells.`);
