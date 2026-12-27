import { describe, expect, it } from 'vitest';
import { ALIFBE_LETTERS_29, DYNAMIC_WORD_POOL } from '../../data/curriculum';
import {
  hasExplicitVisualMapping,
  resolveVisualRenderSrc,
  resolveVisualSrc,
} from '../../data/wordVisuals';
import { AVATAR_OPTIONS } from '../gamification';
import { getOfflineFallbackEmojiChoices } from '../wordPoolEngine';

interface NodeFsSubset {
  existsSync(path: URL): boolean;
  statSync(path: URL): { size: number };
  readFileSync(path: URL): Uint8Array;
  readFileSync(path: URL, encoding: 'utf8'): string;
}

async function getNodeFs(): Promise<NodeFsSubset> {
  const modId = 'node:fs';
  return (await import(/* @vite-ignore */ modId)) as NodeFsSubset;
}

const PUBLIC_DIR_URL = new URL('../../../public/', import.meta.url);

function assertValidSvgAsset(fs: NodeFsSubset, publicPath: string, contextLabel: string): string {
  expect(publicPath.endsWith('.svg'), `${contextLabel}: expected .svg, got ${publicPath}`).toBe(true);
  const rel = publicPath.replace(/^\//, '');
  const fileUrl = new URL(rel, PUBLIC_DIR_URL);
  expect(fs.existsSync(fileUrl), `${contextLabel}: missing SVG file ${rel}`).toBe(true);
  expect(fs.statSync(fileUrl).size, `${contextLabel}: empty SVG file ${rel}`).toBeGreaterThan(100);
  const content = fs.readFileSync(fileUrl, 'utf8');
  expect(content, `${contextLabel}: missing <svg tag in ${rel}`).toContain('<svg');
  expect(content, `${contextLabel}: missing viewBox in ${rel}`).toContain('viewBox');
  expect(content, `${contextLabel}: missing vector shape in ${rel}`).toMatch(/<(path|circle|rect|ellipse|polygon)\b/);
  return content;
}

function assertValidWebpAsset(fs: NodeFsSubset, publicPath: string, contextLabel: string): void {
  expect(publicPath.endsWith('.webp'), `${contextLabel}: expected .webp, got ${publicPath}`).toBe(true);
  const rel = publicPath.replace(/^\//, '');
  const fileUrl = new URL(rel, PUBLIC_DIR_URL);
  expect(fs.existsSync(fileUrl), `${contextLabel}: missing WebP file ${rel}`).toBe(true);
  expect(fs.statSync(fileUrl).size, `${contextLabel}: empty WebP file ${rel}`).toBeGreaterThan(1000);
  const bytes = fs.readFileSync(fileUrl);
  const riff = String.fromCharCode(bytes[0] ?? 0, bytes[1] ?? 0, bytes[2] ?? 0, bytes[3] ?? 0);
  const webp = String.fromCharCode(bytes[8] ?? 0, bytes[9] ?? 0, bytes[10] ?? 0, bytes[11] ?? 0);
  expect(riff, `${contextLabel}: invalid RIFF header in ${rel}`).toBe('RIFF');
  expect(webp, `${contextLabel}: invalid WEBP signature in ${rel}`).toBe('WEBP');
}

function assertValidVisualAsset(fs: NodeFsSubset, publicPath: string, contextLabel: string): void {
  if (publicPath.endsWith('.webp')) {
    assertValidWebpAsset(fs, publicPath, contextLabel);
    return;
  }
  assertValidSvgAsset(fs, publicPath, contextLabel);
}

describe('Complete Visual Asset Coverage (138 words, distractors, 8 avatars, A—ANOR, WebP sprites)', () => {
  it('ensures every one of the 138 words (WebP), distractors (WebP/SVG), and 4 offline exam cards has an explicit, unique, valid file', async () => {
    const fs = await getNodeFs();
    expect(DYNAMIC_WORD_POOL).toHaveLength(138);

    for (const item of DYNAMIC_WORD_POOL) {
      expect(
        hasExplicitVisualMapping({ emoji: item.emoji, wordId: item.id }),
        `Missing explicit visual mapping for word "${item.id}" (${item.emoji})`,
      ).toBe(true);
      const mainSrc = resolveVisualSrc({ emoji: item.emoji, wordId: item.id });
      assertValidWebpAsset(fs, mainSrc, `word:${item.id}`);

      for (const distEmoji of item.distractorEmojis) {
        expect(
          hasExplicitVisualMapping({ emoji: distEmoji }),
          `Missing explicit visual mapping for distractor ${distEmoji} on word "${item.id}"`,
        ).toBe(true);
        const distSrc = resolveVisualSrc({ emoji: distEmoji });
        assertValidVisualAsset(fs, distSrc, `word:${item.id}:dist:${distEmoji}`);
      }

      const offline4 = getOfflineFallbackEmojiChoices(item, DYNAMIC_WORD_POOL);
      expect(offline4).toHaveLength(4);
      const resolvedOfflinePaths = offline4.map((emoji) => {
        const isCorrect = emoji === item.emoji;
        expect(
          hasExplicitVisualMapping({ emoji, wordId: isCorrect ? item.id : undefined }),
          `Offline 4 choice ${emoji} for "${item.id}" lacks explicit mapping`,
        ).toBe(true);
        const src = resolveVisualSrc({ emoji, wordId: isCorrect ? item.id : undefined });
        if (isCorrect) {
          assertValidWebpAsset(fs, src, `offline4:${item.id}:${emoji}`);
        } else {
          assertValidVisualAsset(fs, src, `offline4:${item.id}:${emoji}`);
        }
        return src;
      });
      expect(
        new Set(resolvedOfflinePaths).size,
        `Offline 4 cards for "${item.id}" resolved to duplicate visual paths: ${resolvedOfflinePaths.join(', ')}`,
      ).toBe(4);
    }
  });

  it('ensures all 8 avatars (including Sher, Yo‘lbars, Yakkashox, Boyo‘g‘li) and A—ANOR render valid assets', async () => {
    const fs = await getNodeFs();

    const requiredAvatarIds = ['fox', 'lion', 'panda', 'rabbit', 'tiger', 'unicorn', 'astronaut', 'owl'];
    expect(AVATAR_OPTIONS.map((a) => a.id)).toEqual(requiredAvatarIds);

    for (const av of AVATAR_OPTIONS) {
      expect(
        hasExplicitVisualMapping({ emoji: av.emoji }),
        `Missing explicit mapping for avatar ${av.id} (${av.emoji})`,
      ).toBe(true);
      const src = resolveVisualSrc({ emoji: av.emoji });
      assertValidVisualAsset(fs, src, `avatar:${av.id}`);
    }

    const letterA = ALIFBE_LETTERS_29.find((entry) => entry.letter === 'A')!;
    expect(letterA.exampleWord).toBe('ANOR');
    const anorSrc = resolveVisualSrc({ emoji: letterA.exampleEmoji, letter: letterA.letter });
    expect(anorSrc).toBe('/images/words/anor.webp');
    assertValidWebpAsset(fs, anorSrc, 'alphabet:A:ANOR');
    expect(
      resolveVisualRenderSrc({ emoji: letterA.exampleEmoji, letter: letterA.letter }),
    ).toBe('/images/words/anor.webp');
    expect(resolveVisualRenderSrc({ emoji: '🥖', wordId: 'non' })).toBe('/images/words/non.webp');

    assertValidWebpAsset(fs, '/images/words/non.webp', 'word:non');

    const onaItem = DYNAMIC_WORD_POOL.find((w) => w.id === 'ona')!;
    const ona4 = getOfflineFallbackEmojiChoices(onaItem, DYNAMIC_WORD_POOL);
    expect(ona4).toHaveLength(4);
    expect(ona4).toContain(onaItem.emoji);
    const onaRenderSrcs = ona4.map((emoji) => {
      expect(emoji.trim().length).toBeGreaterThan(0);
      const isCorrect = emoji === onaItem.emoji;
      expect(hasExplicitVisualMapping({ emoji, wordId: isCorrect ? onaItem.id : undefined })).toBe(
        true,
      );
      const renderSrc = resolveVisualRenderSrc({
        emoji,
        wordId: isCorrect ? onaItem.id : undefined,
      });
      expect(renderSrc.length).toBeGreaterThan(10);
      return renderSrc;
    });
    expect(new Set(onaRenderSrcs).size).toBe(4);
  });

  it('ships optimized WebP logo and Zukko mascot under 60 KB without leftover PNGs', async () => {
    const fs = await getNodeFs();
    const maxBytes = 60 * 1024;

    for (const fileName of ['images/logo.webp', 'images/zukko.webp']) {
      const url = new URL(fileName, PUBLIC_DIR_URL);
      expect(fs.existsSync(url), `Missing optimized WebP: ${fileName}`).toBe(true);
      const size = fs.statSync(url).size;
      expect(size, `${fileName} size=${size} exceeds 60 KB`).toBeLessThan(maxBytes);
      expect(size).toBeGreaterThan(1000);
    }

    expect(fs.existsSync(new URL('images/logo.png', PUBLIC_DIR_URL))).toBe(false);
    expect(fs.existsSync(new URL('images/zukko.png', PUBLIC_DIR_URL))).toBe(false);
  });

  it('ships all 14/14 ASSET_MANIFEST_2.5A.json WebP files under public/images/games/ within byte budgets', async () => {
    const fs = await getNodeFs();
    const manifestUrl = new URL('../../../docs/ASSET_MANIFEST_2.5A.json', import.meta.url);
    const manifest = JSON.parse(fs.readFileSync(manifestUrl, 'utf8')) as {
      totalAssets: number;
      assets: Array<{ id: string; file: string; targetPath: string; maxBytes: number; status: string }>;
    };

    expect(manifest.totalAssets).toBe(14);
    expect(manifest.assets).toHaveLength(14);

    for (const asset of manifest.assets) {
      expect(asset.status, `${asset.id} status should be ready`).toBe('ready');
      expect(asset.file.endsWith('.webp'), `${asset.id} must be .webp`).toBe(true);
      const publicPath = `/images/games/${asset.file}`;
      assertValidWebpAsset(fs, publicPath, `game:${asset.id}`);
      const size = fs.statSync(new URL(`images/games/${asset.file}`, PUBLIC_DIR_URL)).size;
      expect(
        size,
        `${asset.file} (${size} B) exceeds maxBytes (${asset.maxBytes} B)`,
      ).toBeLessThanOrEqual(asset.maxBytes);
    }
  });
});
