import { describe, expect, it } from 'vitest';
import { validateBubbleSyllableSpeech } from '../bubbleGate';
import {
  createMicAutoStopState,
  MIC_AUTO_STOP_CONFIG,
  stepMicAutoStop,
  WORD_FRIENDLY_MIC_CONFIG,
} from '../micAutoStop';
import { LIVE_CHILD_STT_THRESHOLDS } from '../pedagogy';
import { isPronunciationAcceptable, validateSttReading } from '../sttValidator';
import { prepareRecordedSamplesForStt } from '../../utils/audioRecorder';

describe('First-Attempt Child STT Optimization Suite', () => {
  it('breaks through initial calibration window immediately when child speaks at tap without poisoning noise floor', () => {
    let st = createMicAutoStopState(WORD_FRIENDLY_MIC_CONFIG);

    // Child starts speaking right at 80 ms after tap (RMS 0.11)
    const earlySpeech = stepMicAutoStop(st, 0.11, 80, WORD_FRIENDLY_MIC_CONFIG);
    st = earlySpeech.state;
    expect(earlySpeech.action).toBe('continue');
    expect(st.speechStarted).toBe(true);
    expect(st.firstSpeechMs).toBe(80);
    // Noise floor threshold must NOT inflate toward 0.22!
    expect(st.speechThreshold).toBe(WORD_FRIENDLY_MIC_CONFIG.minSpeechThreshold);

    // Continues during utterance at 400 ms
    st = stepMicAutoStop(st, 0.08, 400, WORD_FRIENDLY_MIC_CONFIG).state;
    expect(st.lastSpeechMs).toBe(400);

    // Stops promptly 1200 ms after lastSpeechMs instead of waiting 5.5s to return stop_no_speech
    const stopped = stepMicAutoStop(st, 0.003, 1650, WORD_FRIENDLY_MIC_CONFIG);
    expect(stopped.action).toBe('stop_silence_after_speech');

    // Meanwhile, moderate background room hum (0.025) still calibrates cleanly
    let humState = createMicAutoStopState(MIC_AUTO_STOP_CONFIG);
    for (const ms of [50, 150, 250]) {
      humState = stepMicAutoStop(humState, 0.025, ms, MIC_AUTO_STOP_CONFIG).state;
    }
    expect(humState.speechStarted).toBe(false);
    expect(humState.speechThreshold).toBeCloseTo(0.075, 4);
  });

  it('strips DC bias and ignores single-sample turn-on clicks in prepareRecordedSamplesForStt', () => {
    const samples = new Float32Array(2000);
    // Add DC offset (+0.03) + quiet speech (+/- 0.05)
    for (let i = 0; i < samples.length; i++) {
      samples[i] = 0.03 + (i % 2 === 0 ? 0.05 : -0.05);
    }
    // Inject a loud 0.95 hardware click at sample 10
    samples[10] = 0.95;

    const prepared = prepareRecordedSamplesForStt(samples);
    // Quiet speech should be boosted cleanly despite the sample-10 spike (around 0.05 * 8 = 0.40)
    expect(Math.abs(prepared[500]!)).toBeGreaterThan(0.35);
    expect(Math.abs(prepared[501]!)).toBeGreaterThan(0.35);
    expect(Math.abs(prepared[10]!)).toBeLessThanOrEqual(1.0);
  });

  it('accepts soft child voices, rhotacism, vowel rounding, self-corrections & sentence boundary drops while preserving lexical guards', () => {
    // Soft child voice exact match at confidence 0.28 passes with LIVE_CHILD_STT_THRESHOLDS
    expect(
      validateSttReading({
        targetWord: 'MA',
        parts: ['MA'],
        syllableCount: 1,
        acceptAliases: ['ma'],
        transcript: 'ma',
        isSilence: false,
        confidence: 0.28,
        confidenceAvailable: true,
        thresholds: LIVE_CHILD_STT_THRESHOLDS,
      }).decision,
    ).toBe('accepted');

    // Child rhotacism / vowel rounding on non-colliding words
    for (const [target, spoken] of [
      ['SHAR', 'shal'],
      ['ARRA', 'alla'],
      ['ANOR', 'anol'],
      ['KITOB', 'ketop'],
      ['BOBO', 'bubu'],
      ['BODRING', 'bodrin'],
      ['VELOSIPED', 'velasipet'],
      ['QUYON SABZI YEDI', 'quyon sabzi ye'],
      ['OLMA SHIRIN', 'olma shiri'],
    ] as const) {
      expect(
        validateSttReading({
          targetWord: target,
          parts: [target],
          syllableCount: target.split(' ').length,
          acceptAliases: [target.toLowerCase()],
          transcript: spoken,
          isSilence: false,
          confidence: 0.72,
          confidenceAvailable: true,
          thresholds: LIVE_CHILD_STT_THRESHOLDS,
        }).decision,
        `Expected "${target}" <- "${spoken}" to pass`,
      ).toBe('accepted');
    }

    // Stuttered / glued / self-corrected child speech
    for (const [target, parts, spoken] of [
      ['BOLA', ['BO', 'LA'], 'bo bola'],
      ['BOLA', ['BO', 'LA'], 'bobola'],
      ['KITOB', ['KI', 'TOB'], 'ki kitob'],
      ['KITOB', ['KI', 'TOB'], 'ki tup'],
      ['ONA', ['O', 'NA'], 'onaona'],
      ['ONA', ['O', 'NA'], 'ona on'],
    ] as const) {
      expect(
        validateSttReading({
          targetWord: target,
          parts: [...parts],
          syllableCount: parts.length,
          acceptAliases: [target.toLowerCase()],
          transcript: spoken,
          isSilence: false,
          confidence: 0.85,
          confidenceAvailable: true,
          thresholds: LIVE_CHILD_STT_THRESHOLDS,
        }).decision,
        `Expected self-correction "${target}" <- "${spoken}" to pass`,
      ).toBe('accepted');
    }

    // Strict lexical collision guard MUST still hold
    expect(isPronunciationAcceptable('BOLA', 'tola')).toBe(false);
    expect(isPronunciationAcceptable('QOR', 'bor')).toBe(false);
    expect(isPronunciationAcceptable('SALAT', 'savat')).toBe(false);
    expect(isPronunciationAcceptable('ONA', 'ana')).toBe(false);
    expect(isPronunciationAcceptable('TOG‘', "dog'")).toBe(false);
    expect(isPronunciationAcceptable('TOSH', 'tush')).toBe(false);
  });

  it('handles isolated bound syllables cleanly in Bubble mode without penalizing word-level FastConformer quirks', () => {
    expect(
      validateBubbleSyllableSpeech({
        targetSyllable: 'KI',
        fullWordText: 'KITOB',
        fullWordAliases: ['kitob', 'kitop'],
        transcript: 'k',
        isSilence: false,
      }),
    ).toBe(true);

    expect(
      validateBubbleSyllableSpeech({
        targetSyllable: 'TOB',
        fullWordText: 'KITOB',
        fullWordAliases: ['kitob', 'kitop'],
        transcript: 'tup',
        isSilence: false,
      }),
    ).toBe(true);

    expect(
      validateBubbleSyllableSpeech({
        targetSyllable: 'SHA',
        fullWordText: 'SHAR',
        fullWordAliases: ['shar'],
        transcript: 'shashi',
        isSilence: false,
      }),
    ).toBe(true);

    expect(
      validateBubbleSyllableSpeech({
        targetSyllable: 'NAK',
        fullWordText: 'CHOYNAK',
        fullWordAliases: ['choynak'],
        transcript: 'choynak',
        isSilence: false,
      }),
    ).toBe(true);

    expect(
      validateBubbleSyllableSpeech({
        targetSyllable: 'TOB',
        fullWordText: 'KITOB',
        fullWordAliases: ['kitob'],
        transcript: 'olma',
        isSilence: false,
      }),
    ).toBe(false);
  });
});
