# SPEC_2.5A — «O‘yinlar va Qiziqish» Spetsifikatsiyasi

> **Holat:** 0-qadam (Spec + Asset tayyorgarligi)
> **Branch:** `docs/2.5a-games-spec` (PR #9 / `48d4d2d` dan keyin)
> **Asosiy maqsad:** Yadro pedagogika va backend limitlarini buzmasdan, 5–7 yoshli bolalar uchun **3 ta mustaqil o‘yin qobig‘i (Game Shell)**, **10 daqiqalik yumshoq chegara (Soft Cap)** siyosati va **14 ta `.webp` vizual asset** rejasini real kod bazasiga 100% mos holda belgilash.

---

## 1. Real Kod Bazasi Inventari (O‘zgartirishsiz Tekshirildi)

| Qatlam / Fayl | Real holat va asosiy kontraktlar | 2.5-A da roli |
| :--- | :--- | :--- |
| `src/components/LessonPlayer.tsx` | ~3394 qator. `buildInterleavedSessionQueue(sessionItems)` orqali `wordPhase: 'stage1_build' \| 'stage2_spotlight' \| 'exam' \| 'word_done'` fazalarini boshqaradi. `stage1_build` da `buildGameMode = getStage1GameMode(...)`. Yakuniy natija `onWordCompleted(WordAttemptReport)` orqali qaytadi. | Og‘ir o‘yin kodi bu faylga **tiqilmaydi** — faqat mustaqil `src/components/games/*` qobiqlariga yo‘naltiriladi. |
| `src/data/curriculum.ts` | `DYNAMIC_WORD_POOL`: **138 ta element** (1-olam: `24`, 2-olam: `27`, 3-olam: `35`, 4-olam: `26`, 5-olam: `26` ta gap). Jami **112 ta so‘z + 26 ta gap**, shundan **13 ta 1 bo‘g‘inli so‘z** (`NON`, `KRAN`, `SUT`, `TUZ`, `STUL`, `SHAR`, `G‘OZ`, `TONG`, `FIL`, `XAT`, `QOR`, `SUV`, `TOSH`), **99 ta 2–4 bo‘g‘inli so‘z**. `WordPoolItem` maydonlari: `id`, `worldId`, `kind`, `text`, `parts`, `syllables`, `letters`, `emoji`, `image`, `distractorEmojis`, `distractorParts`, `accept`, `audioSound`. | Barcha 3 o‘yin uchun yagona so‘z, bo‘g‘in, `WORLD_ALLOWED_GRAPHEMES`, rasm va audio manbai. |
| `src/logic/pedagogy.ts` | 4 holat (`new \| assisted \| syllable \| mastered`), `READING_THRESHOLDS` (`maxReactionMsForFluent: 3500`, `masteredBaseMs: 650`, `masteredPerSyllableMs: 450`, `interWordAllowanceMs: 350`, `visualSplitDelayMs: 4500`, `audioHintDelayMs: 8000`, `masteredReviewInitialDays: 3`, `masteredReviewMultiplier: 2.5`), `LIVE_CHILD_STT_THRESHOLDS` (`minSttConfidence: 0.2`), `evaluateReadingAttempt`, `applyWordReadingAttempt`, `computeAverageReadingSpeedSec(recentReadingTimesMs)`. | O‘qish baholashi va Zukko Bot adaptiv tezligi (so‘nggi 20 urinish asosida). **O‘zgartirilmaydi.** |
| `src/logic/wordPoolEngine.ts` | `selectAdaptiveSessionWords` (`2:2:1`), `getStage1GameMode`, `getVisualSplitParts`, `getOfflineFallbackEmojiChoices`, `DAILY_LIMIT_OPTIONS = [10, 15, 20]`, `DEFAULT_DAILY_LIMIT_MINUTES = 15`, `evaluateScreenTimeLimit`, `addPracticedSeconds`. | Sessiya so‘zlarini tanlash, oflayn 4-rasmli fallback va kunlik vaqt yagona manbai. **O‘zgartirilmaydi.** |
| `src/logic/scaffoldingTimer.ts` | `createScaffoldingState`, `tickScaffolding`, `pauseScaffoldingForSpeech`, `resumeScaffoldingAfterFalseStart`, `markScaffoldingAudioHint`, `computeReadingDurations`. | «Harflar poyezdi» bekatidagi 3 bosqichli yumshoq yordam taymeri. **O‘zgartirilmaydi.** |
| `src/logic/sttValidator.ts` | `PHONETIC_PAIRS`, `KNOWN_WORD_LEXICON`, `validateSttReading` (`accepted \| silence \| low_confidence \| word_collision \| mismatch`, `cadence: fluent \| syllable \| spelled_out`), `<= 4` grafema qoidasi. | STT tekshiruvi va «Zukko adashdi» da to‘qnashuv himoyasi. **O‘zgartirilmaydi.** |
| `src/logic/optionShuffle.ts` | `fisherYatesShuffle`, `shuffleOptionsWithAntiStreak`. | Variantlarni ketma-ket bir joyga tushmasdan aralashtirish. **O‘zgartirilmaydi.** |
| `public/images/` | `logo.webp` (`640×410`, ~46.9 KB), `zukko.webp` (`440×512`, ~37.9 KB, VP8X), `worlds/*.webp` (6 ta, `~621–640×506–640`), `words/*.webp` (167 ta, barchasi `512×512` VP8X), `emoji/*.svg` (121 ta fallback). | Mavjud uslub va proporsiya etaloni (`zukko.webp`). |
| `public/audio/` | Jami 528 ta fayl: `193` ta `syl_*.mp3`, `30` ta `letter_*.mp3`, `63` ta `sound_*.mp3`, `126` ta `word_*.mp3`, `27` ta `instr_*.mp3`, `18` ta `fb_*.mp3`, `6` ta `praise_*.mp3`, `5` ta `wrong_*.mp3`. | Faqat oldindan generatsiya qilingan VoiceLab Malika audio + zaruratda `/api/tts`. |
| `api/` | Aniq **8/12** serverless funksiya: `notifications.ts`, `state.ts`, `stt.ts`, `telegram-webhook.ts`, `tts.ts`, `auth/google.ts`, `auth/session.ts`, `auth/telegram.ts`. | Yangi endpoint ochilmaydi (**8/12** qat’iy saqlanadi). |
| Kutubxonalar | `framer-motion` (`^14.14.0`), `lottie-react` (`^3.1.2`), `howler` (`^2.2.4`), `canvas-confetti` (`^1.9.4`). | Yangi og‘ir animatsiya kutubxonasi qo‘shish shart emas. |

---

## 2. Ochiq Tanqid va Yashirin Xavflar

Quyidagi 7 ta arxitektura ziddiyati va yashirin xavf real kod tekshiruvida aniqlandi hamda ularning har biri uchun qat’iy yechim belgilandi:

1. **`getStage1GameMode` daxlsizligi vs `ZukkoMistakeGame` ni `stage1_build` ga ulash:**
   - *Xavf:* `ZukkoMistakeGame` ni qo‘shish uchun `wordPoolEngine.ts` ichidagi `getStage1GameMode` ni tahrirlash yadro daxlsizligi qoidasini va mavjud rotatsiya testlarini buzishi mumkin.
   - *Yechim:* `wordPoolEngine.ts` ga **tegilmaydi**. Uning ustida alohida yupqa router moduli — `src/logic/gameModeRouter.ts` (`pickZukkoMistakeStage1Index`) yaratiladi va faqat ruxsat etilgan so‘z/raund shartlarida `ZukkoMistakeGame` qobig‘ini tanlaydi (5-olam gaplari `sentence_builder` da qoladi).

2. **10 daqiqalik Soft Cap vs `DEFAULT_DAILY_LIMIT_MINUTES = 15` va ikkinchi taymer xavfi:**
   - *Xavf:* `src/logic/wordPoolEngine.ts:271` da `DEFAULT_DAILY_LIMIT_MINUTES = 15` belgilangan va `prelaunchAudit.test.ts:37` (hamda bir nechta boshqa testlar) `15` qiymatini kutadi. Parallel ravishda ikkinchi taymer ochish `state.todayPracticedSeconds` bilan sinxronizatsiya xatosi (drift) keltirib chiqaradi.
   - *Yechim:* Ikkinchi taymer **yaratilmaydi**. `src/logic/softCap.ts` faqat mavjud `state.todayPracticedSeconds` va `state.dailyLimitMinutes` (yagona manba — *single source of truth*) ustida ishlaydigan sof siyosat funksiyasi bo‘ladi. 10 daqiqada (`600s`) `dailyLimitMinutes === 10` bo‘lsa to‘liq `sleep_cap`, `dailyLimitMinutes > 10` (eski/default `15` yoki `20`) bo‘lsa esa bir martalik yumshoq `gentle_nudge` («Biroz dam olamizmi?») beriladi; `PinModal` ortida ota-ona `+5 daqiqa` bugungi bonus bera oladi.

3. **`ZukkoMistakeGame` xato bo‘g‘in audio’si va `/api/tts` byudjeti xavfi:**
   - *Xavf:* Qasddan buzilgan sintetik bo‘g‘in (masalan, `G‘OZ → GOZ`, `TONG → TON`, `KI-TOB → KI-TON`) uchun `public/audio/syl_*.mp3` mavjud bo‘lmasligi mumkin. Har bosilganda `/api/tts` chaqirish kunlik TTS cap ni tez tugatadi va oflaynda jimlik keltiradi.
   - *Yechim:* Xato variant bosilganda **`/api/tts` hech qachon chaqirilmaydi**. Avval statik `/audio/syl_<slug>.mp3` tekshiriladi; agar mavjud bo‘lmasa, farqlanuvchi harfning statik `/audio/sound_<slug>.mp3` yoki `/audio/letter_<slug>.mp3` tovushi chalinadi (yoki 2.5-A 1-qadamda VoiceLab bilan oldindan pre-generatsiya qilinadi).

4. **`360px` mobilda 4 bo‘g‘inli so‘zlar va poyezd kengligi (`overflow-x` xavfi):**
   - *Xavf:* `VE-LO-SI-PED`, `QO‘-ZI-QO-RIN`, `A-SA-LA-RI` kabi 4 bo‘g‘inli so‘zlar lokomotiv + 4 ta vagon bilan yonma-yon qo‘yilsa, `360px` ekranda gorizontal scroll yoki o‘qib bo‘lmaydigan mayda harflar hosil bo‘ladi.
   - *Yechim:* Tashqi konteyner `overflow-x: hidden` (camera viewport) bo‘ladi; 3–4 vagonli so‘zlarda aktiv vagonni markazga oluvchi Framer Motion `x` panning yoki 2 qatorli adaptiv vagon joylashuvi qo‘llanadi. Har bir bo‘g‘in shrifti va tugma hajmi (`>= 56×56px`) saqlanadi.

5. **13 ta 1 bo‘g‘inli so‘zda `distractorParts` kamligi (2 ta):**
   - *Xavf:* `NON`, `KRAN`, `SUT`, `TUZ`, `STUL`, `SHAR`, `G‘OZ`, `TONG`, `FIL`, `XAT`, `QOR`, `SUV`, `TOSH` elementlarida atigi 2 ta `distractorParts` mavjud. 2 variantli savol bola tomonidan shunchaki taxmin qilishga olib keladi.
   - *Yechim:* Deterministik variant generatori (`src/logic/zukkoMistakeEngine.ts`) kamida **3–4 ta** variant yaratadi (1 to‘g‘ri + 2–3 `WORLD_ALLOWED_GRAPHEMES` ichidagi, `KNOWN_WORD_LEXICON` va noqulay shakllar ro‘yxati bilan to‘qnashmaydigan chalg‘ituvchi bo‘lak). Barcha 138 ta element ustidan deterministik Vitest testi yoziladi. Kelgusi VoiceLab audio yozuvlari [`docs/AUDIO_RECORDING_QUEUE.md`](./AUDIO_RECORDING_QUEUE.md) da jamlangan.

6. **`TrainRaceGame` qayta o‘ynalganda Spaced Repetition buzilish xavfi:**
   - *Xavf:* Bola «Poyezd poygasi»ni bir kunda 3–4 marta qayta o‘ynasa, `pedagogy.ts` dagi `masteredReviewMultiplier = 2.5` qoidasi orqali bitta so‘zning `reviewIntervalDays` qiymati sun’iy ravishda `3 → 8 → 20 → 50` kunga sakrab ketishi mumkin.
   - *Yechim:* Poyga o‘yinida kuniga bitta so‘zning intervali **maksimal 1 marta** oshiriladi. Bugun allaqachon baholangan yoki `status === 'mastered'` va `nextReviewDate > todayStr` bo‘lgan so‘zlarda faqat yulduzlar va `recentReadingTimesMs` yangilanadi — `reviewIntervalDays` va `nextReviewDate` qotirib qo‘yiladi.

7. **`public/` ichiga manifest/placeholder qo‘yish xavfi:**
   - *Xavf:* `public/images/games/MANIFEST.json` yoki `.gitkeep` qo‘yilsa, Vite uni avtomatik ravishda production `dist/` papkasiga nusxalab yuboradi (keraksiz fayl va potensial info-leak).
   - *Yechim:* Asset manifest `docs/ASSET_MANIFEST_2.5A.json` da saqlanadi. `public/images/games/` papkasi faqat haqiqiy 14 ta `.webp` fayl tayyor bo‘lganda yaratiladi.

---

## 3. Qat’iy Daxlsizlik Qoidalari (Core Invariants)

1. **Yadro pedagogika va logika fayllari o‘zgartirilmaydi:**
   - `src/logic/pedagogy.ts`: `new | assisted | syllable | mastered`, `reactionMs <= 3500`, `articulationMs <= 650 + N * 450` (5-olam gaplari uchun `+350ms`), `mastered` intervallari (`3 kun -> interval * 2.5`).
   - `src/logic/scaffoldingTimer.ts`: `0–4.5s` yaxlit so‘z → `4.5s` bo‘g‘in chizig‘i (`syllable`) → `8.0s` ovozli ishora (`assisted`); bola gapira boshlaganda `pauseScaffoldingForSpeech` taymerni muzlatadi.
   - `src/logic/wordPoolEngine.ts`: `2:2:1` sessiya nisbati, `DEFAULT_DAILY_LIMIT_MINUTES = 15`, `DAILY_LIMIT_OPTIONS = [10, 15, 20]`.
   - `src/logic/optionShuffle.ts`: Fisher–Yates + Anti-Streak.
   - `src/logic/sttValidator.ts`: apostrof `ʻ` (`U+02BB`) normallashtirish; `sh`, `ch`, `ng`, `oʻ`, `gʻ` yagona token; `<= 4` grafemali so‘zlarda Levenshtein o‘rniga faqat `PHONETIC_PAIRS` + `KNOWN_WORD_LEXICON`.
2. **Orqaga moslik (Backward Compatibility):** `AlifboState` va `src/storage/progressStorage.ts` (SHA-256 checksum, JSON Export/Import `<= 512 KB`, `mergeAlifboStates`) o‘zgarganda mavjud foydalanuvchi natijalari **hech qachon** yo‘qolmaydi. Yangi maydonlar (masalan, `parentBonusMinutesToday`) ixtiyoriy (optional) va xavfsiz default bilan kiritiladi.
3. **Ovoz:** Brauzerning standart `window.speechSynthesis` API **taqiqlangan** — faqat pre-generatsiya qilingan `/audio/*.mp3` (VoiceLab Lison v2 — Malika) yoki `/api/tts` ishlatiladi.
4. **O‘yin qobig‘i (Game Shell) prinsipi:** 3 ta yangi o‘yin pedagogik hisob-kitobni o‘zi yozmaydi — mavjud yadro kontraktlaridan (`WordPoolItem`, `AdaptiveSessionWord`, `WordAttemptReport`, `ScaffoldingTimerState`, `SttValidationResult`) foydalanadi.

---

## 4. Serverless Limit (8/12) va STT/TTS Byudjet Himoyasi

- **Vercel Hobby limiti:** `api/` papkasida `_lib/` dan tashqari qat’iy **8/12** serverless funksiya qoladi. Yangi endpoint **ochilmaydi** — mavjud `/api/stt` va `/api/tts` ishlatiladi.
- **Rate-limit va origin tekshiruvlari:** `/api/stt` va `/api/tts` dagi IP/kunlik limitlar, origin tekshiruvi va global kunlik cap olib tashlanmaydi va yumshatilmaydi.
- **STT debounce va cap himoyasi (`LetterTrainGame` + `TrainRaceGame`):**
  - Mikrofon tugmasi bosilgach qayta bosish debounce: **`>= 1200ms`**.
  - Bitta so‘z/bekatda maksimal **3 ta** STT urinish — shundan keyin avtomatik yumshoq yordam / touch-based fallback ochiladi.
- **Yagona Touch-Based Fallback matritsasi (ham `LetterTrainGame`, ham `TrainRaceGame`):**
  | Holat | Aniqlash signali | Qanday reaksiya beriladi |
  | :--- | :--- | :--- |
  | Oflayn | `!navigator.onLine \|\| !aiOnline` | Darhol 4-rasmli tanlov (`getOfflineFallbackEmojiChoices`), `pendingVoiceVerify: true` |
  | Mikrofon rad etilgan | `micPermissionBlocked === true` | Yumshoq tushuntirish audio + 4-rasmli tanlov |
  | Shovqinli xona / jimlik | Ketma-ket `silence` / `low_confidence` (2 urinish) | Bo‘g‘in ajratish + ovozli ishora + «Birga aytamiz» / 4-rasmli tanlov |
  | `/api/stt` `429` yoki terminal xato | `isSttTerminalOrLimitedError(err)` | `consecutiveSttFailures >= STT_FALLBACK_FAILURE_THRESHOLD (2)` → zudlik bilan 4-rasmli fallback |
  | `/api/stt` timeout / tarmoq uzilishi | Ketma-ket `2` ta xato | Bola qotib qolmaydi: 4-rasmli fallback bilan poyezd/poyga davom etadi |

---

## 5. Bolalar Xavfsizligi va 5–7 Yosh Mobil-First UX Qoidalari

1. **Umumiy reyting / leaderboard YO‘Q:** «Poyezd poygasi»da ham boshqa bolalar bilan taqqoslash yo‘q — faqat bolaning o‘z tezligiga moslashuvchi do‘stona Zukko Bot.
2. **Bosimli taymer va qizil «X» jarimasi YO‘Q:** Qizil sanoq, salbiy ovoz yoki «Yutqazding» ekrani bo‘lmaydi; xatoda iliq tebranish, yumshoq signal va dalda beriladi.
3. **360px mobil-first:** `<= 640px` (xususan `360px`) ekranlarda gorizontal scroll (`overflow-x`) va ortiqcha vertikal scroll chiqmaydi.
4. **Touch target:** Barcha interaktiv tugmalar kamida **`>= 56×56px`** (asosiy mikrofon tugmasi `>= 64×64px`).
5. **Spatial Predictability (Bir xil ekran koordinatasi):** Barcha 3 o‘yinda asosiy boshqaruv elementlari umumiy `GameShellHud.tsx` orqali qat’iy bir xil joyda turadi:
   - **Yuqori chap:** Chiqish (`CloseIcon`, `56×56px`)
   - **Yuqori markaz:** Progress paneli
   - **Yuqori o‘ng:** Qadam/yulduz ko‘rsatkichi + Qayta eshitish (`Volume2`, `56×56px`)
   - **Pastki markaz (Thumb Zone):** Asosiy harakat tugmasi (Mikrofon yoki «Tekshirish», `min-height: 56px`)
6. **No Split-Attention (Diqqatni bo‘lmaslik):** Bola so‘zni o‘qiyotgan yoki mikrofon yozayotgan (`isRecording === true` yoki faol o‘qish holati) paytda yon-atrofdagi fon harakati, poyezd tutuni, vagon tebranishi va Zukko Bot harakati **to‘xtatiladi**. `prefers-reduced-motion` har doim hurmat qilinadi.
7. **Brend ranglari va shriftlar:** Iliq krem (`#FFFBF2`), apelsin (`#F97316`), zumrad yashil (`#059669`), sariq (`#FBBF24`), to‘q teal (`#134E4A`); **Fredoka + Nunito**.
8. **Ota-ona qulfi:** Chegara o‘zgartirish, `+5 daqiqa` bonus va boshqa ota-ona amallari faqat `PinModal` ortida.

---

## 6. Vizual Qoida va Zukko Uslub Birligi

- Poyezd, vagon, tulki va fonlar uchun kod ichida qo‘lbola inline `<svg>` chizilmaydi — faqat `public/images/games/*.webp` assetlar + **Framer Motion** / **Lottie** ishlatiladi.
- **Zukko qahramon birligi:** Barcha 5 ta `zukko-*.webp` fayl (`zukko-conductor`, `zukko-listening`, `zukko-confused`, `zukko-celebrate`, `zukko-sleepy`) mavjud `public/images/zukko.webp` (`440×512`) qahramonining uslubi, rang palitrasi, chiziq qalinligi va bosh/tana proporsiyasiga **100% mos** bo‘lishi shart.

---

## 7. Arxitektura va Integratsiya Nuqtalari (Game Shell)

`LessonPlayer.tsx` (~3394 qator) ichiga og‘ir kod tiqilmaydi. Barcha yangi o‘yinlar `src/components/games/` ostida mustaqil Game Shell sifatida joylashadi:

- `src/components/games/GameShellHud.tsx` — bir xil koordinatali HUD (chiqish, progress, qayta eshitish, yulduz).
- `src/components/games/LetterTrainGame.tsx` — 1-o‘yin («Harflar poyezdi»).
- `src/components/games/TrainRaceGame.tsx` — 2-o‘yin («Poyezd poygasi»).
- `src/components/games/ZukkoMistakeGame.tsx` — 3-o‘yin («Zukko adashdi — Xatoni top!»).
- `src/logic/gameModeRouter.ts` — `getStage1GameMode` ga tegmasdan `ZukkoMistakeGame` ni ulaydigan router.
- `src/logic/zukkoMistakeEngine.ts` — «Xatoni top!» va «Tovush sehrgari» rejimli 3–4 variantli deterministik dvigatel.
- `src/logic/softCap.ts` — yagona vaqt manbai ustidagi yumshoq chegara siyosati.
- `src/logic/raceBotAdapter.ts` — adaptiv Zukko Bot tezligi + 2 xatoda oson so‘z + spaced repetition himoyasi.

```mermaid
flowchart TD
    Home["ChildHome / Dars Boshlash"] --> SoftCapCheck["softCap.ts (yagona manba: todayPracticedSeconds)"]
    SoftCapCheck -->|"sleep_cap / gentle_nudge"| SleepView["Dam olish ekrani (zukko-sleepy.webp + PinModal)"]
    SoftCapCheck -->|"allow"| Lesson["LessonPlayer (yadro orkestrator)"]
    SoftCapCheck -->|"alohida rejim"| TrainStandalone["LetterTrainGame (src/components/games/)"]
    SoftCapCheck -->|"alohida 5-so‘zlik sprint"| RaceStandalone["TrainRaceGame (src/components/games/)"]

    Lesson -->|"stage1_build"| Router["gameModeRouter.ts"]
    Router -->|"mavjud rejimlar"| CoreModes["word_hunter / constructor / bubbles / sentence_builder"]
    Router -->|"ovozsiz mashq (so‘zlar)"| MistakeShell["ZukkoMistakeGame (src/components/games/)"]

    Lesson -->|"exam (ovozli qobiq)"| TrainExam["LetterTrainGame (ovozli o‘qish)"]
    Lesson -->|"dars finali (bonus sprint)"| RaceFinal["TrainRaceGame (5 so‘zlik sprint)"]

    TrainStandalone --> Core["Yadro: pedagogy + scaffoldingTimer + sttValidator + wordPoolEngine"]
    TrainExam --> Core
    RaceStandalone --> Core
    RaceFinal --> Core
    MistakeShell --> Core
```

---

## 8. 3 ta O‘yin va Soft Cap Batafsil Spetsifikatsiyasi

### 8.1 «Harflar poyezdi» (`LetterTrainGame.tsx`)
- **Integratsiya:** `exam` bosqichidagi ovozli o‘qish qobig‘i yoki `ChildHome` dan alohida «Harflar poyezdi» rejimi. Har bir yakunlangan so‘z `WordAttemptReport` qaytaradi.
- **So‘z turlari va edge-case’lar:**
  - *2–3 bo‘g‘inli so‘zlar:* har bir bo‘g‘in 1 vagon (`getVisualSplitParts(item)`).
  - *13 ta 1 bo‘g‘inli so‘z (`NON`, `KRAN`, `SUT`, `TUZ`, `STUL`, `SHAR`, `G‘OZ`, `TONG`, `FIL`, `XAT`, `QOR`, `SUV`, `TOSH`):* `item.parts` (2 vagon, masalan `NO + N`, `TO + NG`) bilan yuradi.
  - *4 bo‘g‘inli so‘zlar (`VE-LO-SI-PED`, `QO‘-ZI-QO-RIN`, `A-SA-LA-RI`):* `360px` mobilda `overflow: hidden` kamera viewport + Framer Motion `x` panning (yoki 2 qatorli adaptiv vagon) ishlatiladi.
  - *26 ta 5-olam gapi (`kind === 'sentence'`):* har bir so‘z 1 vagon (`item.parts`, 2–4 vagon) sifatida qisqa so‘z kartalarida ko‘rsatiladi; `+350ms` inter-word allowance `pedagogy.ts` dan olinadi.
- **Jarayon:** Poyezd bekatga (`train-station.webp`) kelib to‘xtaydi → `zukko-listening.webp` bilan STT kutadi → muvaffaqiyatda `zukko-celebrate.webp` va poyezd keyingi bekatga yuradi.
- **3 bosqichli yumshoq yordam (`scaffoldingTimer.ts`):**
  1. `0–4.5s`: yaxlit so‘z vagon ustida ko‘rinadi (`usedVisualSplit = false`).
  2. `4.5s`: vagonlar bo‘g‘in chizig‘i bilan ajralib yoritiladi (`usedVisualSplit = true`).
  3. `8.0s` (yoki 2 ta muvaffaqiyatsiz urinishdan so‘ng): ovozli ishora va «Birga aytamiz» tugmasi ochiladi (`playWordItemAudio`, `usedAudioHint = true`). Bola gapira boshlaganda taymer `pauseScaffoldingForSpeech` bilan muzlaydi; poyezd tutuni va fon harakati to‘xtaydi (*no split-attention*).
- **Zaxira yo‘li:** Oflayn, mikrofon rad etilishi, shovqin, `429`, timeout yoki 3 ta STT urinishdan so‘ng 4-rasmli touch-based fallback (`getOfflineFallbackEmojiChoices`).

### 8.2 «Poyezd poygasi» (`TrainRaceGame.tsx`)
- **Integratsiya:** 5 so‘zlik tezkor sprint bo‘lgani uchun bitta so‘zlik `stage1_build` ga **emas**, dars finali (bonus sprint) yoki `ChildHome` dagi alohida rejim sifatida ulanadi.
- **So‘z turlari va edge-case’lar:**
  - Faqat **`kind === 'word'`** (1–4-olam, 112 ta so‘z) kiritiladi.
  - 26 ta 5-olam gapi (`kind === 'sentence'`) poyga sprintidan **chiqariladi** (uzun gaplar sprint ritmini buzadi).
  - 13 ta 1 bo‘g‘inli so‘z va 4 bo‘g‘inli so‘zlar `LetterTrainGame` bilan bir xil ixcham karta/vagon qoidasida ko‘rsatiladi.
- **Adaptiv Zukko Bot (`src/logic/raceBotAdapter.ts`):**
  - Tezlik manbai: `computeAverageReadingSpeedSec(state.recentReadingTimesMs)` (ma’lumot bo‘lmasa xavfsiz default `4.5s/so‘z`).
  - Zukko tezligi bolaning o‘rtacha tezligining **`0.85x–0.95x`** oralig‘ida yumshoq moslashadi.
  - *Rubber-band chegarasi:* Zukko Bot hech qachon boladan `1.5` bekatdan ortiq uzoqlashmaydi va 5-bekat marra oldida (`race-finish-arch.webp`) bolani kutadi.
  - *No split-attention:* Bola mikrofonga gapirayotganda (`isRecording === true`) Zukko poyezdi harakati pauza qilinadi.
  - *Natija ekrani:* «Yutqazding» yo‘q — «Ikkalangiz ham marraga yetdingiz!» (`zukko-celebrate.webp`).
- **2 xatoda oson so‘z himoyasi (Frustration Shield):**
  - Ketma-ket 2 ta `mismatch`/`try_again` bo‘lsa, navbatdagi bekatda `wordProgressMap` dagi `mastered` yoki `syllables.length <= 2` bo‘lgan tanish/oson so‘z beriladi (yadro `wordPoolEngine.ts` o‘zgarmaydi).
- **Spaced Repetition himoyasi:**
  - Bir kalendar kunda bitta so‘zning `reviewIntervalDays` va `nextReviewDate` qiymati **maksimal 1 marta** yangilanadi.
  - Agar so‘z `status === 'mastered'` va `nextReviewDate > todayStr` bo‘lsa (yoki bugun allaqachon baholangan bo‘lsa), poygada u faqat yulduz va `recentReadingTimesMs` ni yangilaydi; `reviewIntervalDays` oshirilmaydi.
  - `assisted`, `syllable` yoki due (`nextReviewDate <= todayStr`) so‘zlar halol `evaluateReadingAttempt` orqali baholanishi mumkin.
- **Zaxira yo‘li:** Oflayn, mikrofon rad etilishi, shovqin, `429`, timeout yoki 3 STT urinishda 4-rasmli touch-based fallback bilan poyga qotib qolmasdan davom etadi (`pendingVoiceVerify: true`).

### 8.3 «Zukko adashdi — Xatoni top!» (`ZukkoMistakeGame.tsx`)
- **Integratsiya:** `stage1_build` qatorida ovozsiz dam olish mashqi (`src/logic/gameModeRouter.ts` orqali). Mikrofon va `/api/stt` ishlatilmaydi — oflaynda **100%** ishlaydi.
- **So‘z turlari va edge-case’lar:**
  - *99 ta 2–4 bo‘g‘inli so‘z (`kind === 'word'`, `syllables.length >= 2`):* bo‘g‘in va grafema xatolari ishlatiladi.
  - *13 ta 1 bo‘g‘inli so‘z (`NON`, `KRAN`, `SUT`, `TUZ`, `STUL`, `SHAR`, `G‘OZ`, `TONG`, `FIL`, `XAT`, `QOR`, `SUV`, `TOSH`):* `item.parts` (2 bo‘lak) darajasida grafema juftliklari va fonetik almashtirish orqali ishlaydi (masalan, `G‘OZ → GOZ`, `SHAR → SAR`, `TONG → TON`, `SUV → SUF`).
  - *26 ta 5-olam gapi (`kind === 'sentence'`):* bu o‘yindan **chiqariladi** (`sentence_builder` da qoladi), chunki gap ichida bitta xato bo‘g‘in izlash 5–7 yoshli bola uchun ortiqcha kognitiv yuk.
- **5 turdagi xato generatori (`src/logic/zukkoMistakeEngine.ts`):**
  1. **Bo‘g‘in xatosi:** `distractorParts` yoki bir xil uzunlikdagi o‘rganilgan bo‘g‘in (`KI-TOB` → `KI-TON`).
  2. **`o / oʻ` juftligi:** `U+02BB` normallashtirish bilan `oʻ ↔ o`.
  3. **`g / gʻ` juftligi:** `gʻ ↔ g`.
  4. **`s / sh` va `ch / j` juftliklari:** `MULTI_CHAR_GRAPHEMES` yagona token sifatida almashtiriladi.
  5. **Fonetik tovush almashtirish:** `PHONETIC_PAIRS` asosida (`b/p`, `d/t`, `k/q`, `h/x`, `r/l`, `n/m`).
- **Xavfsizlik va anti-taxmin qoidalari:**
  - Yasalgan xato so‘z **hech qachon** `KNOWN_WORD_LEXICON` ichidagi boshqa haqiqiy o‘zbek so‘zi bilan to‘qnashmaydi.
  - Barcha xato va chalg‘ituvchi bo‘laklar faqat `WORLD_ALLOWED_GRAPHEMES[item.worldId]` doirasida qoladi.
  - **Kamida 3–4 ta variant** ko‘rsatiladi (`2` variantli taxmin qat’iyan taqiqlanadi); `shuffleOptionsWithAntiStreak` bilan aralashtiriladi.
  - **Audio feedback:** Xato variant bosilganda o‘sha bo‘g‘inning statik `/audio/syl_<slug>.mp3` tovushi (yo‘q bo‘lsa farqlanuvchi harfning `/audio/sound_<slug>.mp3` yoki `/audio/letter_<slug>.mp3`) chalinadi + yumshoq tushuntiruvchi signal (`/api/tts` chaqirilmaydi). Topilganda `zukko-celebrate.webp` + `playWordItemAudio(item)`.
- **Majburiy test:** Kelajakdagi Vitest testi `DYNAMIC_WORD_POOL` ning barcha **138 ta** elementini (112 so‘zda deterministik xato/variant/leksikon/olam-grafema validatsiyasi + 26 gapda to‘g‘ri filtrlanish) 100% tekshiradi.

### 8.4 10 Daqiqalik Yumshoq Chegara (Soft Cap — `src/logic/softCap.ts`)
- **Single Source of Truth:** Yangi taymer va soniya hisoblagichi **yaratilmaydi**. `App.tsx` dagi mavjud `addPracticedSeconds` (har `5s` da `document.visibilityState === 'visible'` bo‘lganda `state.todayPracticedSeconds` ga qo‘shadi) va `evaluateScreenTimeLimit` yagona manba bo‘lib qoladi.
- **`DEFAULT_DAILY_LIMIT_MINUTES = 15` bilan muvofiqlashuv:**
  - `src/logic/wordPoolEngine.ts` (`DEFAULT_DAILY_LIMIT_MINUTES = 15`, `DAILY_LIMIT_OPTIONS = [10, 15, 20]`) va `prelaunchAudit.test.ts` ga **tegilmaydi**.
  - `evaluateSoftCapPolicy({ practicedSeconds, dailyLimitMinutes, parentBonusMinutesToday, isMidExercise, nudgeDismissedToday })` sof siyosati:
    - `SOFT_CAP_CHECKPOINT_MINUTES = 10` (`600s`).
    - Agar `dailyLimitMinutes === 10`: `600s` (yoki `600 + bonus`) da to‘liq `sleep_cap`.
    - Agar `dailyLimitMinutes > 10` (eski yoki default `15` / `20`): `600s` da bir martalik yumshoq **`gentle_nudge`** («10 daqiqa o‘qiding — Zukko biroz dam olsinmi?»), to‘liq **`sleep_cap`** esa `(dailyLimitMinutes + parentBonusMinutesToday) * 60` da chiqadi.
  - `ParentCorner` va yangi foydalanuvchi so‘rovnomasida **`10 daqiqa (Tavsiya)`** yorlig‘i ko‘rsatiladi; eski foydalanuvchilarning saqlangan `dailyLimitMinutes` qiymati yo‘qolmaydi.
- **Joriy mashqni kesmaslik:** `isMidExercise === true` bo‘lsa `action: 'defer_until_round_end'` qaytariladi. Faqat joriy so‘z/raund tugaganda (`Victory` ekrani yoki yangi o‘yin boshlashdan oldin) `zukko-sleepy.webp` bilan ko‘rsatiladi.
- **Ota-ona sozlamasi (`PinModal` ortida):** Ota-ona PIN kiritib kunlik chegarani (`10 / 15 / 20` daqiqa) o‘zgartirishi yoki bugun uchun **`+5 daqiqa`** (`parentBonusMinutesToday += 5`; kalendar sana oldinga o‘zgarganda nolga tushadi) ruxsat berishi mumkin.

---

## 9. Asset Manifest Ro‘yxati (14 ta `.webp` Fayl)

> Mashina o‘qiy oladigan manifest: [`docs/ASSET_MANIFEST_2.5A.json`](./ASSET_MANIFEST_2.5A.json) (`public/` ichida **saqlanmaydi**, shuning uchun Vite uni `dist/` ga ko‘chirmaydi).
> Maqsadli joy: `public/images/games/*.webp` (haqiqiy fayllar tayyor bo‘lganda yaratiladi).

| # | Fayl (`public/images/games/`) | O‘lcham (px) | Alpha | Maks. hajm | Zukko uslubi | Qayerda ishlatiladi |
| :-: | :--- | :---: | :---: | :---: | :---: | :--- |
| 1 | `train-locomotive.webp` | `512×320` | Ha | 65 KB | — | Harflar poyezdi, Poyezd poygasi (bola poyezdi) |
| 2 | `train-wagon-orange.webp` | `384×256` | Ha | 45 KB | — | Harflar poyezdi (1-bo‘g‘in vagoni, `#F97316`) |
| 3 | `train-wagon-emerald.webp` | `384×256` | Ha | 45 KB | — | Harflar poyezdi (2-bo‘g‘in vagoni, `#059669`) |
| 4 | `train-wagon-gold.webp` | `384×256` | Ha | 45 KB | — | Harflar poyezdi (3+/yakun vagoni, `#FBBF24`) |
| 5 | `train-station.webp` | `640×420` | Ha | 75 KB | — | Harflar poyezdi (STT kutish bekati) |
| 6 | `train-track-bg.webp` | `1280×480` | Yo‘q | 95 KB | — | Harflar poyezdi (tabiat + temiryo‘l foni) |
| 7 | `race-locomotive-zukko.webp` | `512×320` | Ha | 65 KB | Mos | Poyezd poygasi (Zukko Bot poyezdi) |
| 8 | `race-finish-arch.webp` | `512×420` | Ha | 65 KB | — | Poyezd poygasi (marra arkasi) |
| 9 | `race-track-bg.webp` | `1280×540` | Yo‘q | 100 KB | — | Poyezd poygasi (ikki yo‘lakli poyga foni) |
| 10 | `zukko-conductor.webp` | `512×512` | Ha | 60 KB | **100% mos** | Harflar poyezdi & Poyga (mashinist Zukko) |
| 11 | `zukko-listening.webp` | `512×512` | Ha | 60 KB | **100% mos** | Bola mikrofonga gapirayotganda tinglayotgan holat |
| 12 | `zukko-confused.webp` | `512×512` | Ha | 60 KB | **100% mos** | Zukko adashdi (hayron/kulimsiragan holat) |
| 13 | `zukko-celebrate.webp` | `512×512` | Ha | 60 KB | **100% mos** | Barcha o‘yinlar (g‘alaba / xato topilganda) |
| 14 | `zukko-sleepy.webp` | `512×512` | Ha | 60 KB | **100% mos** | 10 daqiqalik Soft Cap (dam olish ekrani) |

*Uslub etaloni:* `public/images/zukko.webp` (`440×512`, VP8X, 37.9 KB).

---

## 10. Bosqichma-bosqich Amalga Oshirish va Qabul Mezonlari

| Qadam | Tarkib | Majburiy test / qabul mezoni |
| :---: | :--- | :--- |
| **0 (shu hujjat)** | `docs/SPEC_2.5A.md` + `docs/ASSET_MANIFEST_2.5A.json` | JSON valid, `dist/` ga tushmaydi, `typecheck`, `test`, `build`, `check:release` yashil, `api/` = 8/12. |
| **1** | 14 ta `.webp` asset yaratish (`public/images/games/`) + zarur audio tekshiruvi | Barcha 14 fayl VP8/VP8X/VP8L, hajmi limit ichida, `zukko-*.webp` uslubi mos, `visualCoverage.test.ts` yangilanib o‘tadi. |
| **2** | Sof logika modullari: `softCap.ts`, `zukkoMistakeEngine.ts`, `trainRaceEngine.ts`, `gameModeRouter.ts` | TDD Vitest testlar: barcha **138 ta** `DYNAMIC_WORD_POOL` elementi validatsiyasi, `KNOWN_WORD_LEXICON` 0 to‘qnashuv, `WORLD_ALLOWED_GRAPHEMES` 100%, 3–4 variant, `softCap` single source of truth, spaced repetition kunlik limit = 1. |
| **3** | UI Game Shell komponentlari: `GameShellHud.tsx`, `ZukkoMistakeGame.tsx`, `LetterTrainGame.tsx`, `TrainRaceGame.tsx` | Inline `<svg>` yo‘q (poyezd/vagon/tulki/fon), `360px` da `overflow-x` yo‘q, tugmalar `>= 56×56px`, spatial predictability, no split-attention, barcha fallback yo‘llar ishlaydi. |
| **4** | Integratsiya, to‘liq audit va QA | `LessonPlayer.tsx` minimal o‘zgarish, `PinModal` ortida `+5 daqiqa`, barcha 4 tekshiruv yashil, `api/` = 8/12, mobil qo‘lda tekshiruv. |
