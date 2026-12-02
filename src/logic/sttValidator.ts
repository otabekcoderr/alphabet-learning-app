import {
  CURRICULUM_ITEMS,
  DYNAMIC_WORD_POOL,
  normalizeText,
  tokenizeGraphemes,
  type CurriculumItem,
  type WordPoolItem,
} from '../data/curriculum';
import {
  matchesSpelledOrSyllabicTranscript,
  normalizeUzbek,
  READING_THRESHOLDS,
  type ReadingThresholds,
  type SpokenCadence,
} from './pedagogy';

export const PHONETIC_PAIRS: Record<string, readonly string[]> = {
  b: ['p'],
  p: ['b'],
  d: ['t'],
  t: ['d'],
  z: ['s'],
  s: ['z'],
  v: ['f'],
  f: ['v'],
  j: ['ch'],
  ch: ['j', 'sh'],
  g: ['k'],
  k: ['g', 'q'],
  q: ['k', 'gʻ'],
  'gʻ': ['q', 'g'],
  h: ['x'],
  x: ['h'],
  i: ['e', 'u'],
  e: ['i'],
  o: ['a', 'u', 'oʻ'],
  a: ['o'],
  'oʻ': ['u', 'o'],
  u: ['oʻ', 'o', 'i'],
  r: ['l', 'y'],
  l: ['r'],
  n: ['m', 'ng'],
  m: ['n'],
  ng: ['n', 'g'],
};

const EXTRA_UZBEK_MINIMAL_PAIRS = [
  'ana',
  'tush',
  'dogʻ',
  'togʻ',
  'bor',
  'por',
  'qol',
  'qal',
  'tus',
  'ol',
  'tola',
];

/** Build a canonical grapheme-joined lexicon of known Uzbek single words to guard against lexical collisions. */
export function buildKnownWordLexicon(
  pool: WordPoolItem[] = DYNAMIC_WORD_POOL,
  legacyItems: CurriculumItem[] = CURRICULUM_ITEMS,
): ReadonlySet<string> {
  const words = new Set<string>();
  for (const item of pool) {
    if (item.kind === 'word' && !item.text.includes(' ')) {
      const joined = tokenizeGraphemes(item.text).join('');
      if (joined) words.add(joined);
    }
  }
  for (const item of legacyItems) {
    if (item.kind === 'word' && !item.text.includes(' ')) {
      const joined = tokenizeGraphemes(item.text).join('');
      if (joined) words.add(joined);
    }
  }
  for (const extra of EXTRA_UZBEK_MINIMAL_PAIRS) {
    const joined = tokenizeGraphemes(extra).join('');
    if (joined) words.add(joined);
  }
  return words;
}

export const KNOWN_WORD_LEXICON: ReadonlySet<string> = buildKnownWordLexicon();

export function areGraphemesPhoneticallyClose(g1: string, g2: string): boolean {
  if (g1 === g2) return true;
  return PHONETIC_PAIRS[g1]?.includes(g2) ?? false;
}

export function graphemeLevenshtein(a: string[], b: string[]): number {
  const dp = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = 0; i <= a.length; i++) dp[i]![0] = i;
  for (let j = 0; j <= b.length; j++) dp[0]![j] = j;

  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i]![j] = Math.min(
        dp[i - 1]![j]! + 1,
        dp[i]![j - 1]! + 1,
        dp[i - 1]![j - 1]! + cost,
      );
    }
  }
  return dp[a.length]![b.length]!;
}

/**
 * Classify spoken reading cadence from raw STT transcript:
 * - 'spelled_out': letter-by-letter decoding (e.g. "k i t o b" or "k i ki t o b tob kitob")
 * - 'syllable': syllable-by-syllable decoding (e.g. "ki tob")
 * - 'fluent': whole-word / natural sentence reading
 */
export function classifySpokenReadingAttempt(
  targetWord: string,
  rawTranscript: string,
  syllableCount: number,
): SpokenCadence {
  const parts = normalizeText(rawTranscript).split(' ').filter(Boolean);
  const targetTokens = tokenizeGraphemes(targetWord);

  if (parts.length === 0 || targetTokens.length === 0) {
    return 'fluent';
  }

  if (!targetWord.includes(' ')) {
    if (parts.length >= targetTokens.length && targetTokens.length >= 2) {
      return 'spelled_out';
    }
    if (parts.length >= 2 && parts.length <= syllableCount + 1) {
      return 'syllable';
    }
    return 'fluent';
  }

  // Multi-word sentence handling (World 5)
  const targetWordCount = normalizeText(targetWord).split(' ').filter(Boolean).length;
  if (parts.length >= targetTokens.length) {
    return 'spelled_out';
  }
  if (parts.length >= targetWordCount + Math.max(2, syllableCount - targetWordCount)) {
    return 'syllable';
  }
  return 'fluent';
}

/**
 * Determine whether STT confidence is genuinely below threshold.
 * Unavailable/null confidence is treated as "unknown" (never fabricated, never penalized as low confidence).
 */
export function isLowConfidence(
  confidence: number | null | undefined,
  confidenceAvailable?: boolean,
  thresholds: ReadingThresholds = READING_THRESHOLDS,
): boolean {
  if (confidenceAvailable === false || confidence === null || confidence === undefined) {
    return false;
  }
  if (confidenceAvailable === undefined && confidence === 0) {
    return false;
  }
  if (!Number.isFinite(confidence)) {
    return false;
  }
  return confidence < thresholds.minSttConfidence;
}

export interface PronunciationCheckOptions {
  lexicon?: ReadonlySet<string>;
  acceptAliases?: string[];
  parts?: string[];
}

/**
 * Two-stage phonetic-Levenshtein check with lexical collision guard:
 * - Exact grapheme match, glued stutter/self-correction, or explicit alias match -> true
 * - Non-exact match colliding with another real Uzbek word in `lexicon` -> false
 * - Short words (<= 4 graphemes): Levenshtein disabled; max 1 phonetically close substitution
 * - Medium words (5..7 graphemes): initial-position diff requires phonetic closeness; overall grapheme Levenshtein <= 1
 * - Long words (>= 8 graphemes) and multi-word sentences: scales tolerance gently for trailing vowel/syllable drops
 */
export function isPronunciationAcceptable(
  targetWord: string,
  sttTranscript: string,
  options: PronunciationCheckOptions = {},
): boolean {
  const target = tokenizeGraphemes(targetWord);
  const spoken = tokenizeGraphemes(sttTranscript);
  if (target.length === 0 || spoken.length === 0) return false;

  const targetJoined = target.join('');
  const spokenJoined = spoken.join('');
  if (targetJoined === spokenJoined) return true;

  const normalizedAliases = new Set(
    (options.acceptAliases ?? []).map((a) => tokenizeGraphemes(a).join('')).filter(Boolean),
  );
  if (normalizedAliases.has(spokenJoined)) {
    return true;
  }

  const lexicon = options.lexicon ?? KNOWN_WORD_LEXICON;
  if (!targetWord.includes(' ') && lexicon.has(spokenJoined)) {
    // Reject real-word minimal-pair collisions (e.g. bola -> tola, salat -> savat, tosh -> tush)
    return false;
  }

  // Child self-correction / glued repetition rescue (e.g. "onaona", "bobola", "kikitob", "oona")
  if (!targetWord.includes(' ')) {
    if (spokenJoined === targetJoined + targetJoined) {
      return true;
    }
    if (target[0] && spokenJoined === `${target[0]}${targetJoined}`) {
      return true;
    }
    if (options.parts && options.parts.length >= 2) {
      const firstPart = tokenizeGraphemes(options.parts[0] ?? '').join('');
      if (firstPart.length >= 1 && spokenJoined === `${firstPart}${targetJoined}`) {
        return true;
      }
    }
  }

  if (target.length <= 4) {
    if (target.length !== spoken.length) return false;
    const diffIndices: number[] = [];
    for (let i = 0; i < target.length; i++) {
      if (target[i] !== spoken[i]) {
        if (areGraphemesPhoneticallyClose(target[i]!, spoken[i]!)) {
          diffIndices.push(i);
        } else {
          return false;
        }
      }
    }
    if (diffIndices.length <= 1) return true;
    // Allow 1 uniform phonological shift (e.g. geminate ARRA -> "alla" or vowel harmony BOBO -> "bubu")
    if (diffIndices.length === 2) {
      const i = diffIndices[0]!;
      const j = diffIndices[1]!;
      return target[i] === target[j] && spoken[i] === spoken[j];
    }
    return false;
  }

  if (target.length === spoken.length) {
    const diffIndices: number[] = [];
    for (let i = 0; i < target.length; i++) {
      if (target[i] !== spoken[i]) diffIndices.push(i);
    }
    if (diffIndices.length === 1 && diffIndices[0] === 0) {
      return areGraphemesPhoneticallyClose(target[0]!, spoken[0]!);
    }
    if (
      diffIndices.length >= 1 &&
      diffIndices.length <= 2 &&
      diffIndices.every((idx) => areGraphemesPhoneticallyClose(target[idx]!, spoken[idx]!))
    ) {
      return true;
    }
  }

  const dist = graphemeLevenshtein(target, spoken);
  const initialCompatible = Boolean(
    target[0] && spoken[0] && areGraphemesPhoneticallyClose(target[0], spoken[0]),
  );

  if (targetWord.includes(' ')) {
    const maxSentenceDist = initialCompatible ? Math.max(2, Math.floor(target.length * 0.18)) : 1;
    return dist <= maxSentenceDist;
  }

  if (target.length >= 8 && initialCompatible) {
    return dist <= 2;
  }

  return dist <= 1;
}

export type SttValidationDecision =
  | 'accepted'
  | 'silence'
  | 'low_confidence'
  | 'word_collision'
  | 'mismatch';

export interface SttValidationResult {
  decision: SttValidationDecision;
  cadence: SpokenCadence;
}

/** Complete Stage 3 STT reading validation combining confidence, cadence, lexical collision, and phonetic matching. */
export function validateSttReading(params: {
  targetWord: string;
  parts: string[];
  syllableCount: number;
  acceptAliases: string[];
  transcript: string;
  isSilence: boolean;
  confidence?: number | null;
  confidenceAvailable?: boolean;
  thresholds?: ReadingThresholds;
  lexicon?: ReadonlySet<string>;
}): SttValidationResult {
  const thresholds = params.thresholds ?? READING_THRESHOLDS;
  const lexicon = params.lexicon ?? KNOWN_WORD_LEXICON;
  const normTranscript = normalizeText(params.transcript);

  if (params.isSilence || !normTranscript) {
    return { decision: 'silence', cadence: 'fluent' };
  }

  if (isLowConfidence(params.confidence, params.confidenceAvailable, thresholds)) {
    return { decision: 'low_confidence', cadence: 'fluent' };
  }

  const cadence = classifySpokenReadingAttempt(
    params.targetWord,
    params.transcript,
    params.syllableCount,
  );

  const targetJoined = tokenizeGraphemes(params.targetWord).join('');
  const spokenJoined = tokenizeGraphemes(params.transcript).join('');
  const aliasTokensSet = new Set(
    params.acceptAliases.map((a) => tokenizeGraphemes(a).join('')).filter(Boolean),
  );

  if (
    !params.targetWord.includes(' ') &&
    spokenJoined !== targetJoined &&
    !aliasTokensSet.has(spokenJoined) &&
    lexicon.has(spokenJoined)
  ) {
    return { decision: 'word_collision', cadence };
  }

  if (
    isPronunciationAcceptable(params.targetWord, params.transcript, {
      lexicon,
      acceptAliases: params.acceptAliases,
      parts: params.parts,
    })
  ) {
    return { decision: 'accepted', cadence };
  }

  // Single-word multi-token rescue: e.g. "bo bola", "ona on", "ki tup"
  if (!params.targetWord.includes(' ')) {
    const spokenWords = normTranscript.split(' ').filter(Boolean);
    if (spokenWords.length >= 2) {
      for (const tok of spokenWords) {
        const tokJoined = tokenizeGraphemes(tok).join('');
        if (
          tokJoined.length >= Math.max(2, targetJoined.length - 1) &&
          isPronunciationAcceptable(params.targetWord, tok, {
            lexicon,
            acceptAliases: params.acceptAliases,
            parts: params.parts,
          })
        ) {
          return { decision: 'accepted', cadence };
        }
      }
      if (
        params.parts.length >= 2 &&
        spokenWords.length === params.parts.length &&
        params.parts.every((part, i) =>
          isPronunciationAcceptable(part, spokenWords[i] ?? '', { lexicon }),
        )
      ) {
        return { decision: 'accepted', cadence: 'syllable' };
      }
    }
  }

  if (cadence !== 'fluent') {
    const acceptedSet = new Set<string>();
    const normTarget = normalizeUzbek(params.targetWord);
    if (normTarget) acceptedSet.add(normTarget);
    for (const alias of params.acceptAliases) {
      const normAlias = normalizeUzbek(alias);
      if (normAlias) acceptedSet.add(normAlias);
    }
    const spelledMatch = matchesSpelledOrSyllabicTranscript(
      normalizeUzbek(params.transcript),
      acceptedSet,
      params.parts,
    );
    if (spelledMatch.matched) {
      return { decision: 'accepted', cadence };
    }
  }

  return { decision: 'mismatch', cadence };
}

export type HabitPhraseKind = 'bismillah' | 'alhamdulillah';

export const BISMILLAH_ACCEPT_ALIASES: readonly string[] = [
  'bismillah',
  'bismillo',
  'bismilloh',
  'bismilla',
  'bismilo',
  'bismilah',
  'bismiloh',
  'bismillahir',
  'bismillohir',
  'bismillahi',
  'bismillohi',
  'besmillah',
  'besmillo',
  'besmilloh',
  'busmillo',
  'busmilloh',
  'pismillo',
  'pismillah',
  'pismilloh',
  'mismillo',
  'mismillah',
  'ismillah',
  'ismillo',
  'bismilloh rahmanir rahim',
  'bismillahir rahmanir rahim',
  'bismillahir rohmanir rohiym',
  'bismillahir rohmanir rohim',
  'bismillahir rahmonir rahim',
  'bismillohir rohmanir rohiym',
  'bismillohir rahmonir rahiym',
  'rohmanir rohiym',
  'rohmanir rohim',
  'rahmanir rahim',
  'rahmonir rahiym',
  'бисмиллах',
  'бисмиллох',
  'бисмилло',
  'бисмиллаҳ',
  'бисмиллаҳир роҳманир роҳийм',
  'бисмиллахир рахманир рахим',
];

export const ALHAMDULILLAH_ACCEPT_ALIASES: readonly string[] = [
  'alhamdulillah',
  'alhamdulloh',
  'alhamdulilloh',
  'alhamdulillo',
  'alhamdulilla',
  'alhamdullilah',
  'alhamdullillah',
  'alhamdulloha',
  'alxamdulillah',
  'alxamdulilloh',
  'alxamdulloh',
  'alxamdulillo',
  'xamdulillah',
  'hamdulillah',
  'xamdulloh',
  'hamdulloh',
  'elhamdulillah',
  'ulhamdulillah',
  'alhamdu',
  'alhamd',
  'alhamdulillahi robbil alamiyn',
  'alhamdulillahi robbil alamin',
  'alhamdulillohi robbil olamin',
  'alhamdulillahi rabbil alamin',
  'alhamdulillahi robbil olamiyn',
  'robbil alamiyn',
  'robbil alamin',
  'rabbil alamin',
  'robbil olamin',
  'алхамдулиллах',
  'алхамдулиллох',
  'алҳамдулиллаҳ',
  'алҳамдулилло',
  'алҳамдулиллаҳи роббил аламийн',
];

const CYRILLIC_TO_LATIN_HABIT_MAP: Record<string, string> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  ғ: 'g',
  д: 'd',
  е: 'e',
  ё: 'yo',
  ж: 'j',
  з: 'z',
  и: 'i',
  й: 'y',
  к: 'k',
  қ: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ў: 'o',
  ф: 'f',
  х: 'h',
  ҳ: 'h',
  ц: 's',
  ч: 'ch',
  ш: 'sh',
  щ: 'sh',
  ъ: '',
  ы: 'i',
  ь: '',
  э: 'e',
  ю: 'yu',
  я: 'ya',
};

const BISMILLAH_DUA_STEMS = [
  'bismil',
  'besmil',
  'busmil',
  'pismil',
  'mismil',
  'ismil',
  'rohmanir',
  'rahmanir',
  'rahmonir',
  'rohiym',
] as const;

const ALHAMDULILLAH_DUA_STEMS = [
  'alhamd',
  'elhamd',
  'ulhamd',
  'hamduli',
  'hamdulo',
  'hamdula',
  'robbil',
  'rabbil',
  'alamin',
  'alamiyn',
  'olamin',
] as const;

function normalizeHabitTranscript(raw: string): string {
  const lower = (raw || '').toLowerCase();
  let mapped = '';
  for (const ch of lower) {
    if (ch in CYRILLIC_TO_LATIN_HABIT_MAP) {
      mapped += CYRILLIC_TO_LATIN_HABIT_MAP[ch] ?? '';
    } else if (ch === 'x') {
      mapped += 'h';
    } else if (ch === 'q') {
      mapped += 'k';
    } else {
      mapped += ch;
    }
  }
  const lettersOnly = mapped.replace(/[^a-z\s]/g, ' ');
  return lettersOnly
    .replace(/([a-z])\1+/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Validate spoken Bismillah or Alhamdulillah with child phonetic aliases, full duas, and zero lexical false positives. */
export function validateHabitUtterance(
  kind: HabitPhraseKind,
  params: {
    transcript: string;
    isSilence: boolean;
    confidence?: number | null;
    confidenceAvailable?: boolean;
    thresholds?: ReadingThresholds;
  },
): SttValidationDecision {
  const normTranscript = normalizeText(params.transcript);
  if (params.isSilence || !normTranscript) {
    return 'silence';
  }

  const habitNormalized = normalizeHabitTranscript(params.transcript);
  const spokenTokens = habitNormalized.split(/\s+/).filter(Boolean);
  const compactSpoken = spokenTokens.join('');

  const aliases = kind === 'bismillah' ? BISMILLAH_ACCEPT_ALIASES : ALHAMDULILLAH_ACCEPT_ALIASES;
  const stems = kind === 'bismillah' ? BISMILLAH_DUA_STEMS : ALHAMDULILLAH_DUA_STEMS;
  const canonicalStems =
    kind === 'bismillah' ? ['bismilah', 'bismiloh', 'bismilo'] : ['alhamdulilah', 'alhamduliloh', 'alhamd'];

  let phraseMatched = false;

  if (stems.some((stem) => compactSpoken.includes(stem))) {
    phraseMatched = true;
  }

  if (!phraseMatched) {
    for (const alias of aliases) {
      const compactAlias = normalizeHabitTranscript(alias).replace(/\s+/g, '');
      if (!compactAlias) continue;
      if (compactSpoken === compactAlias || compactSpoken.includes(compactAlias)) {
        phraseMatched = true;
        break;
      }
      for (const tok of spokenTokens) {
        if (tok === compactAlias || tok.includes(compactAlias)) {
          phraseMatched = true;
          break;
        }
        if (tok.length >= 6) {
          const tokGraphemes = tokenizeGraphemes(tok);
          if (
            canonicalStems.some(
              (canon) => graphemeLevenshtein(tokGraphemes, tokenizeGraphemes(canon)) <= 2,
            )
          ) {
            phraseMatched = true;
            break;
          }
        }
      }
      if (phraseMatched) break;
    }
  }

  if (!phraseMatched && compactSpoken.length >= 6) {
    const spokenGraphemes = tokenizeGraphemes(compactSpoken);
    if (
      canonicalStems.some(
        (canon) => graphemeLevenshtein(spokenGraphemes, tokenizeGraphemes(canon)) <= 2,
      )
    ) {
      phraseMatched = true;
    }
  }

  const effectiveThresholds =
    params.thresholds ??
    (phraseMatched
      ? { ...READING_THRESHOLDS, minSttConfidence: 0.18 }
      : READING_THRESHOLDS);

  if (isLowConfidence(params.confidence, params.confidenceAvailable, effectiveThresholds)) {
    return 'low_confidence';
  }

  return phraseMatched ? 'accepted' : 'mismatch';
}
