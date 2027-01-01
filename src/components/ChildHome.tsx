import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  COMING_SOON_SYLLABLE_FOREST,
  DYNAMIC_WORD_POOL,
  READING_WORLDS,
  type ReadingWorld,
} from '../data/curriculum';
import { WORLD0_META } from '../data/world0Curriculum';
import type { ScreenTimeStatus } from '../logic/wordPoolEngine';
import { ZUKKO_SLEEPY_ASSET } from '../logic/softCap';
import { isWorldLockedForUser } from '../logic/subscription';
import { resolveRaceWorldId } from '../logic/trainRaceEngine';
import {
  normalizeWorld0Progress,
  type World0ProgressState,
} from '../logic/world0Engine';
import {
  playFeedbackChime,
  playInstructionAudio,
  playInstructionAutoOnEntry,
  preloadAudioUrls,
} from '../utils/audioRecorder';
import { GamesHubModal } from './games/GamesHubModal';
import { CloseIcon, Gamepad2, Lock, Play, Sparkles, Volume2 } from './Icons';
import { WorldIslandArt } from './WorldIslandArt';

interface ChildHomeProps {
  childName: string;
  seenWordIds: string[];
  activeWorldId: number;
  world0Active?: boolean;
  world0Progress?: World0ProgressState;
  screenTime: ScreenTimeStatus;
  hasActiveSubscription?: boolean;
  onLockedWorldTap?: (worldId: 1 | 2 | 3 | 4 | 5) => void;
  onStartWorld0?: () => void;
  onStartWorldRound: (worldId: 1 | 2 | 3 | 4 | 5) => void;
  onStartTrainRace?: (worldId: 1 | 2 | 3 | 4) => void;
  onStartZukkoMistake?: (worldId: 1 | 2 | 3 | 4) => void;
  onStartMemoryMatch?: (worldId: 1 | 2 | 3 | 4) => void;
  onStartLetterIsland?: () => void;
  onOpenStories?: () => void;
  onRequestParentBonus?: () => void;
  onOpenAlphabetRecall: () => void;
}

const SHORT_WORLD_TITLES: Record<1 | 2 | 3 | 4 | 5, string> = {
  1: 'Ilk bo‘g‘inlar o‘rmoni',
  2: 'Chaqqon so‘zlar vodiysi',
  3: 'Sirli harf birikmalari',
  4: 'Ravon kitobxon qal’asi',
  5: 'Qisqa gaplar olami',
};

/**
 * Formats the 1-line child-first greeting.
 * Generic/mascot defaults (`''`, `'Zukko'`, `'Zukko Tulki'`) omit the name so Zukko never greets itself.
 */
export function formatChildGreeting(childName: string): string {
  const trimmed = childName.trim();
  const lower = trimmed.toLowerCase();
  if (!trimmed || lower === 'zukko' || lower === 'zukko tulki') {
    return 'Keling, o‘qiymiz!';
  }
  return `Salom, ${trimmed}! Keling, o‘qiymiz!`;
}

export function ChildHome({
  childName,
  seenWordIds,
  activeWorldId,
  world0Active = false,
  world0Progress,
  screenTime,
  hasActiveSubscription = false,
  onLockedWorldTap,
  onStartWorld0,
  onStartWorldRound,
  onStartTrainRace,
  onStartZukkoMistake,
  onStartMemoryMatch,
  onStartLetterIsland,
  onOpenStories,
  onRequestParentBonus,
  onOpenAlphabetRecall,
}: ChildHomeProps) {
  const seenSet = new Set(seenWordIds);
  const normWorld0 = normalizeWorld0Progress(world0Progress);
  const activeWorld: ReadingWorld =
    READING_WORLDS.find((w) => w.worldId === activeWorldId) ?? READING_WORLDS[0]!;
  const hasStartedBefore =
    seenWordIds.length > 0 || normWorld0.completedLessonIds.length > 0;
  const greetingText = formatChildGreeting(childName);

  const [forestInfoOpen, setForestInfoOpen] = useState(false);
  const [gamesHubOpen, setGamesHubOpen] = useState(false);
  const activeWorldBtnRef = useRef<HTMLButtonElement | null>(null);

  const handlePlayGreeting = () => {
    void playInstructionAudio(
      screenTime.isLimitReached ? 'instr_home_sleep' : 'instr_home_welcome',
    );
  };

  useEffect(() => {
    void preloadAudioUrls([
      '/audio/instr_home_welcome.mp3',
      '/audio/instr_home_sleep.mp3',
      '/audio/bismillah.mp3',
      '/audio/instr_alpha_chart.mp3',
    ]);
  }, []);

  useEffect(() => {
    const key = screenTime.isLimitReached ? 'instr_home_sleep' : 'instr_home_welcome';
    return playInstructionAutoOnEntry(key);
  }, [screenTime.isLimitReached]);

  // Smoothly focus/scroll the active world into comfortable view on mount or active-world change
  useEffect(() => {
    if (screenTime.isLimitReached) return;
    const el = activeWorldBtnRef.current;
    if (!el || typeof el.scrollIntoView !== 'function') return;
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const rect = el.getBoundingClientRect();
    const vh = typeof window !== 'undefined' ? window.innerHeight : 740;
    const outsideComfortBand = rect.top < 88 || rect.bottom > vh - 148;
    if (outsideComfortBand) {
      el.scrollIntoView({
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
        block: 'center',
      });
    }
  }, [activeWorld.worldId, world0Active, screenTime.isLimitReached]);

  const renderWorld0Node = () => {
    const doneCount = normWorld0.completedLessonIds.length;
    const isSelected = Boolean(world0Active && onStartWorld0);
    const pointerLabel = doneCount > 0 ? 'DAVOM ET' : 'BOSHLASH';

    return (
      <motion.button
        key="world-0"
        ref={isSelected ? activeWorldBtnRef : undefined}
        type="button"
        initial={{ opacity: 0, y: 14, scale: 0.94 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ delay: 0, type: 'spring', stiffness: 280, damping: 22 }}
        whileHover={{ y: -4, scale: isSelected ? 1.03 : 1.02 }}
        whileTap={{ scale: 0.96 }}
        className={`world-card island-node island-pos-0 island-side-left ${
          isSelected ? 'island-node-active' : 'island-node-inactive'
        }`}
        aria-current={isSelected ? 'step' : undefined}
        onClick={() => {
          playFeedbackChime('pop');
          if (onStartWorld0) {
            onStartWorld0();
            return;
          }
          onStartWorldRound(1);
        }}
        aria-label={`0-olam: ${WORLD0_META.shortTitleUz} (${doneCount}/${WORLD0_META.totalLessons} dars)`}
      >
        <div className="island-art-wrap">
          {isSelected && (
            <span className="island-start-pill" aria-hidden="true">
              {pointerLabel}
            </span>
          )}
          <WorldIslandArt worldId={0} />
          <span
            className={`island-number-badge ${isSelected ? 'island-badge-active' : ''}`}
            aria-hidden="true"
          >
            0
          </span>
        </div>

        <div className="island-meta-col">
          <span className="island-olam-heading">0-olam</span>
          <span className="island-olam-sub">{WORLD0_META.shortTitleUz}</span>
          <span className="island-progress-pill">
            {doneCount}/{WORLD0_META.totalLessons} dars
          </span>
        </div>
      </motion.button>
    );
  };

  const renderIslandNode = (world: ReadingWorld, idx: number, placementClass: string) => {
    const itemsInWorld = DYNAMIC_WORD_POOL.filter((item) => item.worldId === world.worldId);
    const readCount = itemsInWorld.filter((item) => seenSet.has(item.id)).length;
    const isLocked = isWorldLockedForUser(world.worldId, hasActiveSubscription);
    const isSelected = !world0Active && !isLocked && world.worldId === activeWorld.worldId;
    const pointerLabel = hasStartedBefore ? 'DAVOM ET' : 'BOSHLASH';
    const sideClass = world.worldId % 2 === 0 ? 'island-side-left' : 'island-side-right';

    return (
      <motion.button
        key={world.worldId}
        ref={isSelected ? activeWorldBtnRef : undefined}
        type="button"
        initial={{ opacity: 0, y: 14, scale: 0.94 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ delay: idx * 0.05, type: 'spring', stiffness: 280, damping: 22 }}
        whileHover={{ y: -4, scale: isSelected ? 1.03 : 1.02 }}
        whileTap={{ scale: 0.96 }}
        className={`world-card island-node ${placementClass} ${sideClass} ${
          isLocked
            ? 'island-node-locked'
            : isSelected
              ? 'island-node-active'
              : 'island-node-inactive'
        }`}
        aria-current={isSelected ? 'step' : undefined}
        onClick={() => {
          playFeedbackChime('pop');
          if (isLocked && onLockedWorldTap) {
            onLockedWorldTap(world.worldId);
            return;
          }
          onStartWorldRound(world.worldId);
        }}
        aria-label={`${world.worldId}-olam: ${SHORT_WORLD_TITLES[world.worldId]}${
          isLocked ? ' (qulflangan)' : ` (${readCount}/${itemsInWorld.length})`
        }`}
      >
        <div className="island-art-wrap">
          {isSelected && (
            <span className="island-start-pill" aria-hidden="true">
              {pointerLabel}
            </span>
          )}
          <WorldIslandArt worldId={world.worldId} />
          {isLocked ? (
            <span className="island-lock-badge" aria-hidden="true">
              <Lock size={12} strokeWidth={2.5} />
            </span>
          ) : (
            <span
              className={`island-number-badge ${isSelected ? 'island-badge-active' : ''}`}
              aria-hidden="true"
            >
              {world.worldId}
            </span>
          )}
        </div>

        <div className="island-meta-col">
          <span className="island-olam-heading">{world.worldId}-olam</span>
          <span className="island-olam-sub">{SHORT_WORLD_TITLES[world.worldId]}</span>
          <span className="island-progress-pill">
            {isLocked ? 'Yopiq' : `${readCount}/${itemsInWorld.length} so‘z`}
          </span>
        </div>
      </motion.button>
    );
  };

  if (screenTime.isLimitReached) {
    const sleepGreeting =
      childName.trim() && childName.trim().toLowerCase() !== 'zukko'
        ? `Barakalla, ${childName.trim()}! Bugungi mashqni a’lo bajarding! Endi ko‘zlarimiz dam olsin.`
        : 'Barakalla! Bugungi mashqni a’lo bajarding! Endi ko‘zlarimiz dam olsin.';

    return (
      <div className="child-home child-home-sleep">
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="sleep-hero-card"
        >
          <div className="sleep-zukko-wrap">
            <img
              src={ZUKKO_SLEEPY_ASSET}
              alt="Uxlayotgan Zukko"
              className="sleep-zukko-img"
              draggable={false}
            />
          </div>

          <div className="zukko-speech-bubble home-greeting-bubble" style={{ margin: '0 auto' }}>
            <span className="zukko-speech-text">{sleepGreeting}</span>
            <button
              type="button"
              className="btn-bubble-audio"
              onClick={handlePlayGreeting}
              aria-label="Gapni qayta eshitish"
              title="Eshitish"
            >
              <Volume2 size={18} strokeWidth={2.5} />
            </button>
          </div>

          <div className="sleep-actions-row">
            <button
              type="button"
              className="btn-3d-cream btn-hear-child"
              onClick={() => {
                playFeedbackChime('pop');
                onOpenAlphabetRecall();
              }}
            >
              Harflarni takrorlash (29 harf + ’)
            </button>
            {onRequestParentBonus && (
              <button
                type="button"
                className="btn-3d-emerald btn-with-icon"
                onClick={() => {
                  playFeedbackChime('pop');
                  onRequestParentBonus();
                }}
              >
                <Lock size={16} />
                <span>Ota-ona (+5 daqiqa)</span>
              </button>
            )}
          </div>
        </motion.section>
      </div>
    );
  }

  return (
    <div className="child-home-shell">
      {/* Compact 1-Row Spoken Greeting Bar */}
      <div className="child-home-greeting-bar" role="region" aria-label="Zukko salomi">
        <span className="child-home-greeting-text">{greetingText}</span>
        <button
          type="button"
          className="child-home-greeting-audio-btn btn-bubble-audio"
          onClick={handlePlayGreeting}
          aria-label="Salomni qayta eshitish"
          title="Eshitish"
        >
          <Volume2 size={20} strokeWidth={2.5} aria-hidden="true" />
        </button>
      </div>

      {/* Hero 5-World Adventure Map + Tez kunda Syllable Forest (70%+ of screen) */}
      <section className="child-home-map-stage" aria-label="O‘qish olamlari xaritasi">
        <div className="home-map-stack">
          <div className="adventure-map-board adventure-map-vertical">
            {/* Winding golden dotted vertical Duolingo S-trail connecting 0 -> 1 -> 2 -> 3 -> 4 -> 5 */}
            <svg
              className="adventure-trail-svg"
              viewBox="0 0 460 1000"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <path
                d="M 120 108 C 120 185, 340 195, 340 272 C 340 349, 120 359, 120 436 C 120 513, 340 523, 340 600 C 340 677, 120 687, 120 764 C 120 841, 340 851, 340 928"
                fill="none"
                stroke="#FDE68A"
                strokeWidth="12"
                strokeLinecap="round"
                strokeDasharray="16 18"
              />
              <path
                d="M 120 108 C 120 185, 340 195, 340 272 C 340 349, 120 359, 120 436 C 120 513, 340 523, 340 600 C 340 677, 120 687, 120 764 C 120 841, 340 851, 340 928"
                fill="none"
                stroke="#F59E0B"
                strokeOpacity="0.45"
                strokeWidth="4"
                strokeLinecap="round"
                strokeDasharray="16 18"
              />
              {[
                { cx: 230, cy: 190 },
                { cx: 230, cy: 354 },
                { cx: 230, cy: 518 },
                { cx: 230, cy: 682 },
                { cx: 230, cy: 846 },
              ].map((pt, i) => (
                <g key={i} className="adventure-trail-star" transform={`translate(${pt.cx - 10}, ${pt.cy - 10})`}>
                  <path
                    d="M10 1.4L12.4 6.5L18 7.3L14 11.2L14.9 16.7L10 14.1L5.1 16.7L6 11.2L2 7.3L7.6 6.5L10 1.4Z"
                    fill="#FBBF24"
                    stroke="#D97706"
                    strokeWidth="1.6"
                    strokeLinejoin="round"
                  />
                </g>
              ))}
            </svg>

            <div className="adventure-islands-grid adventure-vertical-path">
              <div className="adventure-path-row path-row-left">
                {renderWorld0Node()}
              </div>
              <div className="adventure-path-row path-row-right">
                {READING_WORLDS[0] && renderIslandNode(READING_WORLDS[0], 1, 'island-pos-1')}
              </div>
              <div className="adventure-path-row path-row-left">
                {READING_WORLDS[1] && renderIslandNode(READING_WORLDS[1], 2, 'island-pos-2')}
              </div>
              <div className="adventure-path-row path-row-right">
                {READING_WORLDS[2] && renderIslandNode(READING_WORLDS[2], 3, 'island-pos-3')}
              </div>
              <div className="adventure-path-row path-row-left">
                {READING_WORLDS[3] && renderIslandNode(READING_WORLDS[3], 4, 'island-pos-4')}
              </div>
              <div className="adventure-path-row path-row-right">
                {READING_WORLDS[4] && renderIslandNode(READING_WORLDS[4], 5, 'island-pos-5')}
              </div>
            </div>
          </div>

          {/* Separate "Bo‘g‘inlashni o‘rgatish" Forest Island (Tez kunda) */}
          <div className="syllable-forest-dock">
            <motion.button
              type="button"
              whileHover={{ y: -3, scale: 1.02 }}
              whileTap={{ scale: 0.97 }}
              className="island-node island-node-coming-soon"
              onClick={() => {
                playFeedbackChime('pop');
                setForestInfoOpen(true);
              }}
              aria-label={`${COMING_SOON_SYLLABLE_FOREST.titleUz} — ${COMING_SOON_SYLLABLE_FOREST.badgeUz}`}
            >
              <div className="island-art-wrap island-art-forest">
                <WorldIslandArt worldId="syllable_forest" />
                <span className="island-coming-soon-badge">
                  <Sparkles size={12} aria-hidden="true" />
                  <span>{COMING_SOON_SYLLABLE_FOREST.badgeUz}</span>
                </span>
              </div>
              <span className="island-olam-heading">{COMING_SOON_SYLLABLE_FOREST.titleUz}</span>
              <span className="island-olam-sub">{COMING_SOON_SYLLABLE_FOREST.subtitleUz}</span>
            </motion.button>
          </div>
        </div>
      </section>

      {/* Unified Child-First Bottom Action Dock (Mobile: 2 rows, Desktop: 1.65fr 1fr row) */}
      <div className="child-home-action-dock" role="region" aria-label="Asosiy tugmalar">
        <div className="child-home-action-grid">
          <motion.button
            type="button"
            whileHover={{ scale: 1.015 }}
            whileTap={{ scale: 0.97 }}
            className="btn-3d-emerald btn-continue-big child-home-primary-cta"
            onClick={() => {
              playFeedbackChime('pop');
              if (world0Active && onStartWorld0) {
                onStartWorld0();
                return;
              }
              onStartWorldRound(activeWorld.worldId);
            }}
          >
            <Play size={22} fill="currentColor" aria-hidden="true" />
            <span>{hasStartedBefore ? 'Davom etamiz!' : 'O‘yinni boshlash!'}</span>
          </motion.button>

          <motion.button
            type="button"
            whileHover={{ scale: 1.015 }}
            whileTap={{ scale: 0.97 }}
            className="btn-3d-gold child-home-games-btn btn-with-icon"
            onClick={() => {
              playFeedbackChime('pop');
              setGamesHubOpen(true);
            }}
          >
            <Gamepad2 size={22} strokeWidth={2.4} aria-hidden="true" />
            <span>O‘yinlar</span>
          </motion.button>
        </div>
      </div>

      {/* Illustrated & Voiced «O‘yinlar» Hub Modal */}
      <GamesHubModal
        isOpen={gamesHubOpen}
        onClose={() => setGamesHubOpen(false)}
        onSelectTrainRace={
          onStartTrainRace
            ? () => onStartTrainRace(resolveRaceWorldId(activeWorld.worldId))
            : undefined
        }
        onSelectZukkoMistake={
          onStartZukkoMistake
            ? () => onStartZukkoMistake(resolveRaceWorldId(activeWorld.worldId))
            : undefined
        }
        onSelectMemoryMatch={
          onStartMemoryMatch
            ? () => onStartMemoryMatch(resolveRaceWorldId(activeWorld.worldId))
            : undefined
        }
        onSelectLetterIsland={onStartLetterIsland}
        onSelectStories={onOpenStories}
        onSelectAlphabet={onOpenAlphabetRecall}
      />

      {/* Coming Soon Forest Info Modal */}
      <AnimatePresence>
        {forestInfoOpen && (
          <div
            className="modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="syllable-forest-modal-title"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                playFeedbackChime('pop');
                setForestInfoOpen(false);
              }
            }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 14 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 10 }}
              className="modal-card welcome-info-modal"
            >
              <div className="modal-header-row">
                <h2 id="syllable-forest-modal-title" className="modal-title">
                  {COMING_SOON_SYLLABLE_FOREST.infoTitleUz}
                </h2>
                <button
                  type="button"
                  className="btn-circle-close"
                  onClick={() => {
                    playFeedbackChime('pop');
                    setForestInfoOpen(false);
                  }}
                  aria-label="Yopish"
                >
                  <CloseIcon size={18} />
                </button>
              </div>

              <div className="syllable-forest-modal-preview">
                <WorldIslandArt worldId="syllable_forest" />
              </div>

              <p className="welcome-info-copy">{COMING_SOON_SYLLABLE_FOREST.infoBodyUz}</p>

              <div className="syllable-forest-modal-actions">
                <button
                  type="button"
                  className="btn-3d-emerald"
                  onClick={() => {
                    playFeedbackChime('pop');
                    setForestInfoOpen(false);
                    onStartWorldRound(1);
                  }}
                >
                  1-olamdan mashq boshlash
                </button>
                <button
                  type="button"
                  className="btn-3d-cream"
                  onClick={() => {
                    playFeedbackChime('pop');
                    setForestInfoOpen(false);
                  }}
                >
                  Tushunarli
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
