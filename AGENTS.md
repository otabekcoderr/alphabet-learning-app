# AGENTS.md — ZukkoKids (Alifbo) Loyiha Qoidalari

## 1. Loyiha haqida qisqacha

- **Brend:** ZukkoKids (`https://www.zukkokids.uz`) — O‘zbekistondagi 6–10 yoshli bolalar va boshlang‘ich sinf o‘quvchilari uchun ovozli AI (STT) asosidagi interaktiv ta’lim ekotizimi.
- **Asosiy modul:** **Alifbo** (o‘zbek tilida bo‘g‘inlab va ravon o‘qishni o‘rgatish). Kelajak modullari: _Karra jadvali_, _Matematika_, _She’r yodlash_, _Sinf guruhlari (ID) va Reyting_.
- **Stack:** React + TypeScript + Vite (Frontend), Vercel Serverless Functions + Neon Postgres (Backend), Python FastConformer RNNT (`backend/server.py`, port `8765`, lokal STT).

## 2. Buzilmasligi shart bo‘lgan Pedagogik va Texnik Qoidalar

1. **4 bosqichli pedagogik holat (`src/logic/pedagogy.ts`):** `new`, `assisted`, `syllable`, `mastered` holatlari, dinamik vaqt chegaralari (`reactionMs <= 3500`, `articulationMs <= 650 + N*450`, 5-olam gaplari uchun `+350ms`) va `mastered` intervallari (`3 kun -> interval * 2.5`) o‘zgartirilmasin.
2. **Progressive Scaffolding (`src/logic/scaffoldingTimer.ts`):** `0–4.5s` yaxlit so‘z -> `4.5s` bo‘g‘in chizig‘i (`syllable`) -> `8.0s` ovozli ishora (`assisted`). Bola gapira boshlaganda taymer to‘xtaydi.
3. **Sessiya algoritmi (`src/logic/wordPoolEngine.ts`):** `2:2:1` nisbat va `optionShuffle.ts` (Fisher–Yates + Anti-Streak) saqlansin.
4. **O‘zbek grafemalari va STT (`curriculum.ts`, `sttValidator.ts`):** Barcha apostroflar `ʻ` (`U+02BB`) ga normallashtiriladi; `sh`, `ch`, `ng`, `oʻ`, `gʻ` yagona token hisoblanadi; `<= 4` grafemali so‘zlarda Levenshtein emas, faqat `PHONETIC_PAIRS` + `KNOWN_WORD_LEXICON` ishlaydi.
5. **Orqaga moslik (Backward Compatibility):** `AlifboState` va `progressStorage.ts` (SHA-256 checksum, JSON Export/Import <= 512 KB) o‘zgarganda mavjud foydalanuvchilarning saqlangan natijalari hech qachon yo‘qolmasin.

## 3. Infratuzilma, Xavfsizlik va Limitlar

- **Vercel Hobby limiti:** `api/` papkasida `_lib` dan tashqari **maksimum 12 ta** serverless funksiya ruxsat etilgan (hozir 8–10 ta band). Yangi endpoint kerak bo‘lsa, alohida fayl ochmasdan mavjud faylga `?action=...` orqali birlashtir (`vercel.json` rewrite bilan).
- **Maxfiylik (Secret Safety):** Brauzer kodiga (`VITE_*`) hech qachon Telegram bot tokeni, API kalit yoki DB URL qo‘shilmasin. `api.txt`, `.env*` fayllari `.gitignore` da qolsin.
- **Rate-Limit va Byudjet:** `/api/stt` va `/api/tts` dagi IP/kunlik limitlar, origin tekshiruvlari va global kunlik cap olib tashlanmasin.
- **Guest Trial (`isGuest`):** Sinov rejimida 8 xonali `publicId` ko‘rsatilmaydi; ro‘yxatdan o‘tganda progress `mergeAlifboStates` orqali yo‘qotishsiz ko‘chiriladi.

## 4. Ovoz, Dizayn va Mobil UX Qoidalari

- **Ovoz:** Brauzerning standart `window.speechSynthesis` ishlatilmasin — faqat pre-generatsiya qilingan `/audio/*.mp3` (VoiceLab Lison v2 — Malika) yoki server `/api/tts` ishlatilsin.
- **Ranglar va Shriftlar:** Iliq krem (`#FFFBF2`), apelsin (`#F97316`), zumrad yashil (`#059669`), sariq (`#FBBF24`), to‘q teal (`#134E4A`); **Baloo 2 (sarlavha) + Nunito** shriftlari.
- **Dizayn tizimi (`DESIGN.md`):** Har qanday UI yaratish yoki yangilashdan oldin `DESIGN.md` ni o‘qi va qat’iy amal qil.
- **Bolalar ekrani:** Bolalar interfeysida tashqi reklama, agressiv to‘lov oynasi yoki account o‘chirish tugmasi bo‘lmasin (ota-ona amallari `PinModal` ortida).
- **Mobil-first:** Barcha o‘zgarishlar `<= 640px` telefon ekranlarida gorizontal scroll (`overflow-x`) va ortiqcha vertikal scroll chiqarmasligi shart.

## 5. Vazifani Yakunlash Tekshiruvi (Majburiy)

Har qanday kod o‘zgarishidan keyin quyidagi buyruqlar xatosiz o‘tishi shart:

```bash
npm run typecheck && npm test && npm run build

"TypeScript strict (any ishlatma), API kalitlar faqat .env da tursin, UI faqat o‘zbekcha bo‘lsin, o‘zgarishdan keyin npm test va npm run typecheck o‘tsin."
Git va Deploy qoidalari:

- Har bir bosqich yakunida `npm test`, `npm run typecheck` va `npm run build` xatosiz o‘tganini tasdiqlagach, `git status` da `.env` yoki maxfiy kalitlar yo‘qligini tekshir va o‘zgarishlarni alohida `git commit` qil.
- `git push` ni esa faqat men tasdiqlaganimdan keyin (yoki barcha bosqichlar tekshirilib tayyor bo‘lgach) bajar, toki jonli saytga chala versiya chiqib qolmasin.
```

## Engineering Candor & Pushback Rule (Mandatory)

- **Never be a yes-man:** Do NOT blindly agree ("xo‘p") and execute a request if you see architectural flaws, UX regressions (especially for 5–7 y/o kids), scope creep, hidden race conditions, or conflicts with `docs/SPEC_*.md` or existing code.
- **Challenge before coding:** Before writing code on any non-trivial task, explicitly include a concise **"Ochiq tanqid va Yashirin xavflar"** section in Uzbek:
  1. Point out flawed premises, contradictions, or better alternatives with concrete evidence from the codebase.
  2. State your own engineering opinion clearly (what you recommend and why).
  3. If a request risks breaking pedagogical core, mobile `100dvh` zero-scroll UX, or serverless limits, stop and ask for confirmation before editing.
- **No performative criticism:** Do not invent fake problems just to fill the section; if the request is solid, state briefly why it holds up and flag only real edge cases.
