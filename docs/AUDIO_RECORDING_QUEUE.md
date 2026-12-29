# VoiceLab (Lison v2 — Malika) Audio Yozib Olish Navbati

> **Maqsad:** Barcha fonetik qayta yozilishi kerak bo‘lgan va kelgusi Game Shell (2.5-A / 2.5-B) uchun yangi yoziladigan statik `/audio/*.mp3` fayllarni bitta yagona jadvalda saqlash.
> **Ovoz modeli:** VoiceLab `lison-v2` — **Malika** (o‘zbekcha, iliq bolalar ohangi).
> **Kod manbai:** `src/utils/audioRecorder.ts` (`GAME_SHELL_VOICE_SLOTS`, `resolveSyllableAudioCandidates`).
> **Joriy holat (1-to‘lqin — `feat/voicelab-audio-wave1`):** **18 / 26** tayyor (17 ta VoiceLab + 1 ta maxsus yozilgan `syl_qo.mp3`). **8 ta fayl** 1-yanvar kredit yangilanishiga qoldirildi.

---

## 1-yanvarga qolgan navbat (8 ta fayl)

| # | Fayl (`public/audio/`) | Holat | Qayerda ishlatiladi | Hozirgi fallback / routing | Malika uchun matn (skript) | Izoh |
| :-: | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | `syl_mon.mp3` | 1-yanvarga qoldi | `LI-MON`, `KA-MON`, `SHIR-MON`, ko‘plab distraktorlar | Hozirgi `syl_mon.mp3` (`PENDING_RERECORD_SYLLABLE_SLUGS` da qoldi) | `mon` (aniq «mon» bo‘g‘ini) | 1-to‘lqinda «mo» bo‘lib chiqqani uchun rad etildi |
| 2 | `instr_memory_intro.mp3` | 1-yanvarga qoldi | `MemoryMatchGame` (o‘yin boshlanishi) | `null` (`recorded: false`) | `Keling, xotira juftligini o‘ynaymiz! Kartalarni ochib, har bir so‘zga mos rasmni top!` | 20-faylda VoiceLab krediti tugadi (`402`) |
| 3 | `instr_memory_victory.mp3` | 1-yanvarga qoldi | `MemoryMatchGame` (g‘alaba ekrani) | `praise_round_complete.mp3` (`recorded: false`) | `Ofarin! Barcha so‘z va rasm juftliklarini a’lo darajada topding!` | 2.5-B-1 yakuniy tabrik |
| 4 | `instr_island_intro.mp3` | 1-yanvarga qoldi | `LetterIslandGame` (o‘yin boshlanishi) | `null` (`recorded: false`) | `Harf orolchasiga xush kelibsan! Harflarni barmog‘ing bilan chiz, tovushlarni top va yangi harflar bilan tanish!` | 2.5-B-2 Harf orolchasi kirish yo‘riqnomasi |
| 5 | `instr_island_trace.mp3` | 1-yanvarga qoldi | `LetterIslandGame` («Harfni chiz» rejimi) | `null` (`recorded: false`) | `Barmog‘ing bilan katta harf ustidan chizib ko‘r!` | 2.5-B-2 TraceCanvas yo‘riqnomasi |
| 6 | `instr_island_twins.mp3` | 1-yanvarga qoldi | `LetterIslandGame` («Egizak tovushlar» rejimi) | `null` (`recorded: false`) | `Quloq sol! Eshitilgan tovushga mos harfni top!` | 2.5-B-2 Egizak tovushlar yo‘riqnomasi |
| 7 | `instr_island_bridge.mp3` | 1-yanvarga qoldi | `LetterIslandGame` («Yangi harf ko‘prigi» rejimi) | `null` (`recorded: false`) | `Qara, eski va yangi harf bir xil tovush beradi! Endi yangi harfni chizib ko‘r!` | 2.5-B-2 Oʻ↔Ö, Gʻ↔Ğ, Sh↔Ş, Ch↔Ç ko‘prigi |
| 8 | `instr_island_victory.mp3` | 1-yanvarga qoldi | `LetterIslandGame` (g‘alaba ekrani) | `praise_round_complete.mp3` (`recorded: false`) | `Ofarin! Harf orolchasida barcha harflarni a’lo darajada o‘rganding!` | 2.5-B-2 yakuniy tabrik |

---

## Bajarilgan 1-to‘lqin fayllari (18 ta — `public/audio/` da)

| # | Fayl (`public/audio/`) | Holat | Qayerda ishlatiladi | Routing / Slot holati | Manba |
| :-: | :--- | :---: | :--- | :--- | :--- |
| 1 | `sound_r.mp3` | **Tayyor** | Alifbo va pufakchalar (`R` tovushi) | `/audio/sound_r.mp3` (`v=235`) | VoiceLab `lison-v2` (Malika) |
| 2 | `syl_r.mp3` | **Tayyor** | `R` bo‘g‘in/harf kartalari | `/audio/syl_r.mp3` (`PENDING_RERECORD` dan olib tashlandi) | VoiceLab `lison-v2` (Malika) |
| 3 | `letter_r.mp3` | **Tayyor** | Alifbo kartasi (`R — Ro‘mol`) | `/audio/letter_r.mp3` (`v=235`) | VoiceLab `lison-v2` (Malika) |
| 4 | `syl_l.mp3` | **Tayyor** | `L` bo‘g‘in/harf kartalari | `/audio/syl_l.mp3` (`PENDING_RERECORD` dan olib tashlandi) | VoiceLab `lison-v2` (Malika) |
| 5 | `letter_l.mp3` | **Tayyor** | Alifbo kartasi (`L — Lola`) | `/audio/letter_l.mp3` (`v=235`) | VoiceLab `lison-v2` (Malika) |
| 6 | `syl_qo.mp3` | **Tayyor** | Bo‘g‘in pufakchalari, Konstruktor, `ZukkoMistakeGame` | `/audio/syl_qo.mp3` (`PENDING_RERECORD` dan olib tashlandi) | Maxsus tasdiqlangan `qo` yozuvi (voicemaker) |
| 7 | `syl_qo_ap.mp3` | **Tayyor** | `QO‘-ZI-QO-RIN` va `o / oʻ` kontrastli mashqlar | `/audio/syl_qo_ap.mp3` (`PENDING_RERECORD` dan olib tashlandi) | VoiceLab `lison-v2` (Malika) |
| 8 | `hub_game_race.mp3` | **Tayyor** | `GamesHubModal` (`Poyezd poygasi` `🔊`) | `GAMES_HUB_CATALOG` statik audio | VoiceLab `lison-v2` (Malika) |
| 9 | `hub_game_mistake.mp3` | **Tayyor** | `GamesHubModal` (`Xatoni top!` `🔊`) | `GAMES_HUB_CATALOG` statik audio | VoiceLab `lison-v2` (Malika) |
| 10 | `hub_game_alphabet.mp3` | **Tayyor** | `GamesHubModal` (`Harflar` `🔊`) | `GAMES_HUB_CATALOG` statik audio | VoiceLab `lison-v2` (Malika) |
| 11 | `hub_game_memory.mp3` | **Tayyor** | `GamesHubModal` (`Xotira juftligi` `🔊`) | `GAMES_HUB_CATALOG` statik audio | VoiceLab `lison-v2` (Malika) |
| 12 | `hub_game_island.mp3` | **Tayyor** | `GamesHubModal` (`Harf orolchasi` `🔊` — 2.5-B-2) | `/audio/hub_game_island.mp3` oldindan tayyor | VoiceLab `lison-v2` (Malika) |
| 13 | `instr_race_intro.mp3` | **Tayyor** | `TrainRaceGame` (poyga boshlanishi) | `GAME_SHELL_VOICE_SLOTS.race_intro.recorded = true` | VoiceLab `lison-v2` (Malika) |
| 14 | `instr_race_victory.mp3` | **Tayyor** | `TrainRaceGame` (marra ekrani) | `GAME_SHELL_VOICE_SLOTS.race_victory.recorded = true` | VoiceLab `lison-v2` (Malika) |
| 15 | `instr_softcap_sleepy.mp3` | **Tayyor** | `SoftCapModal` (10 daqiqalik dam olish) | `GAME_SHELL_VOICE_SLOTS.softcap_sleepy.recorded = true` | VoiceLab `lison-v2` (Malika) |
| 16 | `instr_mistake_intro.mp3` | **Tayyor** | `ZukkoMistakeGame` (raund/sprint boshlanishi) | `GAME_SHELL_VOICE_SLOTS.mistake_intro.recorded = true` | VoiceLab `lison-v2` (Malika) |
| 17 | `instr_mistake_fixed.mp3` | **Tayyor** | `ZukkoMistakeGame` (xato tuzatilganda) | `GAME_SHELL_VOICE_SLOTS.mistake_fixed.recorded = true` | VoiceLab `lison-v2` (Malika) |
| 18 | `instr_mistake_victory.mp3` | **Tayyor** | `ZukkoMistakeGame` (5 raundlik sprint yakuni) | `GAME_SHELL_VOICE_SLOTS.mistake_victory.recorded = true` | VoiceLab `lison-v2` (Malika) |

---

## Yangi Yoki Qayta Yozilgan Fayl Qo‘shilganda Tartib

1. VoiceLab (Malika) dan tayyor `.mp3` faylni `public/audio/<fayl>.mp3` manziliga joylashtiring.
2. Agar bu Game Shell sloti bo‘lsa (`instr_memory_*`, `instr_island_*`), `src/utils/audioRecorder.ts` dagi `GAME_SHELL_VOICE_SLOTS[slot].recorded` qiymatini `true` ga o‘zgartiring.
3. Agar `syl_mon` qayta yozilib tasdiqlansa, `src/logic/zukkoMistakeEngine.ts` dagi `PENDING_RERECORD_SYLLABLE_SLUGS` to‘plamidan olib tashlang.
4. Brauzer keshini yangilash uchun `src/utils/audioRecorder.ts` dagi `STATIC_AUDIO_VERSION` ni 1 ga oshiring.
5. `npm test` ni ishga tushiring (`gameShellAudioSlots.test.ts` fayl mavjudligi va `recorded` bayrog‘i mosligini avtomatik tekshiradi).
