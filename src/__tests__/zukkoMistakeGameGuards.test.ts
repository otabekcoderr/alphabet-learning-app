import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '../..');
const COMPONENT_PATH = path.join(ROOT, 'src', 'components', 'games', 'ZukkoMistakeGame.tsx');
const CSS_PATH = path.join(ROOT, 'src', 'index.css');

describe('ZukkoMistakeGame source & CSS safety guards', () => {
  const src = fs.readFileSync(COMPONENT_PATH, 'utf8');
  const css = fs.readFileSync(CSS_PATH, 'utf8');

  it('contains zero inline <svg>, zero microphone/STT, zero /api/tts, and zero SpeechSynthesis', () => {
    const forbiddenPatterns: Array<[string, RegExp]> = [
      ['inline <svg>', /<svg\b/i],
      ['window.speechSynthesis', /speechSynthesis/i],
      ['/api/stt', /\/api\/stt/i],
      ['/api/tts', /\/api\/tts/i],
      ['startMicRecording', /\bstartMicRecording\b/],
      ['verifyAudioWithStt', /\bverifyAudioWithStt\b/],
      ['playSyllableAudio (has TTS fallback)', /\bplaySyllableAudio\b/],
      ['playWordItemAudio (has TTS fallback)', /\bplayWordItemAudio\b/],
      ['playLetterRecallAudio (has TTS fallback)', /\bplayLetterRecallAudio\b/],
    ];

    for (const [label, regex] of forbiddenPatterns) {
      expect(src, `Forbidden ${label} found in ZukkoMistakeGame.tsx`).not.toMatch(regex);
    }
  });

  it('uses formatReadingText, GameShellHud, and static-only audio helpers', () => {
    expect(src).toContain('formatReadingText');
    expect(src).toContain('GameShellHud');
    expect(src).toContain('playStaticAudioChain');
    expect(src).toContain('playGameShellVoiceSlot');
    expect(src).toContain('ZUKKO_MISTAKE_ASSETS');
  });

  it('enforces 100dvh, overflow-x: hidden, and >= 56px touch targets in index.css', () => {
    const blockStart = css.indexOf('/* ===== 2.5-A Game 3: ZukkoMistakeGame ===== */');
    expect(blockStart).toBeGreaterThan(-1);
    const block = css.slice(blockStart);

    expect(block).toContain('height: 100dvh;');
    expect(block).toContain('overflow-x: hidden;');
    expect(block).toContain('min-height: 56px;');
    expect(block).toContain('min-width: 56px;');
    expect(block).toContain('font-family: var(--font-display');
  });
});
