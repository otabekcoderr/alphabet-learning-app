import type { InteractiveStory } from './types';

const PAGE_2_ILLUSTRATION = {
  src: '/images/stories/tulki-bilan-turna/page-2.webp',
  ready: false,
  altUz: 'Tulki oshni yassi likopchaga suzdi, Turna uzun tumshug‘i bilan yeya olmadi',
  sceneTitleUz: 'Yassi likopchadagi osh',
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
    ready: false,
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
        ready: false,
        fallbackSrc: '/images/words/tulki.webp',
        fallbackFit: 'contain',
        altUz: 'Tulki Turnani uyiga mehmonga chaqiryapti',
        sceneTitleUz: 'Mehmonga taklif',
        sceneHintUz: 'Tulki kulib, Turnani issiq uyiga taklif qildi.',
        accentTone: 'warm',
      },
      paragraphsUz: [
        'Bir zamonlar ayyor Tulki bilan mehribon Turna qo‘shni yashar ekan.',
        'Bir kuni Tulki Turnani chiroyli uyiga mehmonga chaqiribdi: «Kel, aziz do‘stim, mazali osh yeymiz!»',
      ],
      narrationAudio: {
        src: '/audio/stories/tulki-bilan-turna/page-1.mp3',
        ready: false,
        spokenTextUz:
          'Bir zamonlar ayyor Tulki bilan mehribon Turna qo‘shni yashar ekan. Bir kuni Tulki Turnani chiroyli uyiga mehmonga chaqiribdi: Kel, aziz do‘stim, mazali osh yeymiz!',
      },
      highlightWord: {
        word: 'UY',
        audio: {
          src: '/audio/stories/tulki-bilan-turna/word-uy.mp3',
          ready: false,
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
        'Turna mehmonga kelibdi. Tulki esa mazali oshni keng va yassi likopchaga suzib qo‘yibdi.',
        'Turna uzun tumshug‘i bilan oshni cho‘qib-cho‘qib ko‘ribdi, lekin hech yeya olmabdi. Tulki esa oshni tezda yalab tugatibdi.',
      ],
      narrationAudio: {
        src: '/audio/stories/tulki-bilan-turna/page-2.mp3',
        ready: false,
      },
      highlightWord: {
        word: 'OSH',
        audio: {
          src: '/audio/stories/tulki-bilan-turna/word-osh.mp3',
          ready: false,
          spokenTextUz: 'osh',
        },
      },
      question: {
        promptUz: 'Turnani mehmonga kim chaqirdi?',
        promptAudio: {
          src: '/audio/stories/tulki-bilan-turna/q-2.mp3',
          ready: false,
        },
        options: [
          {
            id: 'opt-tulki',
            labelUz: 'Tulki',
            isCorrect: true,
            image: {
              src: '/images/stories/tulki-bilan-turna/opt-tulki.webp',
              ready: false,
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
            image: {
              src: '/images/stories/tulki-bilan-turna/opt-ayiq.webp',
              ready: false,
              fallbackSrc: '/images/words/ayiqcha.webp',
              fallbackFit: 'contain',
              altUz: 'Ayiq rasmi',
              sceneTitleUz: 'Ayiq',
              sceneHintUz: 'Katta ayiqcha',
              accentTone: 'amber',
            },
            wrongHintUz:
              'Ayiq bu ertakda yo‘q edi. 1-sahifani esla — Turnani kim uyiga chaqirgandi?',
          },
          {
            id: 'opt-quyon',
            labelUz: 'Quyon',
            isCorrect: false,
            image: {
              src: '/images/stories/tulki-bilan-turna/opt-quyon.webp',
              ready: false,
              fallbackSrc: '/images/words/quyon.webp',
              fallbackFit: 'contain',
              altUz: 'Quyon rasmi',
              sceneTitleUz: 'Quyon',
              sceneHintUz: 'Sakrovchi quyon',
              accentTone: 'sky',
            },
            wrongHintUz:
              'Quyon emas, bolajon. Quloq solib ko‘r: oshni likopchaga kim suzgandi?',
          },
        ],
        softRevealHintUz:
          'To‘g‘ri javob — Tulki! Turnani mehmonga Tulki chaqirgan edi. Endi davom etamiz!',
      },
    },
    {
      id: 'page-3',
      pageNumber: 3,
      kind: 'syllable_build',
      chapterTitleUz: 'Turnaning javob taklifi',
      illustration: {
        src: '/images/stories/tulki-bilan-turna/page-3.webp',
        ready: false,
        altUz: 'Turna ovqatni tor bo‘g‘izli ko‘zaga solib qo‘ydi',
        sceneTitleUz: 'Tor bo‘g‘izli ko‘za',
        sceneHintUz: 'Turna ovqatni baland ko‘zaga soldi.',
        accentTone: 'emerald',
      },
      paragraphsUz: [
        'Ertasi kuni Turna Tulkini mehmonga chaqiribdi. U mazali ovqat pishirib, bo‘g‘zi tor va baland ko‘zaga solibdi.',
        'Keling, Turna ovqat solgan idish nomini bo‘g‘inlardan birga yig‘amiz!',
      ],
      narrationAudio: {
        src: '/audio/stories/tulki-bilan-turna/page-3.mp3',
        ready: false,
      },
      highlightWord: {
        word: 'KO‘ZA',
        syllables: ['KO‘', 'ZA'],
        audio: {
          src: '/audio/stories/tulki-bilan-turna/word-koza.mp3',
          ready: false,
          spokenTextUz: 'ko‘za',
        },
      },
      syllableBuild: {
        targetWord: 'KO‘ZA',
        targetSyllables: ['KO‘', 'ZA'],
        promptUz: 'Bo‘g‘inlarni ketma-ket bosib, so‘zni yig‘:',
        bubbles: [
          {
            id: 'bub-ko-ap',
            text: 'KO‘',
            audio: {
              src: '/audio/stories/tulki-bilan-turna/syl-ko-ap.mp3',
              ready: false,
              spokenTextUz: 'ko‘',
            },
          },
          {
            id: 'bub-za',
            text: 'ZA',
            audio: {
              src: '/audio/syl_za.mp3',
              ready: true,
              spokenTextUz: 'za',
            },
          },
          {
            id: 'bub-la',
            text: 'LA',
            audio: {
              src: '/audio/syl_la.mp3',
              ready: true,
              spokenTextUz: 'la',
            },
          },
        ],
        wrongHintUz: 'Yaqin kelding! Bu pufakcha kerak emas — qolgan bo‘g‘inlarni sinab ko‘r.',
        wrongOrderHintUz: 'Barakalla, lekin avval birinchi bo‘g‘inni bosamiz: KO‘.',
        softRevealHintUz: 'Yorug‘ ko‘rsatilgan bo‘g‘inni bosib ko‘r — sen albatta topasan!',
        completedMessageUz: 'Barakalla! Sen KO‘ + ZA = KO‘ZA so‘zini to‘g‘ri yig‘ding!',
      },
    },
    {
      id: 'page-4',
      pageNumber: 4,
      kind: 'choice_image',
      chapterTitleUz: 'Tulki xatosini tushundi',
      illustration: {
        src: '/images/stories/tulki-bilan-turna/page-4.webp',
        ready: false,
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
        src: '/audio/stories/tulki-bilan-turna/page-4.mp3',
        ready: false,
      },
      highlightWord: {
        word: 'OCH',
        audio: {
          src: '/audio/stories/tulki-bilan-turna/word-och.mp3',
          ready: false,
          spokenTextUz: 'och',
        },
      },
      question: {
        promptUz: 'Nima uchun Turna kecha Tulkining uyida ovqat yeya olmadi?',
        promptAudio: {
          src: '/audio/stories/tulki-bilan-turna/q-4.mp3',
          ready: false,
        },
        hintReferenceImage: PAGE_2_ILLUSTRATION,
        hintReferenceCaptionUz: '2-sahifani esla: osh keng, yassi likopchaga suzilgan edi.',
        options: [
          {
            id: 'opt-plate',
            labelUz: 'Likopcha yassi, tumshug‘i uzun edi',
            isCorrect: true,
            image: {
              src: '/images/stories/tulki-bilan-turna/opt-plate.webp',
              ready: false,
              altUz: 'Yassi likopcha va uzun tumshuq',
              sceneTitleUz: 'Yassi likopcha',
              sceneHintUz: 'Uzun tumshuqqa noqulay',
              accentTone: 'emerald',
            },
          },
          {
            id: 'opt-cold',
            labelUz: 'Osh juda sovuq edi',
            isCorrect: false,
            image: {
              src: '/images/stories/tulki-bilan-turna/opt-cold.webp',
              ready: false,
              altUz: 'Sovuq osh rasmi',
              sceneTitleUz: 'Sovuq osh',
              sceneHintUz: 'Bu sabab emas',
              accentTone: 'sky',
            },
            wrongHintUz:
              'Osh issiq va mazali edi! 2-sahifa rasmiga qara — idish qanday shaklda edi?',
          },
          {
            id: 'opt-sleepy',
            labelUz: 'Turnaning uyqusi kelgan edi',
            isCorrect: false,
            image: {
              src: '/images/stories/tulki-bilan-turna/opt-sleepy.webp',
              ready: false,
              altUz: 'Uyqusi kelgan qush rasmi',
              sceneTitleUz: 'Uyqu',
              sceneHintUz: 'Bu sabab emas',
              accentTone: 'amber',
            },
            wrongHintUz:
              'Yo‘q, Turna uxlamoqchi emas edi. 2-sahifani esla: tumshug‘i qanday idishdan yeya olmadi?',
          },
        ],
        softRevealHintUz:
          'To‘g‘ri javob: likopcha yassi, Turnaning tumshug‘i esa uzun edi. Endi oxirgi sahifani o‘qiymiz!',
      },
    },
    {
      id: 'page-5',
      pageNumber: 5,
      kind: 'ending_moral',
      chapterTitleUz: 'Iliq yakun va do‘stlik',
      illustration: {
        src: '/images/stories/tulki-bilan-turna/page-5.webp',
        ready: false,
        fallbackSrc: '/images/words/tulki.webp',
        fallbackFit: 'contain',
        altUz: 'Tulki bilan Turna kechirim so‘rab do‘stlashdi',
        sceneTitleUz: 'Qalin do‘stlar',
        sceneHintUz: 'Ular bir-birini hurmat qilib do‘st bo‘lishdi.',
        accentTone: 'emerald',
      },
      paragraphsUz: [
        'Tulki uyalib: «Kechir meni, Turna! Bundan buyon seni ham o‘ylab ish tutaman», debdi.',
        'Turna tabassum qilib kechiribdi. Shu kundan boshlab ikkalasi bir-birini hurmat qiladigan qalin do‘st bo‘lishibdi.',
      ],
      narrationAudio: {
        src: '/audio/stories/tulki-bilan-turna/page-5.mp3',
        ready: false,
      },
      highlightWord: {
        word: 'DO‘ST',
        audio: {
          src: '/audio/stories/tulki-bilan-turna/word-dost.mp3',
          ready: false,
          spokenTextUz: 'do‘st',
        },
      },
      ending: {
        moralTitleUz: 'Qissadan hissa',
        moralTextUz:
          'Do‘stimizga qanday muomala qilsak, o‘zimizga ham shunday qaytadi. Mehmonni doim unga qulay va mehr bilan kutib olish kerak.',
        proverbUz: '«Nima eksang — shuni o‘rasan.»',
        parentPromptTitleUz: 'Ota-ona bilan 1 daqiqa',
        parentQuestionUz:
          'Agar sen Turnaning o‘rnida bo‘lganingda, Tulkiga nima degan bo‘larding? Do‘stingni qanday mehmon qilarding?',
      },
    },
  ],
};
