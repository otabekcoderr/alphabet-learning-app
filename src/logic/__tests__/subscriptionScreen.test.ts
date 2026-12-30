import fs from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  isSubscriptionPath,
  SUBSCRIPTION_PRIMARY_PATH,
  SubscriptionScreen,
} from '../../components/SubscriptionScreen';
import { SubscriptionActivatedModal } from '../../components/SubscriptionActivatedModal';
import {
  markSubscriptionActivatedModalSeen,
  PAYMENT_CARD_INFO,
  shouldShowSubscriptionActivatedModal,
  SUPPORT_TELEGRAM_HANDLE,
  SUPPORT_TELEGRAM_URL,
} from '../subscription';

const ROOT = path.resolve(__dirname, '../../..');

describe('SubscriptionScreen (/obuna, /tariflar) — 3-Step Flow & Child-Screen Safety', () => {
  it('resolves /obuna and /tariflar pathnames cleanly without a router library', () => {
    expect(isSubscriptionPath('/obuna')).toBe(true);
    expect(isSubscriptionPath('/obuna/')).toBe(true);
    expect(isSubscriptionPath('/OBUNA')).toBe(true);
    expect(isSubscriptionPath('/tariflar')).toBe(true);
    expect(isSubscriptionPath('/tariflar/')).toBe(true);
    expect(isSubscriptionPath('/TARIFLAR')).toBe(true);
    expect(isSubscriptionPath('/')).toBe(false);
    expect(isSubscriptionPath('/maxfiylik')).toBe(false);
    expect(isSubscriptionPath('/boshqa')).toBe(false);
  });

  it('renders 3-step tariff flow, duration plans, UzCard details, receipt upload, and @dasturchiotabek support', () => {
    const html = renderToStaticMarkup(
      createElement(SubscriptionScreen, {
        onBack: () => {},
        isAuthenticated: true,
        isGuest: false,
        publicId: '48291034',
      }),
    );

    // Header & 3 steps
    expect(html).toContain('Tariflar');
    expect(html).toContain('Tarifni tanlang');
    expect(html).toContain('69 000 so‘m');
    expect(html).toContain('kartaga o‘tkazing');
    expect(html).toContain('Chek skrinshotini yuklang');

    // 3 duration plans (real features only, no fake multi-child promises)
    expect(html).toContain('1 oylik');
    expect(html).toContain('29 000');
    expect(html).toContain('3 oylik');
    expect(html).toContain('69 000');
    expect(html).toContain('6 oylik');
    expect(html).toContain('119 000');
    expect(html).toContain('Avto-yechilish YO‘Q');
    expect(html).not.toContain('3 tagacha farzand');

    // UzCard & holder details
    expect(html).toContain(PAYMENT_CARD_INFO.network);
    expect(html).toContain(PAYMENT_CARD_INFO.displayNumber);
    expect(html).toContain(PAYMENT_CARD_INFO.holderName);
    expect(html).toContain('Karta raqamini nusxalash');
    expect(html).toContain('Click, Payme, Uzum yoki bank ilovasidan kartaga o‘tkazma qiling.');

    // Receipt upload zone & submit button (disabled before file picked), native file input hidden
    expect(html).toContain('tariffs-file-input-hidden');
    expect(html).toContain('display:none');
    expect(html).toContain('↑ Rasmni tanlash');
    expect(html).toContain('Admin 12 soat ichida tasdiqlaydi.');
    expect(html).toContain('Tasdiqlashga yuborish');
    expect(html).toContain('disabled=""');
    expect(html).toContain('4829-1034');

    // Mandatory support link
    expect(html).toContain(`href="${SUPPORT_TELEGRAM_URL}"`);
    expect(html).toContain(SUPPORT_TELEGRAM_HANDLE);
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
  });

  it('prompts guest users to sign in/register before uploading a receipt', () => {
    const html = renderToStaticMarkup(
      createElement(SubscriptionScreen, {
        onBack: () => {},
        isAuthenticated: false,
        isGuest: true,
      }),
    );

    expect(html).toContain('Hisob yaratish / Kirish');
    expect(html).not.toContain('↑ Rasmni tanlash');
    expect(html).toContain(SUPPORT_TELEGRAM_HANDLE);
  });

  it('renders pending confirmation banner when a receipt request is awaiting review', () => {
    const html = renderToStaticMarkup(
      createElement(SubscriptionScreen, {
        onBack: () => {},
        isAuthenticated: true,
        isGuest: false,
        subscription: {
          isActive: false,
          planId: null,
          expiresAt: null,
          pendingRequest: {
            id: 'sub_test123',
            planId: '3m',
            amountUzs: 69_000,
            promoCode: null,
            discountPercent: 0,
            createdAt: '2026-12-29T10:00:00.000Z',
          },
        },
      }),
    );

    expect(html).toContain('So‘rovingiz qabul qilindi, 12 soat ichida tasdiqlanadi');
    expect(html).toContain('So‘rovingiz qabul qilindi ✅');
    expect(html).toContain(SUPPORT_TELEGRAM_URL);
  });

  it('shows active subscription card without pending confirmation banner once approved', () => {
    const html = renderToStaticMarkup(
      createElement(SubscriptionScreen, {
        onBack: () => {},
        isAuthenticated: true,
        isGuest: false,
        subscription: {
          isActive: true,
          planId: '3m',
          expiresAt: '2027-01-29T12:00:00.000Z',
          pendingRequest: null,
        },
      }),
    );

    expect(html).toContain('Obunangiz faol! ✅');
    expect(html).toContain('3 oylik obuna');
    expect(html).toContain('29.01.2027 gacha');
    expect(html).toContain('Barcha 5 ta o‘qish olami ochiq');
    expect(html).not.toContain('So‘rovingiz qabul qilindi, 12 soat ichida tasdiqlanadi');
  });

  it('renders SubscriptionActivatedModal and shows it strictly once per subscription expiry', () => {
    const activeSub = {
      isActive: true,
      planId: '3m' as const,
      expiresAt: '2027-01-29T12:00:00.000Z',
      pendingRequest: null,
    };

    const html = renderToStaticMarkup(
      createElement(SubscriptionActivatedModal, {
        subscription: activeSub,
        onStartLearning: () => {},
      }),
    );

    expect(html).toContain('Tabriklaymiz! Obunangiz yoqildi 🎉');
    expect(html).toContain('29.01.2027 gacha');
    expect(html).toContain('Barcha 5 ta o‘qish olami ochiq');
    expect(html).toContain('4 ta mini-o‘yin cheksiz');
    expect(html).toContain('Jonli ovozli AI (STT) mashqlari');
    expect(html).toContain('Kunlik bepul cheklovsiz foydalanish');
    expect(html).toContain('O‘qishni boshlash!');

    const mem = new Map<string, string>();
    const fakeStorage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => {
        mem.set(k, v);
      },
      removeItem: (k: string) => {
        mem.delete(k);
      },
      clear: () => mem.clear(),
      key: () => null,
      length: 0,
    } as Storage;

    expect(shouldShowSubscriptionActivatedModal(activeSub, fakeStorage)).toBe(true);
    markSubscriptionActivatedModalSeen(activeSub.expiresAt, fakeStorage);
    expect(shouldShowSubscriptionActivatedModal(activeSub, fakeStorage)).toBe(false);

    // Renewal with a new expiresAt triggers the modal once again
    const renewedSub = { ...activeSub, expiresAt: '2027-04-29T12:00:00.000Z' };
    expect(shouldShowSubscriptionActivatedModal(renewedSub, fakeStorage)).toBe(true);
  });

  it('exposes public /obuna route before Gate 1 and keeps child screens free of direct card/payment UI', () => {
    const welcomeSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/WelcomeScreen.tsx'),
      'utf8',
    );
    const parentSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/ParentCorner.tsx'),
      'utf8',
    );
    const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');

    expect(welcomeSrc).toContain('SUBSCRIPTION_PRIMARY_PATH');
    expect(parentSrc).toContain('Obuna / Tariflar');
    expect(SUBSCRIPTION_PRIMARY_PATH).toBe('/obuna');

    const subRenderIdx = appSrc.indexOf('if (subscriptionOpen)');
    const gate1Idx = appSrc.indexOf('// Gate 1:');
    expect(subRenderIdx).toBeGreaterThan(-1);
    expect(subRenderIdx).toBeLessThan(gate1Idx);

    const gamesDir = path.join(ROOT, 'src/components/games');
    const gameFiles = fs
      .readdirSync(gamesDir)
      .filter((f) => f.endsWith('.tsx'))
      .map((f) => path.join(gamesDir, f));

    const childFiles = [
      path.join(ROOT, 'src/components/ChildHome.tsx'),
      path.join(ROOT, 'src/components/LessonPlayer.tsx'),
      ...gameFiles,
    ];

    const forbiddenPaymentTokens = [
      'SubscriptionScreen',
      'onOpenSubscription',
      '/obuna',
      '/tariflar',
      '5614 6820',
      '5614682091589178',
      'Umarov Tohirjon',
      'dasturchiotabek',
      '69 000',
      '119 000',
    ];

    for (const filePath of childFiles) {
      const src = fs.readFileSync(filePath, 'utf8');
      for (const token of forbiddenPaymentTokens) {
        expect(src, `${path.basename(filePath)} must not contain "${token}"`).not.toContain(token);
      }
    }
  });
});
