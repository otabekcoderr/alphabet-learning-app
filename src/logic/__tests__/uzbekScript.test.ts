import { describe, expect, it } from 'vitest';
import { ALIFBE_LETTERS_29, DYNAMIC_WORD_POOL } from '../../data/curriculum';
import {
  createInitialState,
  exportProgressJson,
  hydrateAlifboState,
  importProgressJson,
  mergeAlifboStates,
} from '../../storage/progressStorage';
import {
  DEFAULT_UZBEK_SCRIPT_MODE,
  formatReadingParts,
  formatReadingText,
  normalizeUzbekScriptMode,
} from '../../utils/uzbekScript';

describe('uzbekScript — New Uzbek Latin (Ö, Ğ, Ş, Ç) display layer', () => {
  it('defaults to new_2027 and converts Oʻ/Gʻ/Sh/Ch with accurate casing and all apostrophe variants', () => {
    expect(DEFAULT_UZBEK_SCRIPT_MODE).toBe('new_2027');

    // Oʻ / oʻ across all apostrophe variants
    expect(formatReadingText("O'RDAK")).toBe('ÖRDAK');
    expect(formatReadingText('O‘RMON')).toBe('ÖRMON');
    expect(formatReadingText('O’G‘IL')).toBe('ÖĞIL');
    expect(formatReadingText('OʻQUVCHI')).toBe('ÖQUVÇI');
    expect(formatReadingText("o'rik")).toBe('örik');
    expect(formatReadingText('o‘qituvchi')).toBe('öqituvçi');

    // Gʻ / gʻ across all apostrophe variants
    expect(formatReadingText("G'OZ")).toBe('ĞOZ');
    expect(formatReadingText('G‘ILDIRAK')).toBe('ĞILDIRAK');
    expect(formatReadingText('G’ALLA')).toBe('ĞALLA');
    expect(formatReadingText('gʻisht')).toBe('ğişt');

    // SH / Sh / sh and CH / Ch / ch
    expect(formatReadingText('SHAR')).toBe('ŞAR');
    expect(formatReadingText('Shahar')).toBe('Şahar');
    expect(formatReadingText('shirin')).toBe('şirin');
    expect(formatReadingText('CHOYNAK')).toBe('ÇOYNAK');
    expect(formatReadingText('Chumoli')).toBe('Çumoli');
    expect(formatReadingText('chiroyli')).toBe('çiroyli');

    // NG remains untouched while n + gʻ becomes nğ
    expect(formatReadingText('TONG')).toBe('TONG');
    expect(formatReadingText('yong‘oq')).toBe('yonğoq');
    expect(formatReadingText("qo'ng'iroq")).toBe('qönğiroq');
  });

  it('preserves standalone tutuq belgisi (ʼ / ’ / \') in words like aʼlo, sheʼr, qal’a', () => {
    expect(formatReadingText('aʼlo')).toBe('aʼlo');
    expect(formatReadingText('A’LO')).toBe('A’LO');
    expect(formatReadingText('sheʼr')).toBe('şeʼr');
    expect(formatReadingText("SHE'R")).toBe("ŞE'R");
    expect(formatReadingText('maʼno')).toBe('maʼno');
    expect(formatReadingText('qal’a')).toBe('qal’a');
  });

  it('returns input unchanged in legacy_1995 mode', () => {
    const samples = ['O‘RDAK', 'G‘OZ', 'SHAR', 'CHOYNAK', 'aʼlo', 'sheʼr', 'O‘rmon sheri'];
    for (const sample of samples) {
      expect(formatReadingText(sample, 'legacy_1995')).toBe(sample);
    }
    expect(formatReadingParts(samples, 'legacy_1995')).toEqual(samples);
  });

  it('is strictly idempotent in new_2027 mode across all 138 DYNAMIC_WORD_POOL items and 30 alphabet entries', () => {
    expect(DYNAMIC_WORD_POOL).toHaveLength(138);

    for (const item of DYNAMIC_WORD_POOL) {
      const onceText = formatReadingText(item.text, 'new_2027');
      const twiceText = formatReadingText(onceText, 'new_2027');
      expect(twiceText).toBe(onceText);

      // No unconverted legacy digraphs remain in new_2027 display output
      expect(onceText).not.toMatch(/[OoGg][ʻ'’‘ʼ`´]/);
      expect(onceText).not.toMatch(/SH|Sh|sh|CH|Ch|ch/);

      const onceParts = formatReadingParts(item.parts, 'new_2027');
      const twiceParts = formatReadingParts(onceParts, 'new_2027');
      expect(twiceParts).toEqual(onceParts);

      const onceSyllables = formatReadingParts(item.syllables, 'new_2027');
      const twiceSyllables = formatReadingParts(onceSyllables, 'new_2027');
      expect(twiceSyllables).toEqual(onceSyllables);
    }

    for (const entry of ALIFBE_LETTERS_29) {
      if (entry.category === 'mark') continue;
      const onceDisplay = formatReadingText(entry.display, 'new_2027');
      expect(formatReadingText(onceDisplay, 'new_2027')).toBe(onceDisplay);
      const onceWord = formatReadingText(entry.exampleWord, 'new_2027');
      expect(formatReadingText(onceWord, 'new_2027')).toBe(onceWord);
    }
  });

  it('has zero false-digraph boundary collisions across all 138 DYNAMIC_WORD_POOL items', () => {
    for (const item of DYNAMIC_WORD_POOL) {
      const joinedParts =
        item.kind === 'sentence'
          ? formatReadingParts(item.parts, 'new_2027').join(' ')
          : formatReadingParts(item.parts, 'new_2027').join('');
      const formattedText = formatReadingText(item.text, 'new_2027');
      expect(joinedParts, `Mismatch for word id=${item.id} (${item.text})`).toBe(formattedText);
    }
  });

  it('preserves scriptMode across progressStorage export/import, hydration, legacy fallback, and merge', () => {
    const initial = createInitialState();
    expect(initial.scriptMode).toBe('new_2027');

    // Legacy state without scriptMode hydrates cleanly to new_2027
    const legacyRaw = { ...initial };
    delete (legacyRaw as { scriptMode?: unknown }).scriptMode;
    const hydratedLegacy = hydrateAlifboState(legacyRaw);
    expect(hydratedLegacy).not.toBeNull();
    expect(hydratedLegacy?.scriptMode).toBe('new_2027');

    // Explicit legacy_1995 survives JSON export/import round-trip
    const legacyPrefState = { ...initial, scriptMode: 'legacy_1995' as const };
    const exported = exportProgressJson(legacyPrefState);
    const imported = importProgressJson(exported);
    expect(imported.ok).toBe(true);
    if (imported.ok) {
      expect(imported.state.scriptMode).toBe('legacy_1995');
    }

    // Invalid scriptMode is rejected by hydrateAlifboState
    const invalidRaw = { ...initial, scriptMode: 'cyrillic' };
    expect(hydrateAlifboState(invalidRaw)).toBeNull();
    expect(normalizeUzbekScriptMode('invalid')).toBe('new_2027');

    // mergeAlifboStates preserves remote/guest scriptMode preference
    const merged = mergeAlifboStates({
      remoteState: legacyPrefState,
      guestState: initial,
      session: {
        id: 'u_test_1',
        contact: 'parent@example.com',
        createdAt: '2026-01-01T00:00:00.000Z',
        signedInAt: '2026-01-01T00:00:00.000Z',
        isGuest: false,
      },
    });
    expect(merged.state.scriptMode).toBe('legacy_1995');
  });
});
