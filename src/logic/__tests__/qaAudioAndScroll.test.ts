import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  STAGE1_AUDIO_FINISH_BUFFER_MS,
  STAGE1_AUDIO_MAX_WAIT_MS,
  waitForWordAudioThenDelay,
} from '../../components/LessonPlayer';
import {
  resolveLetterRecallAudioSequence,
  resolveSyllableAudioCandidates,
} from '../../utils/audioRecorder';

const ROOT = path.resolve(__dirname, '../../..');

describe('QA Bug #1 — waitForWordAudioThenDelay prevents Bubbles audio cut-off', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('waits for full audio completion plus the 300ms post-audio buffer', async () => {
    expect(STAGE1_AUDIO_FINISH_BUFFER_MS).toBe(300);
    expect(STAGE1_AUDIO_MAX_WAIT_MS).toBe(3500);

    let done = false;
    let resolveAudio!: () => void;
    const playPromise = new Promise<void>((resolve) => {
      resolveAudio = resolve;
    });

    const waitPromise = waitForWordAudioThenDelay(() => playPromise).then(() => {
      done = true;
    });

    // At 550ms/650ms (the old buggy hard-coded delays), audio is still playing.
    await vi.advanceTimersByTimeAsync(1200);
    expect(done).toBe(false);

    // Audio finishes (onended).
    resolveAudio();
    await vi.advanceTimersByTimeAsync(299);
    expect(done).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    await waitPromise;
    expect(done).toBe(true);
  });

  it('caps waiting at maxWaitMs so hung audio never deadlocks the lesson', async () => {
    let done = false;
    const neverEnding = () => new Promise<void>(() => {});

    const waitPromise = waitForWordAudioThenDelay(neverEnding, {
      maxWaitMs: 3500,
      postAudioDelayMs: 300,
    }).then(() => {
      done = true;
    });

    await vi.advanceTimersByTimeAsync(3499);
    expect(done).toBe(false);

    await vi.advanceTimersByTimeAsync(301);
    await waitPromise;
    expect(done).toBe(true);
  });

  it('resolves cleanly after postAudioDelayMs when audio playback rejects', async () => {
    let done = false;
    const failingPlay = async () => {
      throw new Error('decode failed');
    };

    const waitPromise = waitForWordAudioThenDelay(failingPlay).then(() => {
      done = true;
    });

    await vi.advanceTimersByTimeAsync(299);
    expect(done).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    await waitPromise;
    expect(done).toBe(true);
  });
});

describe('QA Bug #2 — Re-recorded Letter L & R audio uses clean standard routing', () => {
  it('routes syllable/bubble "L" taps to re-recorded syl_l.mp3 with sound_l.mp3 fallback', () => {
    expect(resolveSyllableAudioCandidates('L')).toEqual([
      '/audio/syl_l.mp3',
      '/audio/sound_l.mp3',
    ]);
    expect(resolveSyllableAudioCandidates('l')).toEqual([
      '/audio/syl_l.mp3',
      '/audio/sound_l.mp3',
    ]);
    expect(resolveSyllableAudioCandidates('FI')).toEqual([
      '/audio/syl_fi.mp3',
      '/audio/sound_fi.mp3',
    ]);
    expect(resolveSyllableAudioCandidates('MA')).toEqual([
      '/audio/syl_ma.mp3',
      '/audio/sound_ma.mp3',
    ]);
  });

  it('plays single re-recorded letter_l.mp3 without prepending sound_l.mp3 twice', () => {
    const seqL = resolveLetterRecallAudioSequence('L');
    expect(seqL?.urls).toEqual(['/audio/letter_l.mp3']);
    expect(seqL?.fallbackUrl).toBe('/audio/sound_l.mp3');

    const seqM = resolveLetterRecallAudioSequence('M');
    expect(seqM?.urls).toEqual(['/audio/letter_m.mp3']);

    const seqF = resolveLetterRecallAudioSequence('F');
    expect(seqF?.urls).toEqual(['/audio/letter_f.mp3']);
  });

  it('confirms static Malika audio files referenced by letter L and R exist on disk', () => {
    expect(fs.existsSync(path.join(ROOT, 'public/audio/syl_l.mp3'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'public/audio/sound_l.mp3'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'public/audio/letter_l.mp3'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'public/audio/syl_r.mp3'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'public/audio/sound_r.mp3'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'public/audio/letter_r.mp3'))).toBe(true);
  });

  it('routes syllable/bubble "R" taps to re-recorded syl_r.mp3 with sound_r.mp3 fallback', () => {
    expect(resolveSyllableAudioCandidates('R')).toEqual([
      '/audio/syl_r.mp3',
      '/audio/sound_r.mp3',
    ]);
    expect(resolveSyllableAudioCandidates('r')).toEqual([
      '/audio/syl_r.mp3',
      '/audio/sound_r.mp3',
    ]);
  });
});

describe('QA Bugs #3 & #4 — Bubbles audio & 100dvh compact Victory/Bubbles layout invariants', () => {
  it('uses advanceAfterWordAudio on Bubbles completion and tags bubbles-stage-card', () => {
    const src = fs.readFileSync(path.join(ROOT, 'src/components/LessonPlayer.tsx'), 'utf8');
    expect(src).toContain('bubbles-stage-card');
    expect(src).toContain('void advanceAfterWordAudio(currentItem);');
    expect(src).not.toMatch(/playWordItemAudio\(currentItem\);\s*scheduleStage1Advance\(/);
  });

  it('defines compact 100dvh rules for Victory (Alhamdulillah + Guest banner) and Bubbles', () => {
    const css = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');
    expect(css).toContain('.victory-card .alhamdulillah-box');
    expect(css).toContain('.victory-card .guest-save-banner-compact');
    expect(css).toContain('.victory-mascot-wrap');
    expect(css).toContain('.bubbles-stage-card');
    expect(css).toContain('.bubbles-stage-card .syllable-bubble');
  });
});
