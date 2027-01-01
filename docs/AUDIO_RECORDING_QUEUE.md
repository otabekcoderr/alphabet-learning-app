# VoiceLab (Lison v2 — Malika) Audio Yozib Olish Navbati

> **Maqsad:** Barcha fonetik qayta yozilishi kerak bo‘lgan va Game Shell (2.5-A / 2.5-B) uchun yozilgan statik `/audio/*.mp3` fayllarni bitta yagona jadvalda saqlash.
> **Ovoz modeli:** VoiceLab `lison-v2` — **Malika** (o‘zbekcha, iliq bolalar ohangi).
> **Kod manbai:** `src/utils/audioRecorder.ts` (`GAME_SHELL_VOICE_SLOTS`, `STATIC_AUDIO_VERSION = '235'`, `resolveSyllableAudioCandidates`), `src/components/games/GamesHubModal.tsx`, `src/logic/zukkoMistakeEngine.ts`.
> **Holat (2027-01-01):** Wave 1 + Wave 2 to‘liq yakunlandi — **26 / 26 fayl** `public/audio/` ga haqiqiy MP3 (128 kbps) sifatida joylashtirildi va kodga ulandi.

---

## Yagona Audio Qarz Jadvali (Jami: 26 ta fayl — 26/26 Yopildi ✅)

| # | Fayl (`public/audio/`) | Holat | Qayerda ishlatiladi | Faol routing | Malika uchun matn (skript) | Sabab / QA izohi | Ustuvorlik |
| :-: | :--- | :--- | :--- | :--- | :--- | :--- | :---: |
| 1 | `syl_qo.mp3` | Yozildi ✅ | Bo‘g‘in pufakchalari, Konstruktor, `ZukkoMistakeGame` | `/audio/syl_qo.mp3` (`PENDING_RERECORD_SYLLABLE_SLUGS` dan chiqarildi) | `Қо.` (`qo` aniq qisqa bo‘g‘ini) | Wave 2 kirillcha v1 tasdiqlandi, 128k MP3 | **P1** |
| 2 | `syl_qo_ap.mp3` | Yozildi ✅ | `QO‘-ZI-QO-RIN` va `o / oʻ` kontrastli mashqlar | `/audio/syl_qo_ap.mp3` (`PENDING_RERECORD_SYLLABLE_SLUGS` dan chiqarildi) | `qoʻ` (aniq «qoʻ» bo‘g‘ini, `qo` dan yaqqol farqli) | Wave 1 tasdiqlandi | **P1** |
| 3 | `syl_mon.mp3` | Yozildi ✅ | `LI-MON`, `KA-MON`, `SHIR-MON`, ko‘plab distraktorlar | `/audio/syl_mon.mp3` (`PENDING_RERECORD_SYLLABLE_SLUGS` dan chiqarildi) | `Mon!` (aniq «mon» bo‘g‘ini) | Wave 2 qo‘lda tasdiqlangan etalon, 128k MP3 | **P1** |
| 4 | `instr_mistake_intro.mp3` | Yozildi ✅ | `ZukkoMistakeGame` (raund/sprint boshlanishi) | `/audio/instr_mistake_intro.mp3` (`recorded: true`) | `Voy, Zukko adashib qoldi! Rasmga qara va to‘g‘ri bo‘g‘in yoki harfni topib, Zukkoga yordam ber!` | Wave 1 tasdiqlandi | **P1** |
| 5 | `instr_mistake_fixed.mp3` | Yozildi ✅ | `ZukkoMistakeGame` (xato tuzatilganda) | `/audio/instr_mistake_fixed.mp3` (`recorded: true`) | `Barakalla! Zukkoning xatosini tuzatding!` | Wave 1 tasdiqlandi | **P1** |
| 6 | `instr_mistake_victory.mp3` | Yozildi ✅ | `ZukkoMistakeGame` (5 raundlik sprint yakuni) | `/audio/instr_mistake_victory.mp3` (`recorded: true`) | `Ofarin! Bugun Zukkoga barcha xatolarni topishga yordam berding!` | Wave 1 tasdiqlandi | **P1** |
| 7 | `instr_race_intro.mp3` | Yozildi ✅ | `TrainRaceGame` (poyga boshlanishi) | `/audio/instr_race_intro.mp3` (`recorded: true`) | `Poyezd poygasiga xush kelibsan! Har bir so‘zni ovoz chiqarib o‘qi — shunda poyezding tezlab marraga uchadi!` | Wave 1 tasdiqlandi | **P2** |
| 8 | `instr_race_victory.mp3` | Yozildi ✅ | `TrainRaceGame` (marra ekrani) | `/audio/instr_race_victory.mp3` (`recorded: true`) | `Barakalla! Ikkalangiz ham marraga a’lo darajada yetib keldingiz!` | Wave 1 tasdiqlandi | **P2** |
| 9 | `instr_softcap_sleepy.mp3` | Yozildi ✅ | `SoftCapModal` (10 daqiqalik dam olish ekrani) | `/audio/instr_softcap_sleepy.mp3` (`recorded: true`) | `Zukko biroz charchadi. Bugun ajoyib o‘qiding — endi ko‘zlarimiz biroz dam olsin!` | Wave 1 tasdiqlandi | **P2** |
| 10 | `syl_r.mp3` | Yozildi ✅ | `R` bo‘g‘in/harf kartalari | `/audio/sound_r.mp3` + yangilangan `/audio/syl_r.mp3` | `Ррр` (qisqa fonetik «rrrr», «Er» emas) | Wave 1 tasdiqlandi | **P2** |
| 11 | `syl_l.mp3` | Yozildi ✅ | `L` bo‘g‘in/harf kartalari | `/audio/sound_l.mp3` + yangilangan `/audio/syl_l.mp3` | `Ллл` (qisqa fonetik «l», «El» emas) | Wave 1 tasdiqlandi | **P2** |
| 12 | `letter_l.mp3` | Yozildi ✅ | Alifbo kartasi (`L — Lola`) | `sound_l.mp3` + yangilangan `/audio/letter_l.mp3` | `Ллл. [short pause] Lola.` (boshidagi «L» aniq) | Wave 1 tasdiqlandi | **P2** |
| 13 | `sound_r.mp3` | Yozildi ✅ | Alifbo va pufakchalar (`R` tovushi) | `/audio/sound_r.mp3` | `Рррр` (toza titroq fonetik «r», ortiqcha shovqinsiz) | Wave 1 tasdiqlandi | **P3** |
| 14 | `letter_r.mp3` | Yozildi ✅ | Alifbo kartasi (`R — Ro‘mol`) | `/audio/letter_r.mp3` | `R. Ro‘mol.` | Wave 2 tasdiqlangan etalon (`voicelab-speech.wav`), 128k MP3 | **P3** |
| 15 | `hub_game_race.mp3` | Yozildi ✅ | `GamesHubModal` (`Poyezd poygasi` `🔊` tugmasi) | `/audio/hub_game_race.mp3` | `Poyezd poygasi!` | Wave 1 tasdiqlandi | **P2** |
| 16 | `hub_game_mistake.mp3` | Yozildi ✅ | `GamesHubModal` (`Xatoni top!` `🔊` tugmasi) | `/audio/hub_game_mistake.mp3` | `Xatoni top!` | Wave 1 tasdiqlandi | **P2** |
| 17 | `hub_game_alphabet.mp3` | Yozildi ✅ | `GamesHubModal` (`Harflar` `🔊` tugmasi) | `/audio/hub_game_alphabet.mp3` | `Harflar!` | Wave 1 tasdiqlandi | **P2** |
| 18 | `instr_memory_intro.mp3` | Yozildi ✅ | `MemoryMatchGame` (o‘yin boshlanishi) | `/audio/instr_memory_intro.mp3` (`recorded: true`) | `Keling, xotira juftligini o‘ynaymiz! Kartalarni ochib, har bir so‘zga mos rasmni top!` | Wave 2 tasdiqlandi, 128k MP3 | **P2** |
| 19 | `instr_memory_victory.mp3` | Yozildi ✅ | `MemoryMatchGame` (g‘alaba ekrani) | `/audio/instr_memory_victory.mp3` (`recorded: true`) | `Ofarin! Barcha so‘z va rasm juftliklarini a’lo darajada topding!` | Wave 2 tasdiqlandi, 128k MP3 | **P2** |
| 20 | `hub_game_memory.mp3` | Yozildi ✅ | `GamesHubModal` (`Xotira juftligi` `🔊` tugmasi) | `/audio/hub_game_memory.mp3` | `Xotira juftligi!` | Wave 1 tasdiqlandi | **P2** |
| 21 | `instr_island_intro.mp3` | Yozildi ✅ | `LetterIslandGame` (o‘yin boshlanishi) | `/audio/instr_island_intro.mp3` (`recorded: true`) | `Harf orolchasiga xush kelibsan! Harflarni barmog‘ing bilan chiz, tovushlarni top va yangi harflar bilan tanish!` | Wave 2 tasdiqlandi, 128k MP3 | **P2** |
| 22 | `instr_island_trace.mp3` | Yozildi ✅ | `LetterIslandGame` («Harfni chiz» rejimi) | `/audio/instr_island_trace.mp3` (`recorded: true`) | `Barmog‘ing bilan katta harf ustidan chizib ko‘r!` | Wave 2 tasdiqlandi, 128k MP3 | **P2** |
| 23 | `instr_island_twins.mp3` | Yozildi ✅ | `LetterIslandGame` («Egizak tovushlar» rejimi) | `/audio/instr_island_twins.mp3` (`recorded: true`) | `Quloq sol! Eshitilgan tovushga mos harfni top!` | Wave 2 tasdiqlandi, 128k MP3 | **P2** |
| 24 | `instr_island_bridge.mp3` | Yozildi ✅ | `LetterIslandGame` («Yangi harf ko‘prigi» rejimi) | `/audio/instr_island_bridge.mp3` (`recorded: true`) | `Qara, eski va yangi harf bir xil tovush beradi! Endi yangi harfni chizib ko‘r!` | Wave 2 tasdiqlandi, 128k MP3 | **P2** |
| 25 | `instr_island_victory.mp3` | Yozildi ✅ | `LetterIslandGame` (g‘alaba ekrani) | `/audio/instr_island_victory.mp3` (`recorded: true`) | `Ofarin! Harf orolchasida barcha harflarni a’lo darajada o‘rganding!` | Wave 2 tasdiqlandi, 128k MP3 | **P2** |
| 26 | `hub_game_island.mp3` | Yozildi ✅ | `GamesHubModal` (`Harf orolchasi` `🔊` tugmasi) | `/audio/hub_game_island.mp3` | `Harf orolchasi!` | Wave 1 tasdiqlandi | **P2** |

---

## Yangi Yoki Qayta Yozilgan Fayl Qo‘shilganda Tartib

1. VoiceLab (Malika) dan tayyor `.mp3` faylni `public/audio/<fayl>.mp3` manziliga joylashtiring (agar manba WAV bo‘lsa, 96–128 kbps MP3 ga konvertatsiya qiling).
2. Agar bu Game Shell sloti bo‘lsa (`instr_race_*`, `instr_softcap_*`, `instr_mistake_*`, `instr_memory_*`, `instr_island_*`), `src/utils/audioRecorder.ts` dagi `GAME_SHELL_VOICE_SLOTS[slot].recorded` qiymatini `true` ga o‘zgartiring.
3. Agar fonetik qarz bo‘g‘inlari qayta yozilib tasdiqlansa, `src/logic/zukkoMistakeEngine.ts` dagi `PENDING_RERECORD_SYLLABLE_SLUGS` to‘plamidan olib tashlang.
4. Brauzer keshini yangilash uchun `src/utils/audioRecorder.ts` dagi `STATIC_AUDIO_VERSION` ni 1 ga oshiring.
5. `npm test` ni ishga tushiring (`gameShellAudioSlots.test.ts` fayl mavjudligi va `recorded` bayrog‘i mosligini avtomatik tekshiradi).
