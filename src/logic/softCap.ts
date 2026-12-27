import {
  clampDailyLimitMinutes,
  evaluateScreenTimeLimit,
  type ScreenTimeStatus,
} from './wordPoolEngine';

export const SOFT_CAP_NUDGE_MINUTES = 10;
export const SOFT_CAP_NUDGE_SECONDS = SOFT_CAP_NUDGE_MINUTES * 60;
export const PARENT_BONUS_STEP_MINUTES = 5;
export const MAX_PARENT_BONUS_MINUTES = 60;
export const ZUKKO_SLEEPY_ASSET = '/images/games/zukko-sleepy.webp';

export type SoftCapAction =
  | 'allow'
  | 'defer_until_round_end'
  | 'gentle_nudge'
  | 'sleep_cap';

export interface EffectiveScreenTimeStatus extends ScreenTimeStatus {
  bonusMinutesToday: number;
  effectiveLimitMinutes: number;
}

export interface SoftCapPolicyDecision {
  action: SoftCapAction;
  practicedSeconds: number;
  practicedMinutes: number;
  bonusMinutesToday: number;
  effectiveLimitMinutes: number;
  effectiveLimitSeconds: number;
  graceUsedToday: boolean;
  canPlayOneMoreRound: boolean;
}

function isNewForwardCalendarDay(dailyPracticeDate: string, todayDateStr: string): boolean {
  return dailyPracticeDate === '' || todayDateStr > dailyPracticeDate;
}

/**
 * Resolve today's PIN-authorized bonus minutes, resetting strictly when
 * the calendar date moves forward (guards against clock rollback).
 */
export function resolveTodayBonusMinutes(params: {
  dailyPracticeDate: string;
  todayDateStr: string;
  parentBonusMinutesToday?: number;
}): number {
  if (isNewForwardCalendarDay(params.dailyPracticeDate, params.todayDateStr)) {
    return 0;
  }
  const raw = params.parentBonusMinutesToday ?? 0;
  if (!Number.isFinite(raw) || raw <= 0) {
    return 0;
  }
  return Math.min(MAX_PARENT_BONUS_MINUTES, Math.trunc(raw));
}

/**
 * Single-source-of-truth screen time evaluation combining the parent's
 * configured daily limit (`10 | 15 | 20`, default `15` untouched in `wordPoolEngine.ts`)
 * with today's optional `+5` min PIN bonuses and the 1-time 10-minute grace rule.
 */
export function evaluateEffectiveScreenTime(params: {
  dailyLimitMinutes: number;
  parentBonusMinutesToday?: number;
  dailyPracticeDate: string;
  todayDateStr: string;
  todayPracticedSeconds: number;
  softCapGraceUsedDate?: string;
  restChosenForToday?: boolean;
}): EffectiveScreenTimeStatus {
  const baseStatus = evaluateScreenTimeLimit({
    dailyLimitMinutes: params.dailyLimitMinutes,
    dailyPracticeDate: params.dailyPracticeDate,
    todayDateStr: params.todayDateStr,
    todayPracticedSeconds: params.todayPracticedSeconds,
  });

  const baseLimitMin = clampDailyLimitMinutes(params.dailyLimitMinutes);
  const bonusMinutesToday = resolveTodayBonusMinutes({
    dailyPracticeDate: params.dailyPracticeDate,
    todayDateStr: params.todayDateStr,
    parentBonusMinutesToday: params.parentBonusMinutesToday,
  });
  const effectiveLimitMinutes = baseLimitMin + bonusMinutesToday;
  const effectiveLimitSeconds = effectiveLimitMinutes * 60;
  const remainingSeconds = Math.max(0, effectiveLimitSeconds - baseStatus.practicedSeconds);
  const remainingMinutes = Math.ceil(remainingSeconds / 60);
  const progressPct = Math.min(
    100,
    Math.round((baseStatus.practicedSeconds / Math.max(1, effectiveLimitSeconds)) * 100),
  );
  const graceUsedToday = params.softCapGraceUsedDate === params.todayDateStr;

  const isLimitReached =
    effectiveLimitMinutes <= SOFT_CAP_NUDGE_MINUTES
      ? baseStatus.practicedSeconds >= effectiveLimitSeconds &&
        (graceUsedToday || Boolean(params.restChosenForToday))
      : baseStatus.practicedSeconds >= effectiveLimitSeconds;

  return {
    dailyLimitMinutes: baseLimitMin,
    practicedSeconds: baseStatus.practicedSeconds,
    remainingMinutes,
    progressPct,
    isLimitReached,
    bonusMinutesToday,
    effectiveLimitMinutes,
  };
}

/**
 * 2-stage Soft Cap policy on top of `state.todayPracticedSeconds`:
 * - Never interrupts an active exercise (`isMidExercise || activeGraceRoundInProgress`).
 * - At >= 10 min (`600s`), if the child hasn't used their 1-time PIN-free grace round today,
 *   returns `'gentle_nudge'` («Dam olaman» / «Yana 1 ta o‘ynayman»).
 * - Once daily limit (+ optional parent bonuses) and grace round are exhausted, returns `'sleep_cap'`
 *   (offers «Dam olaman», «Harflarni takrorlash», and PIN-protected «Ota-ona (+5 daqiqa)»).
 */
export function evaluateSoftCapPolicy(params: {
  dailyLimitMinutes: number;
  parentBonusMinutesToday?: number;
  dailyPracticeDate: string;
  todayDateStr: string;
  todayPracticedSeconds: number;
  softCapGraceUsedDate?: string;
  isMidExercise: boolean;
  activeGraceRoundInProgress?: boolean;
}): SoftCapPolicyDecision {
  const effective = evaluateEffectiveScreenTime({
    dailyLimitMinutes: params.dailyLimitMinutes,
    parentBonusMinutesToday: params.parentBonusMinutesToday,
    dailyPracticeDate: params.dailyPracticeDate,
    todayDateStr: params.todayDateStr,
    todayPracticedSeconds: params.todayPracticedSeconds,
    softCapGraceUsedDate: params.softCapGraceUsedDate,
  });

  const practicedSeconds = effective.practicedSeconds;
  const practicedMinutes = Math.max(1, Math.floor(practicedSeconds / 60));
  const effectiveLimitMinutes = effective.effectiveLimitMinutes;
  const effectiveLimitSeconds = effectiveLimitMinutes * 60;
  const graceUsedToday = params.softCapGraceUsedDate === params.todayDateStr;

  const baseDecision = {
    practicedSeconds,
    practicedMinutes,
    bonusMinutesToday: effective.bonusMinutesToday,
    effectiveLimitMinutes,
    effectiveLimitSeconds,
    graceUsedToday,
  };

  if (practicedSeconds < SOFT_CAP_NUDGE_SECONDS) {
    return {
      ...baseDecision,
      action: 'allow',
      canPlayOneMoreRound: true,
    };
  }

  if (params.isMidExercise || params.activeGraceRoundInProgress) {
    return {
      ...baseDecision,
      action: 'defer_until_round_end',
      canPlayOneMoreRound: !graceUsedToday,
    };
  }

  if (
    !graceUsedToday &&
    (practicedSeconds < effectiveLimitSeconds || effectiveLimitMinutes <= SOFT_CAP_NUDGE_MINUTES)
  ) {
    return {
      ...baseDecision,
      action: 'gentle_nudge',
      canPlayOneMoreRound: true,
    };
  }

  if (practicedSeconds >= effectiveLimitSeconds) {
    return {
      ...baseDecision,
      action: 'sleep_cap',
      canPlayOneMoreRound: false,
    };
  }

  return {
    ...baseDecision,
    action: 'allow',
    canPlayOneMoreRound: false,
  };
}

/**
 * Grant PIN-authenticated bonus minutes for today (`+5 min` default),
 * resetting stale practiced seconds/bonuses if the calendar date moved forward.
 */
export function grantParentBonusMinutes(params: {
  dailyPracticeDate: string;
  todayDateStr: string;
  todayPracticedSeconds: number;
  parentBonusMinutesToday?: number;
  addMinutes?: number;
}): {
  dailyPracticeDate: string;
  todayPracticedSeconds: number;
  parentBonusMinutesToday: number;
} {
  const isNewDay = isNewForwardCalendarDay(params.dailyPracticeDate, params.todayDateStr);
  const currentBonus = resolveTodayBonusMinutes({
    dailyPracticeDate: params.dailyPracticeDate,
    todayDateStr: params.todayDateStr,
    parentBonusMinutesToday: params.parentBonusMinutesToday,
  });
  const effectivePracticedSeconds = isNewDay
    ? 0
    : Math.max(0, Math.round(params.todayPracticedSeconds));
  const deltaMin = Math.max(1, Math.round(params.addMinutes ?? PARENT_BONUS_STEP_MINUTES));

  return {
    dailyPracticeDate: isNewDay ? params.todayDateStr : params.dailyPracticeDate,
    todayPracticedSeconds: effectivePracticedSeconds,
    parentBonusMinutesToday: Math.min(MAX_PARENT_BONUS_MINUTES, currentBonus + deltaMin),
  };
}
