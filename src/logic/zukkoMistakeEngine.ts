import {
  DYNAMIC_WORD_POOL,
  UZBEK_VOWELS,
  WORLD_ALLOWED_GRAPHEMES,
  normalizeText,
  toSyllableSlug,
  tokenizeGraphemes,
  type WordPoolItem,
} from '../data/curriculum';
import { formatReadingText } from '../utils/uzbekScript';
import { shuffleOptionsWithAntiStreak } from './optionShuffle';
import type { WordProgress } from './pedagogy';
import { KNOWN_WORD_LEXICON, PHONETIC_PAIRS } from './sttValidator';

export type ZukkoMistakeMode = 'syllable_fix' | 'sound_swap';

export interface MistakeSlot {
  /** Legacy canonical Uzbek text (used for audio/logic; UI formats via formatReadingText). */
  legacyText: string;
  isMistake: boolean;
}

export interface MistakeOption {
  id: string;
  /** Legacy Uzbek display source (UI renders through formatReadingText(..., scriptMode)). */
  legacyText: string;
  /** Canonical normalized form for uniqueness & verification. */
  canonical: string;
  isCorrect: boolean;
  /** Ordered static-only `/audio/*.mp3` URLs (never `/api/tts`). */
  audioCandidates: readonly string[];
}

export interface ZukkoMistakeRound {
  item: WordPoolItem;
  mode: ZukkoMistakeMode;
  slots: readonly MistakeSlot[];
  mistakeSlotIndex: number;
  zukkoWrongLegacy: string;
  zukkoWrongAudioCandidates: readonly string[];
  correctLegacy: string;
  correctAudioCandidates: readonly string[];
  /** Always 3..4 unique options (never 2-choice 50% guessing). */
  options: readonly MistakeOption[];
  correctIndex: number;
}

/**
 * Soft elaborative scaffolding levels (zero punishment, no failed state):
 * - 0: initial state
 * - 1: gentle wobble + wrong option audio played
 * - 2: wrong option audio + correct syllable/sound audio hint
 * - 3: soft glow highlight on the correct option card
 */
export type MistakeHintLevel = 0 | 1 | 2 | 3;

export interface ZukkoMistakeTapState {
  wrongOptionIds: readonly string[];
  hintLevel: MistakeHintLevel;
  solved: boolean;
}

export const ZUKKO_MISTAKE_ASSETS = {
  confused: '/images/games/zukko-confused.webp',
  celebrate: '/images/games/zukko-celebrate.webp',
} as const;

export const ZUKKO_MISTAKE_SPRINT_ROUNDS = 5;

/**
 * Unfamiliar curriculum words excluded from «Xatoni top!» selection
 * (both standalone sprints and in-lesson Stage-1 routing) without modifying
 * protected `src/data/curriculum.ts`.
 */
export const MISTAKE_EXCLUDED_WORD_IDS: ReadonlySet<string> = new Set([
  'maral',
]);

/**
 * Syllables flagged in `docs/AUDIO_RECORDING_QUEUE.md` for VoiceLab re-recording.
 * All 5 Wave 1+2 phonetic debt syllables (`mon`, `qo`, `qo_ap`, `r`, `l`) have been
 * re-recorded and verified in `public/audio/`.
 */
export const PENDING_RERECORD_SYLLABLE_SLUGS: ReadonlySet<string> = new Set();

/**
 * 1-syllable words that have `/audio/word_*.mp3` or `/audio/sound_*.mp3`
 * but do not have a dedicated `/audio/syl_*.mp3` clip.
 */
const EXCLUDED_NO_SYL_AUDIO_SLUGS: ReadonlySet<string> = new Set([
  'non',
  'kran',
  'sut',
  'tuz',
  'stul',
  'shar',
  'tong',
  'fil',
  'xat',
  'suv',
]);

/**
 * Additional real Uzbek words and awkward forms excluded as whole-word mistakes
 * on top of `KNOWN_WORD_LEXICON` (125 entries) without touching `sttValidator.ts`.
 */
export const MISTAKE_FORBIDDEN_WORDS: ReadonlySet<string> = new Set([
  // Common short real Uzbek words that can arise from 1-grapheme swaps
  'sud', 'nom', 'tos', 'ton', 'soz', 'soʻz', 'koʻz', 'koz', 'qoz', 'yoz', 'toz',
  'bor', 'por', 'qor', 'tor', 'zor', 'dor', 'kor', 'mor', 'nor', 'sor', 'xot', 'sot',
  'ot', 'it', 'oq', 'oʻq', 'bosh', 'qosh', 'yosh', 'boʻsh', 'qush', 'tush', 'mush', 'xush',
  'kuch', 'puch', 'uch', 'och', 'ich', 'osh', 'ish', 'ush', 'pul', 'gul', 'kul', 'qul',
  'kun', 'tun', 'un', 'in', 'on', 'son', 'xon', 'qon', 'jon', 'don', 'bon', 'kon',
  'mol', 'nol', 'bol', 'sol', 'tol', 'yol', 'hol', 'xol', 'zal', 'dal', 'mal', 'bal',
  'sal', 'tal', 'kal', 'hal', 'man', 'san', 'tan', 'ban', 'kan', 'dam', 'kam', 'ham',
  'xam', 'jam', 'xom', 'shom', 'tom', 'dom', 'qum', 'sum', 'dum', 'xum', 'shum',
  'bir', 'kir', 'sir', 'tur', 'sur', 'yur', 'qur', 'men', 'sen', 'ten', 'jin', 'din',
  'min', 'sin', 'tin', 'xun', 'ol', 'tola', 'shoʻr', 'shor', 'goʻsh', 'xoʻsh', 'shoʻx',
  'qis', 'mis', 'his', 'pis', 'aka', 'uka', 'opa', 'mama', 'nana', 'baba', 'tota',
  'lala', 'sar', 'bar', 'mar', 'tar', 'kar', 'par', 'dar', 'zar', 'jar', 'har', 'xar',
  'sat', 'bat', 'mat', 'lat', 'rat', 'tat', 'kat', 'qat', 'hat', 'jat', 'zat', 'fat',
  'pat', 'vat', 'sot', 'bot', 'lot', 'not', 'mot', 'yot', 'got', 'tot', 'ket', 'bet',
  'met', 'set', 'net', 'tut', 'but', 'mut', 'yut', 'qut', 'kut', 'yul', 'zul', 'dul',
  'bul', 'sul', 'mul', 'tul', 'nul', 'rul', 'lon', 'ron', 'von', 'fon', 'shon', 'chon',
  'tosh', 'goz', 'gʻoz', 'shar', 'fil', 'xat', 'tong', 'suv', 'sut', 'tuz', 'non',
  'olam', 'bino', 'nina', 'ona', 'ota', 'bola', 'bobo', 'dada', 'lola', 'olma', 'anor',
  'ilon', 'arra', 'kosa', 'kema', 'soat', 'etik', 'uzuk', 'uzum', 'asal', 'kran', 'stul',
  'havo', 'orik', 'oʻrik', 'joja', 'joʻja', 'qalam', 'gilos', 'vagon', 'paxta', 'quyon',
  'baliq', 'eshik', 'savat', 'buzoq', 'tovoq', 'kitob', 'sabzi', 'zebra', 'tulki', 'bilet',
  'burun', 'salat', 'bulut', 'doska', 'surat', 'terak', 'sumka', 'banan', 'kabob', 'kamon',
  'bolta', 'robot', 'karam', 'kalit', 'maral', 'motor', 'oltin', 'limon',
  'tang', 'ata', 'kitobdon', 'gulzar',
  // Unsuitable / vulgar forms (never generated)
  'sik', 'siq', 'kot', 'koʻt', 'qot', 'qoʻt', 'boq', 'boʻq', 'poq', 'poʻq', 'bok',
  'chot', 'choʻt', 'am', 'sex', 'seks', 'fak', 'fuk', 'shit', 'harom', 'jal', 'xuy', 'huy',
  'blya', 'suka', 'pidr', 'gandon', 'foxisha', 'fohisha',
]);

/**
 * Forms that must NEVER appear even as a standalone syllable/letter card label.
 */
export const MISTAKE_FORBIDDEN_CARD_LABELS: ReadonlySet<string> = new Set([
  'sik', 'siq', 'kot', 'koʻt', 'qot', 'qoʻt', 'boq', 'boʻq', 'poq', 'poʻq', 'bok',
  'chot', 'choʻt', 'am', 'sex', 'seks', 'fak', 'fuk', 'shit', 'pis', 'harom', 'jal',
  'xuy', 'huy',
]);

const SOUND_WIZARD_CONTRAST_GRAPHEMES: ReadonlySet<string> = new Set([
  'oʻ', 'gʻ', 'sh', 'ch', 'j', 's', 'g', 'o',
]);

const EXTRA_CONTRAST_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['s', 'sh'],
  ['g', 'gʻ'],
  ['ch', 'j'],
  ['o', 'oʻ'],
  ['sh', 'ch'],
  ['q', 'gʻ'],
];

function buildSymmetricConfusionPairs(): ReadonlyMap<string, readonly string[]> {
  const map = new Map<string, Set<string>>();
  const add = (a: string, b: string) => {
    if (a === b) return;
    let sa = map.get(a);
    if (!sa) {
      sa = new Set<string>();
      map.set(a, sa);
    }
    sa.add(b);
    let sb = map.get(b);
    if (!sb) {
      sb = new Set<string>();
      map.set(b, sb);
    }
    sb.add(a);
  };

  for (const [k, list] of Object.entries(PHONETIC_PAIRS)) {
    for (const v of list) {
      add(k, v);
    }
  }
  for (const [a, b] of EXTRA_CONTRAST_PAIRS) {
    add(a, b);
  }

  const frozen = new Map<string, readonly string[]>();
  for (const [k, set] of map.entries()) {
    frozen.set(k, Array.from(set));
  }
  return frozen;
}

export const MISTAKE_CONFUSION_PAIRS: ReadonlyMap<string, readonly string[]> =
  buildSymmetricConfusionPairs();

interface SyllableInventoryEntry {
  legacyText: string;
  canonical: string;
  graphemes: readonly string[];
  slug: string;
}

function formatCanonicalTokenUpper(token: string): string {
  if (token === 'oʻ') return 'Oʻ';
  if (token === 'gʻ') return 'Gʻ';
  return token.toUpperCase();
}

function tokensToLegacyUpper(tokens: readonly string[]): string {
  return tokens.map(formatCanonicalTokenUpper).join('');
}

function buildSyllableAudioInventory(): readonly SyllableInventoryEntry[] {
  const byCanonical = new Map<string, SyllableInventoryEntry>();

  const register = (raw: string) => {
    if (hasStandaloneTutuq(raw)) return;
    const graphemes = tokenizeGraphemes(raw);
    if (graphemes.length === 0) return;
    const vowelCount = graphemes.filter((g) => UZBEK_VOWELS.has(g)).length;
    if (vowelCount !== 1) return;
    const slug = toSyllableSlug(raw);
    if (!slug || EXCLUDED_NO_SYL_AUDIO_SLUGS.has(slug)) return;
    const canonical = graphemes.join('');
    if (byCanonical.has(canonical)) return;
    byCanonical.set(canonical, {
      legacyText: tokensToLegacyUpper(graphemes),
      canonical,
      graphemes,
      slug,
    });
  };

  for (const item of DYNAMIC_WORD_POOL) {
    if (item.kind !== 'word') continue;
    for (const s of item.syllables) register(s);
    for (const p of item.parts) register(p);
    for (const d of item.distractorParts) register(d);
  }

  return Array.from(byCanonical.values()).sort((a, b) => a.canonical.localeCompare(b.canonical));
}

const SYLLABLE_AUDIO_INVENTORY: readonly SyllableInventoryEntry[] = buildSyllableAudioInventory();
const SYLLABLE_AUDIO_SLUG_SET: ReadonlySet<string> = new Set(
  SYLLABLE_AUDIO_INVENTORY.map((entry) => entry.slug),
);

/** Detect standalone tutuq mark (e.g. `A’` in `A’LO`), excluding `Oʻ`/`Gʻ` apostrophes. */
function hasStandaloneTutuq(text: string): boolean {
  const norm = normalizeText(text);
  for (let i = 0; i < norm.length; i++) {
    if (norm[i] === 'ʻ') {
      const prev = i > 0 ? norm[i - 1] : '';
      if (prev !== 'o' && prev !== 'g') {
        return true;
      }
    }
  }
  return false;
}

/** Deterministic FNV-1a 32-bit hash. */
function fnv1a32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Deterministic Mulberry32 PRNG returning values in [0, 1). */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Map a canonical grapheme token to its guaranteed static `/audio/sound_*.mp3` URL. */
export function toGraphemeSoundUrl(grapheme: string): string {
  const norm = normalizeText(grapheme);
  if (norm === 'oʻ') return '/audio/sound_o_apostrophe.mp3';
  if (norm === 'gʻ') return '/audio/sound_g_apostrophe.mp3';
  const clean = norm.replace(/[^a-z]/g, '');
  return `/audio/sound_${clean || 'a'}.mp3`;
}

/** Build static-only audio candidates for a syllable option (never `/api/tts`). */
function buildSyllableAudioCandidates(
  legacySyllable: string,
  targetGraphemes: readonly string[],
): readonly string[] {
  const urls: string[] = [];
  const pushUnique = (url: string) => {
    if (url && !urls.includes(url)) urls.push(url);
  };

  const slug = toSyllableSlug(legacySyllable);
  if (slug === 'l') {
    pushUnique('/audio/sound_l.mp3');
  } else if (slug === 'r') {
    pushUnique('/audio/sound_r.mp3');
  } else if (slug && SYLLABLE_AUDIO_SLUG_SET.has(slug)) {
    pushUnique(`/audio/syl_${slug}.mp3`);
  }

  // Fallback to the differing grapheme's phonetic sound (all 29 sound_*.mp3 exist)
  const candGraphemes = tokenizeGraphemes(legacySyllable);
  let diffGrapheme: string | null = null;
  for (let i = 0; i < candGraphemes.length; i++) {
    if (candGraphemes[i] !== targetGraphemes[i]) {
      diffGrapheme = candGraphemes[i]!;
      break;
    }
  }
  if (!diffGrapheme && candGraphemes.length > 0) {
    diffGrapheme = candGraphemes[0]!;
  }
  if (diffGrapheme) {
    pushUnique(toGraphemeSoundUrl(diffGrapheme));
  }
  return urls;
}

function isWordCollision(canonicalWord: string, targetCanonicalWord: string): boolean {
  if (!canonicalWord || canonicalWord === targetCanonicalWord) return true;
  if (KNOWN_WORD_LEXICON.has(canonicalWord)) return true;
  if (MISTAKE_FORBIDDEN_WORDS.has(canonicalWord)) return true;
  return false;
}

function isCardLabelForbidden(canonicalLabel: string): boolean {
  return !canonicalLabel || MISTAKE_FORBIDDEN_CARD_LABELS.has(canonicalLabel);
}

export function createInitialMistakeTapState(): ZukkoMistakeTapState {
  return { wrongOptionIds: [], hintLevel: 0, solved: false };
}

export function canRenderInZukkoMistake(item: WordPoolItem): boolean {
  return item.kind === 'word';
}

export function resolveZukkoMistakeMode(
  item: WordPoolItem,
  roundIndex: number,
): ZukkoMistakeMode {
  if (item.syllables.length <= 1) {
    return 'sound_swap';
  }
  if (hasStandaloneTutuq(item.text)) {
    return 'syllable_fix';
  }
  if (item.worldId >= 3) {
    const graphemes = tokenizeGraphemes(item.text);
    const hasContrast = graphemes.some((g) => SOUND_WIZARD_CONTRAST_GRAPHEMES.has(g));
    if (hasContrast && Math.abs(roundIndex) % 2 === 1) {
      return 'sound_swap';
    }
  }
  return 'syllable_fix';
}

interface CandidateEntry {
  legacyText: string;
  canonical: string;
  audioCandidates: readonly string[];
  score: number;
}

function buildSoundSwapCandidatesForPosition(
  item: WordPoolItem,
  wordTokens: readonly string[],
  pos: number,
): CandidateEntry[] {
  const targetG = wordTokens[pos]!;
  const targetIsVowel = UZBEK_VOWELS.has(targetG);
  const allowed = WORLD_ALLOWED_GRAPHEMES[item.worldId];
  const targetWordCanonical = wordTokens.join('');

  const confusion = MISTAKE_CONFUSION_PAIRS.get(targetG) ?? [];
  const sameClass: string[] = [];
  const otherClass: string[] = [];

  for (const g of allowed) {
    if (g === targetG || confusion.includes(g)) continue;
    if (UZBEK_VOWELS.has(g) === targetIsVowel) {
      sameClass.push(g);
    } else {
      otherClass.push(g);
    }
  }

  sameClass.sort();
  otherClass.sort();

  const orderedPool: Array<{ g: string; baseScore: number }> = [
    ...confusion
      .filter((g) => allowed.has(g))
      .map((g, idx) => ({ g, baseScore: 300 - idx })),
    ...sameClass.map((g, idx) => ({ g, baseScore: 200 - idx })),
    ...otherClass.map((g, idx) => ({ g, baseScore: 100 - idx })),
  ];

  const results: CandidateEntry[] = [];
  const seen = new Set<string>([targetG]);

  for (const { g, baseScore } of orderedPool) {
    if (seen.has(g)) continue;
    seen.add(g);

    const mutated = [...wordTokens];
    mutated[pos] = g;
    const mutatedWord = mutated.join('');
    if (isWordCollision(mutatedWord, targetWordCanonical)) continue;
    if (isCardLabelForbidden(g)) continue;

    const legacyText = formatCanonicalTokenUpper(g);
    results.push({
      legacyText,
      canonical: g,
      audioCandidates: [toGraphemeSoundUrl(g)],
      score: baseScore,
    });
  }

  return results;
}

function buildSoundSwapRound(
  item: WordPoolItem,
  roundIndex: number,
  rng: () => number,
  prevCorrectIndex: number | null | undefined,
): ZukkoMistakeRound {
  const tokens = tokenizeGraphemes(item.text);

  interface PosOption {
    pos: number;
    priority: number;
    candidates: CandidateEntry[];
  }

  const viablePositions: PosOption[] = [];
  for (let pos = 0; pos < tokens.length; pos++) {
    const candidates = buildSoundSwapCandidatesForPosition(item, tokens, pos);
    // Need >= 3 candidates: 1 for Zukko's displayed mistake + >= 2 distractor cards (+ 1 correct = 3..4 cards)
    if (candidates.length >= 3) {
      const g = tokens[pos]!;
      const isContrast = SOUND_WIZARD_CONTRAST_GRAPHEMES.has(g) ? 2 : 0;
      const hasConfusionTop = (candidates[0]?.score ?? 0) >= 250 ? 1 : 0;
      viablePositions.push({
        pos,
        priority: isContrast + hasConfusionTop,
        candidates,
      });
    }
  }

  viablePositions.sort((a, b) => b.priority - a.priority || a.pos - b.pos);
  const topPriority = viablePositions[0]?.priority ?? 0;
  const topBucket = viablePositions.filter((v) => v.priority === topPriority);
  const chosenPos =
    topBucket[Math.abs(roundIndex + Math.floor(rng() * topBucket.length)) % topBucket.length] ??
    viablePositions[0]!;

  const targetG = tokens[chosenPos.pos]!;
  const correctLegacy = formatCanonicalTokenUpper(targetG);
  const correctAudioCandidates: readonly string[] = [toGraphemeSoundUrl(targetG)];

  const zukkoWrong = chosenPos.candidates[0]!;
  const distractorCount = chosenPos.candidates.length >= 4 ? 3 : 2;
  const pickedDistractors = pickDistinctDisplayCandidates(
    chosenPos.candidates.slice(1),
    correctLegacy,
    zukkoWrong.legacyText,
    distractorCount,
  );

  const slots: MistakeSlot[] = tokens.map((tok, idx) => ({
    legacyText: idx === chosenPos.pos ? zukkoWrong.legacyText : formatCanonicalTokenUpper(tok),
    isMistake: idx === chosenPos.pos,
  }));

  const rawOptions: MistakeOption[] = [
    {
      id: `opt-correct-${targetG}`,
      legacyText: correctLegacy,
      canonical: targetG,
      isCorrect: true,
      audioCandidates: correctAudioCandidates,
    },
    ...pickedDistractors.map((cand, idx) => ({
      id: `opt-dist-${idx}-${cand.canonical}`,
      legacyText: cand.legacyText,
      canonical: cand.canonical,
      isCorrect: false,
      audioCandidates: cand.audioCandidates,
    })),
  ];

  const options = shuffleOptionsWithAntiStreak(
    rawOptions,
    (opt) => opt.isCorrect,
    prevCorrectIndex,
    rng,
  );

  return {
    item,
    mode: 'sound_swap',
    slots,
    mistakeSlotIndex: chosenPos.pos,
    zukkoWrongLegacy: zukkoWrong.legacyText,
    zukkoWrongAudioCandidates: zukkoWrong.audioCandidates,
    correctLegacy,
    correctAudioCandidates,
    options,
    correctIndex: options.findIndex((o) => o.isCorrect),
  };
}

function buildSyllableCandidatesForSlot(
  item: WordPoolItem,
  slotIdx: number,
): CandidateEntry[] {
  const targetSyllable = item.syllables[slotIdx]!;
  const targetTokens = tokenizeGraphemes(targetSyllable);
  const targetCanonical = targetTokens.join('');
  const allowed = WORLD_ALLOWED_GRAPHEMES[item.worldId];
  const targetWordCanonical = item.syllables
    .map((s) => tokenizeGraphemes(s).join(''))
    .join('');

  const distractorSlugs = new Set(item.distractorParts.map((d) => toSyllableSlug(d)));
  const results: CandidateEntry[] = [];

  for (const entry of SYLLABLE_AUDIO_INVENTORY) {
    if (entry.canonical === targetCanonical) continue;
    if (!entry.graphemes.every((g) => allowed.has(g))) continue;
    if (isCardLabelForbidden(entry.canonical)) continue;

    const mutatedWord = item.syllables
      .map((s, idx) => (idx === slotIdx ? entry.canonical : tokenizeGraphemes(s).join('')))
      .join('');
    if (isWordCollision(mutatedWord, targetWordCanonical)) continue;

    const lenDiff = Math.abs(entry.graphemes.length - targetTokens.length);
    let sharedSamePos = 0;
    let phoneticCloseDiffs = 0;
    const minLen = Math.min(entry.graphemes.length, targetTokens.length);
    for (let i = 0; i < minLen; i++) {
      const a = entry.graphemes[i]!;
      const b = targetTokens[i]!;
      if (a === b) {
        sharedSamePos += 1;
      } else if (MISTAKE_CONFUSION_PAIRS.get(b)?.includes(a)) {
        phoneticCloseDiffs += 1;
      }
    }

    const isPendingRerecord = PENDING_RERECORD_SYLLABLE_SLUGS.has(entry.slug);
    let score = 0;
    if (lenDiff === 0 && sharedSamePos === targetTokens.length - 1 && phoneticCloseDiffs >= 1) {
      score = 400; // Tier 1: exact minimal phonetic pair with genuine syl_ audio
    } else if (lenDiff === 0 && sharedSamePos >= 1) {
      score = 300 + sharedSamePos * 15 + phoneticCloseDiffs * 10; // Tier 2a: same length, shared grapheme
    } else if (lenDiff <= 1 && sharedSamePos >= 1) {
      score = 220 + sharedSamePos * 15; // Tier 2b: diff <= 1, shared grapheme
    } else if (distractorSlugs.has(entry.slug)) {
      score = 160; // Tier 3: item's own distractorParts
    } else if (lenDiff <= 1) {
      score = 120; // Tier 4: same-world audio-backed syllable of similar length
    } else {
      score = 60;
    }

    if (isPendingRerecord) {
      score -= 80;
    }

    results.push({
      legacyText: entry.legacyText,
      canonical: entry.canonical,
      audioCandidates: buildSyllableAudioCandidates(entry.legacyText, targetTokens),
      score,
    });
  }

  results.sort((a, b) => b.score - a.score || a.canonical.localeCompare(b.canonical));
  return results;
}

/**
 * Pick `count` distractor candidates whose display strings are pairwise distinct
 * under BOTH `'legacy_1995'` and `'new_2027'` script modes, and also distinct from
 * `correctLegacy` and `zukkoWrongLegacy`.
 */
function pickDistinctDisplayCandidates(
  candidates: readonly CandidateEntry[],
  correctLegacy: string,
  zukkoWrongLegacy: string,
  count: number,
): CandidateEntry[] {
  const usedLegacy = new Set<string>([
    correctLegacy.toUpperCase(),
    zukkoWrongLegacy.toUpperCase(),
  ]);
  const usedNew2027 = new Set<string>([
    formatReadingText(correctLegacy, 'new_2027').toUpperCase(),
    formatReadingText(zukkoWrongLegacy, 'new_2027').toUpperCase(),
  ]);

  const picked: CandidateEntry[] = [];
  for (const cand of candidates) {
    if (picked.length >= count) break;
    const leg = cand.legacyText.toUpperCase();
    const neo = formatReadingText(cand.legacyText, 'new_2027').toUpperCase();
    if (usedLegacy.has(leg) || usedNew2027.has(neo)) continue;
    usedLegacy.add(leg);
    usedNew2027.add(neo);
    picked.push(cand);
  }
  return picked;
}

function buildSyllableFixRound(
  item: WordPoolItem,
  roundIndex: number,
  rng: () => number,
  prevCorrectIndex: number | null | undefined,
): ZukkoMistakeRound {
  const viableSlots: Array<{ idx: number; candidates: CandidateEntry[]; topScore: number }> = [];

  for (let i = 0; i < item.syllables.length; i++) {
    const syl = item.syllables[i]!;
    if (hasStandaloneTutuq(syl)) continue;
    const candidates = buildSyllableCandidatesForSlot(item, i);
    if (candidates.length >= 3) {
      viableSlots.push({
        idx: i,
        candidates,
        topScore: candidates[0]?.score ?? 0,
      });
    }
  }

  viableSlots.sort((a, b) => b.topScore - a.topScore || a.idx - b.idx);
  const slotChoice =
    viableSlots[Math.abs(roundIndex + Math.floor(rng() * viableSlots.length)) % viableSlots.length] ??
    viableSlots[0]!;

  const targetRaw = item.syllables[slotChoice.idx]!;
  const targetTokens = tokenizeGraphemes(targetRaw);
  const targetCanonical = targetTokens.join('');
  const correctLegacy = tokensToLegacyUpper(targetTokens);
  const correctAudioCandidates = buildSyllableAudioCandidates(correctLegacy, targetTokens);

  const zukkoWrong = slotChoice.candidates[0]!;
  const distractorCount = slotChoice.candidates.length >= 4 ? 3 : 2;
  const pickedDistractors = pickDistinctDisplayCandidates(
    slotChoice.candidates.slice(1),
    correctLegacy,
    zukkoWrong.legacyText,
    distractorCount,
  );

  // Preserve untouched syllables verbatim (so e.g. `A’` in `A’LO` stays intact)
  const slots: MistakeSlot[] = item.syllables.map((syl, idx) => ({
    legacyText: idx === slotChoice.idx ? zukkoWrong.legacyText : syl,
    isMistake: idx === slotChoice.idx,
  }));

  const rawOptions: MistakeOption[] = [
    {
      id: `opt-correct-${targetCanonical}`,
      legacyText: correctLegacy,
      canonical: targetCanonical,
      isCorrect: true,
      audioCandidates: correctAudioCandidates,
    },
    ...pickedDistractors.map((cand, idx) => ({
      id: `opt-dist-${idx}-${cand.canonical}`,
      legacyText: cand.legacyText,
      canonical: cand.canonical,
      isCorrect: false,
      audioCandidates: cand.audioCandidates,
    })),
  ];

  const options = shuffleOptionsWithAntiStreak(
    rawOptions,
    (opt) => opt.isCorrect,
    prevCorrectIndex,
    rng,
  );

  return {
    item,
    mode: 'syllable_fix',
    slots,
    mistakeSlotIndex: slotChoice.idx,
    zukkoWrongLegacy: zukkoWrong.legacyText,
    zukkoWrongAudioCandidates: zukkoWrong.audioCandidates,
    correctLegacy,
    correctAudioCandidates,
    options,
    correctIndex: options.findIndex((o) => o.isCorrect),
  };
}

export function buildZukkoMistakeRound(
  item: WordPoolItem,
  opts: {
    roundIndex: number;
    seed: string;
    prevCorrectIndex?: number | null;
  },
): ZukkoMistakeRound {
  if (!canRenderInZukkoMistake(item)) {
    throw new Error(`ZukkoMistakeGame does not support non-word item "${item.id}"`);
  }
  const rng = mulberry32(fnv1a32(`${item.id}:${opts.roundIndex}:${opts.seed}`));
  const mode = resolveZukkoMistakeMode(item, opts.roundIndex);
  if (mode === 'sound_swap') {
    return buildSoundSwapRound(item, opts.roundIndex, rng, opts.prevCorrectIndex);
  }
  return buildSyllableFixRound(item, opts.roundIndex, rng, opts.prevCorrectIndex);
}

/**
 * Pure state transition when a child taps an option card.
 * Zero punishment: wrong taps gently escalate `hintLevel` (1 -> 2 -> 3) and never lock or fail.
 */
export function applyMistakeTap(
  state: ZukkoMistakeTapState,
  round: ZukkoMistakeRound,
  optionId: string,
): ZukkoMistakeTapState {
  if (state.solved) return state;
  const tapped = round.options.find((o) => o.id === optionId);
  if (!tapped) return state;

  if (tapped.isCorrect) {
    return {
      wrongOptionIds: state.wrongOptionIds,
      hintLevel: state.hintLevel,
      solved: true,
    };
  }

  const alreadyTried = state.wrongOptionIds.includes(optionId);
  const nextWrongIds = alreadyTried ? state.wrongOptionIds : [...state.wrongOptionIds, optionId];
  const nextHint = Math.min(3, Math.max(state.hintLevel, nextWrongIds.length)) as MistakeHintLevel;

  return {
    wrongOptionIds: nextWrongIds,
    hintLevel: nextHint,
    solved: false,
  };
}

/**
 * Deterministic 5-word sprint selection for standalone «Xatoni top!» from ChildHome.
 * Filters out World 5 sentences (`kind === 'sentence'`), stays within `worldId`,
 * and prioritizes words the child has already seen (`wordProgressMap`).
 */
export function buildZukkoMistakeSprintWords(params: {
  worldId: 1 | 2 | 3 | 4;
  pool: readonly WordPoolItem[];
  wordProgressMap: Record<string, WordProgress>;
  seed: string;
  count?: number;
}): WordPoolItem[] {
  const targetCount = Math.max(1, params.count ?? ZUKKO_MISTAKE_SPRINT_ROUNDS);
  const eligible = params.pool.filter(
    (item) =>
      canRenderInZukkoMistake(item) &&
      !MISTAKE_EXCLUDED_WORD_IDS.has(item.id) &&
      item.worldId <= params.worldId,
  );
  if (eligible.length === 0) return [];

  const rng = mulberry32(fnv1a32(`sprint:${params.worldId}:${params.seed}`));

  const bucketSeenSameWorld: WordPoolItem[] = [];
  const bucketSameWorld: WordPoolItem[] = [];
  const bucketSeenEarlier: WordPoolItem[] = [];
  const bucketEarlier: WordPoolItem[] = [];

  for (const item of eligible) {
    const progress = params.wordProgressMap[item.id];
    const seen = Boolean(progress && progress.attemptCount > 0);
    if (item.worldId === params.worldId) {
      if (seen) bucketSeenSameWorld.push(item);
      else bucketSameWorld.push(item);
    } else if (seen) {
      bucketSeenEarlier.push(item);
    } else {
      bucketEarlier.push(item);
    }
  }

  const shuffleDeterministically = (arr: WordPoolItem[]): WordPoolItem[] => {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = copy[i]!;
      copy[i] = copy[j]!;
      copy[j] = tmp;
    }
    return copy;
  };

  const ordered = [
    ...shuffleDeterministically(bucketSeenSameWorld),
    ...shuffleDeterministically(bucketSameWorld),
    ...shuffleDeterministically(bucketSeenEarlier),
    ...shuffleDeterministically(bucketEarlier),
  ];

  const picked: WordPoolItem[] = [];
  const seenIds = new Set<string>();
  for (const item of ordered) {
    if (picked.length >= targetCount) break;
    if (seenIds.has(item.id)) continue;
    seenIds.add(item.id);
    picked.push(item);
  }
  return picked;
}
