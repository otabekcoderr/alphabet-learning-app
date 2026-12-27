import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  evaluateEffectiveScreenTime,
  evaluateSoftCapPolicy,
  grantParentBonusMinutes,
  MAX_PARENT_BONUS_MINUTES,
  PARENT_BONUS_STEP_MINUTES,
  resolveTodayBonusMinutes,
  SOFT_CAP_NUDGE_MINUTES,
  SOFT_CAP_NUDGE_SECONDS,
  ZUKKO_SLEEPY_ASSET,
} from '../softCap';
import {
  createInitialState,
  exportProgressJson,
  importProgressJson,
  mergeAlifboStates,
} from '../../storage/progressStorage';

const ROOT = path.resolve(__dirname, '../../..');

describe('SoftCap policy — single source of truth & 2-stage flow', () => {
  it('uses 10-minute gentle nudge checkpoint and +5 minute parent bonus step', () => {
    expect(SOFT_CAP_NUDGE_MINUTES).toBe(10);
    expect(SOFT_CAP_NUDGE_SECONDS).toBe(600);
    expect(PARENT_BONUS_STEP_MINUTES).toBe(5);
    expect(ZUKKO_SLEEPY_ASSET).toBe('/images/games/zukko-sleepy.webp');
    expect(fs.existsSync(path.join(ROOT, 'public/images/games/zukko-sleepy.webp'))).toBe(true);
  });

  it('allows practice below 10 min and defers interruption when mid-exercise or inside grace round', () => {
    const base = {
      dailyLimitMinutes: 15,
      parentBonusMinutesToday: 0,
      dailyPracticeDate: '2026-12-27',
      todayDateStr: '2026-12-27',
      softCapGraceUsedDate: '',
    };

    expect(
      evaluateSoftCapPolicy({ ...base, todayPracticedSeconds: 599, isMidExercise: false }).action,
    ).toBe('allow');

    expect(
      evaluateSoftCapPolicy({ ...base, todayPracticedSeconds: 600, isMidExercise: true }).action,
    ).toBe('defer_until_round_end');

    expect(
      evaluateSoftCapPolicy({
        ...base,
        todayPracticedSeconds: 950,
        isMidExercise: false,
        activeGraceRoundInProgress: true,
      }).action,
    ).toBe('defer_until_round_end');
  });

  it('triggers gentle_nudge at 10 min with 1-time PIN-free grace round, then sleep_cap at daily limit', () => {
    const nudge = evaluateSoftCapPolicy({
      dailyLimitMinutes: 15,
      parentBonusMinutesToday: 0,
      dailyPracticeDate: '2026-12-27',
      todayDateStr: '2026-12-27',
      todayPracticedSeconds: 600,
      softCapGraceUsedDate: '',
      isMidExercise: false,
    });
    expect(nudge.action).toBe('gentle_nudge');
    expect(nudge.canPlayOneMoreRound).toBe(true);

    // After child taps "Yana 1 ta o‘ynayman" today, under 15m limit continues normally
    const afterGraceUnderLimit = evaluateSoftCapPolicy({
      dailyLimitMinutes: 15,
      parentBonusMinutesToday: 0,
      dailyPracticeDate: '2026-12-27',
      todayDateStr: '2026-12-27',
      todayPracticedSeconds: 720,
      softCapGraceUsedDate: '2026-12-27',
      isMidExercise: false,
    });
    expect(afterGraceUnderLimit.action).toBe('allow');
    expect(afterGraceUnderLimit.graceUsedToday).toBe(true);

    // Once 15m daily limit is hit AND grace was used, hard sleep_cap activates
    const hardCap = evaluateSoftCapPolicy({
      dailyLimitMinutes: 15,
      parentBonusMinutesToday: 0,
      dailyPracticeDate: '2026-12-27',
      todayDateStr: '2026-12-27',
      todayPracticedSeconds: 900,
      softCapGraceUsedDate: '2026-12-27',
      isMidExercise: false,
    });
    expect(hardCap.action).toBe('sleep_cap');
    expect(hardCap.canPlayOneMoreRound).toBe(false);

    // Even when parent configured 10 min limit, child still gets 1-time grace nudge before sleep_cap
    const tenMinNudge = evaluateSoftCapPolicy({
      dailyLimitMinutes: 10,
      parentBonusMinutesToday: 0,
      dailyPracticeDate: '2026-12-27',
      todayDateStr: '2026-12-27',
      todayPracticedSeconds: 600,
      softCapGraceUsedDate: '',
      isMidExercise: false,
    });
    expect(tenMinNudge.action).toBe('gentle_nudge');

    const tenMinSleep = evaluateSoftCapPolicy({
      dailyLimitMinutes: 10,
      parentBonusMinutesToday: 0,
      dailyPracticeDate: '2026-12-27',
      todayDateStr: '2026-12-27',
      todayPracticedSeconds: 600,
      softCapGraceUsedDate: '2026-12-27',
      isMidExercise: false,
    });
    expect(tenMinSleep.action).toBe('sleep_cap');
  });

  it('grants +5 min parent bonuses up to cap and resets on forward calendar day', () => {
    const granted = grantParentBonusMinutes({
      dailyPracticeDate: '2026-12-27',
      todayDateStr: '2026-12-27',
      todayPracticedSeconds: 900,
      parentBonusMinutesToday: 0,
    });
    expect(granted).toEqual({
      dailyPracticeDate: '2026-12-27',
      todayPracticedSeconds: 900,
      parentBonusMinutesToday: 5,
    });

    const afterBonus = evaluateEffectiveScreenTime({
      dailyLimitMinutes: 15,
      parentBonusMinutesToday: granted.parentBonusMinutesToday,
      dailyPracticeDate: granted.dailyPracticeDate,
      todayDateStr: '2026-12-27',
      todayPracticedSeconds: 900,
      softCapGraceUsedDate: '2026-12-27',
    });
    expect(afterBonus.effectiveLimitMinutes).toBe(20);
    expect(afterBonus.remainingMinutes).toBe(5);
    expect(afterBonus.isLimitReached).toBe(false);

    // Clamps bonus to MAX_PARENT_BONUS_MINUTES
    const maxed = grantParentBonusMinutes({
      dailyPracticeDate: '2026-12-27',
      todayDateStr: '2026-12-27',
      todayPracticedSeconds: 900,
      parentBonusMinutesToday: MAX_PARENT_BONUS_MINUTES,
    });
    expect(maxed.parentBonusMinutesToday).toBe(MAX_PARENT_BONUS_MINUTES);

    // Forward calendar day resets practiced seconds and bonus cleanly
    expect(
      resolveTodayBonusMinutes({
        dailyPracticeDate: '2026-12-27',
        todayDateStr: '2026-12-28',
        parentBonusMinutesToday: 15,
      }),
    ).toBe(0);
    const nextDay = grantParentBonusMinutes({
      dailyPracticeDate: '2026-12-27',
      todayDateStr: '2026-12-28',
      todayPracticedSeconds: 1200,
      parentBonusMinutesToday: 15,
    });
    expect(nextDay).toEqual({
      dailyPracticeDate: '2026-12-28',
      todayPracticedSeconds: 0,
      parentBonusMinutesToday: 5,
    });
  });

  it('round-trips optional Soft Cap & race fields safely through SHA-256 export/import and merge', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-27T12:00:00Z'));
    try {
      const state = {
        ...createInitialState(),
        dailyPracticeDate: '2026-12-27',
        todayPracticedSeconds: 615,
        parentBonusMinutesToday: 5,
        softCapGraceUsedDate: '2026-12-27',
        racedWordIdsToday: ['ona', 'ota'],
      };

      const exported = exportProgressJson(state, '2026-12-27T12:00:00.000Z');
      const imported = importProgressJson(exported, '2026-12-27');
      expect(imported.ok).toBe(true);
      if (imported.ok) {
        expect(imported.state.parentBonusMinutesToday).toBe(5);
        expect(imported.state.softCapGraceUsedDate).toBe('2026-12-27');
        expect(imported.state.racedWordIdsToday).toEqual(['ona', 'ota']);
      }

      // Forward day clears daily bonus and racedWordIdsToday on import
      const nextDayImport = importProgressJson(exported, '2026-12-28');
      expect(nextDayImport.ok).toBe(true);
      if (nextDayImport.ok) {
        expect(nextDayImport.state.parentBonusMinutesToday).toBe(0);
        expect(nextDayImport.state.racedWordIdsToday).toEqual([]);
      }

      // Merge preserves max bonus, latest grace date, and union of raced IDs
      const remote = {
        ...createInitialState(),
        dailyPracticeDate: '2026-12-27',
        todayPracticedSeconds: 500,
        parentBonusMinutesToday: 5,
        softCapGraceUsedDate: '2026-12-26',
        racedWordIdsToday: ['ona'],
      };
      const guest = {
        ...createInitialState(),
        dailyPracticeDate: '2026-12-27',
        todayPracticedSeconds: 620,
        parentBonusMinutesToday: 10,
        softCapGraceUsedDate: '2026-12-27',
        racedWordIdsToday: ['ota', 'non'],
      };
      const merged = mergeAlifboStates({
        remoteState: remote,
        guestState: guest,
        session: {
          id: 'u1',
          contact: 'parent@zukkokids.uz',
          createdAt: '2026-12-27T00:00:00Z',
          signedInAt: '2026-12-27T00:00:00Z',
        },
      });
      expect(merged.state.parentBonusMinutesToday).toBe(10);
      expect(merged.state.softCapGraceUsedDate).toBe('2026-12-27');
      expect(merged.state.racedWordIdsToday).toEqual(['ona', 'ota', 'non']);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('SoftCapModal — source invariants', () => {
  it('uses zukko-sleepy.webp with zero inline <svg> tags and required buttons', () => {
    const src = fs.readFileSync(path.join(ROOT, 'src/components/games/SoftCapModal.tsx'), 'utf8');
    expect(src).not.toMatch(/<svg[\s>]/i);
    expect(src).toContain('ZUKKO_SLEEPY_ASSET');
    expect(src).toContain("playGameShellVoiceSlot('softcap_sleepy')");
    expect(src).toContain('Dam olaman');
    expect(src).toContain('Yana 1 ta o‘ynayman');
    expect(src).toContain('Ota-ona (+5 daqiqa)');
  });
});
