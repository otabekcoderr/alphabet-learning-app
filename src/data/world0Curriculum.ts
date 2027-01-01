/**
 * 0-olam: «Harflar o‘rmoni» — 0.1 guruhi (O, A, N, M, I), 6 ta mikro-dars.
 *
 * Qat’iy pedagogik qoidalar:
 * - Pedagogik yadro (`src/data/curriculum.ts` va b.) ga tegilmaydi.
 * - Har bir darsda o‘qiladigan matnlar faqat shu darsgacha o‘tilgan harflardan
 *   tuziladi (100% qat’iy dekodlanish).
 * - 0.1 guruhida `Ö, Ğ, Ş, Ç` harflari aralashtirilmaydi.
 * - Barcha audio va rasmlar mavjud `public/audio/*.mp3` va `public/images/**\/*.webp`
 *   fayllaridan olinadi (0 ta yangi asset, 0 ta STT, 0 ta speechSynthesis).
 */

export type World0LessonId = 1 | 2 | 3 | 4 | 5 | 6;

export const WORLD0_GROUP_ID = '0.1' as const;
export const WORLD0_GROUP_01_LETTERS = ['O', 'A', 'N', 'M', 'I'] as const;
export const WORLD0_FORBIDDEN_GLYPHS = ['Ö', 'Ğ', 'Ş', 'Ç', 'ö', 'ğ', 'ş', 'ç'] as const;
export const WORLD0_MASTERY_GATE_MIN_FIRST_TRY = 4;
export const WORLD0_MASTERY_GATE_TOTAL = 5;
export const WORLD0_TRACE_COVERAGE_THRESHOLD = 0.8;

export const WORLD0_META = {
  worldId: 0 as const,
  groupId: WORLD0_GROUP_ID,
  shortTitleUz: 'Harflar o‘rmoni',
  fullTitleUz: '0-olam: Harflar o‘rmoni',
  subtitleUz: 'O, A, N, M, I · 6 ta dars',
  totalLessons: 6 as const,
  islandArtSrc: '/images/worlds/world-6-syllables.webp',
} as const;

export const WORLD0_ASSETS = {
  listening: '/images/games/zukko-listening.webp',
  celebrate: '/images/games/zukko-celebrate.webp',
  conductor: '/images/games/zukko-conductor.webp',
  wagonOrange: '/images/games/train-wagon-orange.webp',
  wagonEmerald: '/images/games/train-wagon-emerald.webp',
  wagonGold: '/images/games/train-wagon-gold.webp',
} as const;

export const WORLD0_AUDIO = {
  tracePrompt: '/audio/instr_island_trace.mp3',
  twinsPrompt: '/audio/instr_island_twins.mp3',
  phonemicPicturePrompt: '/audio/instr_alpha_picture.mp3',
  blendPrompt: '/audio/ulab_oqiymiz.mp3',
  pickPrompt: '/audio/qaysi_biri.mp3',
  memoryIntro: '/audio/instr_memory_intro.mp3',
  tryAgain: '/audio/qayta_urinib_koring.mp3',
  victory: '/audio/instr_island_victory.mp3',
  praise1: '/audio/praise_1.mp3',
  praise2: '/audio/praise_2.mp3',
  praise3: '/audio/praise_3.mp3',
  praise4: '/audio/praise_4.mp3',
} as const;

export interface World0ListenStep {
  readonly id: string;
  readonly kind: 'listen';
  readonly letter: 'O' | 'A' | 'N' | 'M' | 'I';
  readonly displayPair: string;
  readonly isVowel: boolean;
  readonly imageSrc: string;
  readonly imageAltUz: string;
  readonly soundAudioUrl: string;
  readonly recallAudioUrl: string;
  readonly promptUz: string;
}

export interface World0TraceStep {
  readonly id: string;
  readonly kind: 'trace';
  readonly glyph: 'O' | 'A' | 'N' | 'M' | 'I';
  readonly displayPair: string;
  readonly imageSrc: string;
  readonly imageAltUz: string;
  readonly soundAudioUrl: string;
  readonly recallAudioUrl: string;
  readonly coverageThreshold: number;
  readonly promptUz: string;
}

export interface World0PickOption {
  readonly id: string;
  readonly kind: 'picture' | 'letter' | 'text';
  readonly text?: string;
  readonly imageSrc?: string;
  readonly altUz: string;
  readonly audioUrl: string;
  readonly isTarget: boolean;
}

export interface World0PhonemicPickStep {
  readonly id: string;
  readonly kind: 'phonemic_pick';
  readonly promptUz: string;
  readonly promptAudioUrl: string;
  readonly targetAudioUrl: string;
  readonly promptImageSrc?: string;
  readonly promptImageAltUz?: string;
  readonly options: readonly World0PickOption[];
}

export interface World0BlendStep {
  readonly id: string;
  readonly kind: 'blend';
  readonly promptUz: string;
  readonly parts: readonly [string, string];
  readonly partAudioUrls: readonly [string, string];
  readonly resultText: string;
  readonly resultAudioUrl: string;
  readonly resultImageSrc?: string;
  readonly resultImageAltUz?: string;
}

export interface World0DecodePickStep {
  readonly id: string;
  readonly kind: 'decode_pick';
  readonly mode: 'audio_to_text' | 'text_to_picture';
  readonly promptUz: string;
  readonly targetText?: string;
  readonly targetSyllableHint?: string;
  readonly targetAudioUrl: string;
  readonly autoPlayTargetAudio: boolean;
  readonly options: readonly World0PickOption[];
}

export interface World0MemoryPairSpec {
  readonly id: string;
  readonly displayText: string;
  readonly plainText: string;
  readonly imageSrc: string;
  readonly imageAltUz: string;
  readonly audioUrl: string;
}

export interface World0MemoryMiniStep {
  readonly id: string;
  readonly kind: 'memory_mini';
  readonly promptUz: string;
  readonly pairs: readonly World0MemoryPairSpec[];
}

export interface World0MasteryQuestion {
  readonly id: string;
  readonly mode: 'audio_to_text' | 'picture_to_text';
  readonly promptUz: string;
  readonly targetAudioUrl?: string;
  readonly promptImageSrc?: string;
  readonly promptImageAltUz?: string;
  readonly options: readonly World0PickOption[];
}

export interface World0MasteryGateStep {
  readonly id: string;
  readonly kind: 'mastery_gate';
  readonly promptUz: string;
  readonly minFirstTryCorrect: number;
  readonly questions: readonly World0MasteryQuestion[];
}

export type World0StepSpec =
  | World0ListenStep
  | World0TraceStep
  | World0PhonemicPickStep
  | World0BlendStep
  | World0DecodePickStep
  | World0MemoryMiniStep
  | World0MasteryGateStep;

export interface World0LessonSpec {
  readonly id: World0LessonId;
  readonly badgeUz: string;
  readonly titleUz: string;
  readonly subtitleUz: string;
  readonly focusLetter: 'O' | 'A' | 'N' | 'M' | 'I' | 'ALL';
  readonly cumulativeLetters: readonly ('O' | 'A' | 'N' | 'M' | 'I')[];
  readonly steps: readonly World0StepSpec[];
}

export const WORLD0_MEMORY_PAIRS_01: readonly World0MemoryPairSpec[] = [
  {
    id: 'ona',
    displayText: 'O-NA',
    plainText: 'ONA',
    imageSrc: '/images/words/ona.webp',
    imageAltUz: 'Ona rasmi',
    audioUrl: '/audio/sound_ona.mp3',
  },
  {
    id: 'non',
    displayText: 'NON',
    plainText: 'NON',
    imageSrc: '/images/words/non.webp',
    imageAltUz: 'Non rasmi',
    audioUrl: '/audio/sound_non.mp3',
  },
  {
    id: 'nina',
    displayText: 'NI-NA',
    plainText: 'NINA',
    imageSrc: '/images/words/nina.webp',
    imageAltUz: 'Nina rasmi',
    audioUrl: '/audio/word_nina.mp3',
  },
];

export const WORLD0_LESSONS: readonly World0LessonSpec[] = [
  // =========================================================================
  // 1-DARS: O (Eshit -> Chiz -> Rasmda O tovushi borini top)
  // =========================================================================
  {
    id: 1,
    badgeUz: 'O',
    titleUz: '1-dars: «O» tovushi',
    subtitleUz: 'Eshit, chiz va rasmdan top',
    focusLetter: 'O',
    cumulativeLetters: ['O'],
    steps: [
      {
        id: 'l1-listen-o',
        kind: 'listen',
        letter: 'O',
        displayPair: 'O o',
        isVowel: true,
        imageSrc: '/images/words/olma.webp',
        imageAltUz: 'Olma rasmi',
        soundAudioUrl: '/audio/w0_phoneme_o.mp3',
        recallAudioUrl: '/audio/letter_o.mp3',
        promptUz: 'Katta harfni bos va «O» tovushini eshit!',
      },
      {
        id: 'l1-trace-o',
        kind: 'trace',
        glyph: 'O',
        displayPair: 'O o',
        imageSrc: '/images/words/olma.webp',
        imageAltUz: 'Olma rasmi',
        soundAudioUrl: '/audio/w0_phoneme_o.mp3',
        recallAudioUrl: '/audio/letter_o.mp3',
        coverageThreshold: WORLD0_TRACE_COVERAGE_THRESHOLD,
        promptUz: 'Barmog‘ing bilan «O» harfini chiz!',
      },
      {
        id: 'l1-phonemic-1',
        kind: 'phonemic_pick',
        promptUz: 'Qaysi rasmda «O» tovushi bor?',
        promptAudioUrl: WORLD0_AUDIO.phonemicPicturePrompt,
        targetAudioUrl: '/audio/w0_phoneme_o.mp3',
        options: [
          {
            id: 'olma',
            kind: 'picture',
            imageSrc: '/images/words/olma.webp',
            altUz: 'Olma',
            audioUrl: '/audio/sound_olma.mp3',
            isTarget: true,
          },
          {
            id: 'sut',
            kind: 'picture',
            imageSrc: '/images/words/sut.webp',
            altUz: 'Sut',
            audioUrl: '/audio/word_sut.mp3',
            isTarget: false,
          },
        ],
      },
      {
        id: 'l1-phonemic-2',
        kind: 'phonemic_pick',
        promptUz: 'Qaysi rasmda «O» tovushi bor?',
        promptAudioUrl: WORLD0_AUDIO.phonemicPicturePrompt,
        targetAudioUrl: '/audio/w0_phoneme_o.mp3',
        options: [
          {
            id: 'fil',
            kind: 'picture',
            imageSrc: '/images/words/fil.webp',
            altUz: 'Fil',
            audioUrl: '/audio/word_fil.mp3',
            isTarget: false,
          },
          {
            id: 'olam',
            kind: 'picture',
            imageSrc: '/images/words/olam.webp',
            altUz: 'Olam',
            audioUrl: '/audio/word_olam.mp3',
            isTarget: true,
          },
        ],
      },
      {
        id: 'l1-phonemic-3',
        kind: 'phonemic_pick',
        promptUz: 'Qaysi rasmda «O» tovushi bor?',
        promptAudioUrl: WORLD0_AUDIO.phonemicPicturePrompt,
        targetAudioUrl: '/audio/w0_phoneme_o.mp3',
        options: [
          {
            id: 'oltin',
            kind: 'picture',
            imageSrc: '/images/words/oltin.webp',
            altUz: 'Oltin',
            audioUrl: '/audio/word_oltin.mp3',
            isTarget: true,
          },
          {
            id: 'uzum',
            kind: 'picture',
            imageSrc: '/images/words/uzum.webp',
            altUz: 'Uzum',
            audioUrl: '/audio/word_uzum.mp3',
            isTarget: false,
          },
        ],
      },
    ],
  },

  // =========================================================================
  // 2-DARS: A (Eshit -> Chiz -> O va A ni farqla)
  // =========================================================================
  {
    id: 2,
    badgeUz: 'A',
    titleUz: '2-dars: «A» tovushi',
    subtitleUz: '«O» va «A» ni farqlaymiz',
    focusLetter: 'A',
    cumulativeLetters: ['O', 'A'],
    steps: [
      {
        id: 'l2-listen-a',
        kind: 'listen',
        letter: 'A',
        displayPair: 'A a',
        isVowel: true,
        imageSrc: '/images/words/anor.webp',
        imageAltUz: 'Anor rasmi',
        soundAudioUrl: '/audio/sound_a.mp3',
        recallAudioUrl: '/audio/letter_a.mp3',
        promptUz: 'Katta harfni bos va «A» tovushini eshit!',
      },
      {
        id: 'l2-trace-a',
        kind: 'trace',
        glyph: 'A',
        displayPair: 'A a',
        imageSrc: '/images/words/anor.webp',
        imageAltUz: 'Anor rasmi',
        soundAudioUrl: '/audio/sound_a.mp3',
        recallAudioUrl: '/audio/letter_a.mp3',
        coverageThreshold: WORLD0_TRACE_COVERAGE_THRESHOLD,
        promptUz: 'Barmog‘ing bilan «A» harfini chiz!',
      },
      {
        id: 'l2-diff-sound-a',
        kind: 'phonemic_pick',
        promptUz: 'Eshitilgan tovushga mos harfni top!',
        promptAudioUrl: WORLD0_AUDIO.twinsPrompt,
        targetAudioUrl: '/audio/sound_a.mp3',
        options: [
          {
            id: 'opt-o',
            kind: 'letter',
            text: 'O',
            altUz: 'O harfi',
            audioUrl: '/audio/w0_phoneme_o.mp3',
            isTarget: false,
          },
          {
            id: 'opt-a',
            kind: 'letter',
            text: 'A',
            altUz: 'A harfi',
            audioUrl: '/audio/sound_a.mp3',
            isTarget: true,
          },
        ],
      },
      {
        id: 'l2-diff-sound-o',
        kind: 'phonemic_pick',
        promptUz: 'Endi bu tovushga mos harfni top!',
        promptAudioUrl: WORLD0_AUDIO.twinsPrompt,
        targetAudioUrl: '/audio/w0_phoneme_o.mp3',
        options: [
          {
            id: 'opt-a',
            kind: 'letter',
            text: 'A',
            altUz: 'A harfi',
            audioUrl: '/audio/sound_a.mp3',
            isTarget: false,
          },
          {
            id: 'opt-o',
            kind: 'letter',
            text: 'O',
            altUz: 'O harfi',
            audioUrl: '/audio/w0_phoneme_o.mp3',
            isTarget: true,
          },
        ],
      },
      {
        id: 'l2-diff-pic-arra',
        kind: 'phonemic_pick',
        promptUz: 'Bu so‘z qaysi tovush bilan boshlanadi?',
        promptAudioUrl: WORLD0_AUDIO.twinsPrompt,
        targetAudioUrl: '/audio/sound_arra.mp3',
        promptImageSrc: '/images/words/arra.webp',
        promptImageAltUz: 'Arra rasmi',
        options: [
          {
            id: 'opt-o',
            kind: 'letter',
            text: 'O',
            altUz: 'O harfi',
            audioUrl: '/audio/w0_phoneme_o.mp3',
            isTarget: false,
          },
          {
            id: 'opt-a',
            kind: 'letter',
            text: 'A',
            altUz: 'A harfi',
            audioUrl: '/audio/sound_a.mp3',
            isTarget: true,
          },
        ],
      },
      {
        id: 'l2-diff-pic-oltin',
        kind: 'phonemic_pick',
        promptUz: 'Bu so‘z qaysi tovush bilan boshlanadi?',
        promptAudioUrl: WORLD0_AUDIO.twinsPrompt,
        targetAudioUrl: '/audio/word_oltin.mp3',
        promptImageSrc: '/images/words/oltin.webp',
        promptImageAltUz: 'Oltin rasmi',
        options: [
          {
            id: 'opt-o',
            kind: 'letter',
            text: 'O',
            altUz: 'O harfi',
            audioUrl: '/audio/w0_phoneme_o.mp3',
            isTarget: true,
          },
          {
            id: 'opt-a',
            kind: 'letter',
            text: 'A',
            altUz: 'A harfi',
            audioUrl: '/audio/sound_a.mp3',
            isTarget: false,
          },
        ],
      },
    ],
  },

  // =========================================================================
  // 3-DARS: N (Eshit -> Chiz -> NA, NO, NAN, ONA, NON, ANA)
  // =========================================================================
  {
    id: 3,
    badgeUz: 'N',
    titleUz: '3-dars: «N» va ilk so‘zlar',
    subtitleUz: 'NA, NO, ONA, NON, ANA',
    focusLetter: 'N',
    cumulativeLetters: ['O', 'A', 'N'],
    steps: [
      {
        id: 'l3-listen-n',
        kind: 'listen',
        letter: 'N',
        displayPair: 'N n',
        isVowel: false,
        imageSrc: '/images/words/non.webp',
        imageAltUz: 'Non rasmi',
        soundAudioUrl: '/audio/sound_n.mp3',
        recallAudioUrl: '/audio/letter_n.mp3',
        promptUz: 'Katta harfni bos va «N» tovushini eshit!',
      },
      {
        id: 'l3-trace-n',
        kind: 'trace',
        glyph: 'N',
        displayPair: 'N n',
        imageSrc: '/images/words/non.webp',
        imageAltUz: 'Non rasmi',
        soundAudioUrl: '/audio/sound_n.mp3',
        recallAudioUrl: '/audio/letter_n.mp3',
        coverageThreshold: WORLD0_TRACE_COVERAGE_THRESHOLD,
        promptUz: 'Barmog‘ing bilan «N» harfini chiz!',
      },
      {
        id: 'l3-blend-na',
        kind: 'blend',
        promptUz: 'Vagonchalarni ketma-ket bosib qo‘sh!',
        parts: ['N', 'A'],
        partAudioUrls: ['/audio/sound_n.mp3', '/audio/sound_a.mp3'],
        resultText: 'NA',
        resultAudioUrl: '/audio/syl_na.mp3',
      },
      {
        id: 'l3-blend-no',
        kind: 'blend',
        promptUz: 'Endi «N» va «O» ni ulaymiz!',
        parts: ['N', 'O'],
        partAudioUrls: ['/audio/sound_n.mp3', '/audio/w0_phoneme_o.mp3'],
        resultText: 'NO',
        resultAudioUrl: '/audio/sound_no.mp3',
      },
      {
        id: 'l3-blend-ona',
        kind: 'blend',
        promptUz: 'Birinchi so‘zimizni yasaymiz!',
        parts: ['O', 'NA'],
        partAudioUrls: ['/audio/w0_phoneme_o.mp3', '/audio/syl_na.mp3'],
        resultText: 'ONA',
        resultAudioUrl: '/audio/sound_ona.mp3',
        resultImageSrc: '/images/words/ona.webp',
        resultImageAltUz: 'Ona rasmi',
      },
      {
        id: 'l3-blend-non',
        kind: 'blend',
        promptUz: 'Endi «NON» so‘zini ulaymiz!',
        parts: ['NO', 'N'],
        partAudioUrls: ['/audio/sound_no.mp3', '/audio/sound_n.mp3'],
        resultText: 'NON',
        resultAudioUrl: '/audio/sound_non.mp3',
        resultImageSrc: '/images/words/non.webp',
        resultImageAltUz: 'Non rasmi',
      },
      {
        id: 'l3-decode-ana',
        kind: 'decode_pick',
        mode: 'audio_to_text',
        promptUz: 'Eshit va to‘g‘ri so‘zni top!',
        targetAudioUrl: '/audio/sound_ana.mp3',
        autoPlayTargetAudio: true,
        options: [
          {
            id: 'ana',
            kind: 'text',
            text: 'ANA',
            altUz: 'ANA',
            audioUrl: '/audio/sound_ana.mp3',
            isTarget: true,
          },
          {
            id: 'ona',
            kind: 'text',
            text: 'ONA',
            altUz: 'ONA',
            audioUrl: '/audio/sound_ona.mp3',
            isTarget: false,
          },
          {
            id: 'nan',
            kind: 'text',
            text: 'NAN',
            altUz: 'NAN',
            audioUrl: '/audio/syl_nan.mp3',
            isTarget: false,
          },
        ],
      },
      {
        id: 'l3-decode-ona-pic',
        kind: 'decode_pick',
        mode: 'text_to_picture',
        promptUz: 'So‘zni o‘qi va mos rasmni bos!',
        targetText: 'ONA',
        targetSyllableHint: 'O-NA',
        targetAudioUrl: '/audio/sound_ona.mp3',
        autoPlayTargetAudio: false,
        options: [
          {
            id: 'ona',
            kind: 'picture',
            imageSrc: '/images/words/ona.webp',
            altUz: 'Ona rasmi',
            audioUrl: '/audio/sound_ona.mp3',
            isTarget: true,
          },
          {
            id: 'non',
            kind: 'picture',
            imageSrc: '/images/words/non.webp',
            altUz: 'Non rasmi',
            audioUrl: '/audio/sound_non.mp3',
            isTarget: false,
          },
        ],
      },
      {
        id: 'l3-decode-non-pic',
        kind: 'decode_pick',
        mode: 'text_to_picture',
        promptUz: 'So‘zni o‘qi va mos rasmni bos!',
        targetText: 'NON',
        targetSyllableHint: 'NO-N',
        targetAudioUrl: '/audio/sound_non.mp3',
        autoPlayTargetAudio: false,
        options: [
          {
            id: 'ona',
            kind: 'picture',
            imageSrc: '/images/words/ona.webp',
            altUz: 'Ona rasmi',
            audioUrl: '/audio/sound_ona.mp3',
            isTarget: false,
          },
          {
            id: 'non',
            kind: 'picture',
            imageSrc: '/images/words/non.webp',
            altUz: 'Non rasmi',
            audioUrl: '/audio/sound_non.mp3',
            isTarget: true,
          },
        ],
      },
    ],
  },

  // =========================================================================
  // 4-DARS: M (Eshit -> Chiz -> MA, MO, MAN, MON)
  // =========================================================================
  {
    id: 4,
    badgeUz: 'M',
    titleUz: '4-dars: «M» bo‘g‘inlari',
    subtitleUz: 'MA, MO, MAN, MON',
    focusLetter: 'M',
    cumulativeLetters: ['O', 'A', 'N', 'M'],
    steps: [
      {
        id: 'l4-listen-m',
        kind: 'listen',
        letter: 'M',
        displayPair: 'M m',
        isVowel: false,
        imageSrc: '/images/words/mushuk.webp',
        imageAltUz: 'Mushuk rasmi',
        soundAudioUrl: '/audio/w0_phoneme_m.mp3',
        recallAudioUrl: '/audio/letter_m.mp3',
        promptUz: 'Katta harfni bos va «M» tovushini eshit!',
      },
      {
        id: 'l4-trace-m',
        kind: 'trace',
        glyph: 'M',
        displayPair: 'M m',
        imageSrc: '/images/words/mushuk.webp',
        imageAltUz: 'Mushuk rasmi',
        soundAudioUrl: '/audio/w0_phoneme_m.mp3',
        recallAudioUrl: '/audio/letter_m.mp3',
        coverageThreshold: WORLD0_TRACE_COVERAGE_THRESHOLD,
        promptUz: 'Barmog‘ing bilan «M» harfini chiz!',
      },
      {
        id: 'l4-blend-ma',
        kind: 'blend',
        promptUz: '«M» va «A» vagonchalarini ulaymiz!',
        parts: ['M', 'A'],
        partAudioUrls: ['/audio/w0_phoneme_m.mp3', '/audio/sound_a.mp3'],
        resultText: 'MA',
        resultAudioUrl: '/audio/syl_ma.mp3',
      },
      {
        id: 'l4-blend-mo',
        kind: 'blend',
        promptUz: 'Endi «M» va «O» ni ulaymiz!',
        parts: ['M', 'O'],
        partAudioUrls: ['/audio/w0_phoneme_m.mp3', '/audio/w0_phoneme_o.mp3'],
        resultText: 'MO',
        resultAudioUrl: '/audio/syl_mo.mp3',
      },
      {
        id: 'l4-blend-man',
        kind: 'blend',
        promptUz: '«MA» va «N» ni qo‘shib o‘qi!',
        parts: ['MA', 'N'],
        partAudioUrls: ['/audio/syl_ma.mp3', '/audio/sound_n.mp3'],
        resultText: 'MAN',
        resultAudioUrl: '/audio/syl_man.mp3',
      },
      {
        id: 'l4-blend-mon',
        kind: 'blend',
        promptUz: '«MO» va «N» ni qo‘shib o‘qi!',
        parts: ['MO', 'N'],
        partAudioUrls: ['/audio/syl_mo.mp3', '/audio/sound_n.mp3'],
        resultText: 'MON',
        resultAudioUrl: '/audio/syl_mon.mp3',
      },
      {
        id: 'l4-decode-ma',
        kind: 'decode_pick',
        mode: 'audio_to_text',
        promptUz: 'Eshit va to‘g‘ri bo‘g‘inni top!',
        targetAudioUrl: '/audio/syl_ma.mp3',
        autoPlayTargetAudio: true,
        options: [
          {
            id: 'na',
            kind: 'text',
            text: 'NA',
            altUz: 'NA',
            audioUrl: '/audio/syl_na.mp3',
            isTarget: false,
          },
          {
            id: 'ma',
            kind: 'text',
            text: 'MA',
            altUz: 'MA',
            audioUrl: '/audio/syl_ma.mp3',
            isTarget: true,
          },
          {
            id: 'mo',
            kind: 'text',
            text: 'MO',
            altUz: 'MO',
            audioUrl: '/audio/syl_mo.mp3',
            isTarget: false,
          },
        ],
      },
      {
        id: 'l4-decode-mon',
        kind: 'decode_pick',
        mode: 'audio_to_text',
        promptUz: 'Eshit va to‘g‘ri kartani bos!',
        targetAudioUrl: '/audio/syl_mon.mp3',
        autoPlayTargetAudio: true,
        options: [
          {
            id: 'man',
            kind: 'text',
            text: 'MAN',
            altUz: 'MAN',
            audioUrl: '/audio/syl_man.mp3',
            isTarget: false,
          },
          {
            id: 'non',
            kind: 'text',
            text: 'NON',
            altUz: 'NON',
            audioUrl: '/audio/sound_non.mp3',
            isTarget: false,
          },
          {
            id: 'mon',
            kind: 'text',
            text: 'MON',
            altUz: 'MON',
            audioUrl: '/audio/syl_mon.mp3',
            isTarget: true,
          },
        ],
      },
    ],
  },

  // =========================================================================
  // 5-DARS: I (Eshit -> Chiz -> NI, MI, NINA, NIMA — OI yo'q)
  // =========================================================================
  {
    id: 5,
    badgeUz: 'I',
    titleUz: '5-dars: «I» va yangi so‘zlar',
    subtitleUz: 'NI, MI, NINA, NIMA',
    focusLetter: 'I',
    cumulativeLetters: ['O', 'A', 'N', 'M', 'I'],
    steps: [
      {
        id: 'l5-listen-i',
        kind: 'listen',
        letter: 'I',
        displayPair: 'I i',
        isVowel: true,
        imageSrc: '/images/words/ilon.webp',
        imageAltUz: 'Ilon rasmi',
        soundAudioUrl: '/audio/sound_i.mp3',
        recallAudioUrl: '/audio/letter_i.mp3',
        promptUz: 'Katta harfni bos va «I» tovushini eshit!',
      },
      {
        id: 'l5-trace-i',
        kind: 'trace',
        glyph: 'I',
        displayPair: 'I i',
        imageSrc: '/images/words/ilon.webp',
        imageAltUz: 'Ilon rasmi',
        soundAudioUrl: '/audio/sound_i.mp3',
        recallAudioUrl: '/audio/letter_i.mp3',
        coverageThreshold: WORLD0_TRACE_COVERAGE_THRESHOLD,
        promptUz: 'Barmog‘ing bilan «I» harfini chiz!',
      },
      {
        id: 'l5-blend-ni',
        kind: 'blend',
        promptUz: '«N» va «I» vagonchalarini ulaymiz!',
        parts: ['N', 'I'],
        partAudioUrls: ['/audio/sound_n.mp3', '/audio/sound_i.mp3'],
        resultText: 'NI',
        resultAudioUrl: '/audio/syl_ni.mp3',
      },
      {
        id: 'l5-blend-mi',
        kind: 'blend',
        promptUz: 'Endi «M» va «I» ni ulaymiz!',
        parts: ['M', 'I'],
        partAudioUrls: ['/audio/w0_phoneme_m.mp3', '/audio/sound_i.mp3'],
        resultText: 'MI',
        resultAudioUrl: '/audio/syl_mi.mp3',
      },
      {
        id: 'l5-blend-nina',
        kind: 'blend',
        promptUz: '«NI» va «NA» ni qo‘shib so‘z yasaymiz!',
        parts: ['NI', 'NA'],
        partAudioUrls: ['/audio/syl_ni.mp3', '/audio/syl_na.mp3'],
        resultText: 'NINA',
        resultAudioUrl: '/audio/word_nina.mp3',
        resultImageSrc: '/images/words/nina.webp',
        resultImageAltUz: 'Nina rasmi',
      },
      {
        id: 'l5-blend-nima',
        kind: 'blend',
        promptUz: '«NI» va «MA» ni qo‘shib so‘z yasaymiz!',
        parts: ['NI', 'MA'],
        partAudioUrls: ['/audio/syl_ni.mp3', '/audio/syl_ma.mp3'],
        resultText: 'NIMA',
        resultAudioUrl: '/audio/sound_nima.mp3',
      },
      {
        id: 'l5-decode-nima',
        kind: 'decode_pick',
        mode: 'audio_to_text',
        promptUz: 'Eshit va to‘g‘ri so‘zni top!',
        targetAudioUrl: '/audio/sound_nima.mp3',
        autoPlayTargetAudio: true,
        options: [
          {
            id: 'nina',
            kind: 'text',
            text: 'NINA',
            altUz: 'NINA',
            audioUrl: '/audio/word_nina.mp3',
            isTarget: false,
          },
          {
            id: 'nima',
            kind: 'text',
            text: 'NIMA',
            altUz: 'NIMA',
            audioUrl: '/audio/sound_nima.mp3',
            isTarget: true,
          },
          {
            id: 'ona',
            kind: 'text',
            text: 'ONA',
            altUz: 'ONA',
            audioUrl: '/audio/sound_ona.mp3',
            isTarget: false,
          },
        ],
      },
      {
        id: 'l5-decode-nina-pic',
        kind: 'decode_pick',
        mode: 'text_to_picture',
        promptUz: 'So‘zni o‘qi va mos rasmni bos!',
        targetText: 'NINA',
        targetSyllableHint: 'NI-NA',
        targetAudioUrl: '/audio/word_nina.mp3',
        autoPlayTargetAudio: false,
        options: [
          {
            id: 'ona',
            kind: 'picture',
            imageSrc: '/images/words/ona.webp',
            altUz: 'Ona rasmi',
            audioUrl: '/audio/sound_ona.mp3',
            isTarget: false,
          },
          {
            id: 'nina',
            kind: 'picture',
            imageSrc: '/images/words/nina.webp',
            altUz: 'Nina rasmi',
            audioUrl: '/audio/word_nina.mp3',
            isTarget: true,
          },
          {
            id: 'non',
            kind: 'picture',
            imageSrc: '/images/words/non.webp',
            altUz: 'Non rasmi',
            audioUrl: '/audio/sound_non.mp3',
            isTarget: false,
          },
        ],
      },
    ],
  },

  // =========================================================================
  // 6-DARS: TAKRORLASH (Mini Xotira + Mustaqil Tekshiruv — Anti-Guess)
  // =========================================================================
  {
    id: 6,
    badgeUz: '★',
    titleUz: '6-dars: Katta tekshiruv',
    subtitleUz: 'Xotira juftligi va mustaqil o‘qish',
    focusLetter: 'ALL',
    cumulativeLetters: ['O', 'A', 'N', 'M', 'I'],
    steps: [
      {
        id: 'l6-memory-mini',
        kind: 'memory_mini',
        promptUz: 'Kartalarni ochib, har bir so‘zga mos rasmni top!',
        pairs: WORLD0_MEMORY_PAIRS_01,
      },
      {
        id: 'l6-mastery-gate',
        kind: 'mastery_gate',
        promptUz: 'Mustaqil tekshiruv! Shoshilmasdan, birinchi urinishda top!',
        minFirstTryCorrect: WORLD0_MASTERY_GATE_MIN_FIRST_TRY,
        questions: [
          {
            id: 'mg-ma',
            mode: 'audio_to_text',
            promptUz: 'Tovushni eshit va mos bo‘g‘inni bos!',
            targetAudioUrl: '/audio/syl_ma.mp3',
            options: [
              {
                id: 'ma',
                kind: 'text',
                text: 'MA',
                altUz: 'MA',
                audioUrl: '/audio/syl_ma.mp3',
                isTarget: true,
              },
              {
                id: 'na',
                kind: 'text',
                text: 'NA',
                altUz: 'NA',
                audioUrl: '/audio/syl_na.mp3',
                isTarget: false,
              },
              {
                id: 'mi',
                kind: 'text',
                text: 'MI',
                altUz: 'MI',
                audioUrl: '/audio/syl_mi.mp3',
                isTarget: false,
              },
            ],
          },
          {
            id: 'mg-ni',
            mode: 'audio_to_text',
            promptUz: 'Tovushni eshit va mos bo‘g‘inni bos!',
            targetAudioUrl: '/audio/syl_ni.mp3',
            options: [
              {
                id: 'no',
                kind: 'text',
                text: 'NO',
                altUz: 'NO',
                audioUrl: '/audio/sound_no.mp3',
                isTarget: false,
              },
              {
                id: 'ni',
                kind: 'text',
                text: 'NI',
                altUz: 'NI',
                audioUrl: '/audio/syl_ni.mp3',
                isTarget: true,
              },
              {
                id: 'mi',
                kind: 'text',
                text: 'MI',
                altUz: 'MI',
                audioUrl: '/audio/syl_mi.mp3',
                isTarget: false,
              },
            ],
          },
          {
            id: 'mg-ona',
            mode: 'picture_to_text',
            promptUz: 'Rasmga qara va to‘g‘ri so‘zni o‘qib bos!',
            promptImageSrc: '/images/words/ona.webp',
            promptImageAltUz: 'Ona rasmi',
            options: [
              {
                id: 'ona',
                kind: 'text',
                text: 'ONA',
                altUz: 'ONA',
                audioUrl: '/audio/sound_ona.mp3',
                isTarget: true,
              },
              {
                id: 'ana',
                kind: 'text',
                text: 'ANA',
                altUz: 'ANA',
                audioUrl: '/audio/sound_ana.mp3',
                isTarget: false,
              },
              {
                id: 'nina',
                kind: 'text',
                text: 'NINA',
                altUz: 'NINA',
                audioUrl: '/audio/word_nina.mp3',
                isTarget: false,
              },
            ],
          },
          {
            id: 'mg-non',
            mode: 'picture_to_text',
            promptUz: 'Rasmga qara va to‘g‘ri so‘zni o‘qib bos!',
            promptImageSrc: '/images/words/non.webp',
            promptImageAltUz: 'Non rasmi',
            options: [
              {
                id: 'mon',
                kind: 'text',
                text: 'MON',
                altUz: 'MON',
                audioUrl: '/audio/syl_mon.mp3',
                isTarget: false,
              },
              {
                id: 'non',
                kind: 'text',
                text: 'NON',
                altUz: 'NON',
                audioUrl: '/audio/sound_non.mp3',
                isTarget: true,
              },
              {
                id: 'man',
                kind: 'text',
                text: 'MAN',
                altUz: 'MAN',
                audioUrl: '/audio/syl_man.mp3',
                isTarget: false,
              },
            ],
          },
          {
            id: 'mg-nina',
            mode: 'picture_to_text',
            promptUz: 'Rasmga qara va to‘g‘ri so‘zni o‘qib bos!',
            promptImageSrc: '/images/words/nina.webp',
            promptImageAltUz: 'Nina rasmi',
            options: [
              {
                id: 'nima',
                kind: 'text',
                text: 'NIMA',
                altUz: 'NIMA',
                audioUrl: '/audio/sound_nima.mp3',
                isTarget: false,
              },
              {
                id: 'nina',
                kind: 'text',
                text: 'NINA',
                altUz: 'NINA',
                audioUrl: '/audio/word_nina.mp3',
                isTarget: true,
              },
              {
                id: 'ona',
                kind: 'text',
                text: 'ONA',
                altUz: 'ONA',
                audioUrl: '/audio/sound_ona.mp3',
                isTarget: false,
              },
            ],
          },
        ],
      },
    ],
  },
];

export function getWorld0Lesson(lessonId: World0LessonId): World0LessonSpec {
  const found = WORLD0_LESSONS.find((l) => l.id === lessonId);
  return found ?? WORLD0_LESSONS[0]!;
}

/** Collect every static `/audio/*.mp3` and `/images/**` path referenced by World 0.1. */
export function collectWorld0AssetPaths(): {
  audioUrls: string[];
  imageUrls: string[];
} {
  const audio = new Set<string>(Object.values(WORLD0_AUDIO));
  const images = new Set<string>([
    WORLD0_META.islandArtSrc,
    ...Object.values(WORLD0_ASSETS),
  ]);

  for (const lesson of WORLD0_LESSONS) {
    for (const step of lesson.steps) {
      if (step.kind === 'listen' || step.kind === 'trace') {
        audio.add(step.soundAudioUrl);
        audio.add(step.recallAudioUrl);
        images.add(step.imageSrc);
      } else if (step.kind === 'phonemic_pick') {
        audio.add(step.promptAudioUrl);
        audio.add(step.targetAudioUrl);
        if (step.promptImageSrc) images.add(step.promptImageSrc);
        for (const opt of step.options) {
          audio.add(opt.audioUrl);
          if (opt.imageSrc) images.add(opt.imageSrc);
        }
      } else if (step.kind === 'blend') {
        audio.add(step.partAudioUrls[0]);
        audio.add(step.partAudioUrls[1]);
        audio.add(step.resultAudioUrl);
        if (step.resultImageSrc) images.add(step.resultImageSrc);
      } else if (step.kind === 'decode_pick') {
        audio.add(step.targetAudioUrl);
        for (const opt of step.options) {
          audio.add(opt.audioUrl);
          if (opt.imageSrc) images.add(opt.imageSrc);
        }
      } else if (step.kind === 'memory_mini') {
        for (const p of step.pairs) {
          audio.add(p.audioUrl);
          images.add(p.imageSrc);
        }
      } else if (step.kind === 'mastery_gate') {
        for (const q of step.questions) {
          if (q.targetAudioUrl) audio.add(q.targetAudioUrl);
          if (q.promptImageSrc) images.add(q.promptImageSrc);
          for (const opt of q.options) {
            audio.add(opt.audioUrl);
            if (opt.imageSrc) images.add(opt.imageSrc);
          }
        }
      }
    }
  }

  return {
    audioUrls: Array.from(audio),
    imageUrls: Array.from(images),
  };
}

export interface World0CurriculumViolation {
  lessonId: World0LessonId;
  stepId: string;
  reason: string;
}

/**
 * Verify strict decodability & alphabet hygiene across all 6 lessons:
 * - Every readable text in a lesson only uses letters in `lesson.cumulativeLetters`.
 * - Zero `Ö, Ğ, Ş, Ç` anywhere in lesson glyphs/texts.
 * - Zero `OI` syllable in Lesson 5 / 6.
 * - Every pick / mastery question has exactly 1 target option.
 */
export function validateWorld0CurriculumInvariants(): {
  valid: boolean;
  violations: World0CurriculumViolation[];
} {
  const violations: World0CurriculumViolation[] = [];
  const forbiddenSet = new Set<string>(WORLD0_FORBIDDEN_GLYPHS);

  const checkReadable = (
    lessonId: World0LessonId,
    stepId: string,
    allowed: ReadonlySet<string>,
    rawText: string,
  ) => {
    const clean = rawText.replace(/[-\s]/g, '').toUpperCase();
    for (const ch of clean) {
      if (forbiddenSet.has(ch)) {
        violations.push({
          lessonId,
          stepId,
          reason: `Forbidden reformed glyph "${ch}" in "${rawText}"`,
        });
      } else if (!allowed.has(ch)) {
        violations.push({
          lessonId,
          stepId,
          reason: `Non-decodable letter "${ch}" in "${rawText}" (allowed: ${Array.from(allowed).join(',')})`,
        });
      }
    }
    if (clean === 'OI') {
      violations.push({
        lessonId,
        stepId,
        reason: 'Excluded unnatural syllable "OI" found',
      });
    }
  };

  for (const lesson of WORLD0_LESSONS) {
    const allowed = new Set<string>(lesson.cumulativeLetters);
    for (const step of lesson.steps) {
      if (step.kind === 'listen') {
        checkReadable(lesson.id, step.id, allowed, step.letter);
      } else if (step.kind === 'trace') {
        checkReadable(lesson.id, step.id, allowed, step.glyph);
      } else if (step.kind === 'phonemic_pick') {
        const targets = step.options.filter((o) => o.isTarget).length;
        if (targets !== 1) {
          violations.push({
            lessonId: lesson.id,
            stepId: step.id,
            reason: `Expected 1 target option, got ${targets}`,
          });
        }
        for (const opt of step.options) {
          if (opt.text) checkReadable(lesson.id, step.id, allowed, opt.text);
        }
      } else if (step.kind === 'blend') {
        checkReadable(lesson.id, step.id, allowed, step.parts[0]);
        checkReadable(lesson.id, step.id, allowed, step.parts[1]);
        checkReadable(lesson.id, step.id, allowed, step.resultText);
      } else if (step.kind === 'decode_pick') {
        const targets = step.options.filter((o) => o.isTarget).length;
        if (targets !== 1) {
          violations.push({
            lessonId: lesson.id,
            stepId: step.id,
            reason: `Expected 1 target option, got ${targets}`,
          });
        }
        if (step.targetText) checkReadable(lesson.id, step.id, allowed, step.targetText);
        if (step.targetSyllableHint) {
          checkReadable(lesson.id, step.id, allowed, step.targetSyllableHint);
        }
        for (const opt of step.options) {
          if (opt.text) checkReadable(lesson.id, step.id, allowed, opt.text);
        }
      } else if (step.kind === 'memory_mini') {
        for (const pair of step.pairs) {
          checkReadable(lesson.id, step.id, allowed, pair.plainText);
          checkReadable(lesson.id, step.id, allowed, pair.displayText);
        }
      } else if (step.kind === 'mastery_gate') {
        for (const q of step.questions) {
          const targets = q.options.filter((o) => o.isTarget).length;
          if (targets !== 1) {
            violations.push({
              lessonId: lesson.id,
              stepId: `${step.id}:${q.id}`,
              reason: `Expected 1 target option, got ${targets}`,
            });
          }
          if (q.options.length < 3) {
            violations.push({
              lessonId: lesson.id,
              stepId: `${step.id}:${q.id}`,
              reason: `Mastery gate question must have >= 3 options to prevent guessing`,
            });
          }
          for (const opt of q.options) {
            if (opt.text) checkReadable(lesson.id, `${step.id}:${q.id}`, allowed, opt.text);
          }
        }
      }
    }
  }

  return { valid: violations.length === 0, violations };
}
