# VoiceLab (Lison v2 — Malika) Audio Yozib Olish Navbati

> **Maqsad:** Barcha fonetik qayta yozilishi kerak bo‘lgan va kelgusi Game Shell (2.5-A) uchun yangi yoziladigan statik `/audio/*.mp3` fayllarni bitta yagona jadvalda saqlash.
> **Ovoz modeli:** VoiceLab `lison-v2` — **Malika** (o‘zbekcha, iliq bolalar ohangi).
> **Kod manbai:** `src/utils/audioRecorder.ts` (`GAME_SHELL_VOICE_SLOTS`, `resolveSyllableAudioCandidates`).

---

## Yagona Audio Qarz Jadvali (Jami: 26 ta fayl)

| # | Fayl (`public/audio/`) | Holat | Qayerda ishlatiladi | Hozirgi fallback / routing | Malika uchun matn (skript) | Sabab / QA izohi | Ustuvorlik |
| :-: | :--- | :--- | :--- | :--- | :--- | :--- | :---: |
| 1 | `syl_qo.mp3` | Mavjud — qayta yozish | Bo‘g‘in pufakchalari, Konstruktor, `ZukkoMistakeGame` | Hozirgi `syl_qo.mp3` (`ZukkoMistakeGame` da past ustuvorlik) | `qo` (aniq qisqa «qo» bo‘g‘ini) | Handoff ro‘yxati — `o / oʻ` kontrastida aniq eshitilishini tasdiqlang | **P1** |
| 2 | `syl_qo_ap.mp3` | Mavjud — qayta yozish | `QO‘-ZI-QO-RIN` va `o / oʻ` kontrastli mashqlar | Hozirgi `syl_qo_ap.mp3` (`ZukkoMistakeGame` da past ustuvorlik) | `qoʻ` (aniq «qoʻ» bo‘g‘ini, `qo` dan yaqqol farqli) | Handoff ro‘yxati — `qo` bilan adashib ketmasligi uchun qayta yozish | **P1** |
| 3 | `syl_mon.mp3` | Mavjud — qayta yozish | `LI-MON`, `KA-MON`, `SHIR-MON`, ko‘plab distraktorlar | Hozirgi `syl_mon.mp3` (`ZukkoMistakeGame` da past ustuvorlik) | `mon` (aniq «mon» bo‘g‘ini) | Handoff ro‘yxati — eng ko‘p ishlatiladigan bo‘g‘inlardan biri, talaffuzini tasdiqlang | **P1** |
| 4 | `instr_mistake_intro.mp3` | Yo‘q — yangi | `ZukkoMistakeGame` (raund/sprint boshlanishi) | `null` → joriy so‘z statik audiosi (`recorded: false`) | `Voy, Zukko adashib qoldi! Rasmga qara va to‘g‘ri bo‘g‘in yoki harfni topib, Zukkoga yordam ber!` | 2.5-A 3-o‘yin kirish yo‘riqnomasi (noto‘g‘ri konstruktor fallbacki olib tashlandi) | **P1** |
| 5 | `instr_mistake_fixed.mp3` | Yo‘q — yangi | `ZukkoMistakeGame` (xato tuzatilganda) | `praise_2.mp3` (`recorded: false`) | `Barakalla! Zukkoning xatosini tuzatding!` | 2.5-A 3-o‘yin muvaffaqiyat daldasi | **P1** |
| 6 | `instr_mistake_victory.mp3` | Yo‘q — yangi | `ZukkoMistakeGame` (5 raundlik sprint yakuni) | `praise_round_complete.mp3` (`recorded: false`) | `Ofarin! Bugun Zukkoga barcha xatolarni topishga yordam berding!` | 2.5-A 3-o‘yin g‘alaba ekrani | **P1** |
| 7 | `instr_race_intro.mp3` | Yo‘q — yangi | `TrainRaceGame` (poyga boshlanishi) | `instr_stage3_exam_voice_word.mp3` (`recorded: false`) | `Poyezd poygasiga xush kelibsan! Har bir so‘zni ovoz chiqarib o‘qi — shunda poyezding tezlab marraga uchadi!` | 2.5-A 2-o‘yin kirish yo‘riqnomasi | **P2** |
| 8 | `instr_race_victory.mp3` | Yo‘q — yangi | `TrainRaceGame` (marra ekrani) | `praise_round_complete.mp3` (`recorded: false`) | `Barakalla! Ikkalangiz ham marraga a’lo darajada yetib keldingiz!` | 2.5-A 2-o‘yin yakuniy tabrik | **P2** |
| 9 | `instr_softcap_sleepy.mp3` | Yo‘q — yangi | `SoftCapModal` (10 daqiqalik dam olish ekrani) | `instr_home_sleep.mp3` (`recorded: false`) | `Zukko biroz charchadi. Bugun ajoyib o‘qiding — endi ko‘zlarimiz biroz dam olsin!` | 2.5-A Soft Cap iliq dam olish xabari | **P2** |
| 10 | `syl_r.mp3` | Mavjud — qayta yozish | `R` bo‘g‘in/harf kartalari | `resolveSyllableAudioCandidates('R')` → `/audio/sound_r.mp3` | `r` (qisqa fonetik «rrrr», «Er» emas) | QA auditi: hozirgi fayl alifbo nomi («Er.») bo‘lib chiqqan (`audioRecorder.ts:900`) | **P2** |
| 11 | `syl_l.mp3` | Mavjud — qayta yozish | `L` bo‘g‘in/harf kartalari | `resolveSyllableAudioCandidates('L')` → `/audio/sound_l.mp3` | `l` (qisqa fonetik «l», «El» emas) | QA auditi: hozirgi fayl alifbo nomi («El.») bo‘lib chiqqan (`audioRecorder.ts:898`) | **P2** |
| 12 | `letter_l.mp3` | Mavjud — qayta yozish | Alifbo kartasi (`L — Lola`) | `resolveLetterRecallAudioSequence('L')` → `sound_l.mp3` + `letter_l.mp3` | `L. Lola.` (boshidagi «L» yutilmasdan aniq) | QA auditi: boshidagi «L.» tovushi yutilib qolgan (`audioRecorder.ts:899`) | **P2** |
| 13 | `sound_r.mp3` | Mavjud — qayta yozish | Alifbo va pufakchalar (`R` tovushi) | Hozirgi `sound_r.mp3` ishlatilmoqda | `rrrr` (toza titroq fonetik «r», ortiqcha shovqinsiz) | Handoff ro‘yxati — inson/Malika etalon yozuvini tasdiqlang | **P3** |
| 14 | `letter_r.mp3` | Mavjud — qayta yozish | Alifbo kartasi (`R — Ro‘mol`) | Hozirgi `letter_r.mp3` ishlatilmoqda | `R. Ro‘mol.` | Handoff ro‘yxati — «R» talaffuzi va pauzasini tasdiqlang | **P3** |
| 15 | `hub_game_race.mp3` | Yo‘q — yangi | `GamesHubModal` (`Poyezd poygasi` `🔊` tugmasi) | Keshli `/api/tts` (`speakUzbekText`, oflaynda `pop`) | `Poyezd poygasi!` | Child-First O‘yinlar oynasi qisqa ovozli nomi | **P2** |
| 16 | `hub_game_mistake.mp3` | Yo‘q — yangi | `GamesHubModal` (`Xatoni top!` `🔊` tugmasi) | Keshli `/api/tts` (`speakUzbekText`, oflaynda `pop`) | `Xatoni top!` | Child-First O‘yinlar oynasi qisqa ovozli nomi | **P2** |
| 17 | `hub_game_alphabet.mp3` | Yo‘q — yangi | `GamesHubModal` (`Harflar` `🔊` tugmasi) | `/audio/instr_alpha_chart.mp3` | `Harflar!` | Child-First O‘yinlar oynasi qisqa ovozli nomi | **P2** |
| 18 | `instr_memory_intro.mp3` | Yo‘q — yangi | `MemoryMatchGame` (o‘yin boshlanishi) | `null` (jim qoladi, noto‘g‘ri yo‘riqnoma chalinmaydi) | `Keling, xotira juftligini o‘ynaymiz! Kartalarni ochib, har bir so‘zga mos rasmni top!` | 2.5-B-1 4-o‘yin kirish yo‘riqnomasi | **P2** |
| 19 | `instr_memory_victory.mp3` | Yo‘q — yangi | `MemoryMatchGame` (g‘alaba ekrani) | `praise_round_complete.mp3` (`recorded: false`) | `Ofarin! Barcha so‘z va rasm juftliklarini a’lo darajada topding!` | 2.5-B-1 4-o‘yin yakuniy tabrik | **P2** |
| 20 | `hub_game_memory.mp3` | Yo‘q — yangi | `GamesHubModal` (`Xotira juftligi` `🔊` tugmasi) | Keshli `/api/tts` (`speakUzbekText`, oflaynda `pop`) | `Xotira juftligi!` | Child-First O‘yinlar oynasi 4-karta qisqa ovozli nomi | **P2** |
| 21 | `instr_island_intro.mp3` | Yo‘q — yangi | `LetterIslandGame` (o‘yin boshlanishi) | `null` (`recorded: false`) | `Harf orolchasiga xush kelibsan! Harflarni barmog‘ing bilan chiz, tovushlarni top va yangi harflar bilan tanish!` | 2.5-B-2 Harf orolchasi kirish yo‘riqnomasi | **P2** |
| 22 | `instr_island_trace.mp3` | Yo‘q — yangi | `LetterIslandGame` («Harfni chiz» rejimi) | `null` (`recorded: false`) | `Barmog‘ing bilan katta harf ustidan chizib ko‘r!` | 2.5-B-2 TraceCanvas yo‘riqnomasi | **P2** |
| 23 | `instr_island_twins.mp3` | Yo‘q — yangi | `LetterIslandGame` («Egizak tovushlar» rejimi) | `null` (`recorded: false`) | `Quloq sol! Eshitilgan tovushga mos harfni top!` | 2.5-B-2 Egizak tovushlar yo‘riqnomasi | **P2** |
| 24 | `instr_island_bridge.mp3` | Yo‘q — yangi | `LetterIslandGame` («Yangi harf ko‘prigi» rejimi) | `null` (`recorded: false`) | `Qara, eski va yangi harf bir xil tovush beradi! Endi yangi harfni chizib ko‘r!` | 2.5-B-2 Oʻ↔Ö, Gʻ↔Ğ, Sh↔Ş, Ch↔Ç ko‘prigi yo‘riqnomasi | **P2** |
| 25 | `instr_island_victory.mp3` | Yo‘q — yangi | `LetterIslandGame` (g‘alaba ekrani) | `praise_round_complete.mp3` (`recorded: false`) | `Ofarin! Harf orolchasida barcha harflarni a’lo darajada o‘rganding!` | 2.5-B-2 Harf orolchasi yakuniy tabrik | **P2** |
| 26 | `hub_game_island.mp3` | Yo‘q — yangi | `GamesHubModal` (`Harf orolchasi` `🔊` tugmasi) | Keshli `/api/tts` (`speakUzbekText`, oflaynda `pop`) | `Harf orolchasi!` | Child-First O‘yinlar oynasi 5-karta qisqa ovozli nomi | **P2** |

---

## Yangi Yoki Qayta Yozilgan Fayl Qo‘shilganda Tartib

1. VoiceLab (Malika) dan tayyor `.mp3` faylni `public/audio/<fayl>.mp3` manziliga joylashtiring.
2. Agar bu Game Shell sloti bo‘lsa (`instr_race_*`, `instr_softcap_*`, `instr_mistake_*`), `src/utils/audioRecorder.ts` dagi `GAME_SHELL_VOICE_SLOTS[slot].recorded` qiymatini `true` ga o‘zgartiring.
3. Agar `syl_qo`, `syl_qo_ap`, `syl_mon` qayta yozilib tasdiqlansa, `src/logic/zukkoMistakeEngine.ts` dagi `PENDING_RERECORD_SYLLABLE_SLUGS` to‘plamidan olib tashlang.
4. Brauzer keshini yangilash uchun `src/utils/audioRecorder.ts` dagi `STATIC_AUDIO_VERSION` ni 1 ga oshiring.
5. `npm test` ni ishga tushiring (`gameShellAudioSlots.test.ts` fayl mavjudligi va `recorded` bayrog‘i mosligini avtomatik tekshiradi).
