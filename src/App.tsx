import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DYNAMIC_WORD_POOL,
  READING_WORLDS,
  type WordPoolItem,
} from './data/curriculum';
import { applyLetterReviewResult } from './logic/alphabetReview';
import { startAsrHealthPolling } from './logic/asrHealth';
import {
  authenticateWithTelegramWebApp,
  fetchCurrentSession,
  generateAccountPublicId,
  getDisplayablePublicId,
  GUEST_TRIAL_ACCOUNT_ID,
  isGuestAccount,
  isValidAccountPublicId,
  logoutRemoteSession,
  pollTelegramAuthStatus,
  registerGuestAppVisit,
  saveRemoteState,
} from './logic/auth';
import { createRandomChildProfile } from './logic/gamification';
import { createGuestInstantSurveyData } from './logic/onboarding';
import { trackEvent } from './services/analytics';
import { flushPendingTelegramMessages } from './services/telegramService';
import {
  applyParentWordVerification,
  applyWordReadingAttempt,
} from './logic/pedagogy';
import { clearPinLockout } from './logic/pin';
import {
  evaluateEffectiveScreenTime,
  evaluateSoftCapPolicy,
  grantParentBonusMinutes,
} from './logic/softCap';
import {
  buildRaceSprintWords,
  guardRaceWordCompletion,
} from './logic/trainRaceEngine';
import { buildZukkoMistakeSprintWords } from './logic/zukkoMistakeEngine';
import {
  addPracticedSeconds,
  clampDailyLimitMinutes,
  recordLetterHintTap,
  selectAdaptiveSessionWords,
  type AdaptiveSessionWord,
} from './logic/wordPoolEngine';
import {
  clearGuestMigrationSnapshot,
  clearPendingPinReset,
  consumeGuestMigrationSnapshot,
  consumePendingPinReset,
  createInitialState,
  getLocalDateString,
  hydrateAlifboState,
  loadAlifboState,
  mergeAlifboStates,
  recordPracticeDate,
  saveAlifboState,
  stageGuestMigrationSnapshot,
  stagePendingPinReset,
  type AlifboState,
  type ChildProfileData,
} from './storage/progressStorage';
import { BISMILLAH_AUDIO_PATH, BismillahStartCard } from './components/BismillahAlhamdulillah';
import { ChildHome } from './components/ChildHome';
import { CloseIcon, Cloud, Lock, Star } from './components/Icons';
import {
  LEGAL_PATHS,
  LegalScreen,
  resolveLegalKind,
  type LegalKind,
} from './components/LegalScreen';
import type { WordAttemptReport } from './components/LessonPlayer';
import { MascotSvg } from './components/MascotSvg';
import { StorybookBackdrop } from './components/StorybookBackdrop';
import { WelcomeScreen } from './components/WelcomeScreen';
import { playFeedbackChime, preloadLessonSessionAudio, startGestureAudioClip } from './utils/audioRecorder';
import { setPwaReloadDeferral } from './utils/pwa';
import { getTelegramWebAppInitData, initTelegramWebAppViewport } from './utils/telegramWebApp';
import { normalizeUzbekScriptMode } from './utils/uzbekScript';

const LazyAlphabetRecallDrawer = lazy(() =>
  import('./components/AlphabetRecallDrawer').then((m) => ({ default: m.AlphabetRecallDrawer })),
);
const LazyAuthScreen = lazy(() =>
  import('./components/AuthScreen').then((m) => ({ default: m.AuthScreen })),
);
const LazyLessonPlayer = lazy(() =>
  import('./components/LessonPlayer').then((m) => ({ default: m.LessonPlayer })),
);
const LazyOnboardingSurveyPage = lazy(() =>
  import('./components/OnboardingSurveyPage').then((m) => ({ default: m.OnboardingSurveyPage })),
);
const LazyParentCorner = lazy(() =>
  import('./components/ParentCorner').then((m) => ({ default: m.ParentCorner })),
);
const LazyParentOnboardingModal = lazy(() =>
  import('./components/ParentOnboardingModal').then((m) => ({ default: m.ParentOnboardingModal })),
);
const LazyPinModal = lazy(() =>
  import('./components/PinModal').then((m) => ({ default: m.PinModal })),
);
const LazyFeedbackModal = lazy(() =>
  import('./components/FeedbackModal').then((m) => ({ default: m.FeedbackModal })),
);
const LazyTrainRaceGame = lazy(() =>
  import('./components/games/TrainRaceGame').then((m) => ({ default: m.TrainRaceGame })),
);
const LazyZukkoMistakeGame = lazy(() =>
  import('./components/games/ZukkoMistakeGame').then((m) => ({ default: m.ZukkoMistakeGame })),
);
const LazySoftCapModal = lazy(() =>
  import('./components/games/SoftCapModal').then((m) => ({ default: m.SoftCapModal })),
);

function ScreenLoadingFallback() {
  return (
    <div className="screen-loading-fallback" role="status" aria-live="polite">
      <div className="screen-loading-card">
        <span className="screen-loading-spinner" aria-hidden="true" />
        <span>Yuklanmoqda...</span>
      </div>
    </div>
  );
}

type ViewTab = 'home' | 'alphabet' | 'lesson' | 'race' | 'mistake' | 'parent';
type GateView = { screen: 'welcome' } | { screen: 'auth'; mode: 'signup' | 'login' };

function mapAuthErrorCodeToUz(code: string): string {
  switch (code) {
    case 'db_not_configured':
      return "Ma’lumotlar bazasi hali ulanmagan.";
    case 'google_not_configured':
      return 'Google orqali kirish hali sozlanmagan (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET kerak).';
    case 'google_cancelled':
      return 'Google orqali kirish bekor qilindi.';
    case 'google_state_invalid':
      return 'Google xavfsizlik tekshiruvi muddati tugadi. Qaytadan urinib ko‘ring.';
    case 'telegram_not_configured':
      return 'Telegram orqali kirish hali sozlanmagan (TELEGRAM_BOT_TOKEN va TELEGRAM_BOT_USERNAME kerak).';
    case 'telegram_invalid':
    case 'telegram_code_invalid':
      return 'Kod noto‘g‘ri yoki muddati tugagan. Telegram botdan /kod orqali yangi kod oling.';
    case 'telegram_code_format':
      return 'Bot yuborgan 6 xonali raqamli kodni kiriting.';
    case 'telegram_db_failed':
    case 'telegram_server_error':
      return 'Telegram orqali kirishda server xatoligi yuz berdi. Keyinroq urinib ko‘ring.';
    default:
      return 'Hisobga kirishda xatolik yuz berdi. Qaytadan urinib ko‘ring.';
  }
}

export function App() {
  const [loaded] = useState(() => loadAlifboState());
  const [state, setState] = useState<AlifboState>(() => loaded.state);
  const [gateView, setGateView] = useState<GateView>({ screen: 'welcome' });
  const [authUrlError, setAuthUrlError] = useState<string | null>(null);
  const [remoteSessionActive, setRemoteSessionActive] = useState<boolean>(false);
  const skipNextRemoteSyncRef = useRef<boolean>(false);
  const [tab, setTab] = useState<ViewTab>('home');
  const [bismillahPending, setBismillahPending] = useState<boolean>(false);
  const [sessionItems, setSessionItems] = useState<AdaptiveSessionWord[]>([]);
  const [lessonSessionKey, setLessonSessionKey] = useState(0);
  const [raceWords, setRaceWords] = useState<WordPoolItem[]>([]);
  const [raceSessionKey, setRaceSessionKey] = useState(0);
  const [mistakeWords, setMistakeWords] = useState<WordPoolItem[]>([]);
  const [mistakeSessionKey, setMistakeSessionKey] = useState(0);
  const [softCapModalMode, setSoftCapModalMode] = useState<'gentle_nudge' | 'sleep_cap' | null>(null);
  const [restChosenDate, setRestChosenDate] = useState<string | null>(null);
  const [pinIntent, setPinIntent] = useState<'parent_corner' | 'bonus_time'>('parent_corner');
  const pendingGuardedActionRef = useRef<(() => void) | null>(null);
  const activeGraceRoundRef = useRef<boolean>(false);
  const [roundWorldId, setRoundWorldId] = useState<1 | 2 | 3 | 4 | 5>(() => {
    const id = loaded.state.activeWorldId;
    return id >= 1 && id <= 5 ? (id as 1 | 2 | 3 | 4 | 5) : 1;
  });
  const [aiOnline, setAiOnline] = useState<boolean>(false);
  const [editingSurvey, setEditingSurvey] = useState<boolean>(false);
  const [pinModalOpen, setPinModalOpen] = useState<boolean>(false);
  const [onboardingModal, setOnboardingModal] = useState<{ open: boolean; isReplay: boolean }>({
    open: false,
    isReplay: false,
  });
  const [parentUnlocked, setParentUnlocked] = useState<boolean>(false);
  const [upgradeAuthOpen, setUpgradeAuthOpen] = useState<boolean>(false);
  const [pinResetAuthOpen, setPinResetAuthOpen] = useState<boolean>(false);
  const [sessionRestoreDone, setSessionRestoreDone] = useState<boolean>(false);
  const [guestReturnPromptOpen, setGuestReturnPromptOpen] = useState<boolean>(false);
  const [shellFeedbackOpen, setShellFeedbackOpen] = useState<boolean>(false);
  const [previewWelcome, setPreviewWelcome] = useState<boolean>(false);
  const [legalKind, setLegalKind] = useState<LegalKind | null>(() =>
    typeof window !== 'undefined' ? resolveLegalKind(window.location.pathname) : null,
  );
  const guestPromptCheckedRef = useRef<boolean>(false);
  const appOpenTrackedRef = useRef<boolean>(false);
  const latestAccountRef = useRef(state.account);
  latestAccountRef.current = state.account;
  const latestOwnerIdRef = useRef(state.progressOwnerId);
  latestOwnerIdRef.current = state.progressOwnerId;

  useEffect(() => {
    const handlePopState = () => {
      setLegalKind(resolveLegalKind(window.location.pathname));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const openLegalPage = useCallback((kind: LegalKind) => {
    if (typeof window !== 'undefined') {
      const nextPath = LEGAL_PATHS[kind];
      if (window.location.pathname !== nextPath) {
        window.history.pushState({}, '', nextPath);
      }
      window.scrollTo?.(0, 0);
    }
    setLegalKind(kind);
  }, []);

  const closeLegalPage = useCallback(() => {
    if (typeof window !== 'undefined') {
      if (resolveLegalKind(window.location.pathname) !== null) {
        window.history.pushState({}, '', '/');
      }
      window.scrollTo?.(0, 0);
    }
    setLegalKind(null);
  }, []);

  useEffect(() => {
    saveAlifboState(state);
  }, [state]);

  // Restore remote session from HttpOnly cookie, auto-login via Telegram WebApp initData, & handle Guest migration
  useEffect(() => {
    let active = true;
    initTelegramWebAppViewport();
    const tgInitData = getTelegramWebAppInitData();
    void flushPendingTelegramMessages();

    const params = new URLSearchParams(window.location.search);
    const authParam = params.get('auth');
    const authErrorParam = params.get('auth_error');
    const tgAuthToken = params.get('tg_auth')?.trim() || '';

    if (authParam || authErrorParam || tgAuthToken) {
      window.history.replaceState({}, '', window.location.pathname);
    }

    if (authErrorParam) {
      setAuthUrlError(mapAuthErrorCodeToUz(authErrorParam));
      setGateView({ screen: 'auth', mode: 'login' });
    }

    const applyAuthenticatedSession = (payload: {
      session: NonNullable<AlifboState['account']>;
      childName?: string;
      avatarId?: string;
      state?: unknown | null;
      dbSynced?: boolean;
    }) => {
      const remoteSession = {
        ...payload.session,
        isGuest: false,
        publicId: isValidAccountPublicId(payload.session.publicId)
          ? payload.session.publicId
          : generateAccountPublicId(),
      };
      const stagedGuest = consumeGuestMigrationSnapshot();
      const shouldResetPin = consumePendingPinReset(remoteSession.id);
      setRemoteSessionActive(payload.dbSynced !== false);
      setAuthUrlError(null);
      setUpgradeAuthOpen(false);
      setPinResetAuthOpen(false);
      setGuestReturnPromptOpen(false);
      registerGuestAppVisit({ isGuest: false, hasCompletedOnboarding: true });
      const hydrated = hydrateAlifboState(payload.state);
      const hadGuestBefore =
        stagedGuest !== null ||
        isGuestAccount(latestAccountRef.current) ||
        latestOwnerIdRef.current === GUEST_TRIAL_ACCOUNT_ID;
      if (hadGuestBefore) {
        trackEvent('guest_registered');
      }

      setState((prev) => {
        const guestSource =
          stagedGuest ??
          (isGuestAccount(prev.account) || prev.progressOwnerId === GUEST_TRIAL_ACCOUNT_ID
            ? prev
            : null);
        const merged = mergeAlifboStates({
          remoteState: hydrated,
          guestState: guestSource,
          session: remoteSession,
          childName: payload.childName,
          avatarId: payload.avatarId,
        });
        if (shouldResetPin) {
          return {
            ...merged.state,
            pinSalt: null,
            pinHash: null,
            recoveryCodeHash: null,
            pinLockout: clearPinLockout(),
          };
        }
        if (!merged.state.pendingRemoteSync) {
          skipNextRemoteSyncRef.current = true;
        }
        return merged.state;
      });
      if (shouldResetPin) {
        setPinModalOpen(true);
      }
    };

    void (async () => {
      try {
        const res = await fetchCurrentSession();
        if (!active) return;
        if (res.authenticated && res.session) {
          applyAuthenticatedSession({
            session: res.session,
            childName: res.childName,
            avatarId: res.avatarId,
            state: res.state,
            dbSynced: true,
          });
          return;
        }

        if (tgAuthToken) {
          const tgLinkRes = await pollTelegramAuthStatus(tgAuthToken);
          if (!active) return;
          if (tgLinkRes.ok && tgLinkRes.status === 'approved') {
            applyAuthenticatedSession({
              session: tgLinkRes.session,
              childName: tgLinkRes.childName,
              avatarId: tgLinkRes.avatarId,
              state: tgLinkRes.state,
              dbSynced: tgLinkRes.dbSynced,
            });
            return;
          }
        }

        if (tgInitData) {
          const tgRes = await authenticateWithTelegramWebApp({ initData: tgInitData });
          if (!active) return;
          if (tgRes.ok) {
            applyAuthenticatedSession({
              session: tgRes.session,
              childName: tgRes.childName,
              avatarId: tgRes.avatarId,
              state: tgRes.state,
              dbSynced: tgRes.dbSynced ?? true,
            });
            return;
          }
        }

        clearGuestMigrationSnapshot();
        clearPendingPinReset();
      } finally {
        if (active) {
          setSessionRestoreDone(true);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  // Sync authenticated state to Neon Postgres (immediately after Guest migration, debounced otherwise)
  useEffect(() => {
    if (!remoteSessionActive || !state.account || isGuestAccount(state.account)) {
      return;
    }
    if (skipNextRemoteSyncRef.current) {
      skipNextRemoteSyncRef.current = false;
      return;
    }
    const delayMs = state.pendingRemoteSync ? 0 : 1500;
    const timer = window.setTimeout(() => {
      void saveRemoteState(state).then((ok) => {
        if (ok && state.pendingRemoteSync) {
          skipNextRemoteSyncRef.current = true;
          setState((prev) => (prev.pendingRemoteSync ? { ...prev, pendingRemoteSync: false } : prev));
        }
      });
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [remoteSessionActive, state]);

  // Check ASR health on load (single check on hosted/production origins; periodic polling locally or with VITE_ASR_URL)
  useEffect(() => {
    return startAsrHealthPolling({
      hostname: window.location.hostname,
      configuredAsrUrl: import.meta.env.VITE_ASR_URL,
      onStatus: setAiOnline,
    });
  }, []);

  // Track healthy daily screen-time while child is playing a reading round or race,
  // and defer SW deploy reloads until the child exits the active lesson/race.
  useEffect(() => {
    setPwaReloadDeferral(tab === 'lesson' || tab === 'race' || tab === 'mistake');
  }, [tab]);

  useEffect(() => {
    if ((tab !== 'lesson' || bismillahPending) && tab !== 'race' && tab !== 'mistake') return;
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      const today = getLocalDateString();
      setState((prev) => ({
        ...prev,
        ...addPracticedSeconds({
          dailyPracticeDate: prev.dailyPracticeDate,
          todayDateStr: today,
          todayPracticedSeconds: prev.todayPracticedSeconds,
          deltaSeconds: 5,
        }),
      }));
    }, 5_000);
    return () => window.clearInterval(timer);
  }, [tab, bismillahPending]);

  const todayDateStr = getLocalDateString();
  const screenTime = useMemo(
    () =>
      evaluateEffectiveScreenTime({
        dailyLimitMinutes: state.dailyLimitMinutes,
        parentBonusMinutesToday: state.parentBonusMinutesToday,
        dailyPracticeDate: state.dailyPracticeDate,
        todayDateStr,
        todayPracticedSeconds: state.todayPracticedSeconds,
        softCapGraceUsedDate: state.softCapGraceUsedDate,
        restChosenForToday: restChosenDate === todayDateStr,
      }),
    [
      state.dailyLimitMinutes,
      state.parentBonusMinutesToday,
      state.dailyPracticeDate,
      todayDateStr,
      state.todayPracticedSeconds,
      state.softCapGraceUsedDate,
      restChosenDate,
    ],
  );

  const attemptSoftCapGuardedAction = useCallback(
    (action: () => void): boolean => {
      const today = getLocalDateString();
      const decision = evaluateSoftCapPolicy({
        dailyLimitMinutes: state.dailyLimitMinutes,
        parentBonusMinutesToday: state.parentBonusMinutesToday,
        dailyPracticeDate: state.dailyPracticeDate,
        todayDateStr: today,
        todayPracticedSeconds: state.todayPracticedSeconds,
        softCapGraceUsedDate: state.softCapGraceUsedDate,
        isMidExercise: false,
        activeGraceRoundInProgress: false,
      });

      if (decision.action === 'allow') {
        activeGraceRoundRef.current = false;
        action();
        return true;
      }

      pendingGuardedActionRef.current = action;
      setSoftCapModalMode(decision.action === 'gentle_nudge' ? 'gentle_nudge' : 'sleep_cap');
      return false;
    },
    [
      state.dailyLimitMinutes,
      state.parentBonusMinutesToday,
      state.dailyPracticeDate,
      state.todayPracticedSeconds,
      state.softCapGraceUsedDate,
    ],
  );

  const startWorldRoundImmediate = useCallback(
    (worldId: 1 | 2 | 3 | 4 | 5, recentSessionWordIds?: readonly string[]) => {
      const items = selectAdaptiveSessionWords({
        worldId,
        pool: DYNAMIC_WORD_POOL,
        wordProgressMap: state.wordProgress,
        todayStr: getLocalDateString(),
        letterHintCounts: state.letterHintCounts,
        recentSessionWordIds,
      });
      if (state.bismillahAlhamdulillahEnabled) {
        try {
          startGestureAudioClip(BISMILLAH_AUDIO_PATH);
        } catch {
          // Audio playback must never block Bismillah screen transition
        }
      }
      void preloadLessonSessionAudio(
        items.map((entry) => entry.item),
        { includeAlhamdulillah: state.bismillahAlhamdulillahEnabled },
      );
      setRoundWorldId(worldId);
      setSessionItems(items);
      setLessonSessionKey((prev) => prev + 1);
      setBismillahPending(state.bismillahAlhamdulillahEnabled);
      setState((prev) => ({ ...prev, activeWorldId: worldId }));
      setTab('lesson');
    },
    [state.wordProgress, state.letterHintCounts, state.bismillahAlhamdulillahEnabled],
  );

  const startWorldRound = useCallback(
    (worldId: 1 | 2 | 3 | 4 | 5, recentSessionWordIds?: readonly string[]) => {
      attemptSoftCapGuardedAction(() => startWorldRoundImmediate(worldId, recentSessionWordIds));
    },
    [attemptSoftCapGuardedAction, startWorldRoundImmediate],
  );

  const startTrainRaceImmediate = useCallback(
    (worldId: 1 | 2 | 3 | 4, seedItems?: readonly WordPoolItem[]) => {
      const today = getLocalDateString();
      const words = buildRaceSprintWords({
        seedItems,
        worldId,
        pool: DYNAMIC_WORD_POOL,
        wordProgressMap: state.wordProgress,
        todayStr: today,
        letterHintCounts: state.letterHintCounts,
      });
      void preloadLessonSessionAudio(words);
      setRoundWorldId(worldId);
      setRaceWords(words);
      setRaceSessionKey((prev) => prev + 1);
      setBismillahPending(false);
      setTab('race');
    },
    [state.wordProgress, state.letterHintCounts],
  );

  const startTrainRace = useCallback(
    (worldId: 1 | 2 | 3 | 4, seedItems?: readonly WordPoolItem[]) => {
      attemptSoftCapGuardedAction(() => startTrainRaceImmediate(worldId, seedItems));
    },
    [attemptSoftCapGuardedAction, startTrainRaceImmediate],
  );

  const startZukkoMistakeImmediate = useCallback(
    (worldId: 1 | 2 | 3 | 4) => {
      const today = getLocalDateString();
      const nextKey = mistakeSessionKey + 1;
      const words = buildZukkoMistakeSprintWords({
        worldId,
        pool: DYNAMIC_WORD_POOL,
        wordProgressMap: state.wordProgress,
        seed: `${today}-m${nextKey}`,
      });
      void preloadLessonSessionAudio(words);
      setRoundWorldId(worldId);
      setMistakeWords(words);
      setMistakeSessionKey(nextKey);
      setBismillahPending(false);
      setTab('mistake');
    },
    [state.wordProgress, mistakeSessionKey],
  );

  const startZukkoMistake = useCallback(
    (worldId: 1 | 2 | 3 | 4): boolean => {
      return attemptSoftCapGuardedAction(() => startZukkoMistakeImmediate(worldId));
    },
    [attemptSoftCapGuardedAction, startZukkoMistakeImmediate],
  );

  const handleRequestParentBonus = useCallback(() => {
    setSoftCapModalMode(null);
    setPinIntent('bonus_time');
    setPinModalOpen(true);
  }, []);

  const handleRoundFinished = useCallback(() => {
    setState((prev) => ({
      ...prev,
      completedSessionsCount: prev.completedSessionsCount + 1,
    }));
  }, []);

  const handleLetterHintTap = useCallback((letter: string) => {
    setState((prev) => ({
      ...prev,
      letterHintCounts: recordLetterHintTap(prev.letterHintCounts, letter),
    }));
  }, []);

  const handleLetterReviewed = useCallback(
    (payload: {
      letter: string;
      perfectRound: boolean;
      usedVoiceAi: boolean;
      starsEarned: number;
    }) => {
      const todayStr = getLocalDateString();
      setState((prev) => {
        const nextEntry = applyLetterReviewResult(prev.letterMastery[payload.letter], {
          letter: payload.letter,
          perfectRound: payload.perfectRound,
          usedVoiceAi: payload.usedVoiceAi,
          todayStr,
        });
        return {
          ...prev,
          letterMastery: {
            ...prev.letterMastery,
            [payload.letter]: nextEntry,
          },
          totalStars: payload.usedVoiceAi ? prev.totalStars + payload.starsEarned : prev.totalStars,
          totalEffortStars: payload.usedVoiceAi
            ? prev.totalEffortStars
            : prev.totalEffortStars + payload.starsEarned,
          practiceDates: recordPracticeDate(prev.practiceDates, todayStr),
        };
      });
    },
    [],
  );

  const handleWordCompleted = useCallback((report: WordAttemptReport) => {
    const todayStr = getLocalDateString();
    setState((prev) => {
      const prevWordProg = prev.wordProgress[report.item.id];
      const nextWordProg = applyWordReadingAttempt(
        prevWordProg,
        report.item.id,
        report.evaluation,
        {
          todayStr,
          reactionMs: report.reactionMs,
          articulationMs: report.articulationMs,
        },
      );
      const nextWordProgress = {
        ...prev.wordProgress,
        [report.item.id]: nextWordProg,
      };
      const nextSeen = prev.seenWordIds.includes(report.item.id)
        ? prev.seenWordIds
        : [...prev.seenWordIds, report.item.id];
      const nextLatencies =
        report.latencyMs !== null
          ? [...prev.recentLatenciesMs, report.latencyMs].slice(-30)
          : prev.recentLatenciesMs;
      const nextReadingTimes = report.usedVoiceAi
        ? [...prev.recentReadingTimesMs, report.reactionMs + report.articulationMs].slice(-20)
        : prev.recentReadingTimesMs;
      const earnedVerifiedMasteryStars =
        report.usedVoiceAi && report.evaluation.status !== 'assisted';

      return {
        ...prev,
        wordProgress: nextWordProgress,
        seenWordIds: nextSeen,
        totalStars: earnedVerifiedMasteryStars
          ? prev.totalStars + report.starsEarned
          : prev.totalStars,
        totalEffortStars: earnedVerifiedMasteryStars
          ? prev.totalEffortStars
          : prev.totalEffortStars + report.starsEarned,
        practiceDates: recordPracticeDate(prev.practiceDates),
        recentLatenciesMs: nextLatencies,
        recentReadingTimesMs: nextReadingTimes,
      };
    });
  }, []);

  const handleRaceWordCompleted = useCallback((report: WordAttemptReport) => {
    const todayStr = getLocalDateString();
    setState((prev) => {
      const isNewDay =
        prev.dailyPracticeDate === '' || todayStr > prev.dailyPracticeDate;
      const existingRacedToday = isNewDay ? [] : (prev.racedWordIdsToday ?? []);
      const guarded = guardRaceWordCompletion({
        report,
        existingProgress: prev.wordProgress[report.item.id],
        todayStr,
        racedWordIdsToday: existingRacedToday,
      });
      const nextWordProgress = {
        ...prev.wordProgress,
        [report.item.id]: guarded.nextWordProgress,
      };
      const nextSeen = prev.seenWordIds.includes(report.item.id)
        ? prev.seenWordIds
        : [...prev.seenWordIds, report.item.id];
      const nextLatencies =
        report.latencyMs !== null
          ? [...prev.recentLatenciesMs, report.latencyMs].slice(-30)
          : prev.recentLatenciesMs;
      const nextReadingTimes = report.usedVoiceAi
        ? [...prev.recentReadingTimesMs, report.reactionMs + report.articulationMs].slice(-20)
        : prev.recentReadingTimesMs;
      const earnedVerifiedMasteryStars =
        report.usedVoiceAi && report.evaluation.status !== 'assisted';

      return {
        ...prev,
        wordProgress: nextWordProgress,
        seenWordIds: nextSeen,
        racedWordIdsToday: guarded.nextRacedWordIdsToday,
        totalStars: earnedVerifiedMasteryStars
          ? prev.totalStars + report.starsEarned
          : prev.totalStars,
        totalEffortStars: earnedVerifiedMasteryStars
          ? prev.totalEffortStars
          : prev.totalEffortStars + report.starsEarned,
        practiceDates: recordPracticeDate(prev.practiceDates, todayStr),
        recentLatenciesMs: nextLatencies,
        recentReadingTimesMs: nextReadingTimes,
      };
    });
  }, []);

  const handleParentVerifyWord = useCallback((wordId: string, confirmedMastered: boolean) => {
    const todayStr = getLocalDateString();
    setState((prev) => {
      const updatedProg = applyParentWordVerification(
        prev.wordProgress[wordId],
        wordId,
        confirmedMastered,
        todayStr,
      );
      return {
        ...prev,
        wordProgress: {
          ...prev.wordProgress,
          [wordId]: updatedProg,
        },
        totalStars: confirmedMastered ? prev.totalStars + 3 : prev.totalStars,
      };
    });
  }, []);

  const handleImportState = useCallback((imported: AlifboState) => {
    setState((prev) => ({
      ...imported,
      account: prev.account ?? imported.account,
      pinSalt: prev.pinHash ? prev.pinSalt : imported.pinSalt,
      pinHash: prev.pinHash ?? imported.pinHash,
      recoveryCodeHash: prev.pinHash ? prev.recoveryCodeHash : imported.recoveryCodeHash,
      pinLockout: prev.pinHash ? prev.pinLockout : imported.pinLockout,
      parentOnboardingDone: prev.parentOnboardingDone || imported.parentOnboardingDone,
    }));
  }, []);

  const exitParentAreaToChildHome = useCallback(() => {
    playFeedbackChime('pop');
    setParentUnlocked(false);
    setTab('home');
  }, []);

  const goToChildHome = useCallback(() => {
    playFeedbackChime('pop');
    setBismillahPending(false);
    activeGraceRoundRef.current = false;
    if (tab === 'parent') {
      exitParentAreaToChildHome();
      return;
    }
    setTab('home');
  }, [tab, exitParentAreaToChildHome]);

  const handleOpenParentButton = () => {
    playFeedbackChime('pop');
    if (tab === 'parent') {
      exitParentAreaToChildHome();
      return;
    }
    if (parentUnlocked) {
      setTab('parent');
      return;
    }
    if (!state.parentOnboardingDone) {
      setOnboardingModal({ open: true, isReplay: false });
      return;
    }
    setPinIntent('parent_corner');
    setPinModalOpen(true);
  };

  const handleUpdateProfile = useCallback((profile: ChildProfileData) => {
    setState((prev) => ({ ...prev, profile }));
  }, []);

  const handleSignOut = useCallback(() => {
    const wasPermanentRemote = remoteSessionActive && !isGuestAccount(state.account);
    const snapshotToFlush = state;
    setParentUnlocked(false);
    setPinModalOpen(false);
    setOnboardingModal({ open: false, isReplay: false });
    setEditingSurvey(false);
    setUpgradeAuthOpen(false);
    setPinResetAuthOpen(false);
    setGuestReturnPromptOpen(false);
    guestPromptCheckedRef.current = false;
    registerGuestAppVisit({ isGuest: false, hasCompletedOnboarding: false });
    setRemoteSessionActive(false);
    setAuthUrlError(null);
    setBismillahPending(false);
    setPreviewWelcome(false);
    setTab('home');
    setGateView({ screen: 'welcome' });
    clearGuestMigrationSnapshot();
    clearPendingPinReset();
    setState(createInitialState());
    if (wasPermanentRemote) {
      void saveRemoteState(snapshotToFlush).finally(() => {
        void logoutRemoteSession();
      });
    } else {
      void logoutRemoteSession();
    }
  }, [remoteSessionActive, state]);

  const handleStartGuestTrial = useCallback(() => {
    const nowIso = new Date().toISOString();
    setUpgradeAuthOpen(false);
    const visitInfo = registerGuestAppVisit({
      isGuest: true,
      hasCompletedOnboarding: true,
    });
    if (visitInfo.shouldPromptReturnSignup) {
      guestPromptCheckedRef.current = true;
      setGuestReturnPromptOpen(true);
    }
    if (state.surveyData === null) {
      setRoundWorldId(1);
    }
    setState((prev) => {
      const shouldRandomize =
        prev.profile.name === 'Bolajon' &&
        prev.profile.avatarId === 'fox' &&
        prev.seenWordIds.length === 0;
      const randomProfile = shouldRandomize ? createRandomChildProfile() : null;
      const nextSurveyData = createGuestInstantSurveyData(nowIso, prev.surveyData);
      return {
        ...prev,
        account: {
          id: GUEST_TRIAL_ACCOUNT_ID,
          isGuest: true,
          publicId: undefined,
          contact: 'Sinov rejimi',
          createdAt: nowIso,
          signedInAt: nowIso,
        },
        progressOwnerId: GUEST_TRIAL_ACCOUNT_ID,
        pendingRemoteSync: false,
        surveyData: nextSurveyData,
        activeWorldId: prev.surveyData ? prev.activeWorldId : 1,
        profile: {
          ...prev.profile,
          name: randomProfile?.name ?? (prev.profile.name || 'Bolajon'),
          avatarId: randomProfile?.avatarId ?? (prev.profile.avatarId || 'fox'),
        },
      };
    });
    setTab('home');
    setPreviewWelcome(false);
  }, [state.surveyData]);

  const handleAuthenticatedSuccess = useCallback(
    (payload: {
      session: NonNullable<AlifboState['account']>;
      childName: string;
      avatarId: string;
      isNewSignup: boolean;
      remoteState?: unknown | null;
      isRemote?: boolean;
    }) => {
      const { session, childName, avatarId, isNewSignup, remoteState, isRemote } = payload;
      setAuthUrlError(null);
      setUpgradeAuthOpen(false);
      clearGuestMigrationSnapshot();

      const normalizedSession = {
        ...session,
        isGuest: false,
        publicId: isValidAccountPublicId(session.publicId)
          ? session.publicId
          : generateAccountPublicId(),
      };

      const hydrated = isRemote ? hydrateAlifboState(remoteState) : null;
      if (isRemote) {
        setRemoteSessionActive(true);
      } else {
        setRemoteSessionActive(false);
      }
      if (
        isGuestAccount(latestAccountRef.current) ||
        latestOwnerIdRef.current === GUEST_TRIAL_ACCOUNT_ID
      ) {
        trackEvent('guest_registered');
      }

      setState((prev) => {
        const guestSource =
          isGuestAccount(prev.account) || prev.progressOwnerId === GUEST_TRIAL_ACCOUNT_ID
            ? prev
            : null;
        if (isRemote && !guestSource && !hydrated) {
          skipNextRemoteSyncRef.current = true;
          const fresh = createInitialState();
          return {
            ...fresh,
            account: normalizedSession,
            progressOwnerId: normalizedSession.id,
            pendingRemoteSync: false,
            profile: {
              ...fresh.profile,
              name: childName || fresh.profile.name,
              avatarId: avatarId || fresh.profile.avatarId,
            },
            surveyData: isNewSignup ? null : fresh.surveyData,
          };
        }
        const merged = mergeAlifboStates({
          remoteState: hydrated,
          guestState: guestSource,
          session: normalizedSession,
          childName,
          avatarId,
        });
        if (!merged.state.pendingRemoteSync && isRemote) {
          skipNextRemoteSyncRef.current = true;
        }
        return merged.state;
      });
      setTab('home');
      setPreviewWelcome(false);
    },
    [],
  );

  const isGuest = isGuestAccount(state.account);
  const displayPublicId = getDisplayablePublicId(state.account);

  useEffect(() => {
    if (!sessionRestoreDone || appOpenTrackedRef.current) return;
    appOpenTrackedRef.current = true;
    const acc = state.account;
    const provider =
      !acc || isGuestAccount(acc)
        ? 'guest'
        : acc.provider === 'google' || acc.provider === 'telegram' || acc.provider === 'password'
          ? acc.provider
          : 'guest';
    trackEvent('app_open', { provider });
  }, [sessionRestoreDone, state.account]);

  useEffect(() => {
    if (!sessionRestoreDone || state.account === null) return;
    if (!isGuest) {
      registerGuestAppVisit({ isGuest: false, hasCompletedOnboarding: true });
      setGuestReturnPromptOpen(false);
      guestPromptCheckedRef.current = false;
      return;
    }
    if (guestPromptCheckedRef.current || state.surveyData === null) {
      return;
    }
    guestPromptCheckedRef.current = true;
    const visitInfo = registerGuestAppVisit({
      isGuest: true,
      hasCompletedOnboarding: true,
    });
    if (visitInfo.shouldPromptReturnSignup) {
      setGuestReturnPromptOpen(true);
    }
  }, [sessionRestoreDone, state.account, isGuest, state.surveyData]);

  const totalStarsAll = state.totalStars + state.totalEffortStars;
  const masteredWordsCount = useMemo(
    () =>
      DYNAMIC_WORD_POOL.filter((item) => state.wordProgress[item.id]?.status === 'mastered')
        .length,
    [state.wordProgress],
  );
  const activeRoundWorld =
    READING_WORLDS.find((w) => w.worldId === roundWorldId) ?? READING_WORLDS[0]!;

  // Auth-free public legal pages (/maxfiylik, /shartlar)
  if (legalKind) {
    return (
      <LegalScreen
        kind={legalKind}
        onBack={closeLegalPage}
        onSwitchKind={openLegalPage}
      />
    );
  }

  // Gate 1: Welcome / Auth Screen before onboarding or main app renders
  if (state.account === null) {
    if (gateView.screen === 'welcome') {
      return (
        <>
          <WelcomeScreen
            onStartFree={() => setGateView({ screen: 'auth', mode: 'signup' })}
            onTryNow={handleStartGuestTrial}
            onLogin={() => setGateView({ screen: 'auth', mode: 'login' })}
            onOpenParents={() => setGateView({ screen: 'auth', mode: 'login' })}
            onOpenFeedback={() => setShellFeedbackOpen(true)}
            onOpenLegal={openLegalPage}
          />
          {shellFeedbackOpen && (
            <Suspense fallback={null}>
              <LazyFeedbackModal
                isOpen={shellFeedbackOpen}
                onClose={() => setShellFeedbackOpen(false)}
                childName={state.profile.name}
                publicId={displayPublicId}
                isGuest
                sessionsCompleted={state.completedSessionsCount}
              />
            </Suspense>
          )}
        </>
      );
    }

    return (
      <Suspense fallback={<ScreenLoadingFallback />}>
        <LazyAuthScreen
          initialMode={gateView.mode}
          initialError={authUrlError}
          onBackToWelcome={() => {
            setAuthUrlError(null);
            setGateView({ screen: 'welcome' });
          }}
          onOpenLegal={openLegalPage}
          onAuthenticated={handleAuthenticatedSuccess}
        />
      </Suspense>
    );
  }

  // Re-authentication flow for a registered account to reset forgotten PIN without losing progress
  if (pinResetAuthOpen && !isGuest && state.account !== null) {
    const currentAcc = state.account;
    return (
      <Suspense fallback={<ScreenLoadingFallback />}>
        <LazyAuthScreen
          initialMode="login"
          initialError={authUrlError}
          backButtonLabelUz="Bolalar ekraniga qaytish"
          onBeforeExternalRedirect={() => stagePendingPinReset(currentAcc.id)}
          onBackToWelcome={() => {
            clearPendingPinReset();
            setAuthUrlError(null);
            setPinResetAuthOpen(false);
          }}
          onOpenLegal={openLegalPage}
          onAuthenticated={(payload) => {
            if (payload.session.id !== currentAcc.id) {
              setAuthUrlError(
                `PIN-kodni tiklash uchun aynan joriy hisobingiz (${currentAcc.contact}) bilan kiring.`,
              );
              return;
            }
            clearPendingPinReset();
            setPinResetAuthOpen(false);
            handleAuthenticatedSuccess(payload);
            setState((prev) => ({
              ...prev,
              pinSalt: null,
              pinHash: null,
              recoveryCodeHash: null,
              pinLockout: clearPinLockout(),
            }));
            setPinModalOpen(true);
          }}
        />
      </Suspense>
    );
  }

  // Upgrade modal/screen from Guest Trial -> Permanent Account without losing current progress
  if (upgradeAuthOpen && isGuest) {
    return (
      <Suspense fallback={<ScreenLoadingFallback />}>
        <LazyAuthScreen
          initialMode="signup"
          initialError={authUrlError}
          isGuestUpgrade
          defaultChildName={state.profile.name}
          defaultAvatarId={state.profile.avatarId}
          backButtonLabelUz="Sinov rejimiga qaytish"
          onBeforeExternalRedirect={() => stageGuestMigrationSnapshot(state)}
          onBackToWelcome={() => {
            setAuthUrlError(null);
            setUpgradeAuthOpen(false);
          }}
          onOpenLegal={openLegalPage}
          onAuthenticated={handleAuthenticatedSuccess}
        />
      </Suspense>
    );
  }

  // Allow returning from Child Home / Map to the landing page while keeping the session active
  if (previewWelcome && state.surveyData !== null) {
    return (
      <>
        <WelcomeScreen
          hasActiveSession
          onReturnToMap={() => setPreviewWelcome(false)}
          onStartFree={() => {
            setPreviewWelcome(false);
            if (isGuest) setUpgradeAuthOpen(true);
          }}
          onTryNow={() => setPreviewWelcome(false)}
          onLogin={() => {
            setPreviewWelcome(false);
            if (isGuest) setUpgradeAuthOpen(true);
          }}
          onOpenParents={() => {
            setPreviewWelcome(false);
            handleOpenParentButton();
          }}
          onOpenFeedback={() => setShellFeedbackOpen(true)}
          onOpenLegal={openLegalPage}
        />
        {shellFeedbackOpen && (
          <Suspense fallback={null}>
            <LazyFeedbackModal
              isOpen={shellFeedbackOpen}
              onClose={() => setShellFeedbackOpen(false)}
              childName={state.profile.name}
              publicId={displayPublicId}
              isGuest={isGuest}
              sessionsCompleted={state.completedSessionsCount}
            />
          </Suspense>
        )}
      </>
    );
  }

  // Gate 2: Full-screen 4-step Onboarding before ChildHome renders
  if (state.surveyData === null || editingSurvey) {
    return (
      <Suspense fallback={<ScreenLoadingFallback />}>
        <LazyOnboardingSurveyPage
          childName={state.profile.name}
          avatarId="fox"
          publicId={displayPublicId}
          isGuest={isGuest}
          initialSurvey={editingSurvey ? state.surveyData : null}
          onComplete={({ surveyData, recommendedWorldId }) => {
            if (!editingSurvey) {
              trackEvent('onboarding_complete');
            }
            setEditingSurvey(false);
            setRoundWorldId(recommendedWorldId);
            setState((prev) => ({
              ...prev,
              surveyData,
              dailyLimitMinutes: surveyData.dailyLimitMinutes,
              activeWorldId: recommendedWorldId,
            }));
          }}
          onCancelEdit={() => {
            if (editingSurvey && state.surveyData !== null) {
              setEditingSurvey(false);
              return;
            }
            if (state.account?.id === GUEST_TRIAL_ACCOUNT_ID) {
              setGateView({ screen: 'welcome' });
              setState((prev) => ({ ...prev, account: null, progressOwnerId: null }));
              return;
            }
            handleSignOut();
            setGateView({ screen: 'auth', mode: 'signup' });
          }}
        />
      </Suspense>
    );
  }

  // Immersive full-screen Lesson view (Mockups 07, 08, 09, 10, 12)
  if (tab === 'lesson') {
    if (bismillahPending && state.bismillahAlhamdulillahEnabled) {
      return (
        <BismillahStartCard
          key={`bismillah-${lessonSessionKey}`}
          avatarId="fox"
          worldTitle={activeRoundWorld.titleUz}
          aiOnline={aiOnline}
          onContinue={() => setBismillahPending(false)}
          onBack={goToChildHome}
        />
      );
    }

    return (
      <Suspense fallback={<ScreenLoadingFallback />}>
        <LazyLessonPlayer
          key={lessonSessionKey}
          sessionItems={sessionItems}
          wordProgressMap={state.wordProgress}
          worldId={roundWorldId}
          worldTitle={activeRoundWorld.titleUz}
          avatarId="fox"
          aiOnline={aiOnline}
          bismillahAlhamdulillahEnabled={state.bismillahAlhamdulillahEnabled}
          scriptMode={normalizeUzbekScriptMode(state.scriptMode)}
          isGuest={isGuest}
          onLetterHintTap={handleLetterHintTap}
          onWordCompleted={handleWordCompleted}
          onRoundFinished={handleRoundFinished}
          onOpenGuestUpgrade={() => {
            setTab('home');
            setUpgradeAuthOpen(true);
          }}
          onStartBonusRace={(words) => {
            if (roundWorldId <= 4) {
              startTrainRace(roundWorldId as 1 | 2 | 3 | 4, words);
            }
          }}
          onPlayAnotherRound={() =>
            startWorldRound(
              roundWorldId,
              sessionItems.map((entry) => entry.item.id),
            )
          }
          onBack={goToChildHome}
        />
        {softCapModalMode && (
          <LazySoftCapModal
            mode={softCapModalMode}
            childName={state.profile.name}
            practicedMinutes={Math.max(1, Math.floor(screenTime.practicedSeconds / 60))}
            effectiveLimitMinutes={screenTime.effectiveLimitMinutes}
            onTakeRest={() => {
              const today = getLocalDateString();
              setRestChosenDate(today);
              setSoftCapModalMode(null);
              pendingGuardedActionRef.current = null;
              activeGraceRoundRef.current = false;
              setTab('home');
            }}
            onPlayOneMoreRound={() => {
              const today = getLocalDateString();
              setState((prev) => ({ ...prev, softCapGraceUsedDate: today }));
              setRestChosenDate(null);
              activeGraceRoundRef.current = true;
              const pending = pendingGuardedActionRef.current;
              pendingGuardedActionRef.current = null;
              setSoftCapModalMode(null);
              pending?.();
            }}
            onOpenAlphabet={() => {
              setSoftCapModalMode(null);
              pendingGuardedActionRef.current = null;
              setTab('alphabet');
            }}
            onRequestParentBonus={handleRequestParentBonus}
          />
        )}
        {pinModalOpen && pinIntent === 'bonus_time' && (
          <LazyPinModal
            pinSalt={state.pinSalt}
            existingPinHash={state.pinHash}
            recoveryCodeHash={state.recoveryCodeHash}
            lockout={state.pinLockout}
            isGuest={isGuest}
            accountContact={state.account?.contact}
            onRequestAccountReauth={() => {
              if (state.account && !isGuest) {
                stagePendingPinReset(state.account.id);
                setPinModalOpen(false);
                setPinResetAuthOpen(true);
              }
            }}
            onCreatePin={({ salt, pinHash, recoveryCodeHash }) =>
              setState((prev) => ({
                ...prev,
                pinSalt: salt,
                pinHash,
                recoveryCodeHash,
                pinLockout: clearPinLockout(),
              }))
            }
            onUpdatePinAfterRecovery={(newPinHash, lockout) =>
              setState((prev) => ({
                ...prev,
                pinHash: newPinHash,
                pinLockout: lockout,
              }))
            }
            onUpdateLockout={(lockout) => setState((prev) => ({ ...prev, pinLockout: lockout }))}
            onEraseAllProgressAndResetPin={() => {
              if (!isGuest) return;
              setParentUnlocked(false);
              setState(createInitialState());
            }}
            onUnlocked={() => {
              const today = getLocalDateString();
              setState((prev) => ({
                ...prev,
                ...grantParentBonusMinutes({
                  dailyPracticeDate: prev.dailyPracticeDate,
                  todayDateStr: today,
                  todayPracticedSeconds: prev.todayPracticedSeconds,
                  parentBonusMinutesToday: prev.parentBonusMinutesToday,
                }),
              }));
              setRestChosenDate(null);
              setPinIntent('parent_corner');
              setPinModalOpen(false);
              const pending = pendingGuardedActionRef.current;
              pendingGuardedActionRef.current = null;
              pending?.();
            }}
            onClose={() => {
              setPinIntent('parent_corner');
              setPinModalOpen(false);
            }}
          />
        )}
      </Suspense>
    );
  }

  // Full-screen Game 3 — «Zukko adashdi — Xatoni top!» (`ZukkoMistakeGame`)
  if (tab === 'mistake') {
    const mistakeWorldId = roundWorldId <= 4 ? (roundWorldId as 1 | 2 | 3 | 4) : 4;
    return (
      <Suspense fallback={<ScreenLoadingFallback />}>
        <LazyZukkoMistakeGame
          key={`mistake-${mistakeSessionKey}`}
          variant="sprint"
          words={mistakeWords}
          seed={`${getLocalDateString()}-m${mistakeSessionKey}`}
          scriptMode={normalizeUzbekScriptMode(state.scriptMode)}
          worldTitle={activeRoundWorld.titleUz}
          showHud
          onPlayAgain={() => {
            if (!startZukkoMistake(mistakeWorldId)) {
              setTab('home');
            }
          }}
          onExit={goToChildHome}
        />
      </Suspense>
    );
  }

  // Full-screen Game 2 — «Poyezd poygasi» (`TrainRaceGame`)
  if (tab === 'race') {
    const raceWorldId = roundWorldId <= 4 ? (roundWorldId as 1 | 2 | 3 | 4) : 4;
    return (
      <Suspense fallback={<ScreenLoadingFallback />}>
        <LazyTrainRaceGame
          key={`race-${raceSessionKey}`}
          initialWords={raceWords}
          worldId={raceWorldId}
          worldTitle={activeRoundWorld.titleUz}
          wordProgressMap={state.wordProgress}
          recentReadingTimesMs={state.recentReadingTimesMs}
          aiOnline={aiOnline}
          scriptMode={normalizeUzbekScriptMode(state.scriptMode)}
          onLetterHintTap={handleLetterHintTap}
          onWordCompleted={handleRaceWordCompleted}
          onRaceFinished={handleRoundFinished}
          onPlayAgain={() => startTrainRace(raceWorldId)}
          onExit={goToChildHome}
        />
        {softCapModalMode && (
          <LazySoftCapModal
            mode={softCapModalMode}
            childName={state.profile.name}
            practicedMinutes={Math.max(1, Math.floor(screenTime.practicedSeconds / 60))}
            effectiveLimitMinutes={screenTime.effectiveLimitMinutes}
            onTakeRest={() => {
              setRestChosenDate(getLocalDateString());
              setSoftCapModalMode(null);
              pendingGuardedActionRef.current = null;
              activeGraceRoundRef.current = false;
              setTab('home');
            }}
            onPlayOneMoreRound={() => {
              const today = getLocalDateString();
              setState((prev) => ({ ...prev, softCapGraceUsedDate: today }));
              setRestChosenDate(null);
              activeGraceRoundRef.current = true;
              const pending = pendingGuardedActionRef.current;
              pendingGuardedActionRef.current = null;
              setSoftCapModalMode(null);
              pending?.();
            }}
            onOpenAlphabet={() => {
              setSoftCapModalMode(null);
              pendingGuardedActionRef.current = null;
              setTab('alphabet');
            }}
            onRequestParentBonus={handleRequestParentBonus}
          />
        )}
        {pinModalOpen && pinIntent === 'bonus_time' && (
          <LazyPinModal
            pinSalt={state.pinSalt}
            existingPinHash={state.pinHash}
            recoveryCodeHash={state.recoveryCodeHash}
            lockout={state.pinLockout}
            isGuest={isGuest}
            accountContact={state.account?.contact}
            onRequestAccountReauth={() => {
              if (state.account && !isGuest) {
                stagePendingPinReset(state.account.id);
                setPinModalOpen(false);
                setPinResetAuthOpen(true);
              }
            }}
            onCreatePin={({ salt, pinHash, recoveryCodeHash }) =>
              setState((prev) => ({
                ...prev,
                pinSalt: salt,
                pinHash,
                recoveryCodeHash,
                pinLockout: clearPinLockout(),
              }))
            }
            onUpdatePinAfterRecovery={(newPinHash, lockout) =>
              setState((prev) => ({
                ...prev,
                pinHash: newPinHash,
                pinLockout: lockout,
              }))
            }
            onUpdateLockout={(lockout) => setState((prev) => ({ ...prev, pinLockout: lockout }))}
            onEraseAllProgressAndResetPin={() => {
              if (!isGuest) return;
              setParentUnlocked(false);
              setState(createInitialState());
            }}
            onUnlocked={() => {
              const today = getLocalDateString();
              setState((prev) => ({
                ...prev,
                ...grantParentBonusMinutes({
                  dailyPracticeDate: prev.dailyPracticeDate,
                  todayDateStr: today,
                  todayPracticedSeconds: prev.todayPracticedSeconds,
                  parentBonusMinutesToday: prev.parentBonusMinutesToday,
                }),
              }));
              setRestChosenDate(null);
              setPinIntent('parent_corner');
              setPinModalOpen(false);
              const pending = pendingGuardedActionRef.current;
              pendingGuardedActionRef.current = null;
              pending?.();
            }}
            onClose={() => {
              setPinIntent('parent_corner');
              setPinModalOpen(false);
            }}
          />
        )}
      </Suspense>
    );
  }

  // Full-screen Uzbek Alphabet 29-letter chart & game view (Mockup 06)
  if (tab === 'alphabet') {
    return (
      <Suspense fallback={<ScreenLoadingFallback />}>
        <LazyAlphabetRecallDrawer
          letterHintCounts={state.letterHintCounts}
          letterMastery={state.letterMastery}
          avatarId="fox"
          aiOnline={aiOnline}
          totalStars={totalStarsAll}
          scriptMode={normalizeUzbekScriptMode(state.scriptMode)}
          onLetterHintTap={handleLetterHintTap}
          onLetterReviewed={handleLetterReviewed}
          onClose={() => setTab('home')}
        />
      </Suspense>
    );
  }

  // Full-screen Parent Corner view (Mockup 11)
  if (tab === 'parent' && parentUnlocked) {
    return (
      <Suspense fallback={<ScreenLoadingFallback />}>
        <LazyParentCorner
          state={state}
          aiOnline={aiOnline}
          screenTime={screenTime}
          onExitToChildHome={exitParentAreaToChildHome}
          onUpdateProfile={handleUpdateProfile}
          onUpdateDailyLimit={(minutes) =>
            setState((prev) => ({ ...prev, dailyLimitMinutes: clampDailyLimitMinutes(minutes) }))
          }
          onUpdateActiveWorld={(worldId) =>
            setState((prev) => ({ ...prev, activeWorldId: worldId }))
          }
          onResetTodayTimer={() =>
            setState((prev) => ({
              ...prev,
              dailyPracticeDate: getLocalDateString(),
              todayPracticedSeconds: 0,
            }))
          }
          onOpenSurvey={() => setEditingSurvey(true)}
          onReplayOnboarding={() => setOnboardingModal({ open: true, isReplay: true })}
          onUpdatePinHash={(newHash, lockout) =>
            setState((prev) => ({ ...prev, pinHash: newHash, pinLockout: lockout }))
          }
          onUpdateLockout={(lockout) => setState((prev) => ({ ...prev, pinLockout: lockout }))}
          onParentVerifyWord={handleParentVerifyWord}
          onImportState={handleImportState}
          onToggleBismillahAlhamdulillah={(enabled) =>
            setState((prev) => ({ ...prev, bismillahAlhamdulillahEnabled: enabled }))
          }
          onUpdateScriptMode={(mode) =>
            setState((prev) => ({ ...prev, scriptMode: mode }))
          }
          onResetProgress={() => {
            setState((prev) => ({
              ...createInitialState(),
              account: prev.account,
              profile: prev.profile,
              pinSalt: prev.pinSalt,
              pinHash: prev.pinHash,
              recoveryCodeHash: prev.recoveryCodeHash,
              dailyLimitMinutes: prev.dailyLimitMinutes,
              scriptMode: normalizeUzbekScriptMode(prev.scriptMode),
              surveyData: prev.surveyData,
              parentOnboardingDone: prev.parentOnboardingDone,
              bismillahAlhamdulillahEnabled: prev.bismillahAlhamdulillahEnabled,
              firstSessionFeedbackPrompted: prev.firstSessionFeedbackPrompted,
            }));
          }}
          onSignOut={handleSignOut}
          onOpenGuestUpgrade={() => setUpgradeAuthOpen(true)}
          onOpenLegal={openLegalPage}
          onMarkNotificationsRead={(ids) => {
            setState((prev) => ({
              ...prev,
              readNotificationIds: Array.from(new Set([...prev.readNotificationIds, ...ids])),
            }));
          }}
        />
      </Suspense>
    );
  }

  // Child Home Screen (Mockup 04 & Mobile Phone 1)
  return (
    <div className="app-shell">
      <StorybookBackdrop />

      <header className="app-header">
        <div className="app-header-left">
          <button
            type="button"
            className="brand"
            onClick={() => {
              playFeedbackChime('pop');
              setPreviewWelcome(true);
            }}
            title="Bosh sahifa"
            aria-label="ZukkoKids — Bosh sahifa"
          >
            <img src="/images/logo.webp" alt="ZukkoKids" className="brand-logo-img" draggable={false} />
          </button>

          <span className="stars-pill-3d" aria-label="Jami yulduzlar">
            <Star size={18} fill="#F59E0B" color="#B45309" />
            <span>{totalStarsAll}</span>
          </span>

          <button
            type="button"
            className="abc-pill-3d nav-btn btn-hear-child"
            onClick={() => {
              playFeedbackChime('pop');
              setTab('alphabet');
            }}
            aria-label="O‘zbek Alifbosi — 29 ta harf va tutuq belgisi"
          >
            <span className="abc-letter abc-a">A</span>
            <span className="abc-letter abc-b">B</span>
            <span className="abc-letter abc-c">D</span>
          </button>
        </div>

        <button
          type="button"
          className="btn-3d-cream btn-compact btn-with-icon nav-btn"
          onClick={handleOpenParentButton}
        >
          <span>Ota-ona</span>
          <Lock size={15} color="#D97706" />
        </button>
      </header>

      {loaded.recoveredCorruptData && (
        <div className="corrupt-banner">
          Saqlangan ma’lumot buzilgani uchun zaxiraga olindi va ilova yangidan boshlandi.
        </div>
      )}

      <main className="app-main">
        <ChildHome
          childName={state.profile.name}
          avatarId={state.profile.avatarId}
          publicId={displayPublicId}
          isGuest={isGuest}
          onOpenGuestUpgrade={() => {
            setTab('home');
            setUpgradeAuthOpen(true);
          }}
          onUpdateChildProfile={(patch) =>
            setState((prev) => ({
              ...prev,
              profile: {
                ...prev.profile,
                name: patch.name,
                avatarId: patch.avatarId,
              },
            }))
          }
          seenWordIds={state.seenWordIds}
          masteredWordsCount={masteredWordsCount}
          activeWorldId={state.activeWorldId}
          screenTime={screenTime}
          onStartWorldRound={startWorldRound}
          onStartTrainRace={(worldId) => startTrainRace(worldId)}
          onStartZukkoMistake={(worldId) => startZukkoMistake(worldId)}
          onRequestParentBonus={handleRequestParentBonus}
          onOpenAlphabetRecall={() => setTab('alphabet')}
        />
      </main>

      <footer className="app-beta-footer">
        <span>ZukkoKids</span>
        <button
          type="button"
          className="beta-feedback-link"
          onClick={() => {
            playFeedbackChime('pop');
            setPreviewWelcome(true);
          }}
        >
          Bosh sahifa
        </button>
      </footer>

      {guestReturnPromptOpen && isGuest && !upgradeAuthOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="guest-return-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              playFeedbackChime('pop');
              setGuestReturnPromptOpen(false);
            }
          }}
        >
          <div className="modal-card guest-return-modal">
            <div className="modal-header-row">
              <div className="modal-title-with-icon">
                <span className="modal-icon-badge" aria-hidden="true">
                  <MascotSvg size={28} />
                </span>
                <h2 id="guest-return-modal-title" className="modal-title">
                  Qaytganingizdan xursandmiz!
                </h2>
              </div>
              <button
                type="button"
                className="btn-circle-close"
                onClick={() => {
                  playFeedbackChime('pop');
                  setGuestReturnPromptOpen(false);
                }}
                aria-label="Yopish"
              >
                <CloseIcon size={18} />
              </button>
            </div>

            <p className="onboarding-text" style={{ marginTop: 8 }}>
              Siz hozir <strong>Sinov rejimida</strong>siz. Natijalaringiz faqat shu brauzerda
              saqlanmoqda. Telegram yoki Google orqali 10 soniyada ro‘yxatdan o‘tsangiz, barcha
              yulduzlar va o‘qilgan so‘zlar bulutda saqlanadi hamda kundalik eslatmalar yoqiladi!
            </p>

            {(state.seenWordIds.length > 0 || totalStarsAll > 0) && (
              <div className="guest-return-stats">
                <span>{state.seenWordIds.length} ta ko‘rilgan so‘z</span>
                <span>·</span>
                <span>{totalStarsAll} ta yulduzcha</span>
              </div>
            )}

            <div className="guest-return-actions">
              <button
                type="button"
                className="btn-3d-emerald btn-with-icon"
                onClick={() => {
                  playFeedbackChime('pop');
                  setGuestReturnPromptOpen(false);
                  setUpgradeAuthOpen(true);
                }}
              >
                <Cloud size={18} aria-hidden="true" />
                <span>Telegram / Google bilan ro‘yxatdan o‘tish</span>
              </button>
              <button
                type="button"
                className="btn-3d-cream"
                onClick={() => {
                  playFeedbackChime('pop');
                  setGuestReturnPromptOpen(false);
                }}
              >
                Keyinroq (Sinovda davom etish)
              </button>
            </div>
          </div>
        </div>
      )}

      {onboardingModal.open && (
        <Suspense fallback={<ScreenLoadingFallback />}>
          <LazyParentOnboardingModal
            unverifiedCap={state.unverifiedCap}
            isReplay={onboardingModal.isReplay}
            onComplete={() => {
              const wasReplay = onboardingModal.isReplay;
              setOnboardingModal({ open: false, isReplay: false });
              if (!wasReplay) {
                setState((prev) => ({ ...prev, parentOnboardingDone: true }));
                setPinModalOpen(true);
              }
            }}
            onClose={() => setOnboardingModal({ open: false, isReplay: false })}
          />
        </Suspense>
      )}

      {softCapModalMode && (
        <Suspense fallback={<ScreenLoadingFallback />}>
          <LazySoftCapModal
            mode={softCapModalMode}
            childName={state.profile.name}
            practicedMinutes={Math.max(1, Math.floor(screenTime.practicedSeconds / 60))}
            effectiveLimitMinutes={screenTime.effectiveLimitMinutes}
            onTakeRest={() => {
              setRestChosenDate(getLocalDateString());
              setSoftCapModalMode(null);
              pendingGuardedActionRef.current = null;
              activeGraceRoundRef.current = false;
              setTab('home');
            }}
            onPlayOneMoreRound={() => {
              const today = getLocalDateString();
              setState((prev) => ({ ...prev, softCapGraceUsedDate: today }));
              setRestChosenDate(null);
              activeGraceRoundRef.current = true;
              const pending = pendingGuardedActionRef.current;
              pendingGuardedActionRef.current = null;
              setSoftCapModalMode(null);
              pending?.();
            }}
            onOpenAlphabet={() => {
              setSoftCapModalMode(null);
              pendingGuardedActionRef.current = null;
              setTab('alphabet');
            }}
            onRequestParentBonus={handleRequestParentBonus}
          />
        </Suspense>
      )}

      {pinModalOpen && (
        <Suspense fallback={<ScreenLoadingFallback />}>
          <LazyPinModal
            pinSalt={state.pinSalt}
            existingPinHash={state.pinHash}
            recoveryCodeHash={state.recoveryCodeHash}
            lockout={state.pinLockout}
            isGuest={isGuest}
            accountContact={state.account?.contact}
            onRequestAccountReauth={() => {
              if (state.account && !isGuest) {
                stagePendingPinReset(state.account.id);
                setPinModalOpen(false);
                setPinResetAuthOpen(true);
              }
            }}
            onCreatePin={({ salt, pinHash, recoveryCodeHash }) =>
              setState((prev) => ({
                ...prev,
                pinSalt: salt,
                pinHash,
                recoveryCodeHash,
                pinLockout: clearPinLockout(),
              }))
            }
            onUpdatePinAfterRecovery={(newPinHash, lockout) =>
              setState((prev) => ({
                ...prev,
                pinHash: newPinHash,
                pinLockout: lockout,
              }))
            }
            onUpdateLockout={(lockout) => setState((prev) => ({ ...prev, pinLockout: lockout }))}
            onEraseAllProgressAndResetPin={() => {
              if (!isGuest) return;
              setParentUnlocked(false);
              setState(createInitialState());
            }}
            onUnlocked={() => {
              if (pinIntent === 'bonus_time') {
                const today = getLocalDateString();
                setState((prev) => ({
                  ...prev,
                  ...grantParentBonusMinutes({
                    dailyPracticeDate: prev.dailyPracticeDate,
                    todayDateStr: today,
                    todayPracticedSeconds: prev.todayPracticedSeconds,
                    parentBonusMinutesToday: prev.parentBonusMinutesToday,
                  }),
                }));
                setRestChosenDate(null);
                setPinIntent('parent_corner');
                setPinModalOpen(false);
                const pending = pendingGuardedActionRef.current;
                pendingGuardedActionRef.current = null;
                pending?.();
                return;
              }
              trackEvent('parent_corner_opened');
              setPinModalOpen(false);
              setParentUnlocked(true);
              setTab('parent');
            }}
            onClose={() => {
              setPinIntent('parent_corner');
              setPinModalOpen(false);
            }}
          />
        </Suspense>
      )}
    </div>
  );
}

export default App;
