import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { DYNAMIC_WORD_POOL } from '../data/curriculum';
import { BookOpen, Compass, Mic, Sparkles, Volume2 } from './Icons';
import { CloseIcon } from './Icons';
import { createLegalLinkHandler, LEGAL_PATHS, type LegalKind } from './LegalScreen';
import {
  ARTICLES_BASE_PATH,
  createArticlesLinkHandler,
} from '../logic/articles';
import {
  createStoriesLinkHandler,
  STORIES_BASE_PATH,
} from '../logic/stories';
import {
  createSubscriptionLinkHandler,
  SUBSCRIPTION_PRIMARY_PATH,
} from './SubscriptionScreen';
import { StorybookBackdrop } from './StorybookBackdrop';
import { playAudioClip, playFeedbackChime, stopActiveAudio } from '../utils/audioRecorder';

interface WelcomeScreenProps {
  onStartFree: () => void;
  onTryNow: () => void;
  onLogin: () => void;
  onOpenParents: () => void;
  onOpenFeedback?: () => void;
  onOpenLegal?: (kind: LegalKind) => void;
  onOpenSubscription?: () => void;
  onOpenArticles?: (slug?: string) => void;
  onOpenStories?: (slug?: string) => void;
  hasActiveSession?: boolean;
  onReturnToMap?: () => void;
}

type InfoModalTopic = 'games' | 'about' | 'method' | null;

const FLOATING_TILES = [
  { letter: 'A', audio: '/audio/letter_a.mp3', className: 'welcome-cube-a' },
  { letter: "O‘", audio: '/audio/letter_o_apostrophe.mp3', className: 'welcome-cube-oap' },
  { letter: 'K', audio: '/audio/letter_k.mp3', className: 'welcome-cube-k' },
  { letter: 'B', audio: '/audio/letter_b.mp3', className: 'welcome-cube-b' },
] as const;

const WELCOME_FAQS = [
  {
    q: 'ZukkoKids nima va necha yoshli bolalar uchun?',
    a: 'ZukkoKids — 5–7 yoshli bolalarni maktabga tayyorlash uchun yaratilgan o‘zbekcha interaktiv o‘qish o‘yini. Zukko tulki qahramoni bilan bolalar 1-sinf «Alifbe» ketma-ketligida harflar, bo‘g‘inlar va ravon o‘qishni o‘yin orqali o‘rganadi.',
  },
  {
    q: 'Bola o‘zbek alifbosi va bo‘g‘inlab o‘qishni qanday o‘rganadi?',
    a: 'Mashqlar 3 bosqichda o‘tadi: avval bo‘g‘in konstruktori, pufakchalar va «So‘z ovchisi» bilan so‘z yig‘iladi, so‘ng bo‘g‘inlab o‘qiladi va yakunda ovozli AI yoki rasmli tekshiruv orqali mustaqil o‘qish mustahkamlanadi.',
  },
  {
    q: 'O‘yin bepulmi va telefonga o‘rnatish mumkinmi?',
    a: '1-olam va 29 harfli alifbo mutlaqo bepul — ro‘yxatdan o‘tmasdan darhol sinab ko‘rish mumkin. Barcha 5 ta olam va cheksiz kunlik mashqlar uchun qulay tariflar mavjud. Ilova PWA texnologiyasida ishlaydi — uni Android va iPhone telefonlarining bosh ekraniga o‘rnatish mumkin.',
  },
  {
    q: 'Ota-ona bolaning natijalarini qayerdan ko‘radi?',
    a: 'PIN-kod bilan himoyalangan «Ota-ona kuzatuvi» bo‘limida mustaqil o‘qilgan so‘zlar, ko‘p qiynalgan harflar, o‘qish tezligi, kunlik ekran vaqti chegarasi va @zukkokidsuz_bot orqali kunlik eslatmalarni boshqarish mumkin.',
  },
  {
    q: 'Farzandim hali harflarni bilmasa ham boshlay oladimi?',
    a: 'Albatta! Alohida «O‘zbek alifbosi» (29 ta harf + tutuq belgisi) bo‘limida bola har bir harfning tovushi va rasmini eshitib o‘rganadi, so‘ng 1-olamdan oddiy bo‘g‘inli so‘zlar bilan asta-sekin boshlaydi.',
  },
] as const;

export function WelcomeScreen({
  onStartFree,
  onTryNow,
  onLogin,
  onOpenParents,
  onOpenFeedback,
  onOpenLegal,
  onOpenSubscription,
  onOpenArticles,
  onOpenStories,
  hasActiveSession = false,
  onReturnToMap,
}: WelcomeScreenProps) {
  const [infoTopic, setInfoTopic] = useState<InfoModalTopic>(null);
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    return () => {
      stopActiveAudio();
    };
  }, []);

  return (
    <div className="welcome-page-shell">
      <StorybookBackdrop />

      <header className="welcome-header">
        <div className="welcome-brand">
          <img src="/images/logo.webp" alt="ZukkoKids" className="brand-logo-img" draggable={false} />
        </div>

        <nav className="welcome-nav-links" aria-label="Asosiy ma’lumot">
          <button
            type="button"
            className="welcome-nav-link"
            onClick={() => {
              playFeedbackChime('pop');
              setInfoTopic('games');
            }}
          >
            O‘yinlar
          </button>
          <button
            type="button"
            className="welcome-nav-link"
            onClick={() => {
              playFeedbackChime('pop');
              setInfoTopic('about');
            }}
          >
            Biz haqimizda
          </button>
          <button
            type="button"
            className="welcome-nav-link"
            onClick={() => {
              playFeedbackChime('pop');
              setInfoTopic('method');
            }}
          >
            Usulimiz
          </button>
          <a
            href={SUBSCRIPTION_PRIMARY_PATH}
            className="welcome-nav-link welcome-nav-link-anchor"
            onClick={createSubscriptionLinkHandler(onOpenSubscription, () =>
              playFeedbackChime('pop'),
            )}
          >
            Tariflar
          </a>
          <a
            href={ARTICLES_BASE_PATH}
            className="welcome-nav-link welcome-nav-link-anchor"
            onClick={createArticlesLinkHandler(onOpenArticles, undefined, () =>
              playFeedbackChime('pop'),
            )}
          >
            Maqolalar
          </a>
          <a
            href={STORIES_BASE_PATH}
            className="welcome-nav-link welcome-nav-link-anchor"
            onClick={createStoriesLinkHandler(onOpenStories, undefined, () =>
              playFeedbackChime('pop'),
            )}
          >
            Ertaklar
          </a>
        </nav>

        <div className="welcome-header-actions">
          {hasActiveSession && onReturnToMap ? (
            <button
              type="button"
              className="btn-3d-emerald btn-compact"
              onClick={() => {
                playFeedbackChime('pop');
                onReturnToMap();
              }}
            >
              Xaritaga qaytish
            </button>
          ) : (
            <button
              type="button"
              className="welcome-login-link"
              onClick={() => {
                playFeedbackChime('pop');
                onLogin();
              }}
            >
              Kirish
            </button>
          )}
          <button
            type="button"
            className="welcome-parent-pill btn-3d-cream"
            onClick={() => {
              playFeedbackChime('pop');
              onOpenParents();
            }}
          >
            Ota-onalar uchun
          </button>
        </div>
      </header>

      <main className="welcome-hero">
        <motion.section
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 260, damping: 24 }}
          className="welcome-hero-copy"
        >
          <span className="welcome-age-pill">
            <span>5–7 yoshli bolalar uchun</span>
            <Sparkles size={16} />
          </span>

          <h1 className="welcome-headline">
            O‘qishni o‘yin orqali o‘rganamiz!
          </h1>

          <p className="welcome-subheadline">
            Zukko tulki bilan o‘zbek alifbosi, harflar va bo‘g‘inlab ravon o‘qish sarguzashti
          </p>

          <div className="welcome-cta-row">
            <motion.button
              type="button"
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.97 }}
              className="btn-3d-emerald welcome-btn-start"
              onClick={() => {
                playFeedbackChime('pop');
                onTryNow();
              }}
            >
              <span>Bepul boshlash</span>
              <img
                src="/images/zukko.webp"
                alt=""
                aria-hidden="true"
                className="welcome-cta-fox"
                draggable={false}
              />
            </motion.button>

            <motion.button
              type="button"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.97 }}
              className="btn-3d-cream welcome-btn-try"
              onClick={() => {
                playFeedbackChime('pop');
                onStartFree();
              }}
            >
              Ro‘yxatdan o‘tish
            </motion.button>
          </div>

          <p className="welcome-instant-note">Ro‘yxatdan o‘tmasdan darhol sinab ko‘rish mumkin</p>

          <div className="welcome-feature-pills">
            <span className="welcome-feature-pill">
              <span className="feature-icon-badge badge-sky">
                <Compass size={16} />
              </span>
              <span>5 ta olam</span>
            </span>
            <span className="welcome-feature-pill">
              <span className="feature-icon-badge badge-orange">
                <Mic size={16} />
              </span>
              <span>Ovozli tekshiruv</span>
            </span>
            <span className="welcome-feature-pill">
              <span className="feature-icon-badge badge-emerald">
                <BookOpen size={16} />
              </span>
              <span>{DYNAMIC_WORD_POOL.length} ta so‘z</span>
            </span>
          </div>
        </motion.section>

        <motion.section
          initial={{ opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ type: 'spring', stiffness: 220, damping: 22, delay: 0.08 }}
          className="welcome-hero-visual"
          aria-label="Zukko tulki bilan o‘yin namoyishi"
        >
          <div className="welcome-visual-halo" aria-hidden="true" />
          <div className="welcome-dots-grid welcome-dots-top" aria-hidden="true" />
          <div className="welcome-dots-grid welcome-dots-bottom" aria-hidden="true" />

          <motion.img
            src="/images/zukko.webp"
            alt="Zukko Tulki maskoti"
            className="welcome-mascot-hero"
            draggable={false}
            animate={prefersReducedMotion ? undefined : { y: [0, -9, 0] }}
            transition={
              prefersReducedMotion
                ? undefined
                : { duration: 3.2, repeat: Infinity, ease: 'easeInOut' }
            }
          />

          {FLOATING_TILES.map((tile, idx) => (
            <motion.button
              key={tile.letter}
              type="button"
              aria-label={`${tile.letter} harf tovushini eshitish`}
              className={`welcome-float-cube ${tile.className}`}
              animate={
                prefersReducedMotion ? undefined : { y: [0, idx % 2 === 0 ? -7 : 7, 0] }
              }
              transition={
                prefersReducedMotion
                  ? undefined
                  : { duration: 2.8 + idx * 0.35, repeat: Infinity, ease: 'easeInOut' }
              }
              whileHover={{ scale: 1.12 }}
              whileTap={{ scale: 0.92 }}
              onClick={() => {
                playFeedbackChime('marimba');
                void playAudioClip(tile.audio);
              }}
            >
              {tile.letter}
            </motion.button>
          ))}

          <motion.button
            type="button"
            className="welcome-audio-pill welcome-audio-pill-right"
            animate={prefersReducedMotion ? undefined : { y: [0, -5, 0] }}
            transition={
              prefersReducedMotion
                ? undefined
                : { duration: 3.1, repeat: Infinity, ease: 'easeInOut' }
            }
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.96 }}
            onClick={() => {
              playFeedbackChime('pop');
              void playAudioClip('/audio/sound_kitob.mp3', 'Kitob');
            }}
          >
            <span className="syllable-pill-text">KI-TOB</span>
            <span className="syllable-pill-speaker">
              <Volume2 size={16} />
            </span>
          </motion.button>

          <motion.button
            type="button"
            className="welcome-audio-pill welcome-audio-pill-left"
            animate={prefersReducedMotion ? undefined : { y: [0, 5, 0] }}
            transition={
              prefersReducedMotion
                ? undefined
                : { duration: 3.4, repeat: Infinity, ease: 'easeInOut' }
            }
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.96 }}
            onClick={() => {
              playFeedbackChime('pop');
              void playAudioClip('/audio/sound_ona.mp3', 'Ona');
            }}
          >
            <span className="syllable-pill-text">O-NA</span>
            <span className="syllable-pill-speaker">
              <Volume2 size={16} />
            </span>
          </motion.button>
        </motion.section>
      </main>

      <section className="welcome-seo-sections" aria-label="ZukkoKids haqida batafsil">
        <div className="welcome-how-section">
          <h2 className="welcome-section-heading">ZukkoKids qanday o‘rgatadi?</h2>
          <div className="welcome-how-grid">
            <article className="welcome-how-card">
              <span className="welcome-how-step">1</span>
              <h3>29 ta harf va tovush</h3>
              <p>
                O‘zbek lotin alifbosidagi barcha 29 harf va tutuq belgisi (’) rasm hamda jonli
                tovush orqali mustahkamlanadi.
              </p>
            </article>
            <article className="welcome-how-card">
              <span className="welcome-how-step">2</span>
              <h3>Bo‘g‘inlab o‘qish o‘yinlari</h3>
              <p>
                Bo‘g‘in konstruktori, pufakchalar va «So‘z ovchisi» mashqlari 1-sinf «Alifbe»
                ketma-ketligida so‘z tuzishni o‘rgatadi.
              </p>
            </article>
            <article className="welcome-how-card">
              <span className="welcome-how-step">3</span>
              <h3>Ovozli AI va ota-ona kuzatuvi</h3>
              <p>
                Bolaning o‘qishi ovozli AI yoki rasmli tekshiruvda baholanadi, ota-ona panelida esa
                o‘sish va qiynalgan harflar ko‘rinadi.
              </p>
            </article>
          </div>
        </div>

        <section id="faq" className="welcome-faq-section" aria-labelledby="welcome-faq-heading">
          <h2 id="welcome-faq-heading" className="welcome-section-heading">
            Ko‘p so‘raladigan savollar
          </h2>
          <div className="welcome-faq-list">
            {WELCOME_FAQS.map((item, idx) => (
              <details key={item.q} className="welcome-faq-item" open={idx === 0}>
                <summary className="welcome-faq-summary">
                  <span>{item.q}</span>
                  <svg
                    className="welcome-faq-chevron"
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </summary>
                <div className="welcome-faq-answer">
                  <p>{item.a}</p>
                </div>
              </details>
            ))}
          </div>
        </section>
      </section>

      <AnimatePresence>
        {infoTopic && (
          <div
            className="modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="welcome-info-title"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 14 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 10 }}
              className="modal-card welcome-info-modal"
            >
              <div className="modal-header-row">
                <h2 id="welcome-info-title" className="modal-title">
                  {infoTopic === 'games'
                    ? '5 ta O‘qish Olami va O‘yinlar'
                    : infoTopic === 'about'
                      ? 'ZukkoKids haqida'
                      : '3 bosqichli ravon o‘qish usuli'}
                </h2>
                <button
                  type="button"
                  className="btn-circle-close"
                  onClick={() => {
                    playFeedbackChime('pop');
                    setInfoTopic(null);
                  }}
                  aria-label="Yopish"
                >
                  <CloseIcon size={18} />
                </button>
              </div>

              {infoTopic === 'games' && (
                <ul className="welcome-info-list">
                  <li>
                    <strong>Bo‘g‘in konstruktori va Pufakchalar:</strong> Bolalar bo‘g‘inlarni birlashtirib so‘z yasaydi.
                  </li>
                  <li>
                    <strong>So‘z ovchisi:</strong> Rasmga mos bo‘g‘inli so‘zni topib, ovoz chiqarib o‘qiydi.
                  </li>
                  <li>
                    <strong>29 ta harf + tutuq belgisi:</strong> O‘zbek lotin alifbosini tovush va rasm bilan mustahkamlaydi.
                  </li>
                </ul>
              )}

              {infoTopic === 'about' && (
                <p className="welcome-info-copy">
                  ZukkoKids — 5–7 yoshli bolalarga 1-sinf «Alifbe» ketma-ketligida harflardan bo‘g‘inga va ravon
                  o‘qishga o‘tishda yordam beruvchi o‘zbekcha interaktiv ta’lim o‘yini.
                </p>
              )}

              {infoTopic === 'method' && (
                <ol className="welcome-info-list">
                  <li>
                    <strong>1-bosqich — Qurish:</strong> Bo‘g‘inlar va harf bloklari bilan so‘zni yig‘ish.
                  </li>
                  <li>
                    <strong>2-bosqich — Bo‘g‘inlab o‘qish:</strong> Bo‘g‘inlarni ketma-ket eshitib va rasmga moslab
                    o‘qish.
                  </li>
                  <li>
                    <strong>3-bosqich — Mustaqil imtihon:</strong> Rasmsiz mustaqil o‘qish (ovozli yoki 4 rasmli tekshiruv).
                  </li>
                </ol>
              )}

              <button
                type="button"
                className="btn-3d-emerald"
                style={{ width: '100%' }}
                onClick={() => {
                  playFeedbackChime('pop');
                  setInfoTopic(null);
                  onTryNow();
                }}
              >
                Bepul boshlash
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <footer className="welcome-beta-footer">
        <span>ZukkoKids</span>
        {onOpenFeedback && (
          <button
            type="button"
            className="beta-feedback-link"
            onClick={() => {
              playFeedbackChime('pop');
              onOpenFeedback();
            }}
          >
            Fikr va taklif qoldirish
          </button>
        )}
        <span className="legal-links-inline">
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
            href={ARTICLES_BASE_PATH}
            onClick={createArticlesLinkHandler(onOpenArticles, undefined, () =>
              playFeedbackChime('pop'),
            )}
          >
            Maqolalar
          </a>
          <span aria-hidden="true">·</span>
          <a
            href={STORIES_BASE_PATH}
            onClick={createStoriesLinkHandler(onOpenStories, undefined, () =>
              playFeedbackChime('pop'),
            )}
          >
            Ertaklar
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
        </span>
      </footer>
    </div>
  );
}
