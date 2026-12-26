import fs from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LEGAL_PATHS, LegalScreen, resolveLegalKind } from '../../components/LegalScreen';

const ROOT = path.resolve(__dirname, '../../..');

function countApiEndpoints(dir: string): number {
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (entry.name === '_lib') continue;
      total += countApiEndpoints(path.join(dir, entry.name));
    } else if (entry.isFile() && entry.name.endsWith('.ts')) {
      total++;
    }
  }
  return total;
}

describe('S2-1 — Legal pages (/maxfiylik, /shartlar), footer links & sitemap', () => {
  it('resolves /maxfiylik and /shartlar pathnames cleanly without a router library', () => {
    expect(resolveLegalKind('/maxfiylik')).toBe('privacy');
    expect(resolveLegalKind('/maxfiylik/')).toBe('privacy');
    expect(resolveLegalKind('/MAXFIYLIK')).toBe('privacy');
    expect(resolveLegalKind('/shartlar')).toBe('terms');
    expect(resolveLegalKind('/shartlar/')).toBe('terms');
    expect(resolveLegalKind('/')).toBeNull();
    expect(resolveLegalKind('/boshqa')).toBeNull();
  });

  it('renders privacy policy with voice non-storage callout, third-party providers, and parent rights', () => {
    const html = renderToStaticMarkup(
      createElement(LegalScreen, {
        kind: 'privacy',
        onBack: () => {},
        onSwitchKind: () => {},
      }),
    );

    expect(html).toContain('Maxfiylik siyosati');
    expect(html).toContain('Bolalar ovozi saqlanmaydi');
    expect(html).toContain('SAQLANMAYDI');
    expect(html).toContain('in-memory');
    for (const provider of ['VoiceLab', 'UzbekVoice', 'Google', 'Telegram', 'Neon', 'Vercel', 'Umami']) {
      expect(html).toContain(provider);
    }
    expect(html).toContain('JSON eksport');
    expect(html).toContain('@zukkokidsuz_bot');
    expect(html).toContain('5–7 yoshli bolalar');
    expect(html).toContain('PinModal');
  });

  it('renders terms of use with non-medical/non-speech-therapy disclaimer', () => {
    const html = renderToStaticMarkup(
      createElement(LegalScreen, {
        kind: 'terms',
        onBack: () => {},
        onSwitchKind: () => {},
      }),
    );

    expect(html).toContain('Foydalanish shartlari');
    expect(html).toContain('Tibbiy yoki logopedik xizmat emas');
    expect(html).toContain('shaxsiy');
    expect(html).toContain('@zukkokidsuz_bot');
  });

  it('links legal pages only from Welcome/Auth/Parent screens and never from ChildHome', () => {
    const welcomeSrc = fs.readFileSync(path.join(ROOT, 'src/components/WelcomeScreen.tsx'), 'utf8');
    const authSrc = fs.readFileSync(path.join(ROOT, 'src/components/AuthScreen.tsx'), 'utf8');
    const parentSrc = fs.readFileSync(path.join(ROOT, 'src/components/ParentCorner.tsx'), 'utf8');
    const childHomeSrc = fs.readFileSync(path.join(ROOT, 'src/components/ChildHome.tsx'), 'utf8');
    const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');

    for (const src of [welcomeSrc, authSrc, parentSrc]) {
      expect(src).toContain('LEGAL_PATHS.privacy');
      expect(src).toContain('LEGAL_PATHS.terms');
    }

    expect(childHomeSrc).not.toContain(LEGAL_PATHS.privacy);
    expect(childHomeSrc).not.toContain(LEGAL_PATHS.terms);
    expect(childHomeSrc).not.toContain('LegalScreen');
    expect(childHomeSrc).not.toContain('onOpenLegal');

    // Public legal route must be rendered before auth Gate 1
    const legalRenderIdx = appSrc.indexOf('if (legalKind)');
    const gate1Idx = appSrc.indexOf('// Gate 1:');
    expect(legalRenderIdx).toBeGreaterThan(-1);
    expect(legalRenderIdx).toBeLessThan(gate1Idx);
  });

  it('updates sitemap.xml with legal URLs and keeps api/ at 8 serverless functions', () => {
    const sitemap = fs.readFileSync(path.join(ROOT, 'public/sitemap.xml'), 'utf8');
    expect(sitemap).toContain('<loc>https://www.zukkokids.uz/</loc>');
    expect(sitemap).toContain('<loc>https://www.zukkokids.uz/maxfiylik</loc>');
    expect(sitemap).toContain('<loc>https://www.zukkokids.uz/shartlar</loc>');

    expect(countApiEndpoints(path.join(ROOT, 'api'))).toBe(8);
  });
});
