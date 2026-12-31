import type { InteractiveStory } from './types';

const AUDIO_ROOT = '/audio/stories/tulki-bilan-turna';

const PAGE_2_ILLUSTRATION = {
  src: '/images/stories/tulki-bilan-turna/page-2.webp',
  ready: true,
  altUz: 'Tulki oshni yassi likopchaga suzdi, Turna uzun tumshug‘i bilan yeya olmadi',
  sceneTitleUz: 'Yassi likopcha',
  sceneHintUz: 'Turnaning tumshug‘i uzun, likopcha esa juda yassi edi.',
  accentTone: 'amber' as const,
};

export const TULKI_BILAN_TURNA_STORY: InteractiveStory = {
  slug: 'tulki-bilan-turna',
  titleUz: 'Tulki bilan Turna',
  subtitleUz: 'Do‘stlik, hurmat va bir-birini tushunish haqida interaktiv ertak',
  ageRangeUz: '5–7 yosh',
  durationUz: '3–4 daqiqa',
  cover: {
    src: '/images/stories/tulki-bilan-turna/cover.webp',
    ready: true,
    fallbackSrc: '/images/words/tulki.webp',
    fallbackFit: 'contain',
    altUz: 'Tulki bilan Turna ertagi muqovasi',
    sceneTitleUz: 'Tulki bilan Turna',
    sceneHintUz: '5 sahifali mehribon ertak',
    accentTone: 'warm',
  },
  pages: [
    {
      id: 'page-1',
      pageNumber: 1,
      kind: 'listen_repeat',
      chapterTitleUz: 'Mehmondorchilikka taklif',
      illustration: {
        src: '/images/stories/tulki-bilan-turna/page-1.webp',
        ready: true,
        fallbackSrc: '/images/words/tulki.webp',
        fallbackFit: 'contain',
        altUz: 'Tulki Turnani uyiga mehmonga chaqiryapti',
        sceneTitleUz: 'Mehmonga taklif',
        sceneHintUz: 'Tulki kulib, Turnani chiroyli uyiga taklif qildi.',
        accentTone: 'warm',
      },
      paragraphsUz: [
        'Bir bor ekan, bir yo‘q ekan. O‘rmonda Tulki bilan Turna yashar ekan. Bir kuni Tulki: «Kel, Turna do‘stim, ertaga mening uyimga mehmonga kel!» deb taklif qilibdi.',
        'Ertasi kuni Turna Tulkining chiroyli uyiga yetib kelibdi.',
      ],
      narrationAudio: {
        src: `${AUDIO_ROOT}/page-audio/page-1.mp3`,
        ready: true,
      },
      highlightWord: {
        word: 'UY',
        audio: {
          src: `${AUDIO_ROOT}/words/word-uy.mp3`,
          ready: true,
          spokenTextUz: 'uy',
        },
      },
    },
    {
      id: 'page-2',
      pageNumber: 2,
      kind: 'choice_image',
      chapterTitleUz: 'Yassi likopchadagi osh',
      illustration: PAGE_2_ILLUSTRATION,
      paragraphsUz: [
        'Tulki mazali osh pishirib, uni keng va yassi likopchaga yoyib qo‘yibdi. Turnaning tumshug‘i uzun va ingichka edi.',
        'U likopchaga taq-taq uribdi, ammo bitta ham guruch ilinmabdi. Tulki esa oshning hammasini o‘zi yeb qo‘yibdi.',
      ],
      narrationAudio: {
        src: `${AUDIO_ROOT}/page-audio/page-2.mp3`,
        ready: true,
      },
      highlightWord: {
        word: 'OSH',
        audio: {
          src: `${AUDIO_ROOT}/words/word-osh.mp3`,
          ready: true,
          spokenTextUz: 'osh',
        },
      },
      question: {
        promptUz: 'Turnani mehmonga kim chaqirdi?',
        promptAudio: {
          src: `${AUDIO_ROOT}/question-audio/q-2.mp3`,
          ready: true,
        },
        options: [
          {
            id: 'opt-tulki',
            labelUz: 'Tulki',
            isCorrect: true,
            audio: {
              src: '/audio/word_tulki.mp3',
              ready: true,
              spokenTextUz: 'Tulki',
            },
            image: {
              src: '/images/words/tulki.webp',
              ready: true,
              fallbackSrc: '/images/words/tulki.webp',
              fallbackFit: 'contain',
              altUz: 'Tulki rasmi',
              sceneTitleUz: 'Tulki',
              sceneHintUz: 'Sariq tulki',
              accentTone: 'warm',
            },
          },
          {
            id: 'opt-ayiq',
            labelUz: 'Ayiq',
            isCorrect: false,
            audio: {
              src: '/audio/word_ayiqcha.mp3',
              ready: true,
              spokenTextUz: 'Ayiq',
            },
            image: {
              src: '/images/words/ayiqcha.webp',
              ready: true,
              fallbackSrc: '/images/words/ayiqcha.webp',
              fallbackFit: 'contain',
              altUz: 'Ayiq rasmi',
              sceneTitleUz: 'Ayiq',
              sceneHintUz: 'Katta ayiq',
              accentTone: 'amber',
            },
            wrongHintUz: 'Ayiq bu ertakda yo‘q edi — 1-sahifani eslab ko‘r!',
          },
          {
            id: 'opt-quyon',
            labelUz: 'Quyon',
            isCorrect: false,
            audio: {
              src: '/audio/word_quyon.mp3',
              ready: true,
              spokenTextUz: 'Quyon',
            },
            image: {
              src: '/images/words/quyon.webp',
              ready: true,
              fallbackSrc: '/images/words/quyon.webp',
              fallbackFit: 'contain',
              altUz: 'Quyon rasmi',
              sceneTitleUz: 'Quyon',
              sceneHintUz: 'Sakrovchi quyon',
              accentTone: 'sky',
            },
            wrongHintUz: 'Quyon emas, bolajon — oshni likopchaga kim suzgandi?',
          },
        ],
        softRevealHintUz: 'To‘g‘ri javob — Tulki! Turnani mehmonga Tulki chaqirgan edi.',
      },
    },
    {
      id: 'page-3',
      pageNumber: 3,
      kind: 'syllable_build',
      chapterTitleUz: 'Turnaning javob taklifi',
      illustration: {
        src: '/images/stories/tulki-bilan-turna/page-3.webp',
        ready: true,
        altUz: 'Turna issiq sho‘rvani og‘zi tor sopol ko‘zaga soldi',
        sceneTitleUz: 'Tor bo‘g‘izli ko‘za',
        sceneHintUz: 'Turna sho‘rvani baland sopol ko‘zaga soldi.',
        accentTone: 'emerald',
      },
      paragraphsUz: [
        'Turna biroz xafa bo‘lsa ham, hech narsa demabdi. Ertasi kuni u Tulkini o‘z uyiga mehmonga chaqiribdi.',
        'Turna issiq sho‘rva pishirib, uni og‘zi tor, uzunchoq sopol ko‘zaga solib qo‘yibdi.',
      ],
      narrationAudio: {
        src: `${AUDIO_ROOT}/page-audio/page-3.mp3`,
        ready: true,
      },
      highlightWord: {
        word: 'KO‘ZA',
        syllables: ['KO‘', 'ZA'],
        audio: {
          src: `${AUDIO_ROOT}/words/word-ko'za.mp3`,
          ready: true,
          spokenTextUz: 'ko‘za',
        },
      },
      syllableBuild: {
        targetWord: 'KO‘ZA',
        targetSyllables: ['KO‘', 'ZA'],
        promptUz: 'Turna sho‘rvani qanday idishga soldi? Bo‘g‘inlarni ula:',
        promptAudio: {
          src: `${AUDIO_ROOT}/question-audio/q-3.mp3`,
          ready: true,
        },
        bubbles: [
          {
            id: 'bub-ko-ap',
            text: 'KO‘',
            audio: {
              src: `${AUDIO_ROOT}/words/word-ko'.mp3`,
              ready: true,
              spokenTextUz: 'ko‘',
            },
          },
          {
            id: 'bub-za',
            text: 'ZA',
            audio: {
              src: `${AUDIO_ROOT}/words/word-za.mp3`,
              ready: true,
              spokenTextUz: 'za',
            },
          },
          {
            id: 'bub-la',
            text: 'LA',
            audio: {
              src: `${AUDIO_ROOT}/words/word-la.mp3`,
              ready: true,
              spokenTextUz: 'la',
            },
          },
        ],
        wrongHintUz: 'Yaqin kelding! Boshqa bo‘g‘inni bosib ko‘r.',
        wrongOrderHintUz: 'Avval birinchi bo‘g‘inni bosamiz: KO‘.',
        softRevealHintUz: 'Yorug‘ ko‘rsatilgan bo‘g‘inni bosib ko‘r!',
        completedMessageUz: 'Barakalla! KO‘ + ZA = KO‘ZA!',
      },
    },
    {
      id: 'page-4',
      pageNumber: 4,
      kind: 'choice_image',
      chapterTitleUz: 'Tulki xatosini tushundi',
      illustration: {
        src: '/images/stories/tulki-bilan-turna/page-4.webp',
        ready: true,
        fallbackSrc: '/images/words/tulki.webp',
        fallbackFit: 'contain',
        altUz: 'Tulki tor ko‘zadan ovqat yeya olmay qoldi',
        sceneTitleUz: 'Qorni och qolgan Tulki',
        sceneHintUz: 'Tulki ko‘zadan yeya olmadi va xatosini tushundi.',
        accentTone: 'sky',
      },
      paragraphsUz: [
        'Tulki ko‘zaning atrofida aylandi, ammo tumshug‘i ichkariga kirmadi. U qorni och qolib, kechagi ishini eslabdi.',
        'Turna kecha ham xuddi shunday qiynalganini endi tushunibdi.',
      ],
      narrationAudio: {
        src: `${AUDIO_ROOT}/page-audio/page-4.mp3`,
        ready: true,
      },
      highlightWord: {
        word: 'OCH',
        audio: {
          src: `${AUDIO_ROOT}/words/word-och.mp3`,
          ready: true,
          spokenTextUz: 'och',
        },
      },
      question: {
        promptUz: 'Turna nega osh yeya olmadi?',
        promptAudio: {
          src: `${AUDIO_ROOT}/question-audio/q-4.mp3`,
          ready: true,
        },
        hintReferenceImage: PAGE_2_ILLUSTRATION,
        hintReferenceCaptionUz: '2-sahifa rasmiga qara — osh qanday idishga suzilgan edi?',
        hintAudio: {
          src: `${AUDIO_ROOT}/question-audio/q-5.mp3`,
          ready: true,
        },
        options: [
          {
            id: 'opt-plate',
            labelUz: 'Yassi likopcha',
            isCorrect: true,
            audio: {
              src: '',
              ready: false,
              spokenTextUz: 'Yassi likopcha',
            },
            image: {
              src: '/images/stories/tulki-bilan-turna/page-2.webp',
              ready: true,
              altUz: 'Yassi likopchadagi osh',
              sceneTitleUz: 'Yassi likopcha',
              sceneHintUz: 'Uzun tumshuqqa noqulay',
              accentTone: 'emerald',
            },
          },
          {
            id: 'opt-cold',
            labelUz: 'Sovuq osh',
            isCorrect: false,
            audio: {
              src: '',
              ready: false,
              spokenTextUz: 'Sovuq osh',
            },
            image: {
              src: '',
              ready: false,
              iconKind: 'snowflake',
              altUz: 'Sovuq osh belgisi',
              sceneTitleUz: 'Sovuq osh',
              sceneHintUz: 'Bu sabab emas',
              accentTone: 'sky',
            },
            wrongHintUz: '2-sahifa rasmiga qara — osh qanday idishga suzilgan edi?',
            wrongHintAudio: {
              src: `${AUDIO_ROOT}/question-audio/q-5.mp3`,
              ready: true,
            },
          },
          {
            id: 'opt-sleepy',
            labelUz: 'Uyqusi keldi',
            isCorrect: false,
            audio: {
              src: '',
              ready: false,
              spokenTextUz: 'Uyqusi keldi',
            },
            image: {
              src: '',
              ready: false,
              iconKind: 'moon',
              altUz: 'Uyqu belgisi',
              sceneTitleUz: 'Uyqusi keldi',
              sceneHintUz: 'Bu sabab emas',
              accentTone: 'amber',
            },
            wrongHintUz: '2-sahifa rasmiga qara — osh qanday idishga suzilgan edi?',
            wrongHintAudio: {
              src: `${AUDIO_ROOT}/question-audio/q-5.mp3`,
              ready: true,
            },
          },
        ],
        softRevealHintUz: 'To‘g‘ri javob — yassi likopcha! Turnaning tumshug‘i uzun edi.',
      },
    },
    {
      id: 'page-5',
      pageNumber: 5,
      kind: 'ending_moral',
      chapterTitleUz: 'Iliq yakun va do‘stlik',
      illustration: {
        src: '/images/stories/tulki-bilan-turna/page-5.webp',
        ready: true,
        fallbackSrc: '/images/words/tulki.webp',
        fallbackFit: 'contain',
        altUz: 'Tulki bilan Turna kechirim so‘rab do‘stlashdi',
        sceneTitleUz: 'Qalin do‘stlar',
        sceneHintUz: 'Ular bir-birini hurmat qilib do‘st bo‘lishdi.',
        accentTone: 'emerald',
      },
      paragraphsUz: [
        'Ertasi kuni Tulki chuqur kosa olib, Turnaning oldiga kelibdi: «Kechir meni, do‘stim, men faqat o‘zimni o‘ylabman», debdi.',
        'Turna kulimsirab uni kechiribdi. O‘sha kundan beri ular bir-birini hurmat qiladigan eng yaxshi do‘st bo‘lib qolishibdi.',
      ],
      narrationAudio: {
        src: `${AUDIO_ROOT}/page-audio/page-5.mp3`,
        ready: true,
      },
      highlightWord: {
        word: 'DO‘ST',
        audio: {
          src: `${AUDIO_ROOT}/words/word-do'st.mp3`,
          ready: true,
          spokenTextUz: 'do‘st',
        },
      },
      ending: {
        moralTitleUz: 'Qissadan hissa',
        moralTextUz:
          'O‘zingga yoqmaydigan ishni boshqalarga ham qilma. Do‘stni hurmat qilsang, do‘stlik mustahkam bo‘ladi.',
        proverbUz: '«Nima eksang — shuni o‘rasan.»',
        parentPromptTitleUz: 'Ota-ona bilan 1 daqiqa',
        parentQuestionUz:
          'Endi oyingga yoki dadangga aytib ber-chi: Tulki ertasi kuni kechirim so‘rab to‘g‘ri qildimi?',
        audio: {
          src: `${AUDIO_ROOT}/question-audio/ending-moral.mp3`,
          ready: true,
        },
      },
    },
  ],
};
