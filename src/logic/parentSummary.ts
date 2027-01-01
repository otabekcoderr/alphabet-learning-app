/**
 * Pure, zero-import "3-sentence" parent summary engine and screen-free home games library.
 *
 * Shared verbatim between:
 * - Frontend: `src/components/ParentCorner.tsx`
 * - Backend: `api/_lib/weeklyReport.ts` (Vercel Node ESM)
 *
 * Intentionally has ZERO relative imports so both Vite (`src/`) and Vercel Node ESM (`api/`)
 * can import it cleanly without extensionless-import resolution conflicts.
 */

export type ParentSummaryScriptMode = 'new_2027' | 'legacy_1995';

export type ParentSummaryStage =
  | 'cold_start'
  | 'dormant'
  | 'world0'
  | 'worlds_1_4'
  | 'world5';

export interface ParentSummaryWordMeta {
  readonly id: string;
  readonly worldId: number;
  readonly kind: 'word' | 'sentence';
  readonly text: string;
  readonly syllables: readonly string[];
}

export interface ParentSummaryWordProgressLike {
  readonly status?: string;
  readonly attemptCount?: number;
  readonly assistedCount?: number;
  readonly pendingVoiceVerify?: boolean;
}

export interface ParentSummaryWorld0ProgressLike {
  readonly completedLessonIds?: readonly number[];
  readonly unlockedLessonId?: number;
  readonly graduatedAt?: string | null;
}

export interface ParentSummaryStateInput {
  readonly profile?: {
    readonly name?: string;
  };
  readonly practiceDates?: readonly string[];
  readonly todayPracticedSeconds?: number;
  readonly dailyPracticeDate?: string;
  readonly activeWorldId?: number;
  readonly world0Active?: boolean;
  readonly world0Progress?: ParentSummaryWorld0ProgressLike;
  readonly wordProgress?: Readonly<Record<string, ParentSummaryWordProgressLike>>;
  readonly letterHintCounts?: Readonly<Record<string, number>>;
  readonly recentReadingTimesMs?: readonly number[];
  readonly completedSessionsCount?: number;
  readonly scriptMode?: string;
}

export interface ParentSummaryWeeklyBaseline {
  readonly prevMasteredWordsCount?: number | null;
  readonly prevWorld0CompletedCount?: number | null;
}

export interface BuildParentSummaryParams {
  readonly state: ParentSummaryStateInput | null | undefined;
  readonly wordCatalog: readonly ParentSummaryWordMeta[];
  readonly todayDateStr: string;
  readonly weeklyBaseline?: ParentSummaryWeeklyBaseline | null;
}

export interface ParentSummarySentence {
  readonly key: 'growth' | 'support' | 'home_game';
  readonly headingUz: string;
  readonly bodyUz: string;
}

export interface ParentSummaryStats {
  readonly activeDaysLast7: number;
  readonly streakDays: number;
  readonly todayPracticedMinutes: number;
  readonly masteredWordsCount: number;
  readonly world5MasteredCount: number;
  readonly world0CompletedCount: number;
  readonly world0TotalCount: number;
  readonly assistedWordsCount: number;
  readonly avgReadingSpeedSec: number | null;
  readonly speedGainSec: number | null;
  readonly weeklyNewMasteredDelta: number | null;
  readonly weeklyNewWorld0Delta: number | null;
}

export interface ParentThreeSentenceSummary {
  readonly stage: ParentSummaryStage;
  readonly childLabel: string;
  readonly scriptMode: ParentSummaryScriptMode;
  readonly focusGrapheme: string | null;
  readonly focusDisplayToken: string | null;
  readonly focusWords: readonly string[];
  readonly stats: ParentSummaryStats;
  readonly sentences: readonly [
    ParentSummarySentence,
    ParentSummarySentence,
    ParentSummarySentence,
  ];
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ONE_DAY_MS = 86_400_000;
const WORLD0_TOTAL_LESSONS = 6;
const MIN_WORDS_FOR_PROBLEM_GRAPHEME = 3;
const PROBLEM_GRAPHEME_RATE_THRESHOLD = 0.4;

const MULTI_CHAR_GRAPHEMES = new Set(['sh', 'ch', 'ng', 'oʻ', 'gʻ']);

const REFORMED_TO_CANONICAL: Readonly<Record<string, string>> = {
  ö: 'oʻ',
  ğ: 'gʻ',
  ş: 'sh',
  ç: 'ch',
};

const APOSTROPHE_CLASS = "[ʻ'’‘ʼ`´]";
const O_APOSTROPHE_RE = new RegExp(`([Oo])${APOSTROPHE_CLASS}`, 'g');
const G_APOSTROPHE_RE = new RegExp(`([Gg])${APOSTROPHE_CLASS}`, 'g');

export function normalizeParentScriptMode(raw?: string): ParentSummaryScriptMode {
  return raw === 'legacy_1995' ? 'legacy_1995' : 'new_2027';
}

/**
 * Normalize Uzbek Latin text to canonical lowercase with U+02BB (`ʻ`) for oʻ/gʻ
 * and digraphs (sh, ch, ng, oʻ, gʻ) preserved.
 */
export function normalizeUzbekCanonical(raw: string): string {
  const lowered = (raw || '').toLowerCase().trim().replace(/['’‘`ʼʻ´]/g, 'ʻ');
  let out = '';
  for (const ch of lowered) {
    out += REFORMED_TO_CANONICAL[ch] ?? ch;
  }
  return out.replace(/\s+/g, ' ').trim();
}

/**
 * Tokenize Uzbek Latin text into canonical graphemes (`sh`, `ch`, `ng`, `oʻ`, `gʻ`, or single a-z).
 */
export function tokenizeUzbekGraphemes(word: string): string[] {
  const clean = normalizeUzbekCanonical(word);
  const tokens: string[] = [];
  let i = 0;
  while (i < clean.length) {
    const pair = clean.slice(i, i + 2);
    if (MULTI_CHAR_GRAPHEMES.has(pair)) {
      tokens.push(pair);
      i += 2;
    } else if (/[a-z]/.test(clean[i] ?? '')) {
      tokens.push(clean[i]!);
      i += 1;
    } else {
      i += 1;
    }
  }
  return tokens;
}

/**
 * Format ONLY learning tokens (target letters, syllables, example words)
 * according to the parent's chosen Uzbek Latin script mode (`new_2027` vs `legacy_1995`).
 */
export function formatLearningToken(
  token: string,
  mode: ParentSummaryScriptMode,
): string {
  if (!token) return '';
  if (mode === 'legacy_1995') {
    return token
      .replace(O_APOSTROPHE_RE, (_, l: string) => (l === 'O' ? 'Oʻ' : 'oʻ'))
      .replace(G_APOSTROPHE_RE, (_, l: string) => (l === 'G' ? 'Gʻ' : 'gʻ'))
      .replace(/Ö/g, 'Oʻ')
      .replace(/ö/g, 'oʻ')
      .replace(/Ğ/g, 'Gʻ')
      .replace(/ğ/g, 'gʻ')
      .replace(/Ş/g, 'Sh')
      .replace(/ş/g, 'sh')
      .replace(/Ç/g, 'Ch')
      .replace(/ç/g, 'ch');
  }
  return token
    .replace(O_APOSTROPHE_RE, (_, l: string) => (l === 'O' ? 'Ö' : 'ö'))
    .replace(G_APOSTROPHE_RE, (_, l: string) => (l === 'G' ? 'Ğ' : 'ğ'))
    .replace(/SH|Sh|sh/g, (m) => (m[0] === 'S' ? 'Ş' : 'ş'))
    .replace(/CH|Ch|ch/g, (m) => (m[0] === 'C' ? 'Ç' : 'ç'));
}

/** Format a canonical grapheme (e.g. 'sh', 'oʻ', 'a') as a clean display label ('Sh'/'Ş', 'Oʻ'/'Ö', 'A'). */
export function formatGraphemeLabel(
  canonicalGrapheme: string,
  mode: ParentSummaryScriptMode,
): string {
  const norm = normalizeUzbekCanonical(canonicalGrapheme);
  if (!norm) return '';
  if (norm === 'sh') return mode === 'new_2027' ? 'Ş' : 'Sh';
  if (norm === 'ch') return mode === 'new_2027' ? 'Ç' : 'Ch';
  if (norm === 'ng') return 'Ng';
  if (norm === 'oʻ') return mode === 'new_2027' ? 'Ö' : 'Oʻ';
  if (norm === 'gʻ') return mode === 'new_2027' ? 'Ğ' : 'Gʻ';
  return norm.toUpperCase();
}

function parseIsoDateUtcMs(dateStr: string): number | null {
  if (!ISO_DATE_RE.test(dateStr)) return null;
  const year = Number(dateStr.slice(0, 4));
  const month = Number(dateStr.slice(5, 7));
  const day = Number(dateStr.slice(8, 10));
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    return null;
  }
  return Date.UTC(year, month - 1, day);
}

/**
 * Compute ISO-8601 week key (`YYYY-Www`) from a `YYYY-MM-DD` calendar date string.
 * Used for weekly Telegram report idempotency (`last_weekly_report_iso_week`).
 */
export function getIsoWeekKeyFromDateStr(dateStr: string): string {
  const ms = parseIsoDateUtcMs(dateStr);
  const date = ms !== null ? new Date(ms) : new Date();
  const utcDate = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
  const dayNum = utcDate.getUTCDay() || 7; // Monday=1 .. Sunday=7
  utcDate.setUTCDate(utcDate.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utcDate.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utcDate.getTime() - yearStart.getTime()) / ONE_DAY_MS + 1) / 7);
  return `${utcDate.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function normalizePracticeDateSet(
  practiceDates: readonly string[] | undefined,
  todayDateStr: string,
  dailyPracticeDate: string | undefined,
  todayPracticedSeconds: number,
): string[] {
  const dateSet = new Set<string>();
  if (Array.isArray(practiceDates)) {
    for (const d of practiceDates) {
      if (typeof d === 'string' && ISO_DATE_RE.test(d) && d <= todayDateStr) {
        dateSet.add(d);
      }
    }
  }
  if (
    typeof dailyPracticeDate === 'string' &&
    ISO_DATE_RE.test(dailyPracticeDate) &&
    dailyPracticeDate <= todayDateStr &&
    todayPracticedSeconds > 0
  ) {
    dateSet.add(dailyPracticeDate);
  }
  return Array.from(dateSet).sort();
}

function countActiveDaysInLast7(sortedDates: readonly string[], todayDateStr: string): number {
  const todayMs = parseIsoDateUtcMs(todayDateStr);
  if (todayMs === null) return 0;
  const windowStartMs = todayMs - 6 * ONE_DAY_MS;
  let count = 0;
  for (const d of sortedDates) {
    const ms = parseIsoDateUtcMs(d);
    if (ms !== null && ms >= windowStartMs && ms <= todayMs) {
      count += 1;
    }
  }
  return count;
}

function computeCurrentStreak(sortedDates: readonly string[], todayDateStr: string): number {
  if (sortedDates.length === 0) return 0;
  const todayMs = parseIsoDateUtcMs(todayDateStr);
  if (todayMs === null) return 0;
  const latestMs = parseIsoDateUtcMs(sortedDates[sortedDates.length - 1]!);
  if (latestMs === null) return 0;
  const gapFromToday = Math.round((todayMs - latestMs) / ONE_DAY_MS);
  if (gapFromToday > 1) {
    return 0;
  }
  let streak = 1;
  for (let i = sortedDates.length - 1; i > 0; i--) {
    const curMs = parseIsoDateUtcMs(sortedDates[i]!);
    const prevMs = parseIsoDateUtcMs(sortedDates[i - 1]!);
    if (curMs !== null && prevMs !== null && Math.round((curMs - prevMs) / ONE_DAY_MS) === 1) {
      streak += 1;
    } else {
      break;
    }
  }
  return streak;
}

function computeSpeedMetrics(recentReadingTimesMs: readonly number[] | undefined): {
  avgReadingSpeedSec: number | null;
  speedGainSec: number | null;
} {
  if (!Array.isArray(recentReadingTimesMs)) {
    return { avgReadingSpeedSec: null, speedGainSec: null };
  }
  const valid = recentReadingTimesMs
    .slice(-20)
    .filter((ms): ms is number => typeof ms === 'number' && Number.isFinite(ms) && ms > 0);
  if (valid.length === 0) {
    return { avgReadingSpeedSec: null, speedGainSec: null };
  }
  const avgMs = valid.reduce((sum, ms) => sum + ms, 0) / valid.length;
  const avgReadingSpeedSec = Math.round((avgMs / 1000) * 10) / 10;

  let speedGainSec: number | null = null;
  if (valid.length >= 6) {
    const mid = Math.floor(valid.length / 2);
    const early = valid.slice(0, mid);
    const recent = valid.slice(mid);
    const earlyAvg = early.reduce((s, v) => s + v, 0) / early.length;
    const recentAvg = recent.reduce((s, v) => s + v, 0) / recent.length;
    const gainSec = Math.round(((earlyAvg - recentAvg) / 1000) * 10) / 10;
    if (gainSec >= 0.2) {
      speedGainSec = gainSec;
    }
  }

  return { avgReadingSpeedSec, speedGainSec };
}

interface InternalProblemGrapheme {
  readonly grapheme: string;
  readonly attemptedWords: number;
  readonly assistedWords: number;
  readonly errorRate: number;
}

function isConfirmedAssisted(prog: ParentSummaryWordProgressLike | undefined): boolean {
  return Boolean(prog && prog.status === 'assisted' && !prog.pendingVoiceVerify);
}

function computeProblemGraphemesLocal(
  wordProgress: Readonly<Record<string, ParentSummaryWordProgressLike>>,
  wordCatalog: readonly ParentSummaryWordMeta[],
): InternalProblemGrapheme[] {
  const counts = new Map<string, { attempted: number; assisted: number }>();

  for (const item of wordCatalog) {
    const prog = wordProgress[item.id];
    if (!prog || (prog.attemptCount ?? 0) <= 0 || prog.status === 'new') continue;
    const uniqueGraphemes = new Set(tokenizeUzbekGraphemes(item.text));
    for (const g of uniqueGraphemes) {
      const entry = counts.get(g) ?? { attempted: 0, assisted: 0 };
      entry.attempted += 1;
      if (isConfirmedAssisted(prog)) {
        entry.assisted += 1;
      }
      counts.set(g, entry);
    }
  }

  const results: InternalProblemGrapheme[] = [];
  for (const [grapheme, { attempted, assisted }] of counts.entries()) {
    if (attempted < MIN_WORDS_FOR_PROBLEM_GRAPHEME) continue;
    const errorRate = assisted / attempted;
    if (errorRate >= PROBLEM_GRAPHEME_RATE_THRESHOLD) {
      results.push({ grapheme, attemptedWords: attempted, assistedWords: assisted, errorRate });
    }
  }

  return results
    .sort(
      (a, b) =>
        b.errorRate - a.errorRate ||
        b.assistedWords - a.assistedWords ||
        a.grapheme.localeCompare(b.grapheme),
    )
    .slice(0, 5);
}

function getTopHintGraphemes(
  letterHintCounts: Readonly<Record<string, number>> | undefined,
): string[] {
  if (!letterHintCounts || typeof letterHintCounts !== 'object') return [];
  return Object.entries(letterHintCounts)
    .filter(([, count]) => typeof count === 'number' && Number.isFinite(count) && count > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([rawLetter]) => {
      const tokens = tokenizeUzbekGraphemes(rawLetter);
      return tokens[0] ?? normalizeUzbekCanonical(rawLetter);
    })
    .filter((g) => g.length > 0)
    .slice(0, 2);
}

// ============================================================================
// Screen-Free 3-Minute Home Games Library (16 grapheme groups + 6 world/stage fallbacks = 22)
// ============================================================================

type HomeGameBuilder = (mode: ParentSummaryScriptMode) => string;

const GRAPHEME_HOME_GAMES: Readonly<Record<string, HomeGameBuilder>> = {
  sh: (mode) => {
    const t = formatGraphemeLabel('sh', mode);
    const ex = formatLearningToken('qoshiq, shakar, shisha', mode);
    return `Oshxonada «${t}» tovushi bor 3 ta narsani (${ex}) birga topib, nomini bo‘g‘inlab chapak bilan ayting.`;
  },
  ch: (mode) => {
    const t = formatGraphemeLabel('ch', mode);
    const ex = formatLearningToken('choynak, chiroq, sochiq', mode);
    return `Xonada «${t}» tovushi qatnashgan 3 ta buyumni (${ex}) topib, har birini quvnoq ohangda bo‘g‘inlab ayting.`;
  },
  'oʻ': (mode) => {
    const t = formatGraphemeLabel('oʻ', mode);
    const ex = formatLearningToken('olma — oʻrik, non — oʻrdak', mode);
    return `«O» va «${t}» quloq o‘yinini o‘ynang: siz so‘z ayting (${ex}), bola «${t}» eshitganda chapak chalsin.`;
  },
  'gʻ': (mode) => {
    const t = formatGraphemeLabel('gʻ', mode);
    const ex = formatLearningToken('gʻildirak, yomgʻir, togʻ', mode);
    return `Derazadan yoki yo‘lda «${t}» tovushini izlang (${ex}) va har bir so‘zni barmoq bilan havoda aylana chizib ayting.`;
  },
  ng: () =>
    'Qo‘ng‘iroqcha o‘yini: «tong», «rang», «bodring» so‘zlarining oxiridagi «Ng» tovushini ohista cho‘zib birga ayting.',
  q: () =>
    '«K» va «Q» farqi o‘yini: xonadan «Q» tovushi bor 3 ta narsani (qalam, qoshiq, qog‘oz) ko‘rsatib, bosh tovushini aniq talaffuz qiling.',
  x: (mode) => {
    const ex = formatLearningToken('xat, xoʻroz, xona', mode);
    return `Sovuq shamol o‘yini: qo‘l kaftiga yengil puflab «X» tovushini chiqaring va «${ex}» so‘zlarini birga bo‘g‘inlang.`;
  },
  h: () =>
    'Iliq nafas o‘yini: kaftga iliq nafas chiqarib «H» tovushini his qiling, so‘ng «havo», «hovli», «hilol» so‘zlarini birga ayting.',
  r: (mode) => {
    const ex = formatLearningToken('arra, robot, shar', mode);
    return `«Motorcha» o‘yini: uyda «R» tovushi bor 3 ta narsani (${ex}) topib, «Rrr» ovozi bilan boshlab bo‘g‘inlab ayting.`;
  },
  l: () =>
    'Dasturxon o‘yini: «olma», «limon», «lola», «likopcha» kabi «L» tovushi bor 3 ta narsani sanab, har bir bo‘g‘inda bitta chapak chaling.',
  s: () =>
    '«Iloncha» o‘yini: «Sss» deb cho‘zib, oshxonadan «S» tovushi bor 3 ta narsani (sabzi, sut, soat) birga toping.',
  z: () =>
    '«Ari» o‘yini: «Zzz» ovozi bilan «uzum», «tuz», «zebra» so‘zlarini topishmoq qilib ayting — bola «Z» qayerdaligini ko‘rsatsin.',
  b: () =>
    'Lablar o‘yini: uyda «B» tovushi bilan boshlanadigan 3 ta narsani (banan, bola, bobo, barg) topib, birinchi bo‘g‘inini baland ayting.',
  p: () =>
    'Yengil puflash o‘yini: «paxta», «pomidor», «piyola» so‘zlaridagi «P» tovushini barmoq uchida shamol sezib talaffuz qiling.',
  d: () =>
    'Stol barabani o‘yini: barmoq bilan stolga yengil urib «da-da», «daf-tar», «da-raxt» bo‘g‘inlarini bir maromda ayting.',
  t: (mode) => {
    const ex = formatLearningToken('to-sh, tu-z, tu-lki', mode);
    return `Ritm o‘yini: «T» tovushi bor 3 ta narsani topib, «${ex}» tarzida har bo‘g‘inda bir qadam tashlab ayting.`;
  },
  m: (mode) => {
    const ex = formatLearningToken('ol-ma, li-mon, mu-shuk', mode);
    return `«M» tovushi topishmog‘i: dasturxondan «M» qatnashgan 3 ta narsani topib, «${ex}» kabi cho‘zib bo‘g‘inlang.`;
  },
  n: () =>
    'Oshxona topishmog‘i: «N» tovushi bor 3 ta narsani (non, anor, nina) ko‘rsatib, «O-NA» va «NON» so‘zlarini chapak bilan ayting.',
  o: () =>
    '«Cho‘zib kuylash» o‘yini: «O» harfini barmoq bilan havoda chizing va «O-o-olma», «O-o-ona» deb yumshoq kuylang.',
  a: () =>
    '«A» izquvari o‘yini: uyda «A» bilan boshlanadigan 3 ta so‘zni (anor, arra, asal) birga topib, birinchi tovushini cho‘zib ayting.',
  i: () =>
    'Tabassum o‘yini: tabassum qilib «I» tovushini cho‘zing va «i-lon», «i-dish», «ni-na» so‘zlaridan «I» ni birga toping.',
  u: () =>
    'Poyezd signali o‘yini: «Uuu» deb poyezd ovozini chiqaring, so‘ng «u-zum», «u-zuk», «bu-lut» so‘zlarini bo‘g‘inlab ayting.',
  e: (mode) => {
    const ex = formatLearningToken('e-shik, e-tik, ke-ma', mode);
    return `Uyda «E» tovushi bor buyumlarni (${ex}) ko‘rsatib, har birini ikki bo‘g‘inga ajratib birga ayting.`;
  },
};

function buildGenericGraphemeHomeGame(
  canonicalGrapheme: string,
  mode: ParentSummaryScriptMode,
): string {
  const label = formatGraphemeLabel(canonicalGrapheme, mode);
  return `Uyda yoki yo‘lda «${label}» tovushi bor 3 ta narsani birga topib, har birining nomini bo‘g‘inlarga bo‘lib chapak bilan ayting.`;
}

function buildWorldFallbackHomeGame(
  stage: ParentSummaryStage,
  activeWorldId: number,
  world0CompletedCount: number,
  mode: ParentSummaryScriptMode,
): string {
  if (stage === 'cold_start') {
    return 'Kechki dasturxon atrofida «O» tovushi bilan boshlanadigan 3 ta narsani (olma, osh, oyna) birga topib, bosh tovushini cho‘zib ayting.';
  }
  if (stage === 'world0') {
    if (world0CompletedCount < 3) {
      return 'Barmog‘ingiz bilan havoda katta «O» va «A» harflarini chizing — bola qaysi harf ekanini topib, tovushini cho‘zib aytsin.';
    }
    return 'Oshxonada «O-NA», «NON» va «NI-NA» so‘zlarini har bir bo‘g‘inda bitta chapak chalib birga o‘ynang.';
  }
  if (stage === 'world5' || activeWorldId === 5) {
    return 'Rasmdan 3 so‘zli ertak o‘yini: uydagi biror rasm yoki deraza manzarasiga qarab bola 3 so‘zli qisqa gap tuzsin, siz esa uni davom ettiring.';
  }
  if (activeWorldId === 4) {
    return '«Bo‘g‘in poyezdi» o‘yini: 3 bo‘g‘inli so‘zlarni (ka-pa-lak, po-mi-dor, sa-mol-yot) har bir bo‘g‘inda bitta qadam tashlab ayting.';
  }
  if (activeWorldId === 3) {
    const tokens = formatLearningToken('Sh, Ch, Oʻ, Gʻ', mode);
    return `«Ko‘cha yozuvlari ovchisi» o‘yini: sayr paytida do‘kon yoki lavhalardan «${tokens}» qatnashgan 3 ta so‘zni birga topib o‘qing.`;
  }
  if (activeWorldId === 2) {
    return '«Oxirgi tovush zanjiri» o‘yini: «kitob» -> «bola» -> «anor» tarzida oxirgi tovushdan boshlanadigan 3 daqiqalik so‘z zanjiri tuzing.';
  }
  return '«Chapakli bo‘g‘in» o‘yini: xonadagi 3 ta tanish buyumni tanlab (ol-ma, bo-la, ka-lit), har bir bo‘g‘inda bir marta chapak chaling.';
}

const WORLD0_NEXT_STEP_HINTS: Readonly<Record<number, string>> = {
  0: '«O» tovushini tanish va barmoq bilan chizishdan',
  1: '«A» tovushini «O» dan farqlashdan',
  2: '«N» tovushi bilan ilk «O-NA» va «NON» so‘zlarini ulashdan',
  3: '«M» harfi bilan «MA» va «MO» bo‘g‘inlarini yasashdan',
  4: '«I» tovushi bilan «NI-NA» va «NI-MA» so‘zlarini o‘qishdan',
  5: 'yakuniy mustahkamlash o‘yinida 5 ta harfni mustaqil topishdan',
};

const WORLD0_NEXT_FOCUS_GRAPHEME: Readonly<Record<number, string>> = {
  0: 'o',
  1: 'a',
  2: 'n',
  3: 'm',
  4: 'i',
  5: 'n',
};

function sanitizeChildLabel(rawName: string | undefined): string {
  const cleaned = (rawName || '').trim().slice(0, 24);
  return cleaned || 'Bolajon';
}

function formatWordDisplay(item: ParentSummaryWordMeta, mode: ParentSummaryScriptMode): string {
  const raw = item.kind === 'word' && item.syllables.length > 0 ? item.syllables.join('-') : item.text;
  return formatLearningToken(raw, mode);
}

/**
 * Build the calm, honest, 3-sentence Uzbek parent summary from `AlifboState` (or DB `state_json`).
 */
export function buildParentThreeSentenceSummary(
  params: BuildParentSummaryParams,
): ParentThreeSentenceSummary {
  const state = params.state ?? {};
  const wordCatalog = params.wordCatalog;
  const todayDateStr = ISO_DATE_RE.test(params.todayDateStr)
    ? params.todayDateStr
    : new Date().toISOString().slice(0, 10);

  const scriptMode = normalizeParentScriptMode(state.scriptMode);
  const childLabel = sanitizeChildLabel(state.profile?.name);

  const todayPracticedSeconds =
    state.dailyPracticeDate === todayDateStr &&
    typeof state.todayPracticedSeconds === 'number' &&
    Number.isFinite(state.todayPracticedSeconds) &&
    state.todayPracticedSeconds > 0
      ? Math.round(state.todayPracticedSeconds)
      : 0;
  const todayPracticedMinutes = Math.floor(todayPracticedSeconds / 60);

  const sortedDates = normalizePracticeDateSet(
    state.practiceDates,
    todayDateStr,
    state.dailyPracticeDate,
    todayPracticedSeconds,
  );
  const activeDaysLast7 = countActiveDaysInLast7(sortedDates, todayDateStr);
  const streakDays = computeCurrentStreak(sortedDates, todayDateStr);

  const wordProgress = state.wordProgress ?? {};
  let masteredWordsCount = 0;
  let attemptedWordsCount = 0;
  let world5MasteredCount = 0;
  let world5AttemptedCount = 0;
  const confirmedAssistedItems: ParentSummaryWordMeta[] = [];

  for (const item of wordCatalog) {
    const prog = wordProgress[item.id];
    if (!prog) continue;
    if ((prog.attemptCount ?? 0) > 0 || (prog.status && prog.status !== 'new')) {
      attemptedWordsCount += 1;
      if (item.worldId === 5) world5AttemptedCount += 1;
    }
    if (prog.status === 'mastered') {
      masteredWordsCount += 1;
      if (item.worldId === 5) world5MasteredCount += 1;
    }
    if (isConfirmedAssisted(prog)) {
      confirmedAssistedItems.push(item);
    }
  }

  const world0Ids = Array.isArray(state.world0Progress?.completedLessonIds)
    ? Array.from(
        new Set(
          state.world0Progress!.completedLessonIds.filter(
            (n): n is number => Number.isInteger(n) && n >= 1 && n <= WORLD0_TOTAL_LESSONS,
          ),
        ),
      )
    : [];
  const world0CompletedCount = world0Ids.length;
  const completedSessionsCount =
    typeof state.completedSessionsCount === 'number' &&
    Number.isFinite(state.completedSessionsCount) &&
    state.completedSessionsCount > 0
      ? Math.trunc(state.completedSessionsCount)
      : 0;

  const activeWorldId =
    typeof state.activeWorldId === 'number' &&
    state.activeWorldId >= 1 &&
    state.activeWorldId <= 5
      ? Math.trunc(state.activeWorldId)
      : 1;

  const { avgReadingSpeedSec, speedGainSec } = computeSpeedMetrics(state.recentReadingTimesMs);

  const prevMastered = params.weeklyBaseline?.prevMasteredWordsCount;
  const weeklyNewMasteredDelta =
    typeof prevMastered === 'number' && Number.isFinite(prevMastered) && prevMastered >= 0
      ? Math.max(0, masteredWordsCount - Math.trunc(prevMastered))
      : null;

  const prevW0 = params.weeklyBaseline?.prevWorld0CompletedCount;
  const weeklyNewWorld0Delta =
    typeof prevW0 === 'number' && Number.isFinite(prevW0) && prevW0 >= 0
      ? Math.max(0, world0CompletedCount - Math.trunc(prevW0))
      : null;

  const problemGraphemes = computeProblemGraphemesLocal(wordProgress, wordCatalog);
  const hintGraphemes = getTopHintGraphemes(state.letterHintCounts);

  // Determine stage
  const hasAnyProgress =
    completedSessionsCount > 0 ||
    world0CompletedCount > 0 ||
    attemptedWordsCount > 0 ||
    sortedDates.length > 0;

  let stage: ParentSummaryStage;
  if (!hasAnyProgress) {
    stage = 'cold_start';
  } else if (activeDaysLast7 === 0) {
    stage = 'dormant';
  } else if (
    (world0CompletedCount > 0 && attemptedWordsCount === 0) ||
    (Boolean(state.world0Active) && attemptedWordsCount === 0)
  ) {
    stage = 'world0';
  } else if (activeWorldId === 5 || world5AttemptedCount > 0) {
    stage = 'world5';
  } else {
    stage = 'worlds_1_4';
  }

  // Pick focus grapheme (1-2) and focus words (1-2)
  const focusGraphemeList: string[] = [];
  if (problemGraphemes.length > 0) {
    for (const pg of problemGraphemes.slice(0, 2)) {
      focusGraphemeList.push(pg.grapheme);
    }
  } else if (hintGraphemes.length > 0) {
    for (const hg of hintGraphemes.slice(0, 2)) {
      focusGraphemeList.push(hg);
    }
  } else if (stage === 'world0' && world0CompletedCount < WORLD0_TOTAL_LESSONS) {
    const nextG = WORLD0_NEXT_FOCUS_GRAPHEME[world0CompletedCount];
    if (nextG) focusGraphemeList.push(nextG);
  }

  const primaryFocusGrapheme = focusGraphemeList[0] ?? null;
  const focusDisplayToken = primaryFocusGrapheme
    ? formatGraphemeLabel(primaryFocusGrapheme, scriptMode)
    : null;

  const focusWordItems = primaryFocusGrapheme
    ? confirmedAssistedItems.filter((item) =>
        tokenizeUzbekGraphemes(item.text).includes(primaryFocusGrapheme),
      )
    : confirmedAssistedItems;
  const chosenFocusWords = (focusWordItems.length > 0 ? focusWordItems : confirmedAssistedItems)
    .slice(0, 2)
    .map((item) => formatWordDisplay(item, scriptMode));

  // -------------------------------------------------------------------------
  // Sentence 1: Nima o‘sdi?
  // -------------------------------------------------------------------------
  let growthBody: string;
  if (stage === 'cold_start') {
    growthBody = `${childLabel} uchun o‘qish safari endi boshlanmoqda — kuniga 5–10 daqiqalik sokin mashq birinchi haftadanoq sezilarli natija beradi.`;
  } else if (stage === 'dormant') {
    const savedProgressText =
      masteredWordsCount > 0
        ? `hozirgacha ${masteredWordsCount} ta so‘zni mustaqil o‘qiy olish natijasi saqlanib turibdi`
        : world0CompletedCount > 0
          ? `0-olamda tugatilgan ${world0CompletedCount}/${WORLD0_TOTAL_LESSONS} ta dars natijasi saqlanib turibdi`
          : 'oldingi mashq natijalari saqlanib turibdi';
    growthBody = `Bu hafta biroz tanaffus bo‘ldi — bolalar uchun dam olish ham tabiiy; ${savedProgressText}.`;
  } else if (stage === 'world0') {
    const deltaPart =
      weeklyNewWorld0Delta !== null && weeklyNewWorld0Delta > 0
        ? ` (shundan ${weeklyNewWorld0Delta} tasi shu hafta)`
        : '';
    const streakPart = streakDays >= 2 ? `, ketma-ket ${streakDays} kun davom etmoqda` : '';
    growthBody = `${childLabel} oxirgi 7 kunda ${activeDaysLast7} kun shug‘ullandi va 0-olamda ${world0CompletedCount}/${WORLD0_TOTAL_LESSONS} ta darsni${deltaPart} ishonch bilan yakunladi${streakPart}.`;
  } else if (stage === 'world5') {
    const streakPart = streakDays >= 2 ? ` (ketma-ket ${streakDays} kun)` : '';
    const speedPart =
      speedGainSec !== null
        ? ` O‘qish tezligi avvalgiga nisbatan ${speedGainSec.toFixed(1)} soniyaga tezlashdi.`
        : '';
    if (weeklyNewMasteredDelta !== null && weeklyNewMasteredDelta > 0) {
      growthBody = `${childLabel} oxirgi 7 kunda ${activeDaysLast7} kun mashq qildi${streakPart} va shu hafta ${weeklyNewMasteredDelta} ta yangi so‘z hamda gapni mustaqil o‘qidi (5-olamda jami ${world5MasteredCount} ta gap).${speedPart}`;
    } else if (world5MasteredCount > 0) {
      growthBody = `${childLabel} oxirgi 7 kunda ${activeDaysLast7} kun mashq qildi${streakPart} va 5-olamda ${world5MasteredCount} ta qisqa gapni mustaqil o‘qiy olmoqda.${speedPart}`;
    } else {
      growthBody = `${childLabel} oxirgi 7 kunda ${activeDaysLast7} kun mashq qildi${streakPart} va qisqa gaplar olamiga dadil qadam qo‘ydi (jami ${masteredWordsCount} ta so‘z mustaqil o‘qilmoqda).${speedPart}`;
    }
  } else {
    const streakPart = streakDays >= 2 ? ` (ketma-ket ${streakDays} kun)` : '';
    const speedPart =
      speedGainSec !== null
        ? ` O‘qish tezligi ${speedGainSec.toFixed(1)} soniyaga tezlashdi.`
        : '';
    if (weeklyNewMasteredDelta !== null && weeklyNewMasteredDelta > 0) {
      growthBody = `${childLabel} oxirgi 7 kunda ${activeDaysLast7} kun shug‘ullandi${streakPart} va shu hafta ${weeklyNewMasteredDelta} ta yangi so‘zni mustaqil o‘qidi (jami ${masteredWordsCount} ta).${speedPart}`;
    } else if (masteredWordsCount > 0) {
      growthBody = `${childLabel} oxirgi 7 kunda ${activeDaysLast7} kun shug‘ullandi${streakPart} va jami ${masteredWordsCount} ta so‘zni mustaqil o‘qiy olmoqda.${speedPart}`;
    } else {
      const todayPart =
        todayPracticedMinutes > 0 ? ` (bugun ${todayPracticedMinutes} daqiqa)` : '';
      growthBody = `${childLabel} oxirgi 7 kunda ${activeDaysLast7} kun mashq qildi${streakPart}${todayPart} va ${attemptedWordsCount} ta so‘zni bo‘g‘inlab o‘qishda faol qatnashdi.${speedPart}`;
    }
  }

  // -------------------------------------------------------------------------
  // Sentence 2: Qayerda biroz yordam kerak?
  // -------------------------------------------------------------------------
  let supportBody: string;
  if (stage === 'cold_start') {
    supportBody =
      'Hozircha qiynalgan tovushlar yo‘q; dastlab «O», «A», «N» kabi tanish harflardan bosqichma-bosqich boshlash eng qulay yo‘l.';
  } else if (stage === 'world0') {
    if (world0CompletedCount >= WORLD0_TOTAL_LESSONS) {
      supportBody =
        '0-olamdagi barcha 5 harf (O, A, N, M, I) mustahkamlandi — endi 1-olamdagi ilk so‘zlarni birga sinab ko‘rishga tayyor.';
    } else {
      const nextHint =
        WORLD0_NEXT_STEP_HINTS[world0CompletedCount] ??
        'keyingi harf va bo‘g‘inlarni sekin ulab aytishdan';
      supportBody = `Keyingi qadam — ${nextHint} davom ettirish bola ishonchini yanada oshiradi.`;
    }
  } else if (problemGraphemes.length > 0) {
    const labels = focusGraphemeList
      .map((g) => `«${formatGraphemeLabel(g, scriptMode)}»`)
      .join(' va ');
    const wordsSuffix =
      chosenFocusWords.length > 0
        ? ` (${chosenFocusWords.map((w) => `«${w}»`).join(', ')})`
        : '';
    supportBody = `${labels} tovushi qatnashgan so‘zlarda${wordsSuffix} biroz ko‘proq to‘xtalib qolmoqda — ularni shoshmasdan bo‘g‘inlab qaytarish foydali bo‘ladi.`;
  } else if (hintGraphemes.length > 0) {
    const labels = focusGraphemeList
      .map((g) => `«${formatGraphemeLabel(g, scriptMode)}»`)
      .join(' va ');
    supportBody = `Mashq paytida ${labels} harflari uchun bir necha bor eslatma bosildi — bu tovushlarni kundalik hayotda takrorlab turish tez mustahkamlaydi.`;
  } else if (chosenFocusWords.length > 0) {
    const wordsList = chosenFocusWords.map((w) => `«${w}»`).join(' va ');
    supportBody = `${wordsList} kabi so‘zlarda biroz yordam kerak bo‘ldi — ularni ovoz chiqarib birga bo‘g‘inlab o‘qish yaxshi samara beradi.`;
  } else if (stage === 'dormant') {
    supportBody =
      'Qayta boshlash uchun tanish so‘zlardan bitta qisqa mashq qilib qo‘yish ishonchni tez tiklaydi.';
  } else if (stage === 'world5') {
    supportBody =
      'Harflar bo‘yicha sezilarli to‘xtalish yo‘q — endi qisqa gaplarni oxirigacha bir nafasda ma’nosini tushunib o‘qishni mashq qilish foydali.';
  } else {
    supportBody =
      'So‘nggi mashqlarda to‘xtalgan harflar kuzatilmadi — bo‘g‘inlarni shoshmasdan, ravonroq ulab o‘qishni davom ettirish kifoya.';
  }

  // -------------------------------------------------------------------------
  // Sentence 3: Uyda 3 daqiqalik ekransiz o‘yin
  // -------------------------------------------------------------------------
  let homeGameBody: string;
  if (stage === 'cold_start' || stage === 'world0') {
    homeGameBody = buildWorldFallbackHomeGame(stage, activeWorldId, world0CompletedCount, scriptMode);
  } else if (primaryFocusGrapheme) {
    const builder = GRAPHEME_HOME_GAMES[primaryFocusGrapheme];
    homeGameBody = builder
      ? builder(scriptMode)
      : buildGenericGraphemeHomeGame(primaryFocusGrapheme, scriptMode);
  } else {
    homeGameBody = buildWorldFallbackHomeGame(stage, activeWorldId, world0CompletedCount, scriptMode);
  }

  return {
    stage,
    childLabel,
    scriptMode,
    focusGrapheme: primaryFocusGrapheme,
    focusDisplayToken,
    focusWords: chosenFocusWords,
    stats: {
      activeDaysLast7,
      streakDays,
      todayPracticedMinutes,
      masteredWordsCount,
      world5MasteredCount,
      world0CompletedCount,
      world0TotalCount: WORLD0_TOTAL_LESSONS,
      assistedWordsCount: confirmedAssistedItems.length,
      avgReadingSpeedSec,
      speedGainSec,
      weeklyNewMasteredDelta,
      weeklyNewWorld0Delta,
    },
    sentences: [
      {
        key: 'growth',
        headingUz: 'Nima o‘sdi?',
        bodyUz: growthBody,
      },
      {
        key: 'support',
        headingUz: 'Qayerda biroz yordam kerak?',
        bodyUz: supportBody,
      },
      {
        key: 'home_game',
        headingUz: 'Uyda 3 daqiqalik ekransiz o‘yin',
        bodyUz: homeGameBody,
      },
    ],
  };
}
