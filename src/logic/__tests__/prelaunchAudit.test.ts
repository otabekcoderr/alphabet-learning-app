import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CURRICULUM_ITEMS,
  DYNAMIC_WORD_POOL,
  READING_WORLDS,
  WORLD_ALLOWED_GRAPHEMES,
  tokenizeGraphemes,
  validateWordPoolInvariants,
} from '../../data/curriculum';
import { createGuestInstantSurveyData } from '../onboarding';
import {
  ALHAMDULILLAH_ACCEPT_ALIASES,
  BISMILLAH_ACCEPT_ALIASES,
  validateHabitUtterance,
} from '../sttValidator';
import { buildWordHunterChoices } from '../wordPoolEngine';
import { evaluateSttMatch } from '../../../api/_lib/stt';

const ROOT = path.resolve(__dirname, '..', '..', '..');

describe('Pre-Launch Marketing & Reality Audit checks', () => {
  it('enables instant 1-tap Guest start without registration or mandatory 4-step survey wall', () => {
    const welcomeSrc = fs.readFileSync(path.join(ROOT, 'src/components/WelcomeScreen.tsx'), 'utf8');
    const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');

    // Primary hero CTA ("Bepul boshlash") launches Guest trial directly via onTryNow
    expect(welcomeSrc).toContain('onTryNow()');
    expect(welcomeSrc).toContain('Ro‘yxatdan o‘tmasdan darhol sinab ko‘rish mumkin');
    expect(welcomeSrc).not.toContain('Sinov (Beta)');

    // Guest instant start populates default World 1 surveyData when missing
    const instantSurvey = createGuestInstantSurveyData('2026-11-30T10:00:00.000Z');
    expect(instantSurvey.childStage).toBe('knows_letters_not_words');
    expect(instantSurvey.readingChallenge).toBe('blending');
    expect(instantSurvey.dailyLimitMinutes).toBe(15);

    expect(appSrc).toContain('createGuestInstantSurveyData');
    expect(appSrc).toContain('hasCompletedOnboarding: true');
  });

  it('always shows Skip button on Bismillah and Alhamdulillah and accepts child + full dua STT forms', () => {
    const habitSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/BismillahAlhamdulillah.tsx'),
      'utf8',
    );
    const apiSttSrc = fs.readFileSync(path.join(ROOT, 'api/stt.ts'), 'utf8');

    // Immediate skip buttons are rendered without gating behind attempts >= 2
    expect(habitSrc).toContain('bismillah-skip-btn');
    expect(habitSrc).toContain('alhamdulillah-skip-btn');
    expect(habitSrc).toContain("O‘tkazib yuborish");
    expect(habitSrc).not.toContain('{allowSoftSkip && !verified &&');
    expect(habitSrc).not.toContain('{allowSoftSkip && (');

    // API allows up to 48 acceptAliases so full-dua aliases are never truncated
    expect(apiSttSrc).toContain('.slice(0, 48)');

    // Bismillah: child variants, full dua forms, Cyrillic, and low-but-valid Arabic subword confidence
    for (const spoken of [
      'bismillah',
      'bismillo',
      'bismilloh',
      'besmillo',
      'pismillo',
      'mismillo',
      'bismillahir rohmanir rohiym',
      'bismillahir rahmanir rahim',
      'rohmanir rohiym',
      'бисмилло',
      'бисмиллаҳир роҳманир роҳийм',
    ]) {
      expect(
        validateHabitUtterance('bismillah', {
          transcript: spoken,
          isSilence: false,
          confidence: 0.22,
          confidenceAvailable: true,
        }),
        `Expected Bismillah variant "${spoken}" to pass`,
      ).toBe('accepted');

      expect(
        evaluateSttMatch(spoken, 'bismillah', [...BISMILLAH_ACCEPT_ALIASES]).accepted,
        `Expected server evaluateSttMatch to accept Bismillah "${spoken}"`,
      ).toBe(true);
    }

    // Alhamdulillah: child variants, full dua forms, Cyrillic
    for (const spoken of [
      'alhamdulillah',
      'alhamdulillo',
      'alhamdulloh',
      'alxamdulillah',
      'xamdulillah',
      'alhamdulillahi robbil alamiyn',
      'alhamdulillahi robbil alamin',
      'robbil alamiyn',
      'алҳамдулиллаҳ',
      'алҳамдулиллаҳи роббил аламийн',
    ]) {
      expect(
        validateHabitUtterance('alhamdulillah', {
          transcript: spoken,
          isSilence: false,
          confidence: 0.22,
          confidenceAvailable: true,
        }),
        `Expected Alhamdulillah variant "${spoken}" to pass`,
      ).toBe('accepted');

      expect(
        evaluateSttMatch(spoken, 'alhamdulillah', [...ALHAMDULILLAH_ACCEPT_ALIASES]).accepted,
        `Expected server evaluateSttMatch to accept Alhamdulillah "${spoken}"`,
      ).toBe(true);
    }

    // Everyday unrelated words must still be rejected cleanly
    for (const unrelated of ['olma', 'kitob', 'ona', 'salom', 'bola', 'rahmat']) {
      expect(
        validateHabitUtterance('bismillah', {
          transcript: unrelated,
          isSilence: false,
          confidence: 0.9,
          confidenceAvailable: true,
        }),
      ).toBe('mismatch');
      expect(
        validateHabitUtterance('alhamdulillah', {
          transcript: unrelated,
          isSilence: false,
          confidence: 0.9,
          confidenceAvailable: true,
        }),
      ).toBe('mismatch');
    }
  });

  it('proves 100% decodability across Worlds 1-5 (words, distractorParts, Word Hunter, and sequential curriculum)', () => {
    expect(validateWordPoolInvariants(DYNAMIC_WORD_POOL)).toEqual({
      valid: true,
      violations: [],
    });

    // Verify Word Hunter choices and distractorParts strictly obey World Stage-Gate graphemes
    for (const item of DYNAMIC_WORD_POOL) {
      const allowed = WORLD_ALLOWED_GRAPHEMES[item.worldId];
      for (const g of tokenizeGraphemes(item.text)) {
        expect(allowed.has(g), `${item.id} unlearned "${g}" in text`).toBe(true);
      }
      for (const part of item.distractorParts) {
        for (const g of tokenizeGraphemes(part)) {
          expect(allowed.has(g), `${item.id} unlearned "${g}" in distractor "${part}"`).toBe(true);
        }
      }
      if (item.kind === 'word') {
        const hunter = buildWordHunterChoices(item, DYNAMIC_WORD_POOL);
        for (const choice of hunter.choices) {
          for (const g of tokenizeGraphemes(choice.text)) {
            expect(allowed.has(g), `${item.id} Word Hunter "${choice.text}" uses "${g}"`).toBe(
              true,
            );
          }
        }
      }
    }

    // Verify legacy sequential CURRICULUM_ITEMS decodability: each syllable/word uses only earlier introduced letters
    const introducedLegacyLetters = new Set<string>();
    for (const entry of CURRICULUM_ITEMS) {
      if (entry.kind === 'letter') {
        for (const g of tokenizeGraphemes(entry.text)) {
          introducedLegacyLetters.add(g);
        }
        continue;
      }
      for (const g of tokenizeGraphemes(entry.text)) {
        expect(
          introducedLegacyLetters.has(g),
          `CURRICULUM_ITEMS ${entry.id} (stage ${entry.stage}) uses unlearned "${g}"`,
        ).toBe(true);
      }
    }

    expect(READING_WORLDS).toHaveLength(5);
  });

  it('removes legacy Alifbo 2.2 / @alifbo_uz_robot / Fonarcha / poyezd / Beta text and surfaces Mashq tarixi', () => {
    const onboardingSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/ParentOnboardingModal.tsx'),
      'utf8',
    );
    const welcomeSrc = fs.readFileSync(path.join(ROOT, 'src/components/WelcomeScreen.tsx'), 'utf8');
    const parentCornerSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/ParentCorner.tsx'),
      'utf8',
    );
    const lessonPlayerSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/LessonPlayer.tsx'),
      'utf8',
    );

    expect(onboardingSrc).not.toContain('@alifbo_uz_robot');
    expect(onboardingSrc).toContain('@zukkokidsuz_bot');
    expect(onboardingSrc).not.toContain('Fonarcha');
    expect(onboardingSrc).not.toContain('poyezd');

    expect(welcomeSrc).not.toContain('Fonarcha');
    expect(welcomeSrc).not.toContain('Sinov (Beta)');
    expect(welcomeSrc).toContain('Fikr va taklif qoldirish');

    expect(parentCornerSrc).toContain('Mashq tarixi');
    expect(parentCornerSrc).not.toContain('Sinov (Beta)');
    expect(parentCornerSrc).toContain('zukkokids-backup-');

    expect(lessonPlayerSrc).toContain('hunterServerFailed');
    expect(lessonPlayerSrc).toContain('canWordHunterSpeak');

    const authScreenSrc = fs.readFileSync(path.join(ROOT, 'src/components/AuthScreen.tsx'), 'utf8');
    const notifPanelSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/ParentNotificationsPanel.tsx'),
      'utf8',
    );
    const viteEnvSrc = fs.readFileSync(path.join(ROOT, 'src/vite-env.d.ts'), 'utf8');
    const pinModalSrc = fs.readFileSync(path.join(ROOT, 'src/components/PinModal.tsx'), 'utf8');
    const pwaBannerSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/PwaInstallBanner.tsx'),
      'utf8',
    );

    const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
    expect(authScreenSrc).not.toContain('alifbo_uz_robot');
    expect(authScreenSrc).toContain('disabled={providers === null || tgStarting}');
    expect(appSrc).toContain("params.get('tg_auth')");
    expect(notifPanelSrc).not.toContain('alifbo_uz_robot');
    expect(viteEnvSrc).not.toContain('VITE_TG_BOT_TOKEN');
    expect(pinModalSrc).not.toContain('⌫');
    expect(pinModalSrc).toContain('BackspaceIcon');
    expect(pwaBannerSrc).toContain('dismissPwaBanner(variant)');
  });
});
