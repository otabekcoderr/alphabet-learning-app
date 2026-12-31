import { Fragment, useEffect, useMemo, useState } from 'react';
import {
  ARTICLE_CATEGORIES,
  getCategoryLabelUz,
  getCoverMeta,
  NEVER_DO_SIX_ITEMS,
  SCIENCE_PILLARS,
  SEED_ARTICLES,
  SEED_FACTS,
  type ArticleCategoryId,
  type ArticleRecord,
} from '../data/seedArticles';
import {
  parseMarkdownBlocks,
  type MarkdownInlineToken,
} from '../logic/articleMarkdown';
import {
  ARTICLES_BASE_PATH,
  buildArticlePath,
  buildArticlesIndexUrl,
  createArticlesLinkHandler,
  fetchPublishedArticlesApi,
  formatArticleDateUz,
  mergeSeedAndRemoteArticles,
  resolveArticlesTabFromSearch,
  useDocumentMeta,
  type ArticlesTab,
} from '../logic/articles';
import { playFeedbackChime } from '../utils/audioRecorder';
import {
  ArrowLeft,
  BookOpen,
  CheckIcon,
  Clock,
  CopyIcon,
  Send,
  ShieldCheck,
  Sparkles,
} from './Icons';
import { createLegalLinkHandler, LEGAL_PATHS, type LegalKind } from './LegalScreen';
import {
  createSubscriptionLinkHandler,
  SUBSCRIPTION_PRIMARY_PATH,
} from './SubscriptionScreen';
import { StorybookBackdrop } from './StorybookBackdrop';
import '../styles/articles.css';

interface ArticlesScreenProps {
  activeSlug: string | null;
  backLabel?: string;
  onBack: () => void;
  onNavigateArticle: (slug?: string) => void;
  onTryFreeWorld: () => void;
  onOpenLegal?: (kind: LegalKind) => void;
  onOpenSubscription?: () => void;
}

function InlineTokensView({ tokens }: { tokens: MarkdownInlineToken[] }) {
  return (
    <>
      {tokens.map((tok, idx) => {
        if (tok.type === 'strong') {
          return <strong key={idx}>{tok.value}</strong>;
        }
        if (tok.type === 'em') {
          return <em key={idx}>{tok.value}</em>;
        }
        if (tok.type === 'code') {
          return (
            <code key={idx} className="article-inline-code">
              {tok.value}
            </code>
          );
        }
        if (tok.type === 'link') {
          const isExternal = /^https?:\/\//i.test(tok.href);
          return (
            <a
              key={idx}
              href={tok.href}
              target={isExternal ? '_blank' : undefined}
              rel={isExternal ? 'noopener noreferrer' : undefined}
              className="article-inline-link"
            >
              {tok.label}
            </a>
          );
        }
        return <Fragment key={idx}>{tok.value}</Fragment>;
      })}
    </>
  );
}

export function ArticleMarkdownBody({ body }: { body: string }) {
  const blocks = useMemo(() => parseMarkdownBlocks(body), [body]);
  return (
    <div className="article-prose">
      {blocks.map((block, idx) => {
        if (block.type === 'h2') {
          return (
            <h2 key={idx} className="article-prose-h2">
              {block.text}
            </h2>
          );
        }
        if (block.type === 'h3') {
          return (
            <h3 key={idx} className="article-prose-h3">
              {block.text}
            </h3>
          );
        }
        if (block.type === 'blockquote') {
          return (
            <blockquote key={idx} className="article-prose-quote">
              <InlineTokensView tokens={block.tokens} />
            </blockquote>
          );
        }
        if (block.type === 'ul') {
          return (
            <ul key={idx} className="article-prose-list">
              {block.items.map((item, j) => (
                <li key={j}>
                  <InlineTokensView tokens={item} />
                </li>
              ))}
            </ul>
          );
        }
        if (block.type === 'ol') {
          return (
            <ol key={idx} className="article-prose-list article-prose-olist">
              {block.items.map((item, j) => (
                <li key={j}>
                  <InlineTokensView tokens={item} />
                </li>
              ))}
            </ol>
          );
        }
        return (
          <p key={idx} className="article-prose-p">
            <InlineTokensView tokens={block.tokens} />
          </p>
        );
      })}
    </div>
  );
}

export function ArticlesScreen({
  activeSlug,
  backLabel = 'Bosh sahifaga qaytish',
  onBack,
  onNavigateArticle,
  onTryFreeWorld,
  onOpenLegal,
  onOpenSubscription,
}: ArticlesScreenProps) {
  const [activeTab, setActiveTab] = useState<ArticlesTab>(() =>
    typeof window !== 'undefined' ? resolveArticlesTabFromSearch(window.location.search) : 'articles',
  );
  const [selectedCategory, setSelectedCategory] = useState<'all' | ArticleCategoryId>('all');
  const [allItems, setAllItems] = useState<ArticleRecord[]>(() =>
    mergeSeedAndRemoteArticles([...SEED_ARTICLES, ...SEED_FACTS], [], []),
  );
  const [remoteLoaded, setRemoteLoaded] = useState(false);
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);
  const [copiedArticleSlug, setCopiedArticleSlug] = useState<string | null>(null);
  const supportsWebShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  useEffect(() => {
    let active = true;
    void fetchPublishedArticlesApi().then((res) => {
      if (!active) return;
      if (res.ok) {
        setAllItems(
          mergeSeedAndRemoteArticles(
            [...SEED_ARTICLES, ...SEED_FACTS],
            res.articles,
            res.suppressedSlugs,
          ),
        );
      }
      setRemoteLoaded(true);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncTabFromUrl = () => {
      setActiveTab(resolveArticlesTabFromSearch(window.location.search));
    };
    window.addEventListener('popstate', syncTabFromUrl);
    return () => window.removeEventListener('popstate', syncTabFromUrl);
  }, []);

  const articleItems = useMemo(
    () => allItems.filter((item) => (item.contentType ?? 'article') === 'article'),
    [allItems],
  );

  const factItems = useMemo(
    () => allItems.filter((item) => item.contentType === 'fact'),
    [allItems],
  );

  const currentArticle = useMemo(() => {
    if (!activeSlug) return null;
    const normalized = activeSlug.trim().toLowerCase();
    return articleItems.find((a) => a.slug.toLowerCase() === normalized) ?? null;
  }, [activeSlug, articleItems]);

  const matchedFactSlug = useMemo(() => {
    if (!activeSlug) return null;
    const normalized = activeSlug.trim().toLowerCase();
    return factItems.some((f) => f.slug.toLowerCase() === normalized) ? normalized : null;
  }, [activeSlug, factItems]);

  useEffect(() => {
    if (!matchedFactSlug || typeof window === 'undefined') return;
    const nextUrl = buildArticlesIndexUrl('facts');
    window.history.replaceState({}, '', nextUrl);
    setActiveTab('facts');
    setSelectedCategory('all');
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, [matchedFactSlug]);

  const handleSelectTab = (nextTab: ArticlesTab) => {
    playFeedbackChime('pop');
    setActiveTab(nextTab);
    setSelectedCategory('all');
    if (typeof window !== 'undefined') {
      const nextUrl = buildArticlesIndexUrl(nextTab);
      if (`${window.location.pathname}${window.location.search}` !== nextUrl) {
        window.history.pushState({}, '', nextUrl);
      }
    }
  };

  const buildFactShareText = (fact: ArticleRecord): string => {
    const lines = [fact.title, '', fact.body];
    if (fact.sourceLabel) {
      lines.push(`Manba: ${fact.sourceLabel}`);
    }
    lines.push('https://www.zukkokids.uz/maqolalar?tab=faktlar');
    return lines.join('\n');
  };

  const markCopied = (slug: string) => {
    setCopiedSlug(slug);
    window.setTimeout(() => {
      setCopiedSlug((prev) => (prev === slug ? null : prev));
    }, 2200);
  };

  const handleCopyFact = async (fact: ArticleRecord) => {
    playFeedbackChime('pop');
    const text = buildFactShareText(fact);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        markCopied(fact.slug);
        return;
      }
    } catch {
      // Fallback below
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      markCopied(fact.slug);
    } catch {
      // Ignore if clipboard unavailable
    }
  };

  const handleShareFact = async (fact: ArticleRecord) => {
    playFeedbackChime('pop');
    const text = buildFactShareText(fact);
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: fact.title,
          text,
          url: 'https://www.zukkokids.uz/maqolalar?tab=faktlar',
        });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
      }
    }
    await handleCopyFact(fact);
  };

  const getArticleCanonicalUrl = (slug: string): string =>
    `https://www.zukkokids.uz${buildArticlePath(slug)}`;

  const buildTelegramShareHref = (article: ArticleRecord): string => {
    const url = getArticleCanonicalUrl(article.slug);
    const text = `${article.title} — ZukkoKids`;
    return `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;
  };

  const markArticleCopied = (slug: string) => {
    setCopiedArticleSlug(slug);
    window.setTimeout(() => {
      setCopiedArticleSlug((prev) => (prev === slug ? null : prev));
    }, 2200);
  };

  const handleCopyArticleLink = async (article: ArticleRecord) => {
    playFeedbackChime('pop');
    const url = getArticleCanonicalUrl(article.slug);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        markArticleCopied(article.slug);
        return;
      }
    } catch {
      // Fallback below
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = url;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      markArticleCopied(article.slug);
    } catch {
      // Ignore if clipboard unavailable
    }
  };

  const handleNativeShareArticle = async (article: ArticleRecord) => {
    playFeedbackChime('pop');
    const url = getArticleCanonicalUrl(article.slug);
    if (supportsWebShare) {
      try {
        await navigator.share({
          title: article.title,
          text: article.excerpt,
          url,
        });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
      }
    }
    await handleCopyArticleLink(article);
  };

  useDocumentMeta(
    currentArticle
      ? {
          title: `${currentArticle.title} — ZukkoKids Maqolalar`,
          description: currentArticle.excerpt,
          canonicalPath: buildArticlePath(currentArticle.slug),
          imagePath:
            currentArticle.coverUrl || getCoverMeta(currentArticle.coverKey).imageSrc,
        }
      : activeTab === 'facts'
        ? {
            title: 'Qisqa ilmiy faktlar — Ota-onalar uchun | ZukkoKids',
            description:
              '5–7 yoshli bolalarni o‘qishga o‘rgatish bo‘yicha 20 soniyada o‘qiladigan qisqa ilmiy faktlar va tadqiqot xulosalari.',
            canonicalPath: ARTICLES_BASE_PATH,
          }
        : {
            title: 'Ota-onalar uchun maqolalar va ilmiy asoslar — ZukkoKids',
            description:
              '5–7 yoshli bolalarni bo‘g‘inlab o‘qishga o‘rgatish, sog‘lom ekran vaqti, o‘zbek alifbosi uslubiyati va ZukkoKids ilmiy asoslari.',
            canonicalPath: ARTICLES_BASE_PATH,
          },
  );

  const activeCollection = activeTab === 'facts' ? factItems : articleItems;

  const filteredItems = useMemo(() => {
    if (selectedCategory === 'all') return activeCollection;
    return activeCollection.filter((a) => a.category === selectedCategory);
  }, [activeCollection, selectedCategory]);

  const relatedArticles = useMemo(() => {
    if (!currentArticle) return [];
    const others = articleItems.filter((a) => a.slug !== currentArticle.slug);
    const sameCat = others.filter((a) => a.category === currentArticle.category);
    const diffCat = others.filter((a) => a.category !== currentArticle.category);
    return [...sameCat, ...diffCat].slice(0, 2);
  }, [articleItems, currentArticle]);

  return (
    <div className="fullscreen-flow-shell articles-page-shell">
      <StorybookBackdrop />

      <header className="fullscreen-flow-topbar articles-topbar">
        <a
          href="/"
          className="fullscreen-flow-brand"
          aria-label="ZukkoKids — Bosh sahifa"
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
            e.preventDefault();
            playFeedbackChime('pop');
            onBack();
          }}
        >
          <img
            src="/images/logo.webp"
            alt="ZukkoKids"
            className="brand-logo-img"
            draggable={false}
          />
        </a>

        <button
          type="button"
          className="btn-3d-cream btn-compact btn-with-icon"
          onClick={() => {
            playFeedbackChime('pop');
            if (activeSlug) {
              onNavigateArticle(undefined);
            } else {
              onBack();
            }
          }}
        >
          <ArrowLeft size={16} />
          <span>{activeSlug ? 'Barcha maqolalar' : backLabel}</span>
        </button>
      </header>

      <main className="articles-main-wrap">
        {activeSlug ? (
          currentArticle ? (
            <article className="articles-detail-card" aria-labelledby="article-detail-title">
              <nav className="articles-breadcrumb" aria-label="Sahifa yo‘li">
                <a
                  href="/"
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                    e.preventDefault();
                    onBack();
                  }}
                >
                  Bosh sahifa
                </a>
                <span aria-hidden="true">/</span>
                <a
                  href={ARTICLES_BASE_PATH}
                  onClick={createArticlesLinkHandler(onNavigateArticle, undefined, () =>
                    playFeedbackChime('pop'),
                  )}
                >
                  Maqolalar
                </a>
                <span aria-hidden="true">/</span>
                <span>{getCategoryLabelUz(currentArticle.category)}</span>
              </nav>

              <div className="article-meta-row">
                <span className="article-category-chip">
                  {getCategoryLabelUz(currentArticle.category)}
                </span>
                <span className="article-meta-item">
                  <Clock size={14} />
                  <span>{currentArticle.readMinutes} daqiqa o‘qish</span>
                </span>
                {formatArticleDateUz(currentArticle.publishedAt || currentArticle.updatedAt) && (
                  <span className="article-meta-item">
                    {formatArticleDateUz(currentArticle.publishedAt || currentArticle.updatedAt)}
                  </span>
                )}
                <button
                  type="button"
                  className="btn-3d-emerald article-meta-share-btn"
                  onClick={() => void handleNativeShareArticle(currentArticle)}
                >
                  {copiedArticleSlug === currentArticle.slug ? (
                    <CheckIcon size={14} />
                  ) : (
                    <Send size={14} />
                  )}
                  <span>
                    {copiedArticleSlug === currentArticle.slug ? 'Nusxalandi ✓' : 'Ulashish'}
                  </span>
                </button>
              </div>

              <h1 id="article-detail-title" className="article-detail-title">
                {currentArticle.title}
              </h1>

              <p className="article-detail-lead">{currentArticle.excerpt}</p>

              <div
                className={`article-detail-cover ${
                  currentArticle.coverUrl ? 'article-detail-cover-photo' : ''
                }`}
                style={{ backgroundColor: getCoverMeta(currentArticle.coverKey).accentBg }}
              >
                <img
                  src={currentArticle.coverUrl || getCoverMeta(currentArticle.coverKey).imageSrc}
                  alt={
                    currentArticle.coverUrl
                      ? currentArticle.title
                      : getCoverMeta(currentArticle.coverKey).altUz
                  }
                  className={
                    currentArticle.coverUrl
                      ? 'article-detail-cover-photo-img'
                      : 'article-detail-cover-img'
                  }
                  draggable={false}
                />
              </div>

              <ArticleMarkdownBody body={currentArticle.body} />

              {/* Compact detail-only share bar */}
              <section className="article-share-bar" aria-label="Maqolani ulashish">
                <span className="article-share-label">
                  Foydali bo‘ldimi? Boshqa ota-onalar bilan ulashing:
                </span>
                <div className="article-share-actions">
                  <a
                    href={buildTelegramShareHref(currentArticle)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-3d-emerald article-share-btn"
                    onClick={() => playFeedbackChime('pop')}
                  >
                    <Send size={15} />
                    <span>Telegram’da ulashish</span>
                  </a>
                  {supportsWebShare && (
                    <button
                      type="button"
                      className="btn-3d-emerald article-share-btn"
                      onClick={() => void handleNativeShareArticle(currentArticle)}
                    >
                      <Send size={15} />
                      <span>Ulashish</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn-3d-cream article-share-btn"
                    onClick={() => void handleCopyArticleLink(currentArticle)}
                  >
                    {copiedArticleSlug === currentArticle.slug ? (
                      <CheckIcon size={15} />
                    ) : (
                      <CopyIcon size={15} />
                    )}
                    <span>
                      {copiedArticleSlug === currentArticle.slug
                        ? 'Nusxalandi ✓'
                        : 'Havolani nusxalash'}
                    </span>
                  </button>
                </div>
              </section>

              {/* Soft, parent-respectful CTA at the end of every article */}
              <section className="article-soft-cta" aria-label="Bepul sinab ko‘rish">
                <img
                  src="/images/zukko.webp"
                  alt="Zukko tulki"
                  className="article-soft-cta-fox"
                  draggable={false}
                />
                <div className="article-soft-cta-copy">
                  <h2>Nazariyadan amaliyotga: 1-olamni bepul sinab ko‘ring</h2>
                  <p>
                    Ro‘yxatdan o‘tmasdan, reklamasiz va kuniga atigi 10–15 daqiqa — 29 ta harf hamda
                    1-olam o‘yinlari mutlaqo bepul ochiq.
                  </p>
                </div>
                <button
                  type="button"
                  className="btn-3d-emerald article-soft-cta-btn"
                  onClick={() => {
                    playFeedbackChime('pop');
                    onTryFreeWorld();
                  }}
                >
                  1-olamni bepul sinab ko‘rish
                </button>
              </section>

              {relatedArticles.length > 0 && (
                <section className="article-related-section" aria-label="O‘xshash maqolalar">
                  <h2 className="article-related-heading">O‘xshash maqolalar</h2>
                  <div className="articles-grid">
                    {relatedArticles.map((item) => {
                      const cover = getCoverMeta(item.coverKey);
                      return (
                        <a
                          key={item.slug}
                          href={buildArticlePath(item.slug)}
                          className="article-card"
                          onClick={createArticlesLinkHandler(onNavigateArticle, item.slug, () =>
                            playFeedbackChime('pop'),
                          )}
                        >
                          <div
                            className={`article-card-media ${
                              item.coverUrl ? 'article-card-media-photo' : ''
                            }`}
                            style={{ backgroundColor: cover.accentBg }}
                          >
                            <img
                              src={item.coverUrl || cover.imageSrc}
                              alt={item.coverUrl ? item.title : cover.altUz}
                              className={
                                item.coverUrl ? 'article-card-img-photo' : 'article-card-img'
                              }
                              draggable={false}
                            />
                          </div>
                          <div className="article-card-body">
                            <div className="article-card-meta">
                              <span className="article-category-chip">
                                {getCategoryLabelUz(item.category)}
                              </span>
                              <span className="article-read-time">{item.readMinutes} daq</span>
                            </div>
                            <h3 className="article-card-title">{item.title}</h3>
                            <p className="article-card-excerpt">{item.excerpt}</p>
                            <span className="article-card-cta">O‘qish →</span>
                          </div>
                        </a>
                      );
                    })}
                  </div>
                </section>
              )}
            </article>
          ) : (
            <section className="articles-empty-card">
              <h1>{remoteLoaded ? 'Maqola topilmadi' : 'Maqola yuklanmoqda...'}</h1>
              <p className="muted-text">
                {remoteLoaded
                  ? 'Ushbu maqola o‘chirilgan yoki qoralama holatiga o‘tkazilgan bo‘lishi mumkin.'
                  : 'Iltimos, bir soniya kuting...'}
              </p>
              <button
                type="button"
                className="btn-3d-emerald"
                onClick={() => {
                  playFeedbackChime('pop');
                  onNavigateArticle(undefined);
                }}
              >
                Barcha maqolalarga qaytish
              </button>
            </section>
          )
        ) : (
          <>
            {/* Editorial Hero */}
            <section className="articles-hero-card">
              <span className="articles-hero-eyebrow">
                <BookOpen size={15} />
                <span>Ota-onalar uchun qo‘llanma · Ilmiy yondashuv</span>
              </span>
              <h1 className="articles-hero-title">
                Farzandingiz o‘qishni ishonch va mehr bilan o‘rgansin
              </h1>
              <p className="articles-hero-subtitle">
                5–7 yoshli bolalar bilan bo‘g‘inlab o‘qish, sog‘lom ekran vaqti va o‘zbek alifbosi
                bo‘yicha qisqa, amaliy hamda ilmiy asoslangan maqolalar.
              </p>
              <div className="articles-hero-actions">
                {activeTab === 'articles' && (
                  <a href="#biz-qilmaydigan-6-narsa" className="btn-3d-cream btn-compact">
                    Biz qilmaydigan 6 narsa ↓
                  </a>
                )}
                <button
                  type="button"
                  className="btn-3d-emerald btn-compact"
                  onClick={() => {
                    playFeedbackChime('pop');
                    onTryFreeWorld();
                  }}
                >
                  1-olamni bepul sinab ko‘rish
                </button>
              </div>
            </section>

            {/* Primary Segmented Tabs: Maqolalar | Qisqa faktlar */}
            <div
              className="articles-segmented-tabs"
              role="tablist"
              aria-label="Ota-onalar bo‘limlari"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'articles'}
                className={`articles-segmented-tab ${
                  activeTab === 'articles' ? 'articles-segmented-tab-active' : ''
                }`}
                onClick={() => handleSelectTab('articles')}
              >
                <BookOpen size={17} />
                <span>Maqolalar</span>
                <span className="articles-tab-count">{articleItems.length}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'facts'}
                className={`articles-segmented-tab ${
                  activeTab === 'facts' ? 'articles-segmented-tab-active' : ''
                }`}
                onClick={() => handleSelectTab('facts')}
              >
                <Sparkles size={17} />
                <span>Qisqa faktlar</span>
                <span className="articles-tab-count">{factItems.length}</span>
              </button>
            </div>

            {/* Category Filter Pills */}
            <nav className="articles-filter-row" aria-label="Kategoriya filtri">
              <button
                type="button"
                className={`articles-filter-pill ${
                  selectedCategory === 'all' ? 'articles-filter-pill-active' : ''
                }`}
                onClick={() => {
                  playFeedbackChime('pop');
                  setSelectedCategory('all');
                }}
              >
                Barchasi ({activeCollection.length})
              </button>
              {ARTICLE_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  className={`articles-filter-pill ${
                    selectedCategory === cat.id ? 'articles-filter-pill-active' : ''
                  }`}
                  onClick={() => {
                    playFeedbackChime('pop');
                    setSelectedCategory(cat.id);
                  }}
                >
                  {cat.labelUz}
                </button>
              ))}
            </nav>

            {activeTab === 'facts' ? (
              <section aria-label="Qisqa ilmiy faktlar ro‘yxati">
                {filteredItems.length === 0 ? (
                  <div className="articles-empty-card">
                    <p className="muted-text" style={{ margin: 0 }}>
                      Bu kategoriyada hozircha qisqa fakt yo‘q.
                    </p>
                  </div>
                ) : (
                  <div className="facts-grid">
                    {filteredItems.map((fact) => {
                      const isCopied = copiedSlug === fact.slug;
                      return (
                        <article key={fact.slug} className="fact-card">
                          <div className="fact-card-head">
                            <span className="article-category-chip">
                              {getCategoryLabelUz(fact.category)}
                            </span>
                            <span className="fact-read-badge">
                              <Clock size={13} />
                              <span>20 soniya</span>
                            </span>
                          </div>

                          <h2 className="fact-card-title">{fact.title}</h2>
                          <p className="fact-card-body">{fact.body}</p>

                          <div className="fact-card-footer">
                            <span className="fact-card-source">
                              {fact.sourceLabel ? `Manba: ${fact.sourceLabel}` : 'Ilmiy eslatma'}
                            </span>
                            <div className="fact-card-actions">
                              <button
                                type="button"
                                className="btn-3d-cream fact-action-btn"
                                onClick={() => void handleCopyFact(fact)}
                              >
                                {isCopied ? <CheckIcon size={15} /> : <CopyIcon size={15} />}
                                <span>{isCopied ? 'Nusxalandi' : 'Nusxalash'}</span>
                              </button>
                              <button
                                type="button"
                                className="btn-3d-emerald fact-action-btn"
                                onClick={() => void handleShareFact(fact)}
                              >
                                <Send size={15} />
                                <span>Ulashish</span>
                              </button>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            ) : (
              <>
                {/* Articles Grid */}
                <section aria-label="Maqolalar ro‘yxati">
                  {filteredItems.length === 0 ? (
                    <div className="articles-empty-card">
                      <p className="muted-text" style={{ margin: 0 }}>
                        Bu kategoriyada hozircha maqola yo‘q.
                      </p>
                    </div>
                  ) : (
                    <div className="articles-grid">
                      {filteredItems.map((item) => {
                        const cover = getCoverMeta(item.coverKey);
                        return (
                          <a
                            key={item.slug}
                            href={buildArticlePath(item.slug)}
                            className="article-card"
                            onClick={createArticlesLinkHandler(onNavigateArticle, item.slug, () =>
                              playFeedbackChime('pop'),
                            )}
                          >
                            <div
                              className={`article-card-media ${
                                item.coverUrl ? 'article-card-media-photo' : ''
                              }`}
                              style={{ backgroundColor: cover.accentBg }}
                            >
                              <img
                                src={item.coverUrl || cover.imageSrc}
                                alt={item.coverUrl ? item.title : cover.altUz}
                                className={
                                  item.coverUrl ? 'article-card-img-photo' : 'article-card-img'
                                }
                                draggable={false}
                              />
                            </div>
                            <div className="article-card-body">
                              <div className="article-card-meta">
                                <span className="article-category-chip">
                                  {getCategoryLabelUz(item.category)}
                                </span>
                                <span className="article-read-time">
                                  <Clock size={13} />
                                  <span>{item.readMinutes} daq</span>
                                </span>
                              </div>
                              <h2 className="article-card-title">{item.title}</h2>
                              <p className="article-card-excerpt">{item.excerpt}</p>
                              <div className="article-card-footer">
                                <span className="article-card-date">
                                  {formatArticleDateUz(item.publishedAt || item.updatedAt)}
                                </span>
                                <span className="article-card-cta">O‘qish →</span>
                              </div>
                            </div>
                          </a>
                        );
                      })}
                    </div>
                  )}
                </section>

                {/* Signature Trust Block: «Biz ataylab qilmaydigan 6 narsa» */}
                <section
                  id="biz-qilmaydigan-6-narsa"
                  className="articles-trust-section"
                  aria-labelledby="trust-six-heading"
                >
                  <div className="articles-section-head">
                    <span className="articles-trust-badge">
                      <ShieldCheck size={16} />
                      <span>Ota-onalar oldidagi va’damiz</span>
                    </span>
                    <h2 id="trust-six-heading" className="articles-section-title">
                      Biz ataylab qilmaydigan 6 narsa
                    </h2>
                    <p className="articles-section-desc">
                      Bolalar ilovalarida ko‘p uchraydigan, ammo farzandingiz diqqati va xavfsizligi
                      uchun biz ongli ravishda voz kechgan amaliyotlar:
                    </p>
                  </div>

                  <div className="articles-never-grid">
                    {NEVER_DO_SIX_ITEMS.map((item) => (
                      <article key={item.num} className="articles-never-card">
                        <span className="articles-never-num">{item.num}</span>
                        <h3>{item.titleUz}</h3>
                        <p>{item.bodyUz}</p>
                      </article>
                    ))}
                  </div>
                </section>

                {/* Scientific Foundations Block */}
                <section className="articles-science-section" aria-labelledby="science-heading">
                  <div className="articles-section-head">
                    <span className="articles-science-badge">
                      <Sparkles size={15} />
                      <span>Pedagogik va ilmiy asoslar</span>
                    </span>
                    <h2 id="science-heading" className="articles-section-title">
                      ZukkoKids metodikasi nimaga tayanadi?
                    </h2>
                  </div>

                  <div className="articles-science-grid">
                    {SCIENCE_PILLARS.map((pillar) => (
                      <article key={pillar.badgeUz} className="articles-science-card">
                        <span className="articles-science-pill">{pillar.badgeUz}</span>
                        <h3>{pillar.titleUz}</h3>
                        <p>{pillar.bodyUz}</p>
                      </article>
                    ))}
                  </div>
                </section>
              </>
            )}

            {/* Soft Bottom Conversion CTA */}
            <section className="article-soft-cta" aria-label="1-olamni bepul sinab ko‘rish">
              <img
                src="/images/zukko.webp"
                alt="Zukko tulki"
                className="article-soft-cta-fox"
                draggable={false}
              />
              <div className="article-soft-cta-copy">
                <h2>1-olam va 29 harfli alifboni hoziroq bepul sinab ko‘ring</h2>
                <p>
                  Ro‘yxatdan o‘tish shart emas — farzandingiz Zukko tulki bilan ilk bo‘g‘inlarni
                  bugunoq o‘yin orqali o‘qib ko‘rishi mumkin.
                </p>
              </div>
              <button
                type="button"
                className="btn-3d-emerald article-soft-cta-btn"
                onClick={() => {
                  playFeedbackChime('pop');
                  onTryFreeWorld();
                }}
              >
                1-olamni bepul sinab ko‘rish
              </button>
            </section>
          </>
        )}

        <footer className="articles-page-footer legal-links-inline">
          <span>ZukkoKids</span>
          <span aria-hidden="true">·</span>
          <a
            href={SUBSCRIPTION_PRIMARY_PATH}
            onClick={createSubscriptionLinkHandler(onOpenSubscription, () =>
              playFeedbackChime('pop'),
            )}
          >
            Tariflar
          </a>
          <span aria-hidden="true">·</span>
          <a
            href={LEGAL_PATHS.privacy}
            onClick={createLegalLinkHandler('privacy', onOpenLegal, () => playFeedbackChime('pop'))}
          >
            Maxfiylik siyosati
          </a>
          <span aria-hidden="true">·</span>
          <a
            href={LEGAL_PATHS.terms}
            onClick={createLegalLinkHandler('terms', onOpenLegal, () => playFeedbackChime('pop'))}
          >
            Foydalanish shartlari
          </a>
        </footer>
      </main>
    </div>
  );
}
