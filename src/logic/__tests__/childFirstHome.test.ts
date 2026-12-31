import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { formatChildGreeting } from '../../components/ChildHome';
import { GAMES_HUB_CATALOG } from '../../components/games/GamesHubModal';

const ROOT = path.resolve(__dirname, '../../..');
const PUBLIC_DIR = path.join(ROOT, 'public');

describe('Child-First Home, GamesHubModal & ParentCorner Contracts', () => {
  it('formats 1-line child greeting cleanly for empty, mascot-default, and real child names', () => {
    expect(formatChildGreeting('')).toBe('Keling, o‘qiymiz!');
    expect(formatChildGreeting('   ')).toBe('Keling, o‘qiymiz!');
    expect(formatChildGreeting('Zukko')).toBe('Keling, o‘qiymiz!');
    expect(formatChildGreeting('zukko')).toBe('Keling, o‘qiymiz!');
    expect(formatChildGreeting('Zukko Tulki')).toBe('Keling, o‘qiymiz!');
    expect(formatChildGreeting('Madina')).toBe('Salom, Madina! Keling, o‘qiymiz!');
    expect(formatChildGreeting('  Ali  ')).toBe('Salom, Ali! Keling, o‘qiymiz!');
  });

  it('keeps ChildHome free of adult auth, PWA, time-pressure, and global stats chrome', () => {
    const childHomeSrc = fs.readFileSync(path.join(ROOT, 'src/components/ChildHome.tsx'), 'utf8');

    expect(childHomeSrc).not.toContain('GuestSaveBanner');
    expect(childHomeSrc).not.toContain('PwaInstallBanner');
    expect(childHomeSrc).not.toContain('AccountIdBadge');
    expect(childHomeSrc).not.toContain('Rasm/Ism');
    expect(childHomeSrc).not.toContain('mustaqil');
    expect(childHomeSrc).not.toContain('daq qoldi');
    expect(childHomeSrc).not.toMatch(/speechSynthesis/i);

    expect(childHomeSrc).toContain('GamesHubModal');
    expect(childHomeSrc).not.toContain('island-zukko-buddy');
    expect(childHomeSrc).not.toContain('island-active-halo');
    expect(childHomeSrc).toContain('island-start-pill');
    expect(childHomeSrc).toContain('scrollIntoView');
    expect(childHomeSrc).toContain('O‘yinlar');
  });

  it('keeps App.tsx child home header minimal and routes adult links to ParentCorner', () => {
    const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');

    expect(appSrc).not.toContain('abc-pill-3d');
    expect(appSrc).not.toContain('guestReturnPromptOpen');
    expect(appSrc).not.toContain('app-beta-footer');
    expect(appSrc).toContain('parent-notice-dot');
    expect(appSrc).toContain('onOpenWelcome');
  });

  it('defines GamesHubModal with valid existing WebP assets, audio buttons, spam lock, and zero inline <svg>', () => {
    const hubSrc = fs.readFileSync(
      path.join(ROOT, 'src/components/games/GamesHubModal.tsx'),
      'utf8',
    );

    expect(hubSrc).not.toMatch(/<svg\b/i);
    expect(hubSrc).not.toMatch(/speechSynthesis/i);
    expect(hubSrc).toContain('speakingLockRef');
    expect(hubSrc).toContain('games-hub-audio-btn-playing');

    expect(GAMES_HUB_CATALOG.map((item) => item.id)).toEqual([
      'train-race',
      'zukko-mistake',
      'memory-match',
      'alphabet',
      'letter-island',
      'stories',
    ]);

    for (const item of GAMES_HUB_CATALOG) {
      if (item.imageSrc) {
        const imgDiskPath = path.join(PUBLIC_DIR, item.imageSrc.replace(/^\//, ''));
        expect(fs.existsSync(imgDiskPath), `Missing GamesHub asset: ${imgDiskPath}`).toBe(true);
      } else if (item.memoryPreview) {
        const previewDiskPath = path.join(
          PUBLIC_DIR,
          item.memoryPreview.imageSrc.replace(/^\//, ''),
        );
        expect(fs.existsSync(previewDiskPath), `Missing GamesHub preview: ${previewDiskPath}`).toBe(
          true,
        );
        expect(item.memoryPreview.wordLabel).toBe('OL-MA');
      } else if (item.islandPreview) {
        const islandDiskPath = path.join(
          PUBLIC_DIR,
          item.islandPreview.imageSrc.replace(/^\//, ''),
        );
        expect(fs.existsSync(islandDiskPath), `Missing GamesHub island art: ${islandDiskPath}`).toBe(
          true,
        );
        expect(item.islandPreview.chips).toEqual(['Ö', 'Ğ', 'Ş']);
      } else {
        expect(item.badgeLetters).toEqual(['A', 'B', 'D']);
      }
      if (item.staticAudioUrl) {
        const audioDiskPath = path.join(PUBLIC_DIR, item.staticAudioUrl.replace(/^\//, ''));
        expect(fs.existsSync(audioDiskPath), `Missing GamesHub audio: ${audioDiskPath}`).toBe(true);
      }
    }
  });

  it('houses GuestSaveBanner, PwaInstallBanner, Rasm/Ism, Bosh sahifa, and legal links inside ParentCorner', () => {
    const parentSrc = fs.readFileSync(path.join(ROOT, 'src/components/ParentCorner.tsx'), 'utf8');

    expect(parentSrc).toContain('<GuestSaveBanner');
    expect(parentSrc).toContain('<PwaInstallBanner variant="settings"');
    expect(parentSrc).toContain('parent-profile-editor');
    expect(parentSrc).toContain('Rasm/Ism');
    expect(parentSrc).toContain('Bosh sahifa');
    expect(parentSrc).toContain('Maxfiylik siyosati');
    expect(parentSrc).toContain('Foydalanish shartlari');
  });
});
