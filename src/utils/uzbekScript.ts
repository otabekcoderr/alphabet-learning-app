/**
 * New Uzbek Latin alphabet (2027 reform) display layer.
 *
 * Converts legacy Uzbek Latin reading text (Oʻ/Gʻ/Sh/Ch) to the reformed
 * single-character glyphs (Ö/Ğ/Ş/Ç) purely at the UI display layer.
 *
 * Core pedagogy, curriculum data, STT validation, and audio files remain in
 * legacy canonical Uzbek Latin — this module NEVER mutates underlying data.
 */

export type UzbekScriptMode = 'new_2027' | 'legacy_1995';

export const DEFAULT_UZBEK_SCRIPT_MODE: UzbekScriptMode = 'new_2027';

export function isValidUzbekScriptMode(value: unknown): value is UzbekScriptMode {
  return value === 'new_2027' || value === 'legacy_1995';
}

export function normalizeUzbekScriptMode(value: unknown): UzbekScriptMode {
  return isValidUzbekScriptMode(value) ? value : DEFAULT_UZBEK_SCRIPT_MODE;
}

/**
 * Apostrophe characters commonly used for Oʻ and Gʻ in Uzbek Latin texts:
 * U+02BB (ʻ), U+0027 ('), U+2019 (’), U+2018 (‘), U+02BC (ʼ), U+0060 (`), U+00B4 (´).
 *
 * NOTE: Only matched immediately after O/o or G/g so standalone tutuq marks
 * (e.g. aʼlo, sheʼr, qal’a, maʼno) are always preserved intact.
 */
const APOSTROPHE_CLASS = "[ʻ'’‘ʼ`´]";

const O_APOSTROPHE_REGEX = new RegExp(`([Oo])${APOSTROPHE_CLASS}`, 'g');
const G_APOSTROPHE_REGEX = new RegExp(`([Gg])${APOSTROPHE_CLASS}`, 'g');

/**
 * Format Uzbek reading text (letter, syllable, word, or sentence) for child display.
 *
 * - `'legacy_1995'`: returns input unchanged.
 * - `'new_2027'`:
 *   - `Oʻ` → `Ö`, `oʻ` → `ö` (all apostrophe variants)
 *   - `Gʻ` → `Ğ`, `gʻ` → `ğ` (all apostrophe variants)
 *   - `SH` / `Sh` → `Ş`, `sh` → `ş`
 *   - `CH` / `Ch` → `Ç`, `ch` → `ç`
 *   - Standalone tutuq belgisi (`ʼ`, `’`, `'`) after other letters is preserved (`aʼlo`, `sheʼr` → `şeʼr`).
 *   - Idempotent: calling twice produces the exact same string.
 */
export function formatReadingText(
  text: string,
  mode: UzbekScriptMode = DEFAULT_UZBEK_SCRIPT_MODE,
): string {
  if (!text || mode === 'legacy_1995') {
    return text;
  }

  return text
    .replace(O_APOSTROPHE_REGEX, (_, letter: string) => (letter === 'O' ? 'Ö' : 'ö'))
    .replace(G_APOSTROPHE_REGEX, (_, letter: string) => (letter === 'G' ? 'Ğ' : 'ğ'))
    .replace(/SH|Sh|sh/g, (match) => (match[0] === 'S' ? 'Ş' : 'ş'))
    .replace(/CH|Ch|ch/g, (match) => (match[0] === 'C' ? 'Ç' : 'ç'));
}

/**
 * Format an array of reading parts (syllables, chunks, or words) for child display.
 */
export function formatReadingParts(
  parts: readonly string[],
  mode: UzbekScriptMode = DEFAULT_UZBEK_SCRIPT_MODE,
): string[] {
  return parts.map((part) => formatReadingText(part, mode));
}
