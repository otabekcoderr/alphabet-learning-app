import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  GAME_SHELL_VOICE_SLOTS,
  playStaticAudioChain,
  resolveGameShellVoiceSlot,
  type GameShellAudioSlot,
} from '../../utils/audioRecorder';

const ROOT = path.resolve(__dirname, '../../..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const QUEUE_DOC_PATH = path.join(ROOT, 'docs', 'AUDIO_RECORDING_QUEUE.md');

const EXPECTED_SLOTS: readonly GameShellAudioSlot[] = [
  'race_intro',
  'race_victory',
  'softcap_sleepy',
  'mistake_intro',
  'mistake_fixed',
  'mistake_victory',
  'memory_intro',
  'memory_victory',
  'island_intro',
  'island_trace_prompt',
  'island_twins_prompt',
  'island_bridge_prompt',
  'island_victory',
];

const PHONETIC_DEBT_FILES = [
  'sound_r.mp3',
  'syl_r.mp3',
  'letter_r.mp3',
  'syl_l.mp3',
  'letter_l.mp3',
  'syl_qo.mp3',
  'syl_qo_ap.mp3',
  'syl_mon.mp3',
] as const;

describe('GAME_SHELL_VOICE_SLOTS & AUDIO_RECORDING_QUEUE.md', () => {
  it('registers all 6 Game Shell voice slots with existing static fallbacks and accurate recorded flags', () => {
    expect(Object.keys(GAME_SHELL_VOICE_SLOTS).sort()).toEqual([...EXPECTED_SLOTS].sort());

    for (const slot of EXPECTED_SLOTS) {
      const entry = resolveGameShellVoiceSlot(slot);
      expect(entry.futureStaticUrl).toMatch(/^\/audio\/[a-z0-9_]+\.mp3$/);
      expect(entry.scriptTextUz.trim().length).toBeGreaterThan(10);

      if (entry.fallbackStaticUrl !== null) {
        expect(entry.fallbackStaticUrl).toMatch(/^\/audio\/[a-z0-9_]+\.mp3$/);
        const fallbackDiskPath = path.join(PUBLIC_DIR, entry.fallbackStaticUrl.replace(/^\//, ''));
        expect(fs.existsSync(fallbackDiskPath)).toBe(true);
      }

      const futureDiskPath = path.join(PUBLIC_DIR, entry.futureStaticUrl.replace(/^\//, ''));
      expect(entry.recorded).toBe(fs.existsSync(futureDiskPath));
    }

    // mistake_intro, memory_intro, and island prompt slots must never fall back to unrelated instructions
    expect(resolveGameShellVoiceSlot('mistake_intro').fallbackStaticUrl).toBeNull();
    expect(resolveGameShellVoiceSlot('memory_intro').fallbackStaticUrl).toBeNull();
    expect(resolveGameShellVoiceSlot('island_intro').fallbackStaticUrl).toBeNull();
    expect(resolveGameShellVoiceSlot('island_trace_prompt').fallbackStaticUrl).toBeNull();
    expect(resolveGameShellVoiceSlot('island_twins_prompt').fallbackStaticUrl).toBeNull();
    expect(resolveGameShellVoiceSlot('island_bridge_prompt').fallbackStaticUrl).toBeNull();
    expect(resolveGameShellVoiceSlot('island_victory').fallbackStaticUrl).toBe(
      '/audio/praise_round_complete.mp3',
    );
  });

  it('tracks all 8 phonetic debt files and all 6 Game Shell future slots in docs/AUDIO_RECORDING_QUEUE.md', () => {
    expect(fs.existsSync(QUEUE_DOC_PATH)).toBe(true);
    const doc = fs.readFileSync(QUEUE_DOC_PATH, 'utf8');

    for (const file of PHONETIC_DEBT_FILES) {
      expect(doc).toContain(file);
    }

    for (const slot of EXPECTED_SLOTS) {
      const basename = path.basename(GAME_SHELL_VOICE_SLOTS[slot].futureStaticUrl);
      expect(doc).toContain(basename);
    }
  });

  it('playStaticAudioChain never calls /api/tts or fetch even when audio is unavailable', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const status = await playStaticAudioChain([
      '/api/tts?text=forbidden',
      '/audio/nonexistent_test_clip.mp3',
    ]);
    expect(status).toBe('unavailable');
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});
