import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { LETTER_ISLAND_ASSETS } from '../../logic/letterIslandEngine';
import { MEMORY_MATCH_ASSETS } from '../../logic/memoryMatchEngine';
import { ZUKKO_MISTAKE_ASSETS } from '../../logic/zukkoMistakeEngine';
import {
  playFeedbackChime,
  playStaticAudioChain,
  speakUzbekText,
  stopActiveAudio,
} from '../../utils/audioRecorder';
import { CloseIcon, Gamepad2, Volume2 } from '../Icons';

export type GamesHubItemId =
  | 'train-race'
  | 'zukko-mistake'
  | 'memory-match'
  | 'alphabet'
  | 'letter-island'
  | 'stories';

export interface GamesHubItem {
  id: GamesHubItemId;
  titleUz: string;
  subtitleUz?: string;
  /** Pre-generated `.webp` illustration path, or `null` when rendered with tactile HTML blocks/mini-cards. */
  imageSrc: string | null;
  imageAlt: string;
  /** Tactile 3D HTML letter cubes rendered in the visual stage (no inline SVG). */
  badgeLetters?: readonly [string, string, string];
  /** Two tilted mini-cards (`OL-MA` + word `.webp`) illustrating the Word <-> Picture memory mechanic. */
  memoryPreview?: {
    wordLabel: string;
    imageSrc: string;
  };
  /** Tactile banner preview for «Harf orolchasi» (island art + Ö / Ğ / Ş tracing chips). */
  islandPreview?: {
    imageSrc: string;
    chips: readonly [string, string, string];
  };
  /** Pre-generated static MP3 if available; otherwise cached VoiceLab TTS speaks `spokenNameUz`. */
  staticAudioUrl: string | null;
  spokenNameUz: string;
  accentClass: string;
}

/**
 * Scalable mini-game catalog for the Child-First «O‘yinlar» hub.
 * Future mini-games (e.g., Xotira juftligi, Harf orolchasi) append cleanly here.
 */
export const GAMES_HUB_CATALOG: readonly GamesHubItem[] = [
  {
    id: 'train-race',
    titleUz: 'Poyezd poygasi',
    imageSrc: '/images/games/race-locomotive-zukko.webp',
    imageAlt: 'Zukko tulki poyezd poygasida',
    staticAudioUrl: '/audio/hub_game_race.mp3',
    spokenNameUz: 'Poyezd poygasi!',
    accentClass: 'games-hub-card-race',
  },
  {
    id: 'zukko-mistake',
    titleUz: 'Xatoni top!',
    imageSrc: ZUKKO_MISTAKE_ASSETS.confused,
    imageAlt: 'Adashib qolgan Zukko tulki',
    staticAudioUrl: '/audio/hub_game_mistake.mp3',
    spokenNameUz: 'Xatoni top!',
    accentClass: 'games-hub-card-mistake',
  },
  {
    id: 'memory-match',
    titleUz: 'Xotira juftligi',
    imageSrc: null,
    imageAlt: 'OL-MA so‘zi va olma rasmi juftligi',
    memoryPreview: {
      wordLabel: 'OL-MA',
      imageSrc: MEMORY_MATCH_ASSETS.hubPreviewImage,
    },
    staticAudioUrl: '/audio/hub_game_memory.mp3',
    spokenNameUz: 'Xotira juftligi!',
    accentClass: 'games-hub-card-memory',
  },
  {
    id: 'alphabet',
    titleUz: 'Harflar',
    imageSrc: null,
    imageAlt: 'O‘zbek alifbosi harflari',
    badgeLetters: ['A', 'B', 'D'],
    staticAudioUrl: '/audio/hub_game_alphabet.mp3',
    spokenNameUz: 'Harflar!',
    accentClass: 'games-hub-card-alphabet',
  },
  {
    id: 'letter-island',
    titleUz: 'Harf orolchasi',
    subtitleUz: 'Chizish · Ö Ğ Ş Ç',
    imageSrc: null,
    imageAlt: 'Harf orolchasi — harf chizish va tovushlar o‘yini',
    islandPreview: {
      imageSrc: LETTER_ISLAND_ASSETS.hubIslandArt,
      chips: ['Ö', 'Ğ', 'Ş'],
    },
    staticAudioUrl: '/audio/hub_game_island.mp3',
    spokenNameUz: 'Harf orolchasi!',
    accentClass: 'games-hub-card-island',
  },
  {
    id: 'stories',
    titleUz: 'Ertaklar',
    subtitleUz: 'Tulki bilan Turna',
    imageSrc: '/images/stories/ertaklar-icon.webp',
    imageAlt: 'Interaktiv ertaklar kitobi',
    staticAudioUrl: null,
    spokenNameUz: 'Ertaklar!',
    accentClass: 'games-hub-card-stories',
  },
];

interface GamesHubModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectTrainRace?: () => void;
  onSelectZukkoMistake?: () => void;
  onSelectMemoryMatch?: () => void;
  onSelectLetterIsland?: () => void;
  onSelectStories?: () => void;
  onSelectAlphabet: () => void;
}

export function GamesHubModal({
  isOpen,
  onClose,
  onSelectTrainRace,
  onSelectZukkoMistake,
  onSelectMemoryMatch,
  onSelectLetterIsland,
  onSelectStories,
  onSelectAlphabet,
}: GamesHubModalProps) {
  const [speakingId, setSpeakingId] = useState<GamesHubItemId | null>(null);
  const speakingLockRef = useRef<boolean>(false);
  const mountedRef = useRef<boolean>(true);
  const speakSeqRef = useRef<number>(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      speakingLockRef.current = false;
      stopActiveAudio();
    };
  }, []);

  useEffect(() => {
    if (!isOpen) {
      speakingLockRef.current = false;
      setSpeakingId(null);
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        playFeedbackChime('pop');
        stopActiveAudio();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const handleClose = useCallback(() => {
    playFeedbackChime('pop');
    speakingLockRef.current = false;
    setSpeakingId(null);
    stopActiveAudio();
    onClose();
  }, [onClose]);

  const handleSpeakItem = useCallback(async (item: GamesHubItem) => {
    if (speakingLockRef.current) return;
    speakingLockRef.current = true;
    const seq = ++speakSeqRef.current;
    setSpeakingId(item.id);

    try {
      if (item.staticAudioUrl) {
        const status = await playStaticAudioChain([item.staticAudioUrl]);
        if (status === 'unavailable') {
          playFeedbackChime('pop');
        }
      } else {
        await speakUzbekText(item.spokenNameUz);
      }
    } catch {
      playFeedbackChime('pop');
    } finally {
      if (mountedRef.current && speakSeqRef.current === seq) {
        speakingLockRef.current = false;
        setSpeakingId(null);
      }
    }
  }, []);

  const handleLaunchGame = useCallback(
    (id: GamesHubItemId) => {
      playFeedbackChime('pop');
      speakingLockRef.current = false;
      setSpeakingId(null);
      stopActiveAudio();
      onClose();
      if (id === 'train-race') {
        onSelectTrainRace?.();
      } else if (id === 'zukko-mistake') {
        onSelectZukkoMistake?.();
      } else if (id === 'memory-match') {
        onSelectMemoryMatch?.();
      } else if (id === 'letter-island') {
        onSelectLetterIsland?.();
      } else if (id === 'stories') {
        onSelectStories?.();
      } else {
        onSelectAlphabet();
      }
    },
    [
      onClose,
      onSelectAlphabet,
      onSelectLetterIsland,
      onSelectMemoryMatch,
      onSelectStories,
      onSelectTrainRace,
      onSelectZukkoMistake,
    ],
  );

  const visibleItems = GAMES_HUB_CATALOG.filter((item) => {
    if (item.id === 'train-race') return Boolean(onSelectTrainRace);
    if (item.id === 'zukko-mistake') return Boolean(onSelectZukkoMistake);
    if (item.id === 'memory-match') return Boolean(onSelectMemoryMatch);
    if (item.id === 'letter-island') return Boolean(onSelectLetterIsland);
    if (item.id === 'stories') return Boolean(onSelectStories);
    return true;
  });

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          id="games-hub-modal"
          className="modal-backdrop games-hub-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="games-hub-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              handleClose();
            }
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 12 }}
            transition={{ type: 'spring', stiffness: 320, damping: 26 }}
            className="modal-card games-hub-modal"
          >
            <div className="modal-header-row games-hub-header">
              <div className="modal-title-with-icon">
                <span className="games-hub-title-icon" aria-hidden="true">
                  <Gamepad2 size={24} strokeWidth={2.4} />
                </span>
                <h2 id="games-hub-modal-title" className="modal-title">
                  O‘yinlar
                </h2>
              </div>

              <button
                type="button"
                className="btn-circle-close games-hub-close-btn"
                onClick={handleClose}
                aria-label="O‘yinlar oynasini yopish"
              >
                <CloseIcon size={20} />
              </button>
            </div>

            <div className="games-hub-grid" role="list" aria-label="Mini-o‘yinlar ro‘yxati">
              {visibleItems.map((item) => {
                const isSpeaking = speakingId === item.id;
                return (
                  <div
                    key={item.id}
                    className={`games-hub-card-shell ${item.accentClass}`}
                    role="listitem"
                  >
                    <button
                      type="button"
                      className="games-hub-card-launch"
                      onClick={() => handleLaunchGame(item.id)}
                      aria-label={`${item.titleUz} o‘yinini boshlash`}
                    >
                      <div className="games-hub-card-visual">
                        {item.imageSrc ? (
                          <img
                            src={item.imageSrc}
                            alt={item.imageAlt}
                            width={140}
                            height={112}
                            loading="eager"
                            decoding="async"
                            className="games-hub-card-img"
                            draggable={false}
                          />
                        ) : item.memoryPreview ? (
                          <div className="games-hub-memory-pair">
                            <span
                              className="games-hub-mini-card games-hub-mini-card-word"
                              aria-hidden="true"
                            >
                              {item.memoryPreview.wordLabel}
                            </span>
                            <span className="games-hub-mini-card games-hub-mini-card-pic">
                              <img
                                src={item.memoryPreview.imageSrc}
                                alt={item.imageAlt}
                                width={46}
                                height={46}
                                loading="eager"
                                decoding="async"
                                className="games-hub-mini-pic-img"
                                draggable={false}
                              />
                            </span>
                          </div>
                        ) : item.islandPreview ? (
                          <div className="games-hub-island-preview">
                            <img
                              src={item.islandPreview.imageSrc}
                              alt={item.imageAlt}
                              width={68}
                              height={68}
                              loading="eager"
                              decoding="async"
                              className="games-hub-island-img"
                              draggable={false}
                            />
                            <div className="games-hub-island-chips" aria-hidden="true">
                              {item.islandPreview.chips.map((ch) => (
                                <span key={ch} className="games-hub-island-chip">
                                  {ch}
                                </span>
                              ))}
                            </div>
                          </div>
                        ) : item.badgeLetters ? (
                          <div className="games-hub-abc-cubes" aria-hidden="true">
                            <span className="games-hub-cube games-hub-cube-a">
                              {item.badgeLetters[0]}
                            </span>
                            <span className="games-hub-cube games-hub-cube-b">
                              {item.badgeLetters[1]}
                            </span>
                            <span className="games-hub-cube games-hub-cube-d">
                              {item.badgeLetters[2]}
                            </span>
                          </div>
                        ) : null}
                      </div>
                      <span className="games-hub-card-text-group">
                        <span className="games-hub-card-title">{item.titleUz}</span>
                        {item.subtitleUz && (
                          <span className="games-hub-card-subtitle">{item.subtitleUz}</span>
                        )}
                      </span>
                    </button>

                    <button
                      type="button"
                      className={`games-hub-audio-btn ${
                        isSpeaking ? 'games-hub-audio-btn-playing' : ''
                      }`}
                      disabled={speakingId !== null && !isSpeaking}
                      aria-pressed={isSpeaking}
                      aria-label={`${item.titleUz} nomini eshitish`}
                      title="Eshitish"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleSpeakItem(item);
                      }}
                    >
                      <Volume2 size={18} strokeWidth={2.5} aria-hidden="true" />
                    </button>
                  </div>
                );
              })}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
