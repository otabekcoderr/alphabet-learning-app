---
trigger: glob
globs: "src/logic/pedagogy.ts, src/logic/scaffoldingTimer.ts, src/logic/wordPoolEngine.ts, src/logic/sttValidator.ts, src/logic/optionShuffle.ts, src/data/curriculum.ts"
---

# Pedagogik yadro himoyasi

- Bu fayllarga foydalanuvchining ochiq va aniq ruxsatisiz hech qanday tahrir kiritma.
- Agar muammo, ziddiyat yoki yaxshilash imkoniyati topsang: aniq dalil (`fayl:qator`), ta’sir doirasi va 1–2 yechim variantini ko‘rsatib **TO‘XTA** hamda tasdiq so‘ra.
- Daxlsiz invariantlar:
  - 4 holat (`new`, `assisted`, `syllable`, `mastered`), `reactionMs <= 3500`, `articulationMs <= 650 + N*450`, 5-olam gaplari uchun `+350ms`, `mastered` intervallari (`3 kun -> interval * 2.5`).
  - Progressive scaffolding: `0–4.5s` yaxlit so‘z -> `4.5s` bo‘g‘in chizig‘i -> `8.0s` ovozli ishora (bola gapira boshlaganda taymer to‘xtaydi).
  - `2:2:1` sessiya nisbati va Fisher–Yates + Anti-Streak aralashtirish.
  - O‘zbek grafemalari (`ʻ` U+02BB; `sh`, `ch`, `ng`, `oʻ`, `gʻ` yagona token) va `<= 4` grafemali so‘zlarda faqat `PHONETIC_PAIRS` + `KNOWN_WORD_LEXICON` tekshiruvi.
