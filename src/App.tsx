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
  clearVerifiedSubscriptionCache,
  createSubscriptionSyncController,
  DEFAULT_SELECTED_PLAN_ID,
  EMPTY_SUBSCRIPTION_STATUS,
  fetchSubscriptionStatusDetailed,
  hydrateInitialSubscriptionStatus,
  isFreeDailyLimitReached,
  isSubscriptionEffectivelyActive,
  isWorldLockedForUser,
  markSubscriptionActivatedModalSeen,
  shouldShowSubscriptionActivatedModal,
  writeVerifiedSubscriptionCache,
  type SubscriptionPlanId,
  type SubscriptionStatus,
} from './logic/subscription';
import {
  buildRaceSprintWords,
  guardRaceWordCompletion,
} from './logic/trainRaceEngine';
import { buildZukkoMistakeSprintWords } from './logic/zukkoMistakeEngine';
import {
  resolveDefaultMemoryDifficulty,
  resolveMemoryWorldId,
  type MemoryMatchDifficulty,
} from './logic/memoryMatchEngine';
import type { LetterIslandMode } from './logic/letterIslandEngine';
import type { PostLessonBonusPlan } from './logic/worldMiniGameDirector';
import {
  createInitialWorld0Progress,
  recordWorld0LessonCompleted,
  shouldCountWorld0LessonTowardFreeRoundCap,
} from './logic/world0Engine';
import type { World0LessonId } from './data/world0Curriculum';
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
import { Lock, Star } from './components/Icons';
import {
  LEGAL_PATHS,
  LegalScreen,
  resolveLegalKind,
  type LegalKind,
} from './components/LegalScreen';
import {
  isSubscriptionPath,
  SUBSCRIPTION_PRIMARY_PATH,
  SubscriptionScreen,
} from './components/SubscriptionScreen';
import { ADMIN_PATH, isAdminPath } from './logic/admin';
import {
  buildArticlePath,
  resolveArticlesRoute,
  type ArticlesRoute,
} from './logic/articles';
import {
  buildStoryPath,
  resolveStoriesRoute,
  type StoriesRoute,
} from './logic/stories';
import { ParentGateModal, type ParentGateReason } from './components/ParentGateModal';
import { SubscriptionActivatedModal } from './components/SubscriptionActivatedModal';
import type { WordAttemptReport } from './components/LessonPlayer';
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
const LazyMemoryMatchGame = lazy(() =>
  import('./components/games/MemoryMatchGame').then((m) => ({ default: m.MemoryMatchGame })),
);
const LazyLetterIslandGame = lazy(() =>
  import('./components/games/LetterIslandGame').then((m) => ({ default: m.LetterIslandGame })),
);
const LazyWorld0Player = lazy(() =>
  import('./components/games/World0Player').then((m) => ({ default: m.World0Player })),
);
const LazySoftCapModal = lazy(() =>
  import('./components/games/SoftCapModal').then((m) => ({ default: m.SoftCapModal })),
);
const LazyArticlesScreen = lazy(() =>
  import('./components/ArticlesScreen').then((m) => ({ default: m.ArticlesScreen })),
);
const LazyAdminScreen = lazy(() =>
  import('./components/AdminScreen').then((m) => ({ default: m.AdminScreen })),
);
const LazyStoryCatalogScreen = lazy(() =>
  import('./components/stories/StoryCatalogScreen').then((m) => ({
    default: m.StoryCatalogScreen,
  })),
);
const LazyStoryPlayerScreen = lazy(() =>
  import('./components/stories/StoryPlayerScreen').then((m) => ({
    default: m.StoryPlayerScreen,
  })),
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

type ViewTab = 'home' | 'world0' | 'alphabet' | 'lesson' | 'race' | 'mistake' | 'memory' | 'island' | 'parent';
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
  const [raceIsBonus, setRaceIsBonus] = useState(false);
  const [mistakeWords, setMistakeWords] = useState<WordPoolItem[]>([]);
  const [mistakeSessionKey, setMistakeSessionKey] = useState(0);
  const [memoryDifficulty, setMemoryDifficulty] = useState<MemoryMatchDifficulty>('easy');
  const [memoryVariant, setMemoryVariant] = useState<'standalone' | 'lesson_bonus'>('standalone');
  const [memorySeedItems, setMemorySeedItems] = useState<WordPoolItem[]>([]);
  const [memorySessionKey, setMemorySessionKey] = useState(0);
  const [islandInitialMode, setIslandInitialMode] = useState<LetterIslandMode>('trace');
  const [islandSessionKey, setIslandSessionKey] = useState(0);
  const [world0SessionKey, setWorld0SessionKey] = useState(0);
  const [world0InitialLessonId, setWorld0InitialLessonId] = useState<World0LessonId | undefined>(
    undefined,
  );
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
  const [shellFeedbackOpen, setShellFeedbackOpen] = useState<boolean>(false);
  const [previewWelcome, setPreviewWelcome] = useState<boolean>(false);
  const [legalKind, setLegalKind] = useState<LegalKind | null>(() =>
    typeof window !== 'undefined' ? resolveLegalKind(window.location.pathname) : null,
  );
  const [subscriptionOpen, setSubscriptionOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? isSubscriptionPath(window.location.pathname) : false,
  );
  const [articlesRoute, setArticlesRoute] = useState<ArticlesRoute | null>(() =>
    typeof window !== 'undefined' ? resolveArticlesRoute(window.location.pathname) : null,
  );
  const [storiesRoute, setStoriesRoute] = useState<StoriesRoute | null>(() =>
    typeof window !== 'undefined' ? resolveStoriesRoute(window.location.pathname) : null,
  );
  const [adminOpen, setAdminOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? isAdminPath(window.location.pathname) : false,
  );
  const [returnToAdminAfterAuth, setReturnToAdminAfterAuth] = useState<boolean>(false);
  const [returnToAdminFromArticles, setReturnToAdminFromArticles] = useState<boolean>(false);
  const [subscriptionStatus, setSubscriptionStatus] = useState<SubscriptionStatus>(() =>
    hydrateInitialSubscriptionStatus(loaded.state.account),
  );
  const subSyncRef = useRef(
    createSubscriptionSyncController(
      loaded.state.account && !isGuestAccount(loaded.state.account)
        ? loaded.state.account.id
        : null,
    ),
  );
  const latestSubscriptionRef = useRef(subscriptionStatus);
  latestSubscriptionRef.current = subscriptionStatus;
  const lastBackgroundSubSyncMsRef = useRef<number>(0);
  const remoteSessionActiveRef = useRef(remoteSessionActive);
  remoteSessionActiveRef.current = remoteSessionActive;
  const [selectedTariffPlanId, setSelectedTariffPlanId] =
    useState<SubscriptionPlanId>(DEFAULT_SELECTED_PLAN_ID);
  const [returnToSubscriptionAfterAuth, setReturnToSubscriptionAfterAuth] =
    useState<boolean>(false);
  const [parentGateState, setParentGateState] = useState<{
    reason: ParentGateReason;
    worldTitle?: string;
  } | null>(null);
  const [activatedModalOpen, setActivatedModalOpen] = useState<boolean>(false);
  const appOpenTrackedRef = useRef<boolean>(false);
  const latestAccountRef = useRef(state.account);
  latestAccountRef.current = state.account;
  const latestOwnerIdRef = useRef(state.progressOwnerId);
  latestOwnerIdRef.current = state.progressOwnerId;

  useEffect(() => {
    const handlePopState = () => {
      setLegalKind(resolveLegalKind(window.location.pathname));
      setSubscriptionOpen(isSubscriptionPath(window.location.pathname));
      setArticlesRoute(resolveArticlesRoute(window.location.pathname));
      setStoriesRoute(resolveStoriesRoute(window.location.pathname));
      setAdminOpen(isAdminPath(window.location.pathname));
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
    setSubscriptionOpen(false);
    setArticlesRoute(null);
    setStoriesRoute(null);
    setAdminOpen(false);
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

  const applyVerifiedSubscription = useCallback((userId: string, rawSubscription: unknown) => {
    const { status } = subSyncRef.current.commitDirect(userId, rawSubscription);
    setSubscriptionStatus(status);
  }, []);

  const resetSubscriptionState = useCallback(() => {
    subSyncRef.current.reset();
    clearVerifiedSubscriptionCache();
    setSubscriptionStatus(EMPTY_SUBSCRIPTION_STATUS);
  }, []);

  const refreshSubscriptionStatus = useCallback(async (targetUserId?: string) => {
    const currentAcc = latestAccountRef.current;
    const userId =
      targetUserId ?? (currentAcc && !isGuestAccount(currentAcc) ? currentAcc.id : null);
    if (!userId) return;

    const reqSeq = subSyncRef.current.beginRequest(userId);
    if (reqSeq === null) return;

    const result = await fetchSubscriptionStatusDetailed();
    const resolved = subSyncRef.current.resolveRequest({
      seq: reqSeq,
      userId,
      currentStatus: latestSubscriptionRef.current,
      result,
    });
    if (resolved.applied) {
      setSubscriptionStatus(resolved.status);
    }
  }, []);

  const openSubscriptionPage = useCallback(() => {
    if (typeof window !== 'undefined') {
      if (!isSubscriptionPath(window.location.pathname)) {
        window.history.pushState({}, '', SUBSCRIPTION_PRIMARY_PATH);
      }
      window.scrollTo?.(0, 0);
    }
    setParentGateState(null);
    setLegalKind(null);
    setArticlesRoute(null);
    setStoriesRoute(null);
    setAdminOpen(false);
    setSubscriptionOpen(true);
    if (latestAccountRef.current && !isGuestAccount(latestAccountRef.current)) {
      void refreshSubscriptionStatus();
    }
  }, [refreshSubscriptionStatus]);

  const closeSubscriptionPage = useCallback(() => {
    if (typeof window !== 'undefined') {
      if (isSubscriptionPath(window.location.pathname)) {
        window.history.pushState({}, '', '/');
      }
      window.scrollTo?.(0, 0);
    }
    setSubscriptionOpen(false);
  }, []);

  const openArticlesPage = useCallback((slug?: string) => {
    const cleanSlug = (slug || '').trim();
    const nextPath = buildArticlePath(cleanSlug || undefined);
    if (typeof window !== 'undefined') {
      if (`${window.location.pathname}${window.location.search}` !== nextPath) {
        window.history.pushState({}, '', nextPath);
      }
      window.scrollTo?.(0, 0);
    }
    setParentGateState(null);
    setLegalKind(null);
    setSubscriptionOpen(false);
    setStoriesRoute(null);
    setAdminOpen(false);
    setArticlesRoute(cleanSlug ? { view: 'detail', slug: cleanSlug } : { view: 'index' });
  }, []);

  const closeArticlesPage = useCallback(() => {
    if (typeof window !== 'undefined') {
      if (resolveArticlesRoute(window.location.pathname) !== null) {
        window.history.pushState({}, '', '/');
      }
      window.scrollTo?.(0, 0);
    }
    setArticlesRoute(null);
  }, []);

  const openAdminPage = useCallback(() => {
    if (typeof window !== 'undefined') {
      if (!isAdminPath(window.location.pathname)) {
        window.history.pushState({}, '', ADMIN_PATH);
      }
      window.scrollTo?.(0, 0);
    }
    setParentGateState(null);
    setLegalKind(null);
    setSubscriptionOpen(false);
    setArticlesRoute(null);
    setStoriesRoute(null);
    setReturnToAdminFromArticles(false);
    setAdminOpen(true);
  }, []);

  const openStoriesPage = useCallback((slug?: string) => {
    const cleanSlug = (slug || '').trim();
    const nextPath = buildStoryPath(cleanSlug || undefined);
    if (typeof window !== 'undefined') {
      if (window.location.pathname !== nextPath) {
        window.history.pushState({}, '', nextPath);
      }
      window.scrollTo?.(0, 0);
    }
    setParentGateState(null);
    setLegalKind(null);
    setSubscriptionOpen(false);
    setArticlesRoute(null);
    setAdminOpen(false);
    setStoriesRoute(cleanSlug ? { view: 'player', slug: cleanSlug } : { view: 'index' });
  }, []);

  const closeStoriesPage = useCallback(() => {
    if (typeof window !== 'undefined') {
      if (resolveStoriesRoute(window.location.pathname) !== null) {
        window.history.pushState({}, '', '/');
      }
      window.scrollTo?.(0, 0);
    }
    setStoriesRoute(null);
  }, []);

  const closeAdminPage = useCallback(() => {
    if (typeof window !== 'undefined') {
      if (isAdminPath(window.location.pathname)) {
        window.history.pushState({}, '', '/');
      }
      window.scrollTo?.(0, 0);
    }
    setAdminOpen(false);
  }, []);

  useEffect(() => {
    saveAlifboState(state);
  }, [state]);

  // Show one-time celebratory modal when user returns and their subscription is active
  useEffect(() => {
    if (shouldShowSubscriptionActivatedModal(subscriptionStatus)) {
      setActivatedModalOpen(true);
    }
  }, [subscriptionStatus]);

  const handleDismissActivatedModal = useCallback(() => {
    markSubscriptionActivatedModalSeen(subscriptionStatus.expiresAt);
    setActivatedModalOpen(false);
    if (subscriptionOpen) {
      closeSubscriptionPage();
    }
    setTab('home');
  }, [subscriptionStatus.expiresAt, subscriptionOpen, closeSubscriptionPage]);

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
      subscription?: unknown;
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
      if (payload.subscription !== undefined && payload.subscription !== null) {
        applyVerifiedSubscription(remoteSession.id, payload.subscription);
      } else {
        const { userChanged } = subSyncRef.current.bindUser(remoteSession.id);
        if (userChanged) {
          setSubscriptionStatus(EMPTY_SUBSCRIPTION_STATUS);
        }
        if (payload.dbSynced !== false) {
          void refreshSubscriptionStatus(remoteSession.id);
        }
      }
      setAuthUrlError(null);
      setUpgradeAuthOpen(false);
      setPinResetAuthOpen(false);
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
            subscription: res.subscription,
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
              subscription: tgLinkRes.subscription,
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
              subscription: tgRes.subscription,
            });
            return;
          }
        }

        // Only clear sticky subscription cache when the server explicitly confirmed
        // the session is unauthenticated (never on offline / 5xx / timeout).
        if (!res.transientError && (res.httpStatus === 401 || (res.dbConfigured && !res.authenticated))) {
          resetSubscriptionState();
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
  }, [applyVerifiedSubscription, refreshSubscriptionStatus, resetSubscriptionState]);

  // Silent background subscription sync on app resume (visibilitychange) and network reconnect (online)
  useEffect(() => {
    const acc = state.account;
    if (!acc || isGuestAccount(acc)) return;

    const runBackgroundSync = async (force: boolean) => {
      const nowMs = Date.now();
      // Immediately lock if local verified expiry has genuinely passed
      const currentSub = latestSubscriptionRef.current;
      if (currentSub.isActive && !isSubscriptionEffectivelyActive(currentSub, nowMs)) {
        const expiredStatus: SubscriptionStatus = {
          isActive: false,
          planId: null,
          expiresAt: null,
          pendingRequest: currentSub.pendingRequest,
        };
        writeVerifiedSubscriptionCache(acc.id, expiredStatus, { nowMs });
        setSubscriptionStatus(expiredStatus);
      }

      if (!force && nowMs - lastBackgroundSubSyncMsRef.current < 15_000) {
        return;
      }
      lastBackgroundSubSyncMsRef.current = nowMs;

      if (!remoteSessionActiveRef.current) {
        const me = await fetchCurrentSession();
        if (me.authenticated && me.session) {
          setRemoteSessionActive(true);
          if (me.subscription !== undefined && me.subscription !== null) {
            applyVerifiedSubscription(me.session.id, me.subscription);
            return;
          }
        } else if (
          !me.transientError &&
          (me.httpStatus === 401 || (me.dbConfigured && !me.authenticated))
        ) {
          resetSubscriptionState();
          return;
        }
      }

      await refreshSubscriptionStatus(acc.id);
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void runBackgroundSync(false);
      }
    };
    const handleOnline = () => {
      void runBackgroundSync(true);
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', handleOnline);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('online', handleOnline);
    };
  }, [
    state.account,
    applyVerifiedSubscription,
    refreshSubscriptionStatus,
    resetSubscriptionState,
  ]);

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

  // Track healthy daily screen-time while child is playing a reading round or mini-game,
  // and defer SW deploy reloads until the child exits the active session.
  useEffect(() => {
    setPwaReloadDeferral(
      tab === 'lesson' ||
        tab === 'world0' ||
        tab === 'race' ||
        tab === 'mistake' ||
        tab === 'memory' ||
        tab === 'island' ||
        storiesRoute?.view === 'player',
    );
  }, [tab, storiesRoute]);

  useEffect(() => {
    if (
      (tab !== 'lesson' || bismillahPending) &&
      tab !== 'world0' &&
      tab !== 'race' &&
      tab !== 'mistake' &&
      tab !== 'memory' &&
      tab !== 'island'
    ) {
      return;
    }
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
      setState((prev) => ({ ...prev, activeWorldId: worldId, world0Active: false }));
      setTab('lesson');
    },
    [state.wordProgress, state.letterHintCounts, state.bismillahAlhamdulillahEnabled],
  );

  const hasActiveSubscription = isSubscriptionEffectivelyActive(subscriptionStatus);

  const checkFreeDailyLimitAndGate = useCallback((): boolean => {
    const today = getLocalDateString();
    const limitReached = isFreeDailyLimitReached({
      hasActiveSubscription,
      dailyPracticeDate: state.dailyPracticeDate,
      todayDateStr: today,
      todayPracticedSeconds: state.todayPracticedSeconds,
      dailyRoundsDate: state.dailyRoundsDate,
      dailyRoundsCompleted: state.dailyRoundsCompleted,
    });
    if (limitReached) {
      setParentGateState({ reason: 'daily_limit' });
      return true;
    }
    return false;
  }, [
    hasActiveSubscription,
    state.dailyPracticeDate,
    state.todayPracticedSeconds,
    state.dailyRoundsDate,
    state.dailyRoundsCompleted,
  ]);

  const handleLockedWorldTap = useCallback((worldId: 1 | 2 | 3 | 4 | 5) => {
    const world = READING_WORLDS.find((w) => w.worldId === worldId);
    setParentGateState({
      reason: 'locked_world',
      worldTitle: world ? world.titleUz : `${worldId}-olam`,
    });
  }, []);

  const startWorldRound = useCallback(
    (worldId: 1 | 2 | 3 | 4 | 5, recentSessionWordIds?: readonly string[]) => {
      if (isWorldLockedForUser(worldId, hasActiveSubscription)) {
        handleLockedWorldTap(worldId);
        return;
      }
      if (checkFreeDailyLimitAndGate()) {
        return;
      }
      attemptSoftCapGuardedAction(() => startWorldRoundImmediate(worldId, recentSessionWordIds));
    },
    [
      hasActiveSubscription,
      handleLockedWorldTap,
      checkFreeDailyLimitAndGate,
      attemptSoftCapGuardedAction,
      startWorldRoundImmediate,
    ],
  );

  const startTrainRaceImmediate = useCallback(
    (
      worldId: 1 | 2 | 3 | 4,
      seedItems?: readonly WordPoolItem[],
      isBonus = false,
    ) => {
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
      setRaceIsBonus(isBonus);
      setRaceSessionKey((prev) => prev + 1);
      setBismillahPending(false);
      setTab('race');
    },
    [state.wordProgress, state.letterHintCounts],
  );

  const startTrainRace = useCallback(
    (worldId: 1 | 2 | 3 | 4, seedItems?: readonly WordPoolItem[]) => {
      if (checkFreeDailyLimitAndGate()) return;
      attemptSoftCapGuardedAction(() => startTrainRaceImmediate(worldId, seedItems, false));
    },
    [checkFreeDailyLimitAndGate, attemptSoftCapGuardedAction, startTrainRaceImmediate],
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
      if (checkFreeDailyLimitAndGate()) return false;
      return attemptSoftCapGuardedAction(() => startZukkoMistakeImmediate(worldId));
    },
    [checkFreeDailyLimitAndGate, attemptSoftCapGuardedAction, startZukkoMistakeImmediate],
  );

  const startMemoryMatchImmediate = useCallback(
    (
      worldId: 1 | 2 | 3 | 4,
      difficultyOverride?: MemoryMatchDifficulty,
      opts?: { variant?: 'standalone' | 'lesson_bonus'; seedItems?: readonly WordPoolItem[] },
    ) => {
      const safeWorldId = resolveMemoryWorldId(worldId);
      setRoundWorldId(safeWorldId);
      setMemoryVariant(opts?.variant ?? 'standalone');
      setMemorySeedItems(opts?.seedItems ? [...opts.seedItems] : []);
      setMemoryDifficulty(difficultyOverride ?? resolveDefaultMemoryDifficulty(safeWorldId));
      setMemorySessionKey((prev) => prev + 1);
      setBismillahPending(false);
      setTab('memory');
    },
    [],
  );

  const startMemoryMatch = useCallback(
    (worldId: 1 | 2 | 3 | 4, difficultyOverride?: MemoryMatchDifficulty): boolean => {
      if (checkFreeDailyLimitAndGate()) return false;
      return attemptSoftCapGuardedAction(() =>
        startMemoryMatchImmediate(worldId, difficultyOverride, {
          variant: 'standalone',
          seedItems: [],
        }),
      );
    },
    [checkFreeDailyLimitAndGate, attemptSoftCapGuardedAction, startMemoryMatchImmediate],
  );

  const startLetterIslandImmediate = useCallback((initialMode: LetterIslandMode = 'trace') => {
    setIslandInitialMode(initialMode);
    setIslandSessionKey((prev) => prev + 1);
    setBismillahPending(false);
    setTab('island');
  }, []);

  const startLetterIsland = useCallback(
    (initialMode: LetterIslandMode = 'trace'): boolean => {
      if (checkFreeDailyLimitAndGate()) return false;
      return attemptSoftCapGuardedAction(() => startLetterIslandImmediate(initialMode));
    },
    [checkFreeDailyLimitAndGate, attemptSoftCapGuardedAction, startLetterIslandImmediate],
  );

  /**
   * Launch a post-lesson Victory bonus mini-game without tripping the free daily
   * round gate (while still honoring the parent's SoftCap healthy screen-time limit).
   */
  const handleStartPostLessonBonus = useCallback(
    (plan: PostLessonBonusPlan) => {
      if (plan.kind === 'stories') {
        openStoriesPage();
        return;
      }
      if (plan.kind === 'letter_island') {
        attemptSoftCapGuardedAction(() =>
          startLetterIslandImmediate(plan.islandMode ?? 'bridge'),
        );
        return;
      }
      const safeWorldId = resolveMemoryWorldId(roundWorldId);
      if (plan.kind === 'memory_mini') {
        attemptSoftCapGuardedAction(() =>
          startMemoryMatchImmediate(safeWorldId, 'mini', {
            variant: 'lesson_bonus',
            seedItems: plan.seedWords,
          }),
        );
        return;
      }
      attemptSoftCapGuardedAction(() =>
        startTrainRaceImmediate(safeWorldId, plan.seedWords, true),
      );
    },
    [
      roundWorldId,
      openStoriesPage,
      attemptSoftCapGuardedAction,
      startLetterIslandImmediate,
      startMemoryMatchImmediate,
      startTrainRaceImmediate,
    ],
  );

  const startWorld0Immediate = useCallback((forcedLessonId?: World0LessonId) => {
    setWorld0InitialLessonId(forcedLessonId);
    setWorld0SessionKey((prev) => prev + 1);
    setBismillahPending(false);
    setState((prev) => (prev.world0Active ? prev : { ...prev, world0Active: true }));
    setTab('world0');
  }, []);

  const startWorld0 = useCallback(
    (forcedLessonId?: World0LessonId): boolean => {
      if (checkFreeDailyLimitAndGate()) return false;
      return attemptSoftCapGuardedAction(() => startWorld0Immediate(forcedLessonId));
    },
    [checkFreeDailyLimitAndGate, attemptSoftCapGuardedAction, startWorld0Immediate],
  );

  const handleWorld0LessonCompleted = useCallback(
    (payload: { lessonId: World0LessonId; masteryFirstTryScore?: number }) => {
      const today = getLocalDateString();
      const countTowardRoundCap = shouldCountWorld0LessonTowardFreeRoundCap(payload.lessonId);
      setState((prev) => {
        const nextW0 = recordWorld0LessonCompleted(prev.world0Progress, {
          lessonId: payload.lessonId,
          masteryFirstTryScore: payload.masteryFirstTryScore,
          nowIso: new Date().toISOString(),
        });
        const sameDay = Boolean(prev.dailyRoundsDate) && (prev.dailyRoundsDate ?? '') >= today;
        return {
          ...prev,
          world0Progress: nextW0,
          world0Active: payload.lessonId === 6 ? false : true,
          activeWorldId: payload.lessonId === 6 ? 1 : prev.activeWorldId,
          totalEffortStars: prev.totalEffortStars + (payload.lessonId === 6 ? 3 : 1),
          practiceDates: recordPracticeDate(prev.practiceDates, today),
          ...(countTowardRoundCap
            ? {
                completedSessionsCount: prev.completedSessionsCount + 1,
                dailyRoundsDate: today,
                dailyRoundsCompleted: (sameDay ? (prev.dailyRoundsCompleted ?? 0) : 0) + 1,
              }
            : {}),
        };
      });
    },
    [],
  );

  const handleRequestParentBonus = useCallback(() => {
    setSoftCapModalMode(null);
    if (!hasActiveSubscription) {
      setParentGateState({ reason: 'daily_limit' });
      return;
    }
    setPinIntent('bonus_time');
    setPinModalOpen(true);
  }, [hasActiveSubscription]);

  const handleRoundFinished = useCallback(() => {
    const today = getLocalDateString();
    setState((prev) => {
      const sameDay = Boolean(prev.dailyRoundsDate) && (prev.dailyRoundsDate ?? '') >= today;
      return {
        ...prev,
        completedSessionsCount: prev.completedSessionsCount + 1,
        dailyRoundsDate: today,
        dailyRoundsCompleted: (sameDay ? (prev.dailyRoundsCompleted ?? 0) : 0) + 1,
      };
    });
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

  const handleBonusRaceWordCompleted = useCallback((report: WordAttemptReport) => {
    // Post-lesson bonus TrainRace awards effort stars only; never mutates SRS wordProgress or round caps.
    const todayStr = getLocalDateString();
    setState((prev) => ({
      ...prev,
      totalEffortStars: prev.totalEffortStars + Math.max(1, report.starsEarned),
      practiceDates: recordPracticeDate(prev.practiceDates, todayStr),
    }));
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
    registerGuestAppVisit({ isGuest: false, hasCompletedOnboarding: false });
    setRemoteSessionActive(false);
    resetSubscriptionState();
    setReturnToSubscriptionAfterAuth(false);
    setParentGateState(null);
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
  }, [remoteSessionActive, state, resetSubscriptionState]);

  const handleStartGuestTrial = useCallback(() => {
    const nowIso = new Date().toISOString();
    setUpgradeAuthOpen(false);
    resetSubscriptionState();
    registerGuestAppVisit({
      isGuest: true,
      hasCompletedOnboarding: true,
    });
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
  }, [state.surveyData, resetSubscriptionState]);

  const handleAuthenticatedSuccess = useCallback(
    (payload: {
      session: NonNullable<AlifboState['account']>;
      childName: string;
      avatarId: string;
      isNewSignup: boolean;
      remoteState?: unknown | null;
      isRemote?: boolean;
      subscription?: SubscriptionStatus;
    }) => {
      const { session, childName, avatarId, isNewSignup, remoteState, isRemote, subscription } =
        payload;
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
        if (subscription !== undefined && subscription !== null) {
          applyVerifiedSubscription(normalizedSession.id, subscription);
        } else {
          const { userChanged } = subSyncRef.current.bindUser(normalizedSession.id);
          if (userChanged) {
            setSubscriptionStatus(EMPTY_SUBSCRIPTION_STATUS);
          }
          void refreshSubscriptionStatus(normalizedSession.id);
        }
      } else {
        setRemoteSessionActive(false);
        const { userChanged } = subSyncRef.current.bindUser(normalizedSession.id);
        if (userChanged) {
          setSubscriptionStatus(EMPTY_SUBSCRIPTION_STATUS);
        }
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
      if (returnToAdminAfterAuth) {
        setReturnToAdminAfterAuth(false);
        setAdminOpen(true);
        if (typeof window !== 'undefined' && !isAdminPath(window.location.pathname)) {
          window.history.pushState({}, '', ADMIN_PATH);
        }
        return;
      }
      if (returnToSubscriptionAfterAuth) {
        setReturnToSubscriptionAfterAuth(false);
        setSubscriptionOpen(true);
        if (typeof window !== 'undefined' && !isSubscriptionPath(window.location.pathname)) {
          window.history.pushState({}, '', SUBSCRIPTION_PRIMARY_PATH);
        }
      }
    },
    [
      returnToSubscriptionAfterAuth,
      returnToAdminAfterAuth,
      applyVerifiedSubscription,
      refreshSubscriptionStatus,
    ],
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
      return;
    }
    if (state.surveyData === null) {
      return;
    }
    registerGuestAppVisit({
      isGuest: true,
      hasCompletedOnboarding: true,
    });
  }, [sessionRestoreDone, state.account, isGuest, state.surveyData]);

  const totalStarsAll = state.totalStars + state.totalEffortStars;
  const activeRoundWorld =
    READING_WORLDS.find((w) => w.worldId === roundWorldId) ?? READING_WORLDS[0]!;

  // Protected Web Admin page (/admin) — strictly server-authenticated
  if (adminOpen) {
    return (
      <Suspense fallback={<ScreenLoadingFallback />}>
        <LazyAdminScreen
          onBack={closeAdminPage}
          onOpenArticles={(slug) => {
            setReturnToAdminFromArticles(true);
            openArticlesPage(slug);
          }}
          onRequestTelegramLogin={() => {
            setReturnToAdminAfterAuth(true);
            closeAdminPage();
            if (state.account === null) {
              setGateView({ screen: 'auth', mode: 'login' });
            } else if (isGuest) {
              setUpgradeAuthOpen(true);
            }
          }}
        />
      </Suspense>
    );
  }

  // Auth-free interactive stories (/ertaklar, /ertaklar/:slug) — V1 local, never writes SRS/stars
  if (storiesRoute) {
    const storyScriptMode = normalizeUzbekScriptMode(state.scriptMode);
    if (storiesRoute.view === 'player') {
      return (
        <Suspense fallback={<ScreenLoadingFallback />}>
          <LazyStoryPlayerScreen
            slug={storiesRoute.slug}
            scriptMode={storyScriptMode}
            onBackToCatalog={() => openStoriesPage()}
            onExitToApp={closeStoriesPage}
          />
        </Suspense>
      );
    }
    return (
      <Suspense fallback={<ScreenLoadingFallback />}>
        <LazyStoryCatalogScreen
          scriptMode={storyScriptMode}
          backLabel={state.account !== null ? 'Xaritaga qaytish' : 'Bosh sahifaga qaytish'}
          onBack={closeStoriesPage}
          onOpenStory={(slug) => openStoriesPage(slug)}
        />
      </Suspense>
    );
  }

  // Auth-free public parent articles & science page (/maqolalar, /maqolalar/:slug)
  if (articlesRoute) {
    return (
      <Suspense fallback={<ScreenLoadingFallback />}>
        <LazyArticlesScreen
          activeSlug={articlesRoute.view === 'detail' ? articlesRoute.slug : null}
          backLabel={
            returnToAdminFromArticles
              ? 'Admin panelga qaytish'
              : tab === 'parent' && parentUnlocked
                ? 'Ota-ona bo‘limiga qaytish'
                : 'Bosh sahifaga qaytish'
          }
          onBack={() => {
            if (returnToAdminFromArticles) {
              openAdminPage();
              return;
            }
            closeArticlesPage();
          }}
          onNavigateArticle={openArticlesPage}
          onTryFreeWorld={() => {
            setReturnToAdminFromArticles(false);
            closeArticlesPage();
            if (state.account === null) {
              handleStartGuestTrial();
            } else {
              setPreviewWelcome(false);
              setTab('home');
            }
          }}
          onOpenLegal={openLegalPage}
          onOpenSubscription={openSubscriptionPage}
        />
      </Suspense>
    );
  }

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

  // Auth-free public subscription & pricing page (/obuna, /tariflar) — parents only
  if (subscriptionOpen) {
    return (
      <>
        <SubscriptionScreen
          onBack={closeSubscriptionPage}
          onOpenLegal={openLegalPage}
          backLabel={
            tab === 'parent' && parentUnlocked
              ? 'Ota-ona bo‘limiga qaytish'
              : 'Orqaga'
          }
          isAuthenticated={state.account !== null && !isGuest}
          isGuest={isGuest}
          publicId={displayPublicId}
          subscription={subscriptionStatus}
          initialPlanId={selectedTariffPlanId}
          onSelectPlanChange={setSelectedTariffPlanId}
          onSubscriptionUpdated={(next) => {
            if (state.account && !isGuest) {
              applyVerifiedSubscription(state.account.id, next);
            } else {
              setSubscriptionStatus(next);
            }
          }}
          onRequestAuth={() => {
            setReturnToSubscriptionAfterAuth(true);
            closeSubscriptionPage();
            if (state.account === null) {
              setGateView({ screen: 'auth', mode: 'signup' });
            } else if (isGuest) {
              setUpgradeAuthOpen(true);
            }
          }}
        />
        {activatedModalOpen && subscriptionStatus.isActive && (
          <SubscriptionActivatedModal
            subscription={subscriptionStatus}
            onStartLearning={handleDismissActivatedModal}
          />
        )}
      </>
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
            onOpenSubscription={openSubscriptionPage}
            onOpenArticles={openArticlesPage}
            onOpenStories={openStoriesPage}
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
          onOpenSubscription={openSubscriptionPage}
          onOpenStories={openStoriesPage}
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
          onComplete={({ surveyData, recommendedWorldId, recommendWorld0 }) => {
            if (!editingSurvey) {
              trackEvent('onboarding_complete');
            }
            const shouldEnterWorld0 = Boolean(recommendWorld0);
            setEditingSurvey(false);
            setRoundWorldId(recommendedWorldId);
            setState((prev) => ({
              ...prev,
              surveyData,
              dailyLimitMinutes: surveyData.dailyLimitMinutes,
              activeWorldId: recommendedWorldId,
              world0Active: shouldEnterWorld0,
            }));
            if (shouldEnterWorld0) {
              setWorld0InitialLessonId(1);
              setWorld0SessionKey((prev) => prev + 1);
              setBismillahPending(false);
              setTab('world0');
            }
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
          completedSessionsCount={state.completedSessionsCount}
          letterHintCounts={state.letterHintCounts}
          onLetterHintTap={handleLetterHintTap}
          onWordCompleted={handleWordCompleted}
          onRoundFinished={handleRoundFinished}
          onStartPostLessonBonus={handleStartPostLessonBonus}
          onStartBonusRace={(words) => {
            if (roundWorldId <= 4) {
              attemptSoftCapGuardedAction(() =>
                startTrainRaceImmediate(roundWorldId as 1 | 2 | 3 | 4, words, true),
              );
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
        {parentGateState && (
          <ParentGateModal
            reason={parentGateState.reason}
            worldTitle={parentGateState.worldTitle}
            onProceedToTariffs={openSubscriptionPage}
            onClose={() => setParentGateState(null)}
            onPlayFreeWorld={() => {
              setParentGateState(null);
              startWorldRound(1);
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

  // Full-screen Game 4 — «Xotira juftligi» (`MemoryMatchGame`: So‘z/Bo‘g‘in <-> Rasm)
  if (tab === 'memory') {
    const memoryWorldId = resolveMemoryWorldId(roundWorldId);
    return (
      <Suspense fallback={<ScreenLoadingFallback />}>
        <LazyMemoryMatchGame
          key={`memory-${memorySessionKey}-${memoryDifficulty}-${memoryVariant}`}
          worldId={memoryWorldId}
          worldTitle={activeRoundWorld.titleUz}
          difficulty={memoryDifficulty}
          variant={memoryVariant}
          seedItems={memoryVariant === 'lesson_bonus' ? memorySeedItems : undefined}
          seed={`${getLocalDateString()}-mem${memorySessionKey}`}
          scriptMode={normalizeUzbekScriptMode(state.scriptMode)}
          wordProgressMap={state.wordProgress}
          seenWordIds={state.seenWordIds}
          onChangeDifficulty={(nextDiff) => {
            setMemoryVariant('standalone');
            setMemorySeedItems([]);
            setMemoryDifficulty(nextDiff);
            setMemorySessionKey((prev) => prev + 1);
          }}
          onPlayAgain={(nextDiff) => {
            if (!startMemoryMatch(memoryWorldId, nextDiff ?? memoryDifficulty)) {
              setTab('home');
            }
          }}
          onContinueNextLesson={() =>
            startWorldRound(
              roundWorldId,
              sessionItems.map((entry) => entry.item.id),
            )
          }
          onExit={goToChildHome}
        />
      </Suspense>
    );
  }

  // Full-screen 0-olam: «Harflar o‘rmoni» (0.1: O, A, N, M, I)
  if (tab === 'world0') {
    return (
      <Suspense fallback={<ScreenLoadingFallback />}>
        <LazyWorld0Player
          key={`world0-${world0SessionKey}`}
          progress={state.world0Progress ?? createInitialWorld0Progress()}
          initialLessonId={world0InitialLessonId}
          seed={`${getLocalDateString()}-w0-${world0SessionKey}`}
          onLessonCompleted={handleWorld0LessonCompleted}
          onGoToWorld1={() => {
            setState((prev) => ({ ...prev, world0Active: false, activeWorldId: 1 }));
            startWorldRound(1);
          }}
          onExit={goToChildHome}
        />
      </Suspense>
    );
  }

  // Full-screen Game 5 — «Harf orolchasi» (`LetterIslandGame`: Chizish + Egizak tovushlar + Ö Ğ Ş Ç)
  if (tab === 'island') {
    return (
      <Suspense fallback={<ScreenLoadingFallback />}>
        <LazyLetterIslandGame
          key={`island-${islandSessionKey}-${islandInitialMode}`}
          initialMode={islandInitialMode}
          seed={`${getLocalDateString()}-isl${islandSessionKey}`}
          scriptMode={normalizeUzbekScriptMode(state.scriptMode)}
          onPlayAgain={(nextMode) => {
            if (!startLetterIsland(nextMode ?? 'trace')) {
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
          onWordCompleted={raceIsBonus ? handleBonusRaceWordCompleted : handleRaceWordCompleted}
          onRaceFinished={raceIsBonus ? undefined : handleRoundFinished}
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
          subscription={subscriptionStatus}
          onExitToChildHome={exitParentAreaToChildHome}
          onUpdateProfile={handleUpdateProfile}
          onUpdateDailyLimit={(minutes) =>
            setState((prev) => ({ ...prev, dailyLimitMinutes: clampDailyLimitMinutes(minutes) }))
          }
          onUpdateActiveWorld={(worldId) =>
            setState((prev) =>
              worldId === 0
                ? { ...prev, world0Active: true }
                : { ...prev, world0Active: false, activeWorldId: worldId },
            )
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
          onOpenSubscription={openSubscriptionPage}
          onOpenArticles={openArticlesPage}
          onOpenWelcome={() => {
            exitParentAreaToChildHome();
            setPreviewWelcome(true);
          }}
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

  // Child-First Home Screen
  return (
    <div className="app-shell app-shell-child-home">
      <StorybookBackdrop />

      <header className="app-header">
        <div className="app-header-brand-slot">
          <span className="brand brand-static" aria-label="ZukkoKids">
            <img src="/images/logo.webp" alt="ZukkoKids" className="brand-logo-img" draggable={false} />
          </span>
        </div>

        <div className="app-header-stars-slot">
          <span className="stars-pill-3d stars-pill-hero" aria-label="Jami yulduzlar">
            <Star size={20} fill="#F59E0B" color="#B45309" />
            <span>{totalStarsAll}</span>
          </span>
        </div>

        <div className="app-header-parent-slot">
          <button
            type="button"
            className="btn-3d-cream btn-compact btn-with-icon nav-btn parent-lock-btn"
            onClick={handleOpenParentButton}
            aria-label={isGuest ? 'Ota-ona bo‘limi (hisobni saqlash tavsiyasi bor)' : 'Ota-ona bo‘limi'}
          >
            <span>Ota-ona</span>
            <Lock size={15} color="#D97706" />
            {isGuest && <span className="parent-notice-dot" aria-hidden="true" />}
          </button>
        </div>
      </header>

      {loaded.recoveredCorruptData && (
        <div className="corrupt-banner">
          Saqlangan ma’lumot buzilgani uchun zaxiraga olindi va ilova yangidan boshlandi.
        </div>
      )}

      <main className="app-main">
        <ChildHome
          childName={state.profile.name}
          seenWordIds={state.seenWordIds}
          activeWorldId={state.activeWorldId}
          world0Active={Boolean(state.world0Active)}
          world0Progress={state.world0Progress}
          screenTime={screenTime}
          hasActiveSubscription={hasActiveSubscription}
          onLockedWorldTap={handleLockedWorldTap}
          onStartWorld0={() => startWorld0()}
          onStartWorldRound={startWorldRound}
          onStartTrainRace={(worldId) => startTrainRace(worldId)}
          onStartZukkoMistake={(worldId) => startZukkoMistake(worldId)}
          onStartMemoryMatch={(worldId) => startMemoryMatch(worldId)}
          onStartLetterIsland={() => startLetterIsland()}
          onOpenStories={() => openStoriesPage()}
          onRequestParentBonus={handleRequestParentBonus}
          onOpenAlphabetRecall={() => setTab('alphabet')}
        />
      </main>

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

      {parentGateState && (
        <ParentGateModal
          reason={parentGateState.reason}
          worldTitle={parentGateState.worldTitle}
          onProceedToTariffs={openSubscriptionPage}
          onClose={() => setParentGateState(null)}
          onPlayFreeWorld={() => {
            setParentGateState(null);
            startWorldRound(1);
          }}
        />
      )}

      {activatedModalOpen && subscriptionStatus.isActive && (
        <SubscriptionActivatedModal
          subscription={subscriptionStatus}
          onStartLearning={handleDismissActivatedModal}
        />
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
