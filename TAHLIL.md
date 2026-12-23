# ZukkoKids (Alifbo) — Strategik texnik va biznes tahlil

> **Sana:** 2026-12-21 · **Branch:** `arena/47f158bf-alphabet-learning-app` (base: `ac11c99`)
> **Diqqat:** ushbu hujjat tahlil uchun yaratilgan. Hech bir kod fayliga tegilmadi, hech narsa o'zgartirilmadi.

---

## 0. Bosh xulosa (1 daqiqa uchun)

| Qatlam | Hozirgi holat | Tavsif |
|---|---|---|
| Pedagogik yadro | ⭐⭐⭐⭐⭐ | 4 bosqichli o'zlashtirish modeli, bo'g'inlash, takrorlash intervallari — bozordagi eng kuchli qism |
| Kod sifati | ⭐⭐⭐⭐ | TypeScript strict, 197 ta test, tip xavfsiz, yaxshi ajratilgan modullar |
| Xavfsizlik | ⭐⭐⭐⭐ | HttpOnly cookie, scrypt, rate-limit, origin tekshiruvi, maxfiylik bo'yicha jiddiy ishlar qilingan |
| Infratuzilma | ⭐⭐⭐⭐ | Vercel + Neon Postgres + PWA + Telegram bot — to'liq ishlaydigan tizim |
| **CI/CD va GitHub** | ⭐⭐ | **Workflow yo'q, README yo'q, litsenziya yo'q** |
| **Biznes qatlami** | ⭐⭐ | **Analitika, to'lov, obuna, maxfiylik siyosati — hammasi yo'q** |
| **Bozorga chiqish (GTM)** | ⭐⭐ | Faqat PWA — app store, maktab kanali, reklama treki yo'q |

**Asosiy xulosa:** Mahsulot texnik jihatdan MVP'dan ancha yuqorida. Endi "yana kod yozish" emas, **ishonchlilik (CI, monitoring), biznes qatlami (analitika, to'lov) va tarqatish (kanallar)** ustida ishlash kerak. Aks holda mukammal mahsulot foydalanuvchisiz va daromadsiz qoladi.

---

## 1. Loyiha tahlili

### 1.1 Mahsulot nima?

**ZukkoKids (Alifbo)** — 6–10 yoshli bolalar uchun o'zbek tilida **bo'g'inlab va ravon o'qishni** o'rgatuvchi ovozli AI ta'lim o'yini (zukkokids.uz).

- **Asosiy modul:** Alifbo — 5 ta bosqich, 48 ta dars, 5 ta "olam" (o'yin dunyosi)
- **Kelajak modullari (AGENTS.md bo'yicha rejalashtirilgan):** Karra jadvali, Matematika, She'r yodlash, Sinf guruhlari
- **Belgilangan brend:** Zukko Tulki (maskot), bolalar uchun xavfsiz UX (reklama yo'q, to'lov oynasi yo'q — faqat PIN ostidagi ota-ona bo'limi)

### 1.2 Texnik arxitektura

```
┌─────────────────────────────────────────────────────────────────┐
│  BRAUZER (PWA)                                                   │
│  React 18 + TypeScript strict + Vite 5                           │
│  framer-motion · Howler · lottie-react · canvas-confetti         │
│  Service Worker (sw.js) · manifest · offline-first ombor          │
├─────────────────────────────────────────────────────────────────┤
│  API QATLAMI (Vercel Serverless — 8 ta funksiya / limit 12)      │
│  /api/state (progress) · /api/stt · /api/tts · /api/notifications│
│  /api/auth/* (Google, Telegram, parol) · /api/telegram-webhook   │
│  _lib: db (Neon) · session (imzolangan cookie) · rateLimit        │
│         crypto (scrypt) · stt (VoiceLab/UzbekVoice) · telegramBot │
├─────────────────────────────────────────────────────────────────┤
│  OVOZ AI                                                         │
│  STT: VoiceLab / UzbekVoice (bulut) + FastConformer ONNX         │
│       (backend/server.py — lokal, HF Spaces yoki Modal)          │
│  TTS: VoiceLab Lison v2 (Malika) — 524 ta oldindan generatsiya   │
│       qilingan mp3 + /api/tts dinamik                            │
├─────────────────────────────────────────────────────────────────┤
│  MA'LUMOT: Neon Postgres (state, sessiya, rate-limit, notif.)    │
│  ALOQA: @zukkokidsuz_bot (Telegram) — eslatmalar, ota-ona boti   │
└─────────────────────────────────────────────────────────────────┘
```

**Hajm:** ~18 300 qator kod (src + api + backend), 26 ta test fayli / 197 ta test, 524 ta audio fayl (17 MB), dizayn maketlari `docs/design/`.

### 1.3 Pedagogik yadro — eng kuchli raqobat ustunlik

Bu qism bozordagi global raqobatchilarda ham kam uchraydi:

1. **4 holatli o'zlashtirish modeli** (`pedagogy.ts`): `new → assisted → syllable → mastered`, dinamik vaqt chegaralari (reaktsiya ≤ 3500 ms, artikulyatsiya ≤ 650 + N×450 ms), takrorlash intervallari (3 kun → ×2.5) — **spaced repetition** faniga asoslangan.
2. **Progressive Scaffolding** (`scaffoldingTimer.ts`): 0–4.5s → to'liq so'z, 4.5s → bo'g'in chizig'i, 8.0s → ovozli ishora. Bola gapirsa taymer to'xtaydi.
3. **Sessiya generatori** (`wordPoolEngine.ts`): 2:2:1 nisbat (yangi/takror/qiyin), Fisher–Yates + Anti-Streak shuffle — bola "avtomatik javob" topa olmaydi.
4. **O'zbek grafemalari uchun maxsus STT validatsiya** (`sttValidator.ts`): apostroflar `U+02BB` ga normallashtirish, `sh/ch/ng/oʻ/gʻ` bitta token, qisqa so'zlarda fonetik juftliklar (Levenshtein emas) — bu **o'zbek tiliga moslashtirish** global ilovalarda yo'q.
5. **Stage Gate nazorati** (`curriculum.ts`): har bir so'z faqat o'tilgan grafemalardan tuziladi, distraktorlar ham tekshiriladi — pedagogik jihatdan to'g'ri qurilgan.

### 1.4 Tekshiruv natijalari (bugun, real buyruqlar)

| Buyruk | Natija |
|---|---|
| `npm run typecheck` | ✅ o'tdi |
| `npm test` | ⚠️ **194 o'tdi, 1 yiqildi, 2 skip** (197) |
| `npm run build` | ✅ 4.2s — lazy chunk'lar, vendor ayrilishi yaxshi (index 276 kB gzip 83 kB) |
| `npm run check:release` | ✅ o'tdi (vaqtinchalik audio fayllar yo'q) |

**Yiqilgan test:** `phase1.guestAndNotifications.test.ts` → `.env.example` faylini topa olmadi (sababi 2.1-§1 da).

### 1.5 Kuchli tomonlar (evidence bilan)

1. **Maxfiylik madaniyati** — bolalar ovozi hech qayerga yozilmaydi (in-memory decode, `access_log=None`), REPORT.md da isbotlar bilan.
2. **Xavfsizlik asoslari** — HttpOnly + SameSite=Lax + Secure cookie, scrypt + timingSafeEqual, per-install PIN salt, 5 marta noto'g'ri → 30s lockout, recovery kod, serverda state sanitizatsiyasi (clamp limitlar).
3. **Rate-limit va byudjet himoyasi** — IP/kunlik limit, global kunlik cap, origin tekshiruvi (`sec-fetch-site`, allowed origins).
4. **SEO tayyor** — meta, OG, Twitter Card, Schema.org JSON-LD (FAQPage), sitemap.xml, robots.txt, canonical, hreflang, favicons to'liq.
5. **PWA tayyor** — manifest, maskable icon, install banner, offline shell.
6. **Telegram ekotizimi** — @zukkokidsuz_bot: ota-ona eslatmalari, kunlik cron (19:00 Toshkent), auth orqali ulash.
7. **Guest → ro'yxat migratsiyasi** — sinov rejimi progressi yo'qotilmasdan ko'chadi (CRDT merge).
8. **Dizayn tizimi** — DESIGN_SPEC.md, 12 ta maket, rang palitrasi, Fredoka+Nunito, 44px tap target qoidalari.

---

## 2. Kamchiliklar (muhimlik darajasi bo'yicha)

### 2.1 P0/P1 — Darhol tuzatish kerak

#### ① Test ishlamayapti: `.env.example` yo'q (P0)
- **Isbot:** `.gitignore` dagi `.env.*` qoidasi `.env.example` ni ham yashiradi → repo'da fayl yo'q → test `ENOENT` bilan yiqiladi. Bu **har bir yangi klon va CI uchun blocker**.
- **Xavf:** "testlar qizil" holat odatlasha qoladi, keyingi haqiqiy xatolar ko'rinmaydi.

#### ② CI/CD umuman yo'q (P0)
- **Isbot:** `.github/` papkasi mavjud emas. Hech qanday workflow (typecheck/test/build) yo'q.
- **Xavf:** kimnidir (yoki AI agentni) kod buzib push qilsa — bilmay qolasiz. AGENTS.md dagi "npm test o'tsin" qoidasi faqat qo'lda bajariladi.

#### ③ GitHub presentatsiyasi bo'sh (P0 — biznes uchun ham)
- Root'da **README.md yo'q**, repo tavsifi (`description`) bo'sh, topic'lar yo'q, **litsenziya yo'q**, star/release yo'q.
- Repo'da ish tartibsiz fayllar: `REPORT.md` (46 KB ichki hisobot), `audio_review.csv`, `letter_sound_recording_checklist.csv` — ular `docs/` da bo'lishi kerak.
- GitHub `homepageUrl` = `alifbo-eight.vercel.app`, lekin SEO/canonical = `www.zukkokids.uz` — **nomuvofiqlik**.

#### ④ Maxfiylik siyosati va Foydalanish shartlari yo'q (P0 — bolalar mahsuloti!)
- **Isbot:** `privacy|maxfiylik|shaxsiy ma'lumot` so'zlari kodda va `index.html` da umuman yo'q.
- **Xavf:** (a) O'zbekiston "Shaxsiy ma'lumotlar to'g'risida"gi qonuni talabi; (b) Google Play/App Store talablari; (c) maktablar va ota-onalar ishonchi; (d) B2B sotuvda birinchi savol: "maxfiylik siyosatingiz qayerda?".

#### ⑤ Analitika umuman yo'q (P1 — biznes qarorlari uchun)
- **Isbot:** `index.html`/`main.tsx` da hech qanday analytics (gtag/plausible/umami) yo'q.
- **Xavf:** nechta bola kirdi, qaysi darsda tark etdi, D1/D7 retensiya qanday — **ma'lumot yo'q**. Biznes reja, investor pitch va A/B qarorlari uchun asos yo'q.

### 2.2 P2 — Texnik qarz (keyingi versiyada yechish)

#### ⑥ Komponentlar juda katta
- `LessonPlayer.tsx` — **3 380 qator**, `ParentCorner.tsx` — 1 658, `App.tsx` — 1 322 (15+ `useState`).
- **Xavf:** yangi mashq turi qo'shish qimmatlasha boradi, xato topish qiyin, AI-agent bilan ishlashda ham konteks to'lib ketadi.

#### ⑦ Lokal (localStorage) hisoblar xavfsizligi kuchsiz
- `src/logic/auth.ts`: parol **SHA-256** bilan hash'lanadi (scrypt emas), minimal parol **6 belgi**. Server tomonda scrypt bor — lekin lokal ombor zaif.
- **Xavf:** localStorage dump'idan brute-force oson. (Agar bu faqat offline demo rejimi bo'lsa — hujjatlashtirish kerak; aks holda kuchaytirish.)

#### ⑧ Service Worker audio keshlamaydi
- `sw.js` faqat `/assets/` ni cache-first qiladi; **524 ta mp3 (17 MB)** uchun runtime caching yo'q — offline rejimda ovoz ishlamaydi (faqat brauzer HTTP keshi 24 soatga yordam beradi).
- **Xavf:** "offline imtihon" va'dasi zaiflashadi, qishloq/internet sekin hududlarda UX buziladi.

#### ⑨ Xavfsizlik sarlavhalari yo'q
- `vercel.json` faqat `Cache-Control` beradi: **CSP, X-Frame-Options, Referrer-Policy, Permissions-Policy** yo'q.
- **Xavf:** clickjacking, keraksiz third-party skript yuklanishi.

#### ⑩ API va E2E testlar yo'q
- 197 testning hammasi `src/logic` mantiqida. `api/` serverless funksiyalari (auth, state, stt) **umuman testlanmagan**, E2E (Playwright) yo'q, komponent testlari (Testing Library) yo'q.
- **Xavf:** endpoint o'zgarishi, cookie/session xatolari, mobil oqimlar — regresiya topilmaydi.

#### ⑪ STT/TTS provider riski
- Bulut STT (VoiceLab/UzbekVoice) — **kredit tugasa** yoki narxi oshsa, mahsulot o'z ovoz funksiyasini yo'qotadi. `insufficient_credits` xato kodi allaqachon mavjud — demak muammo real.
- Zaxira yo'li (`backend/server.py` FastConformer, Modal/HF Spaces) bor, lekin **avtomatik failover yo'q** — qo'lda almashtiriladi.

### 2.3 P3 — Tartib va samaradorlik

#### ⑫ Repo og'irligi: `docs/design/` dagi 4.9 MB JPG maketlar git'da; `audio_review.csv` (52 KB) root'da. LFS yoki alohida media ombori tavsiya etiladi.
#### ⑬ Vercel Hobby limiti: 8/12 serverless funksiya — yangi endpoint uchun joy oz (AGENTS.md buni biladi, lekin reja kerak).
#### ⑭ Observability: error tracking (Sentry o'xshash, PII'siz) va uptime monitoring yo'q — bolalar kechqurun foydalanadi, uzilishni ertasiga bilasiz.

---

## 3. To'g'ri yechimlar (muammo → aniq qadamlar)

| # | Muammo | Yechim (aniq) | Vaqt |
|---|---|---|---|
| 1 | `.env.example` yo'q | `.gitignore` ga `!.env.example` qoidasini qo'shish (kodga tegmaydi — infra fayl), `.env.example` ni namunaviy kalitlar bilan yaratish (Telegram bot token, Google client_id, DATABASE_URL, VOICELAB_API_KEY — qiymatsiz). Test avtomatik yashil bo'ladi. | 15 daqiqa |
| 2 | CI yo'q | `.github/workflows/ci.yml`: push/PR da `npm ci && npm run typecheck && npm test && npm run build`. Filial himoyasi: main'ga faqat yashil CI orqali merge. | 2 soat |
| 3 | README bo'sh | Root `README.md`: 3 ta skrinshot (maketlardan), mahsulot tavsifi, tez boshlash (`npm ci && npm run dev:all`), arxitektura sxemasi, demo havola, "Contributing" va kontakt. | 3 soat |
| 4 | Maxfiylik siyosati yo'q | `/maxfiylik` sahifasi (JSON-LD da ham bog'lash): bolalar ma'lumotlari, audio saqlanmasligi (bu sizning kuchli tomoningiz — reklama qiling!), cookie'lar, ota-ona roziligi. Foydalanish shartlari ham. | 1 kun |
| 5 | Analitika yo'q | **Vercel Analytics** yoki **Umami/Plausible** (cookie'siz, GDPR/child-friendly): ekranlar, dars boshlash/tugash, ovoz xatolari, install banner konversiyasi. Hech qanday bolalar shaxsiy ma'lumotlari yig'ilmasin. | 1 kun |
| 6 | LessonPlayer 3 380 qator | Har bir mashq turini (bubble, constructor, word hunter, voice exam, offline exam) alohida komponentga ajratish → `LessonPlayer` faqat sessiya orchestratori bo'lsin. Bir safar 1 ta mashq turi. | 1–2 hafta |
| 7 | Lokal parol zaif | Agar offline demo bo'lsa — "demo" deb belgilash va ogohlantirish. Aks holda: lokal hash'ni scrypt/PBKDF2'ga o'tkazish yoki lokal auth'ni olib tashlash (faqat server auth). Parol kamida 8 belgi + bitta raqam. | 2 kun |
| 8 | SW audio keshi | `sw.js` ga `/audio/` uchun **stale-while-revalidate** runtime caching (17 MB — Cache API sig'adi). Eng muhim 50 ta audio `precache`. Offline imtihon haqiqatan ishlaydi. | 2 kun |
| 9 | Security headers | `vercel.json` ga: `Content-Security-Policy` (Google Fonts + o'z domeningiz), `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: microphone=(self)`. | 2 soat |
| 10 | API/E2E testlar | 1-qadam: `api/auth`, `api/state` uchun Vitest + fetch mock (cookie, rate-limit, sanitizatsiya oqimlari). 2-qadam: Playwright smoke — kirish → 1 dars → natija → ota-ona PIN. | 1 hafta |
| 11 | Domen nomuvofiqligi | GitHub homepage'ni `https://www.zukkokids.uz` ga o'zgartirish, Vercel'da production domenni tasdiqlash, repo description/topics qo'shish (`uzbek`, `edtech`, `kids`, `pwa`, `react`, `education`). | 1 soat |
| 12 | STT failover | `api/_lib/stt.ts` da provider ro'yxati: asosiy → zaxira (Modal FastConformer) avtomatik fallback + sog'liqni monitoring (`asrHealth.ts` allaqachon bor — uni kengaytiring). TTS'ni oldindan generatsiya qilishda davom eting (bu allaqachon to'g'ri yechim). | 1 hafta |
| 13 | Repo tozalash | `REPORT.md`, `audio_review.csv`, `letter_sound_recording_checklist.csv` → `docs/`; `docs/design/*.jpg` ni Git LFS yoki `.zip` arxivga; LICENSE fayli (yopiq/proprietary bo'lsa — "All rights reserved" litsenziyasi). | 2 soat |

---

## 4. Yangi g'oyalar (mahsulot innovatsiyasi)

Har bir g'oya: **Nima → Kim uchun → Qiyinchilik → Effekt**.

1. **🗣️ Logoped moduli (artikulyatsiya)** — Noto'g'ri talaffuzni aniqlash mashqlari (sh/ch/j/gʻ turlari). *Kim uchun:* talaffuz muammosi bolalar, logopedlar. *Qiyinchilik:* o'rtacha. *Effekt:* bozorda mutlaqo bo'sh joy, premium narx berish mumkin.
2. **👨‍👩‍👧 Ota-ona uchun "Haftalik hisobot"** — Telegram orqali PDF/xabar: nima o'gandi, qancha vaqt, qaysi harf qiyin. *Qiyinchilik:* past. *Effekt:* retensiya + ishonch + viral (ota-onalar bir-biriga tavsiya qiladi).
3. **✍️ Qo'l bilan yozish mashqi (handwriting tracing)** — barmoq bilan harf yozish (canvas). *Qiyinchilik:* o'rtacha. *Effekt:* maktabga tayyorgarlik talabi, sessiya vaqtini oshiradi.
4. **🏆 Sinfdoshlar ligasi (xavfsiz)** — maktab ID bo'yicha guruh reytingi, ota-ona roziligi bilan. *Qiyinchilik:* moderatsiya. *Effekt:* B2B sotuv argumenti.
5. **📚 She'r yodlash moduli** (AGENTS.md'da bor) — spaced repetition bilan she'r yodlash, ovozli nazorat. *Effekt:* maktab dasturi bilan to'g'ridan-to'g'ri moslik.
6. **🧮 Karra jadvali + Matematika** (AGENTS.md'da bor) — o'xshash o'yin mexanikasi bilan kengaytirish, bir xil pedagogik yadro. *Effekt:* LTV oshadi, obuna uchun ko'proq sabab.
7. **🎮 "Zukko bilan suhbat"** — erkin ovozli dialog (bolaga savol beradi, javobini tinglaydi). *Qiyinchilik:* yuqori (STT sifati). *Effekt:* katta raqobat ustunligi, "AI repetitor" pozitsiyasi.
8. **🏅 Nishonlar + Streak tizimini chuqurlashtirish** — mavsumiy tadbirlar (Yangi yil, Navro'z o'yinlari). *Effekt:* D7/D30 retensiya.
9. **🌍 Ikki tilli rejim (o'zbek + rus)** — MDH diasporasi va rus tili maktablar uchun. *Effekt:* bozorni 2 barobar kengaytiradi.
10. **🧩 Ota-ona uchun "Bolam qayerda" paneli** — aniq ko'nikma xaritasi (qaysi harflar o'zlashtirilgan), maktab o'qituvchisi bilan ulashish havolasi. *Effekt:* B2B kirish nuqtasi.

---

## 5. Biznes yechimlar (bugungi muammolarga)

### 5.1 Unit economics — ovoz xarajatini boshqarish
- **TTS:** allaqachon to'g'ri yo'l — 524 mp3 oldindan generatsiya qilingan (bir martalik xarajat, cheksiz foydalanish). Yangi so'zlar uchun batch generatsiya qo'shing.
- **STT:** bepul foydalanuvchilarga faqat oldindan belgilangan so'zlar (qisqa, tekshirilgan), Pro foydalanuvchilarga erkin ovoz. Self-host FastConformer (Modal) bilan bulut narxini 5–10 barobarga tushirish mumkin — **o'z modelingiz bor, undan foydalaning**.
- **Nazorat:** kunlik byudjet cap allaqachon bor (zo'r) — uni real xarajat dashbordiga ulang.

### 5.2 Tarqatish kanallari (GTM)
| Kanal | Amal | Nega ishlaydi |
|---|---|---|
| **Telegram Mini App** | @zukkokidsuz_bot ni Mini App'ga aylantirish (auth allaqachon bor!) | O'zbekistonda #1 platforma, 0 CAC |
| **Google Play / AppGallery** | PWA → TWA (Bubblewrap) — 1 kunda | Ota-onalar "ilova" deb izlaydi, ishonch |
| **Maktablar** | 3–5 ta pilot maktab, o'qituvchilar uchun bepul demo | B2B kirish, davlat tanlovlari |
| **Instagram/TikTok reklama** | 15 soniyali video: bola o'qiydi → ota-ona xursand | Ota-onalar auditoriyasi shu erda |
| **Kundalik.com / maktab jurnallari** | integratsiya yoki reklama hamkorligi | Barcha ota-onalar shu erda |
| **Telekom hamkorlik** | Ucell/Beeline "bolalar tarifi" bilan bundle | Mass bozor, zero-rating |

### 5.3 To'lov integratsiyasi (O'zbekiston)
- **Click Merchant API** va **Payme Business API** — de-facto standart; **Uzum** ekotizimi ham kengaymoqda.
- To'lov o'zbek so'mida, oylik/yillik; chek Telegram orqali (ota-ona uchun qulay).
- 14 kunlik bepul sinov (kartasiz) → konversiya 3–5% realistik.

### 5.4 Retensiya (bolalar mahsulotida eng muhim)
- Kunlik streak + Telegram eslatma (allaqachon bor → vaqtini bolaning odatiga moslang).
- Haftalik "yangi olam" ochilishi (content drip), mavsumiy tadbirlar.
- Ota-ona hisoboti (§4.2) — **eng arzon retensiya vositasi**.

### 5.5 Narxlash taklifi (taxminiy, test qilish kerak)
| Plan | Narx | Ichiga |
|---|---|---|
| Bepul | 0 | Kuniga 1 sessiya, asosiy darslar, oldindan audio |
| Oila Pro | ~29 000 so'm/oy yoki ~249 000 so'm/yil | Cheksiz sessiya, ota-ona hisoboti, yangi modullar, ovozli tekshiruv |
| Maktab (sinf) | ~1.5–3 mln so'm/yil/sinf | O'qituvchi paneli, sinf reytingi, hisobotlar |

---

## 6. Biznes g'oyalar (yangi daromad manbalari)

1. **B2B2C maktab litsenziyasi** — maktablar byudjeti yoki homiy (bank/telekom) hisobiga. O'zbekistonda ~10 000+ maktab — 1% ulush ham 100+ maktab = barqaror ARR.
2. **"Zukko Pro: Logoped"** — alohida premium modul (~49 000 so'm/oy). Logoped xizmatlari Toshkentda qimmat ($10–20/seans) — raqobat qila olasiz.
3. **White-label** — boshqa tillar uchun (qirg'iz, tojik, qozoq) litsenziyalash — o'xshash bozorlar, bir xil texnologiya.
4. **Davlat va xalqaro grantlar** — UNICEF, USAID, Maktabgacha ta'lim vazirligi raqamlashtirish dasturlari; "bolalar uchun xavfsiz raqamli kontent" — grant uchun mukammal profil.
5. **Kontent hamkorligi** — nashriyotlar (Meros, O'qituvchi) bilan 1-sinf darsliklariga mos modullar; reklama emas, litsenziya.
6. **Franshiza/agentlik modeli** — hududiy marketing agentliklariga (Farg'ona, Samarqand) sheriklik dasturi — komissiya evaziga ommaviy reklama.
7. **Ma'lumotlar insights (anonim, agregat)** — "o'zbek bo'g'inlarini o'zlashtirish statistikasi" — o'qituvchilar/jamiyat uchun qimmatli, reklama ham.

---

## 7. Keyingi versiya — yo'l xaritasi

### Versiya 2.4 — "Ishonch" (2–3 hafta) — P0/P1 tuzatishlar
- [ ] `.env.example` + `.gitignore` tuzatish, testlar 100% yashil
- [ ] GitHub Actions CI, README, litsenziya, topics, domen bir xillashtirish
- [ ] Maxfiylik siyosati + Foydalanish shartlari sahifalari
- [ ] Analitika (Vercel Analytics/Umami) + asosiy KPI dashboard
- [ ] Security headers (CSP) + xato monitoring (PII'siz)
- **KPI:** CI yashil, Lighthouse ≥ 90, 0 ta maxfiylik bo'shlig'i

### Versiya 2.5 — "Biznes qatlami" (1–2 oy) — monetizatsiya MVP
- [ ] Click/Payme integratsiyasi + Oila Pro obunasi
- [ ] TWA orqali Google Play chiqish
- [ ] Ota-ona haftalik Telegram hisoboti
- [ ] SW audio keshi (haqiqiy offline)
- [ ] API testlari + Playwright smoke
- [ ] STT failover (Modal FastConformer zaxira)
- **KPI:** 1 000 ro'yxatdan o'tgan, D7 ≥ 25%, obuna konversiyasi ≥ 3%

### Versiya 3.0 — "Ekotizim" (3–6 oy) — yangi modullar + B2B
- [ ] Bo'g'inlash o'rmoni ("Tez kunda" va'dasini bajarish!)
- [ ] Karra jadvali + Matematika moduli
- [ ] Sinf guruhlari + o'qituvchi paneli (maktab pilot)
- [ ] Logoped moduli (premium)
- [ ] O'zbek + rus ikki tilli
- **KPI:** 10 000 foydalanuvchi, 5+ maktab, oylik daromad xarajatni yopadi

---

## 8. Birinchi 10 kunlik amaliy reja (bugundan)

| Kun | Vazifa |
|---|---|
| 1 | `.env.example` tuzatish, testlarni yashil qilish, LICENSE, repo description/topics/homepage |
| 2 | README.md (skrinshotlar bilan) + docs/ ga fayllarni ko'chirish |
| 3 | GitHub Actions CI + main himoyasi |
| 4 | Maxfiylik siyosati sahifasi + footer'da bog'lash |
| 5 | Analitika o'rnatish (cookie'siz) + KPI dashboard |
| 6 | CSP va xavfsizlik headerlari |
| 7 | SW audio runtime caching |
| 8 | Lokal auth qarori (demo deb belgilash yoki scrypt) + parol siyosati |
| 9 | Click/Payme merchant arizasini topshirish (javob 1–2 hafta) + narx testi uchun landing A/B |
| 10 | 3 ta ota-ona bilan intervyu + 1 ta maktabga demo — keyingi sprint g'oyalari shundan |

---

## 9. Risklar

| Risk | Ehtimol | Ta'sir | Yengish |
|---|---|---|---|
| VoiceLab krediti/sifati | O'rta | Yuqori | Self-host STT (Modal), failover, TTS kesh |
| Vercel Hobby limitlari | Yuqori | O'rta | Endpointlarni birlashtirish (action=), Pro'ga o'tish ($20/oy — arzon) |
| Bolalar maxfiyligi talablari | O'rta | Yuqori | Maxfiylik siyosati, audio saqlamaslik (allaqachon bor — reklama qiling!) |
| Konkurent global o'yin | O'rta | O'rta | O'zbek tiliga chuqur moslashuv (STT, grafemalar) — ular qilolmaydi |
| Foydalanuvchisiz qolish | O'rta | Yuqori | Telegram Mini App + maktab piloti — arzon kanallardan boshlash |
| Bitta developer bog'liqligi | Yuqori | O'rta | Testlar + CI + hujjatlar (shu hujjat!) |

---

## 10. Kuzatiladigan metrikalar (KPI)

**Mahsulot:** kunlik faol bolalar (DAU), sessiya/dars, dars tugash foizi, D1/D7/D30 retensiya, streak o'rtacha uzunligi.
**Ovoz sifati:** birinchi urinishda o'tish foizi (STT), o'rtacha urinishlar/so'z, mikrofon xatolari.
**Biznes:** ota-ona ro'yxati → obuna konversiyasi, MRR, CAC (kanal bo'yicha), LTV/CAC ≥ 3, churn.
**Texnika:** API p95 javot vaqti, xato foizi (< 0.5%), STT xarajati/kun, Lighthouse ballari.

---

*Ushbu tahlil `otabekcoderr/alphabet-learning-app` reposining `arena/47f158bf-alphabet-learning-app` branchidagi holati asosida yozilgan. Kod o'zgartirilmagan.*
