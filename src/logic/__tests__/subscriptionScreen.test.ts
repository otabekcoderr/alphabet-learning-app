import fs from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  isSubscriptionPath,
  SUBSCRIPTION_PRIMARY_PATH,
  SUBSCRIPTION_TELEGRAM_URL,
  SubscriptionScreen,
} from '../../components/SubscriptionScreen';

const ROOT = path.resolve(__dirname, '../../..');

describe('SubscriptionScreen (/obuna, /tariflar) & Child-Screen Safety', () => {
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

  it('renders New Year promo, 3 plans, Telegram activation link, trust guarantees, and FAQ', () => {
    const html = renderToStaticMarkup(
      createElement(SubscriptionScreen, {
        onBack: () => {},
      }),
    );

    // Promo & pricing
    expect(html).toContain('5-yanvargacha');
    expect(html).toContain('Faqat ota-onalar uchun');
    expect(html).toContain('0 so‘m');
    expect(html).toContain('19 000');
    expect(html).toContain('29 000');
    expect(html).toContain('30 kun');
    expect(html).toContain('Oila');
    expect(html).toContain('3 tagacha farzand');
    expect(html).toContain('Tez kunda');

    // Family plan button is honestly disabled
    expect(html).toContain('disabled=""');
    expect(html).toContain('aria-disabled="true"');

    // Telegram activation CTA & 3-step guide
    expect(html).toContain(`href="${SUBSCRIPTION_TELEGRAM_URL}"`);
    expect(html).toContain('https://t.me/zukkokidsuz_bot');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain('19 000 so‘mga faollashtirish');
    expect(html).toContain('Botga kiring');
    expect(html).toContain('To‘lov chekini yuboring');
    expect(html).toContain('Obuna 1 daqiqada faollashadi');

    // Trust block
    expect(html).toContain('Avto-yechilish YO‘Q');
    expect(html).toContain('Reklamasiz');
    expect(html).toContain('Bolaga to‘lov oynasi ko‘rsatilmaydi');
    expect(html).toContain('Bepul sinab ko‘rish');
  });

  it('exposes entry points only on WelcomeScreen, ParentCorner, and auth-free App route', () => {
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
    expect(welcomeSrc).toContain('Tariflar');
    expect(parentSrc).toContain('SUBSCRIPTION_PRIMARY_PATH');
    expect(parentSrc).toContain('Obuna / Tariflar');
    expect(SUBSCRIPTION_PRIMARY_PATH).toBe('/obuna');

    // Public /obuna route must be rendered before auth Gate 1
    const subRenderIdx = appSrc.indexOf('if (subscriptionOpen)');
    const gate1Idx = appSrc.indexOf('// Gate 1:');
    expect(subRenderIdx).toBeGreaterThan(-1);
    expect(subRenderIdx).toBeLessThan(gate1Idx);
  });

  it('keeps ChildHome, LessonPlayer, and all mini-games strictly free of subscription or payment links', () => {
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

    const forbiddenPatterns = [
      'SubscriptionScreen',
      'onOpenSubscription',
      '/obuna',
      '/tariflar',
      '19 000',
      '29 000',
      'zukkokidsuz_bot',
      'Obuna',
      'Tariflar',
    ];

    for (const filePath of childFiles) {
      const src = fs.readFileSync(filePath, 'utf8');
      for (const token of forbiddenPatterns) {
        expect(src, `${path.basename(filePath)} must not contain "${token}"`).not.toContain(token);
      }
    }
  });
});
