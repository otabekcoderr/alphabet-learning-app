import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  ARTICLE_CATEGORIES,
  ARTICLE_COVER_CATALOG,
  getCategoryLabelUz,
  getCoverMeta,
  SEED_ARTICLES,
  type ArticleCategoryId,
  type ArticleCoverKey,
  type ArticleRecord,
} from '../data/seedArticles';
import {
  deleteAdminArticleApi,
  fetchAdminOverviewApi,
  saveAdminArticleApi,
  slugifyUzbekTitle,
  toggleAdminPromoApi,
  upsertAdminPromoApi,
  type AdminPromoDto,
  type AdminStatsDto,
} from '../logic/admin';
import {
  compressArticleCoverImage,
  formatBytesCompact,
  uploadAdminArticleCoverApi,
} from '../logic/articleImageUpload';
import { playFeedbackChime } from '../utils/audioRecorder';
import { ArticleMarkdownBody } from './ArticlesScreen';
import { ArrowLeft, BookOpen, Lock, ShieldCheck, Trash2, Upload } from './Icons';
import { StorybookBackdrop } from './StorybookBackdrop';
import '../styles/admin.css';
import '../styles/articles.css';

interface AdminScreenProps {
  onBack: () => void;
  onOpenArticles: (slug?: string) => void;
  onRequestTelegramLogin: () => void;
}

type AdminTab = 'articles' | 'promos';

interface EditorDraft {
  isExisting: boolean;
  slug: string;
  slugTouched: boolean;
  title: string;
  excerpt: string;
  body: string;
  category: ArticleCategoryId;
  coverKey: ArticleCoverKey;
  coverUrl: string | null;
  readMinutes: number;
  isPublished: boolean;
}

function createEmptyDraft(): EditorDraft {
  return {
    isExisting: false,
    slug: '',
    slugTouched: false,
    title: '',
    excerpt: '',
    body: '',
    category: 'reading_method',
    coverKey: 'zukko_reading',
    coverUrl: null,
    readMinutes: 4,
    isPublished: true,
  };
}

function estimateMinutesFromText(body: string): number {
  const words = (body || '').trim().split(/\s+/).filter(Boolean).length;
  return Math.min(30, Math.max(1, Math.ceil(words / 180)));
}

export function AdminScreen({
  onBack,
  onOpenArticles,
  onRequestTelegramLogin,
}: AdminScreenProps) {
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<{
    code: 'auth_required' | 'forbidden_admin' | 'db_not_configured' | 'network_error';
    errorUz: string;
  } | null>(null);
  const [stats, setStats] = useState<AdminStatsDto | null>(null);
  const [promos, setPromos] = useState<AdminPromoDto[]>([]);
  const [dbArticles, setDbArticles] = useState<ArticleRecord[]>([]);
  const [deletedSlugs, setDeletedSlugs] = useState<string[]>([]);
  const [activeTab, setActiveTab] = useState<AdminTab>('articles');

  // Article editor state
  const [draft, setDraft] = useState<EditorDraft>(() => createEmptyDraft());
  const [coverMode, setCoverMode] = useState<'preset' | 'upload'>('preset');
  const [coverUploadBusy, setCoverUploadBusy] = useState(false);
  const [coverDragOver, setCoverDragOver] = useState(false);
  const [coverUploadNote, setCoverUploadNote] = useState<{ ok: boolean; text: string } | null>(null);
  const coverFileInputRef = useRef<HTMLInputElement | null>(null);
  const [previewMode, setPreviewMode] = useState(false);
  const [saveBusy, setSaveBusy] = useState(false);
  const [articleMsg, setArticleMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Promo create state
  const [promoCodeInput, setPromoCodeInput] = useState('');
  const [promoPctInput, setPromoPctInput] = useState('20');
  const [promoBusy, setPromoBusy] = useState(false);
  const [promoMsg, setPromoMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    const res = await fetchAdminOverviewApi();
    if (!res.ok) {
      setAuthError({ code: res.code, errorUz: res.errorUz });
      setStats(null);
      setPromos([]);
      setDbArticles([]);
      setDeletedSlugs([]);
    } else {
      setAuthError(null);
      setStats(res.stats);
      setPromos(res.promos);
      setDbArticles(res.articles);
      setDeletedSlugs(res.deletedSlugs);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const combinedArticles = useMemo(() => {
    const deletedSet = new Set(deletedSlugs.map((s) => s.toLowerCase()));
    const map = new Map<string, ArticleRecord>();
    for (const seed of SEED_ARTICLES) {
      const slug = seed.slug.toLowerCase();
      if (!deletedSet.has(slug)) {
        map.set(slug, { ...seed, isSeed: true });
      }
    }
    for (const art of dbArticles) {
      map.set(art.slug.toLowerCase(), { ...art, isSeed: false });
    }
    return Array.from(map.values()).sort((a, b) => {
      const aTs = Date.parse(a.updatedAt || a.createdAt || '') || 0;
      const bTs = Date.parse(b.updatedAt || b.createdAt || '') || 0;
      return bTs - aTs;
    });
  }, [dbArticles, deletedSlugs]);

  const handleEditArticle = (art: ArticleRecord) => {
    playFeedbackChime('pop');
    setArticleMsg(null);
    setCoverUploadNote(null);
    setPreviewMode(false);
    setCoverMode(art.coverUrl ? 'upload' : 'preset');
    setDraft({
      isExisting: true,
      slug: art.slug,
      slugTouched: true,
      title: art.title,
      excerpt: art.excerpt,
      body: art.body,
      category: art.category,
      coverKey: art.coverKey,
      coverUrl: art.coverUrl ?? null,
      readMinutes: art.readMinutes,
      isPublished: art.isPublished,
    });
  };

  const handleCoverFileSelected = async (file: File | undefined) => {
    if (!file) return;
    setCoverUploadBusy(true);
    setCoverUploadNote(null);
    const compressed = await compressArticleCoverImage(file);
    if (!compressed.ok) {
      setCoverUploadBusy(false);
      setCoverUploadNote({ ok: false, text: compressed.errorUz });
      return;
    }

    const uploaded = await uploadAdminArticleCoverApi(compressed.blob, compressed.filename);
    setCoverUploadBusy(false);
    if (!uploaded.ok) {
      setCoverUploadNote({ ok: false, text: uploaded.errorUz });
      return;
    }

    playFeedbackChime('chime');
    setCoverMode('upload');
    setDraft((prev) => ({ ...prev, coverUrl: uploaded.url }));
    setCoverUploadNote({
      ok: true,
      text: `Yuklandi: ${formatBytesCompact(compressed.originalBytes)} → ${formatBytesCompact(uploaded.sizeBytes)} (${uploaded.mimeType.replace('image/', '').toUpperCase()})`,
    });
  };

  const handleCoverInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    void handleCoverFileSelected(file);
  };

  const handleCoverDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setCoverDragOver(false);
    const file = e.dataTransfer.files?.[0];
    void handleCoverFileSelected(file);
  };

  const handleSaveArticle = async (publishOverride?: boolean) => {
    setSaveBusy(true);
    setArticleMsg(null);
    const nextPublished = publishOverride ?? draft.isPublished;
    const res = await saveAdminArticleApi(
      {
        slug: draft.slug.trim() || slugifyUzbekTitle(draft.title),
        title: draft.title.trim(),
        excerpt: draft.excerpt.trim(),
        body: draft.body.trim(),
        category: draft.category,
        coverKey: draft.coverKey,
        coverUrl: coverMode === 'upload' ? draft.coverUrl : null,
        readMinutes: draft.readMinutes || estimateMinutesFromText(draft.body),
        isPublished: nextPublished,
      },
      draft.isExisting,
    );
    setSaveBusy(false);

    if (!res.ok) {
      setArticleMsg({ ok: false, text: res.errorUz });
      return;
    }

    playFeedbackChime('chime');
    setArticleMsg({
      ok: true,
      text: nextPublished
        ? `Maqola chop etildi: /maqolalar/${res.article.slug}`
        : `Qoralama saqlandi: ${res.article.slug}`,
    });
    setDraft((prev) => ({
      ...prev,
      isExisting: true,
      slug: res.article.slug,
      slugTouched: true,
      isPublished: res.article.isPublished,
    }));
    await loadOverview();
  };

  const handleDeleteArticle = async (slug: string) => {
    setSaveBusy(true);
    setArticleMsg(null);
    const res = await deleteAdminArticleApi(slug);
    setSaveBusy(false);
    if (!res.ok) {
      setArticleMsg({ ok: false, text: res.errorUz });
      return;
    }
    playFeedbackChime('pop');
    setArticleMsg({ ok: true, text: `Maqola o‘chirildi: ${slug}` });
    if (draft.slug === slug) {
      setDraft(createEmptyDraft());
    }
    await loadOverview();
  };

  const handleCreatePromo = async () => {
    setPromoBusy(true);
    setPromoMsg(null);
    const res = await upsertAdminPromoApi({
      code: promoCodeInput.trim(),
      discountPercent: Number(promoPctInput),
    });
    setPromoBusy(false);
    if (!res.ok) {
      setPromoMsg({ ok: false, text: res.errorUz });
      return;
    }
    playFeedbackChime('chime');
    setPromoMsg({ ok: true, text: `Promokod saqlandi: ${promoCodeInput.trim().toUpperCase()}` });
    setPromoCodeInput('');
    await loadOverview();
  };

  const handleTogglePromo = async (promo: AdminPromoDto) => {
    setPromoBusy(true);
    setPromoMsg(null);
    const res = await toggleAdminPromoApi({
      code: promo.code,
      active: !promo.active,
    });
    setPromoBusy(false);
    if (!res.ok) {
      setPromoMsg({ ok: false, text: res.errorUz });
      return;
    }
    playFeedbackChime('pop');
    setPromoMsg({
      ok: true,
      text: !promo.active
        ? `Promokod yoqildi: ${promo.code}`
        : `Promokod o‘chirildi: ${promo.code}`,
    });
    await loadOverview();
  };

  return (
    <div className="fullscreen-flow-shell admin-page-shell">
      <StorybookBackdrop variant="parent" />

      <header className="fullscreen-flow-topbar admin-topbar">
        <a
          href="/"
          className="fullscreen-flow-brand"
          aria-label="ZukkoKids — Bosh sahifa"
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
            e.preventDefault();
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

        <div className="admin-topbar-actions">
          <button
            type="button"
            className="btn-3d-cream btn-compact btn-with-icon"
            onClick={() => {
              playFeedbackChime('pop');
              onOpenArticles(undefined);
            }}
          >
            <BookOpen size={15} />
            <span>Maqolalar</span>
          </button>
          <button
            type="button"
            className="btn-3d-cream btn-compact btn-with-icon"
            onClick={() => {
              playFeedbackChime('pop');
              onBack();
            }}
          >
            <ArrowLeft size={16} />
            <span>Bosh sahifa</span>
          </button>
        </div>
      </header>

      <main className="admin-main-wrap">
        {loading ? (
          <section className="admin-gate-card">
            <span className="screen-loading-spinner" aria-hidden="true" />
            <p className="muted-text" style={{ margin: 0 }}>
              Admin ruxsati tekshirilmoqda...
            </p>
          </section>
        ) : authError ? (
          <section className="admin-gate-card" role="alert">
            <div className="admin-gate-icon">
              <Lock size={28} color="#D97706" />
            </div>
            <h1 className="admin-gate-title">
              {authError.code === 'auth_required'
                ? 'ZukkoKids Admin kirishi'
                : authError.code === 'forbidden_admin'
                  ? 'Ruxsat yo‘q'
                  : 'Admin paneli vaqtincha mavjud emas'}
            </h1>
            <p className="admin-gate-desc">{authError.errorUz}</p>

            <div className="admin-gate-actions">
              {authError.code === 'auth_required' && (
                <button
                  type="button"
                  className="btn-3d-emerald"
                  onClick={() => {
                    playFeedbackChime('pop');
                    onRequestTelegramLogin();
                  }}
                >
                  Admin kirishi (Telegram orqali)
                </button>
              )}
              <button
                type="button"
                className="btn-3d-cream"
                onClick={() => {
                  playFeedbackChime('pop');
                  onBack();
                }}
              >
                Bosh sahifaga qaytish
              </button>
            </div>
          </section>
        ) : (
          <>
            {/* Stats Strip */}
            <section className="admin-stats-grid" aria-label="Qisqa statistika">
              <div className="admin-stat-card">
                <span className="admin-stat-label">Jami hisoblar</span>
                <strong className="admin-stat-val">{stats?.totalUsers ?? 0}</strong>
              </div>
              <div className="admin-stat-card">
                <span className="admin-stat-label">Faol obunalar</span>
                <strong className="admin-stat-val admin-stat-emerald">
                  {stats?.activeSubscriptions ?? 0}
                </strong>
              </div>
              <div className="admin-stat-card">
                <span className="admin-stat-label">Kutilayotgan cheklar</span>
                <strong className="admin-stat-val admin-stat-orange">
                  {stats?.pendingReceipts ?? 0}
                </strong>
              </div>
              <div className="admin-stat-card">
                <span className="admin-stat-label">Faol promokodlar</span>
                <strong className="admin-stat-val">{stats?.activePromos ?? 0}</strong>
              </div>
              <div className="admin-stat-card">
                <span className="admin-stat-label">Jami maqolalar</span>
                <strong className="admin-stat-val">{combinedArticles.length}</strong>
              </div>
            </section>

            {/* Tab Switcher */}
            <nav className="admin-tabs-row" aria-label="Admin bo‘limlari">
              <button
                type="button"
                className={`admin-tab-btn ${activeTab === 'articles' ? 'admin-tab-btn-active' : ''}`}
                onClick={() => {
                  playFeedbackChime('pop');
                  setActiveTab('articles');
                }}
              >
                📝 Maqolalar ({combinedArticles.length})
              </button>
              <button
                type="button"
                className={`admin-tab-btn ${activeTab === 'promos' ? 'admin-tab-btn-active' : ''}`}
                onClick={() => {
                  playFeedbackChime('pop');
                  setActiveTab('promos');
                }}
              >
                🏷 Promokodlar ({promos.length})
              </button>
            </nav>

            {activeTab === 'articles' ? (
              <div className="admin-articles-layout">
                {/* Article List */}
                <section className="admin-panel-card">
                  <div className="admin-panel-head">
                    <h2>Maqolalar ro‘yxati</h2>
                    <button
                      type="button"
                      className="btn-3d-emerald btn-compact"
                      onClick={() => {
                        playFeedbackChime('pop');
                        setArticleMsg(null);
                        setCoverUploadNote(null);
                        setCoverMode('preset');
                        setPreviewMode(false);
                        setDraft(createEmptyDraft());
                      }}
                    >
                      + Yangi maqola
                    </button>
                  </div>

                  <div className="admin-article-list">
                    {combinedArticles.map((art) => (
                      <div
                        key={art.slug}
                        className={`admin-article-row ${
                          draft.slug === art.slug ? 'admin-article-row-active' : ''
                        }`}
                      >
                        <div className="admin-article-row-info">
                          <div className="admin-article-row-badges">
                            <span
                              className={`admin-status-pill ${
                                art.isPublished ? 'admin-status-live' : 'admin-status-draft'
                              }`}
                            >
                              {art.isPublished ? 'Chop etilgan' : 'Qoralama'}
                            </span>
                            <span className="admin-cat-pill">
                              {getCategoryLabelUz(art.category)}
                            </span>
                            {art.isSeed && (
                              <span className="admin-seed-pill">Boshlang‘ich</span>
                            )}
                          </div>
                          <strong className="admin-article-row-title">{art.title}</strong>
                          <code className="admin-article-row-slug">/maqolalar/{art.slug}</code>
                        </div>
                        <div className="admin-article-row-actions">
                          <button
                            type="button"
                            className="btn-3d-cream btn-compact"
                            onClick={() => handleEditArticle(art)}
                          >
                            Tahrirlash
                          </button>
                          <button
                            type="button"
                            className="btn-3d-cream btn-compact admin-delete-icon-btn"
                            aria-label={`${art.title} ni o‘chirish`}
                            disabled={saveBusy}
                            onClick={() => void handleDeleteArticle(art.slug)}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>

                {/* Article Editor */}
                <section className="admin-panel-card">
                  <div className="admin-panel-head">
                    <h2>{draft.isExisting ? 'Maqolani tahrirlash' : 'Yangi maqola yozish'}</h2>
                    <button
                      type="button"
                      className="btn-3d-cream btn-compact"
                      onClick={() => setPreviewMode((p) => !p)}
                    >
                      {previewMode ? 'Muharrirga qaytish' : 'Jonli ko‘rish'}
                    </button>
                  </div>

                  {articleMsg && (
                    <div
                      className={`feedback-banner ${
                        articleMsg.ok ? 'feedback-success' : 'feedback-gentle'
                      }`}
                    >
                      {articleMsg.text}
                    </div>
                  )}

                  {previewMode ? (
                    <div className="admin-preview-box">
                      <span className="article-category-chip">
                        {getCategoryLabelUz(draft.category)}
                      </span>
                      <h1 className="article-detail-title" style={{ marginTop: 8 }}>
                        {draft.title || 'Sarlavha kiritilmagan'}
                      </h1>
                      <p className="article-detail-lead">{draft.excerpt}</p>
                      <div
                        className={`article-detail-cover ${
                          coverMode === 'upload' && draft.coverUrl
                            ? 'article-detail-cover-photo'
                            : ''
                        }`}
                        style={{
                          backgroundColor: getCoverMeta(draft.coverKey).accentBg,
                          margin: '12px 0',
                        }}
                      >
                        <img
                          src={
                            coverMode === 'upload' && draft.coverUrl
                              ? draft.coverUrl
                              : getCoverMeta(draft.coverKey).imageSrc
                          }
                          alt={
                            coverMode === 'upload' && draft.coverUrl
                              ? draft.title || 'Yuklangan maqola muqovasi'
                              : getCoverMeta(draft.coverKey).altUz
                          }
                          className={
                            coverMode === 'upload' && draft.coverUrl
                              ? 'article-detail-cover-photo-img'
                              : 'article-detail-cover-img'
                          }
                          draggable={false}
                        />
                      </div>
                      <ArticleMarkdownBody body={draft.body} />
                    </div>
                  ) : (
                    <div className="admin-form-grid">
                      <label className="admin-field">
                        <span>Sarlavha (4–140 belgi)</span>
                        <input
                          type="text"
                          value={draft.title}
                          maxLength={140}
                          placeholder="Masalan: Bolani bo‘g‘inlab o‘qishga qanday o‘rgatish kerak?"
                          onChange={(e) => {
                            const nextTitle = e.target.value;
                            setDraft((prev) => ({
                              ...prev,
                              title: nextTitle,
                              slug: prev.slugTouched ? prev.slug : slugifyUzbekTitle(nextTitle),
                            }));
                          }}
                        />
                      </label>

                      <div className="admin-field-row-2">
                        <label className="admin-field">
                          <span>URL Slug</span>
                          <input
                            type="text"
                            value={draft.slug}
                            maxLength={80}
                            disabled={draft.isExisting}
                            placeholder="bolani-boginlab-oqishga-orgatish"
                            onChange={(e) =>
                              setDraft((prev) => ({
                                ...prev,
                                slug: e.target.value,
                                slugTouched: true,
                              }))
                            }
                          />
                        </label>

                        <label className="admin-field">
                          <span>Kategoriya</span>
                          <select
                            value={draft.category}
                            onChange={(e) =>
                              setDraft((prev) => ({
                                ...prev,
                                category: e.target.value as ArticleCategoryId,
                              }))
                            }
                          >
                            {ARTICLE_CATEGORIES.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.labelUz}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>

                      <div className="admin-cover-picker">
                        <div className="admin-cover-picker-head">
                          <span className="admin-cover-picker-label">Maqola muqovasi</span>
                          <div className="admin-cover-mode-tabs" role="tablist" aria-label="Muqova turi">
                            <button
                              type="button"
                              role="tab"
                              aria-selected={coverMode === 'preset'}
                              className={`admin-cover-mode-btn ${
                                coverMode === 'preset' ? 'admin-cover-mode-btn-active' : ''
                              }`}
                              onClick={() => {
                                playFeedbackChime('pop');
                                setCoverMode('preset');
                              }}
                            >
                              Tayyor illustratsiya
                            </button>
                            <button
                              type="button"
                              role="tab"
                              aria-selected={coverMode === 'upload'}
                              className={`admin-cover-mode-btn ${
                                coverMode === 'upload' ? 'admin-cover-mode-btn-active' : ''
                              }`}
                              onClick={() => {
                                playFeedbackChime('pop');
                                setCoverMode('upload');
                              }}
                            >
                              Rasm yuklash
                            </button>
                          </div>
                        </div>

                        {coverMode === 'preset' ? (
                          <div className="admin-cover-preset-row">
                            <div
                              className="admin-cover-thumb"
                              style={{ backgroundColor: getCoverMeta(draft.coverKey).accentBg }}
                            >
                              <img
                                src={getCoverMeta(draft.coverKey).imageSrc}
                                alt={getCoverMeta(draft.coverKey).altUz}
                                draggable={false}
                              />
                            </div>
                            <label className="admin-field" style={{ flex: 1 }}>
                              <span>Tayyor lokal .webp muqova</span>
                              <select
                                value={draft.coverKey}
                                onChange={(e) =>
                                  setDraft((prev) => ({
                                    ...prev,
                                    coverKey: e.target.value as ArticleCoverKey,
                                  }))
                                }
                              >
                                {Object.values(ARTICLE_COVER_CATALOG).map((cov) => (
                                  <option key={cov.key} value={cov.key}>
                                    {cov.labelUz}
                                  </option>
                                ))}
                              </select>
                            </label>
                          </div>
                        ) : (
                          <div className="admin-cover-upload-box">
                            <input
                              ref={coverFileInputRef}
                              type="file"
                              accept="image/jpeg,image/png,image/webp,image/avif"
                              className="admin-hidden-file-input"
                              onChange={handleCoverInputChange}
                            />
                            <div
                              className={`admin-cover-dropzone ${
                                coverDragOver ? 'admin-cover-dropzone-active' : ''
                              }`}
                              onDragOver={(e) => {
                                e.preventDefault();
                                setCoverDragOver(true);
                              }}
                              onDragLeave={() => setCoverDragOver(false)}
                              onDrop={handleCoverDrop}
                            >
                              {draft.coverUrl ? (
                                <div className="admin-cover-uploaded-preview">
                                  <img
                                    src={draft.coverUrl}
                                    alt={draft.title || 'Yuklangan muqova'}
                                    className="admin-cover-uploaded-img"
                                    draggable={false}
                                  />
                                  <div className="admin-cover-uploaded-actions">
                                    <button
                                      type="button"
                                      className="btn-3d-cream btn-compact btn-with-icon"
                                      disabled={coverUploadBusy}
                                      onClick={() => coverFileInputRef.current?.click()}
                                    >
                                      <Upload size={15} />
                                      <span>{coverUploadBusy ? 'Yuklanmoqda...' : 'Almashtirish'}</span>
                                    </button>
                                    <button
                                      type="button"
                                      className="btn-3d-cream btn-compact"
                                      disabled={coverUploadBusy}
                                      onClick={() => {
                                        playFeedbackChime('pop');
                                        setDraft((prev) => ({ ...prev, coverUrl: null }));
                                        setCoverMode('preset');
                                        setCoverUploadNote(null);
                                      }}
                                    >
                                      Olib tashlash
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <div className="admin-cover-dropzone-empty">
                                  <Upload size={22} color="#059669" />
                                  <p>
                                    Rasmni shu yerga tashlang yoki tanlang (JPG, PNG, WebP, AVIF ·
                                    5 MB gacha, avtomatik WebP siqiladi)
                                  </p>
                                  <button
                                    type="button"
                                    className="btn-3d-emerald btn-compact btn-with-icon"
                                    disabled={coverUploadBusy}
                                    onClick={() => coverFileInputRef.current?.click()}
                                  >
                                    <Upload size={15} />
                                    <span>{coverUploadBusy ? 'Siqilib yuklanmoqda...' : 'Rasm tanlash'}</span>
                                  </button>
                                </div>
                              )}
                            </div>

                            {coverUploadNote && (
                              <div
                                className={`feedback-banner ${
                                  coverUploadNote.ok ? 'feedback-success' : 'feedback-gentle'
                                }`}
                              >
                                {coverUploadNote.text}
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      <label className="admin-field">
                        <span>O‘qish vaqti (daqiqa)</span>
                        <input
                          type="number"
                          min={1}
                          max={30}
                          value={draft.readMinutes}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              readMinutes: Math.min(30, Math.max(1, Number(e.target.value) || 1)),
                            }))
                          }
                        />
                      </label>

                      <label className="admin-field">
                        <span>Qisqa tavsif (SEO description, 10–320 belgi)</span>
                        <textarea
                          rows={2}
                          maxLength={320}
                          value={draft.excerpt}
                          placeholder="Maqolaning 1–2 gaplik qisqa mazmuni..."
                          onChange={(e) =>
                            setDraft((prev) => ({ ...prev, excerpt: e.target.value }))
                          }
                        />
                      </label>

                      <label className="admin-field">
                        <span>Maqola matni (Markdown: ## sarlavha, - ro‘yxat, &gt; eslatma, **qalin**)</span>
                        <textarea
                          rows={12}
                          maxLength={25000}
                          value={draft.body}
                          placeholder="## Kirish&#10;Maqola matnini shu yerga yozing..."
                          onChange={(e) => {
                            const nextBody = e.target.value;
                            setDraft((prev) => ({
                              ...prev,
                              body: nextBody,
                              readMinutes: estimateMinutesFromText(nextBody),
                            }));
                          }}
                        />
                      </label>

                      <div className="admin-editor-actions">
                        <button
                          type="button"
                          className="btn-3d-emerald"
                          disabled={saveBusy}
                          onClick={() => void handleSaveArticle(true)}
                        >
                          {saveBusy ? 'Saqlanmoqda...' : 'Chop etish'}
                        </button>
                        <button
                          type="button"
                          className="btn-3d-cream"
                          disabled={saveBusy}
                          onClick={() => void handleSaveArticle(false)}
                        >
                          Qoralama sifatida saqlash
                        </button>
                      </div>
                    </div>
                  )}
                </section>
              </div>
            ) : (
              /* Promos Tab */
              <section className="admin-panel-card">
                <div className="admin-panel-head">
                  <h2>Promokodlarni boshqarish</h2>
                  <span className="admin-hint-badge">
                    <ShieldCheck size={14} />
                    <span>Botda ham: /promo KOD FOIZ</span>
                  </span>
                </div>

                <div className="admin-promo-create-row">
                  <input
                    type="text"
                    value={promoCodeInput}
                    maxLength={24}
                    placeholder="Masalan: YANGIYIL20"
                    aria-label="Promokod"
                    onChange={(e) => setPromoCodeInput(e.target.value.toUpperCase())}
                  />
                  <input
                    type="number"
                    min={1}
                    max={95}
                    value={promoPctInput}
                    aria-label="Chegirma foizi"
                    onChange={(e) => setPromoPctInput(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn-3d-emerald btn-compact"
                    disabled={promoBusy || !promoCodeInput.trim()}
                    onClick={() => void handleCreatePromo()}
                  >
                    Saqlash va yoqish
                  </button>
                </div>

                {promoMsg && (
                  <div
                    className={`feedback-banner ${
                      promoMsg.ok ? 'feedback-success' : 'feedback-gentle'
                    }`}
                  >
                    {promoMsg.text}
                  </div>
                )}

                {promos.length === 0 ? (
                  <p className="muted-text" style={{ margin: '8px 0 0' }}>
                    Hozircha promokodlar yo‘q. Yuqoridan yangi kod yarating.
                  </p>
                ) : (
                  <div className="admin-promo-list">
                    {promos.map((p) => (
                      <div key={p.code} className="admin-promo-row">
                        <div className="admin-promo-row-main">
                          <span
                            className={`admin-status-pill ${
                              p.active ? 'admin-status-live' : 'admin-status-draft'
                            }`}
                          >
                            {p.active ? 'Faol' : 'O‘chiq'}
                          </span>
                          <code className="admin-promo-code">{p.code}</code>
                          <strong>-{p.discountPercent}%</strong>
                          <span className="muted-text">{p.usesCount} marta ishlatilgan</span>
                        </div>
                        <button
                          type="button"
                          className={`btn-compact ${p.active ? 'btn-3d-cream' : 'btn-3d-emerald'}`}
                          disabled={promoBusy}
                          onClick={() => void handleTogglePromo(p)}
                        >
                          {p.active ? 'O‘chirish' : 'Yoqish'}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
