# Alifbo 2.4 «Ishonch» — Batafsil backlog

> **Versiya:** 2.4.0 «Ishonch» · **Davomiyligi:** 3 hafta (3 ta 1-haftalik sprint) · **Jamoa:** 1 dasturchi + AI agent
> **Maqsad:** Mahsulotga ishonnish poydevori — 100% yashil testlar, CI, huquqiy qatlam, analitika, xavfsizlik va monitoring. **Biznes funksiyalar (to'lov, obuna) 2.5 ga qoldiriladi.**
> **Asos hujjatlar:** `TAHLIL.md` (tahlil), `AGENTS.md` (loyiha qoidalari — buzilmasligi shart), `REPORT.md` (tarixiy hisobot)
> **Holat:** Bu backlog — reja. Kod hali o'zgartirilmagan.

---

## 1. Versiya qoidalari

### 1.1 Definition of Ready (story sprintga kirishi uchun)
- [ ] Foydalanuvchi hikoyasi va acceptance criteria yozilgan
- [ ] Texnik yechim yo'li aniq (qaysi fayl/qatlam)
- [ ] Bog'liqliklar hal qilingan
- [ ] Maxfiylik ta'siri ko'rib chiqilgan (bolalar ma'lumotlari tegmasligi kerak)

### 1.2 Definition of Done (har bir story uchun — AGENTS.md §5 dan)
- [ ] `npm run typecheck && npm test && npm run build` **xatosiz o'tadi**
- [ ] Yangi mantiq uchun kamida bitta test yozilgan (TypeScript strict, `any` emas)
- [ ] UI matnlari faqat o'zbekcha; bolalar ekraniga reklama/to'lov/ochirish tugmasi tushmagan (AGENTS.md §4)
- [ ] `VITE_*` ga maxfiy kalit (bot token, API key, DB URL) kiritilmagan (AGENTS.md §3)
- [ ] `git status` da `.env*`, kalit yoki shaxsiy fayl yo'q
- [ ] Mobil `<= 640px` da gorizontal scroll yo'q
- [ ] Pedagogik qoidalar (`pedagogy.ts`, `scaffoldingTimer.ts`, `wordPoolEngine.ts`, `sttValidator.ts`) **tegilmagan** (AGENTS.md §2)

### 1.3 Umumiy texnik cheklovlar
| Cheklov | Sabab | Qoida |
|---|---|---|
| Yangi serverless endpoint emas, `?action=` bilan birlashtirish | Vercel Hobby: 12 funksiya limiti (hozir 8) | AGENTS.md §3 |
| Yangi npm kutubxonasi qo'shmaslik (imkon boricha) | Bundle hajmi, o'zgarish xavfi | Amaliy qaror |
| Route'lar uchun router kutubxonasi EMAS — `window.location.pathname` + `gateView` usuli | Router yo'q, App.tsx da `history.replaceState` allaqachon ishlatilgan | Mavjud pattern |
| Analitikada PII man: ism, publicId, transkript, audio, telefon | Bolalar maxfiyligi | AGENTS.md §3 + TAHLIL.md §2.1-④ |

### 1.4 Bu versiyaga KIRMAYDI (scope himoyasi — 2.5/3.0)
❌ Click/Payme to'lov · ❌ Obuna/Pro plan · ❌ Google Play TWA · ❌ SW audio kesh (2.5) · ❌ LessonPlayer refaktor (2.5) · ❌ API/E2E testlari (2.5) · ❌ STT failover (2.5) · ❌ Yangi o'quv modullar (3.0)

---

## 2. Epic'lar va user story'lar

> Format: **Story → Texnik eslatma → Acceptance criteria (AC) → QA tekshiruvi**
> Baholar: solo dasturchi + AI agent uchun soat (S = 2–4 soat, M = 4–8 soat, L = 1–2 kun).

---

### EPIC E1 — Ishonchlilik: testlar va CI

#### ALF-24-01 · `.env.example` tuzatish — testlarni yashil qilish · **Must** · S (2 soat)
**Story:** Men, rivojlantiruvchi sifatida, yangi klon olganimda testlar darhol o'tishini xohlayman, chunki hozir `phase1.guestAndNotifications.test.ts` `.env.example` yo'qligi uchun yiqilyapti.

**Texnik eslatma:**
- Sabab: `.gitignore` dagi `.env.*` qoidasi `.env.example` ni ham yashiradi → fayl reposida yo'q → test `ENOENT` (`src/logic/__tests__/phase1.guestAndNotifications.test.ts` ~469-qator).
- Yechim: `.gitignore` ga `!.env.example` qo'shish + `.env.example` yaratish (qiymatlar BO'SH, faqat izohlar). Test `.env.example` da `VITE_TG_BOT_TOKEN` **yo'qligini** ham tekshiradi — uni yozmaslik shart.
- `.env.example` tarkibi (server tomon, bo'sh qiymatlar bilan):

```bash# --- Ma'lumotlar bazasi ---
DATABASE_URL=
# --- Sessiya ---
SESSION_SECRET=
# --- Google OAuth ---
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
# --- Telegram bot ---
TELEGRAM_BOT_TOKEN=
TELEGRAM_BOT_USERNAME=
TELEGRAM_CHAT_ID=
TELEGRAM_ADMIN_CHAT_ID=
TELEGRAM_WEBHOOK_SECRET=
TELEGRAM_SETUP_SECRET=
# --- Ovoz xizmatlari (STT/TTS) ---
VOICELAB_API_KEY=
UZBEKVOICE_API_KEY=
STT_BACKEND_URL=
# --- Ixtiyoriy limitlar (defaultlar kodda) ---
STT_GUEST_DAILY_LIMIT=
STT_USER_DAILY_LIMIT=
STT_DAILY_GLOBAL_CAP=
TTS_DAILY_GLOBAL_CAP=
# --- Ixtiyoriy ---
PUBLIC_APP_URL=
CRON_SECRET=
# DIQQAT: VITE_ prefiksli maxfiy kalitlar bu yerga YOZILMAYDI (AGENTS.md §3).
# Eslatma: TELEGRAM_BOT_USERNAME oshkor (public) — VITE_TELEGRAM_BOT_USERNAME sifatishlatiladi.
```

**AC:**
- [ ] GIVEN yangi klon, `npm ci && npm test` WHEN ishga tushirilsa THEN barcha testlar o'tadi (0 failed; 2 ta skip qolishi mumkin)
- [ ] `.gitignore` da `!.env.example` qoidasi bor va `git status` faylni ko'rsatadi
- [ ] `.env.example` da `VITE_TG_BOT_TOKEN` va boshqa maxfiy qiymat YO'Q (test buni tekshiradi)
- [ ] `npm run typecheck && npm run build` ham o'tadi

**QA:** `rm -rf node_modules && npm ci && npm test` — toza muhitda yashil.

---

#### ALF-24-02 · GitHub Actions CI · **Must** · M (4 soat)
**Story:** Men, loyiha egasi sifatida, har bir push/PR avtomatik tekshirilishini xohlayman, chunki qo'lda tekshirishni unutish xavfi bor va AGENTS.md §5 qoidasi avtomatik bajarilishi kerak.

**Texnik eslatma:**
- Yangi fayl: `.github/workflows/ci.yml` (bu — infrastruktura fayli, ilova kodiga tegmaydi).
- Trigger: `push` (main + arena/*), `pull_request`. Node 22 LTS, `npm ci` + npm cache.
- Bosqichlar: `npm run typecheck` → `npm test` → `npm run build` → `npm run check:release`.
- Timeout 15 daqiqa; job nomi `ci` (branch protection shu nomga bog'lanadi).

**AC:**
- [ ] GIVEN push yoki PR WHEN CI yugursa THEN 4 ta bosqich ham o'tadi yoki aniq xato ko'rsatadi
- [ ] README'da CI badge'i ko'rinadi (`actions/workflows/ci.yml`)
- [ ] Ataylab buzilgan test PR'da CI'ni qizil qilishi demo qilinadi (keyin bekor qilinadi)
- [ ] Cache tufayli CI 2 daqiqadan kam ishlaydi

**QA:** Haqiqiy PR ochib sinash (yoki `act` bilan lokal).

---

#### ALF-24-03 · main branch himoyasi · **Must** · S (1 soat)
**Story:** Men, loyiha egasi sifatida, `main` ga faqat yashil CI orqali kod tushishini xohlayman, chunki jonli sayt (zukkokids.uz) shu branchdan deploy bo'ladi.

**Texnik eslatma:**
- Repo ochiq (public) — GitHub'da branch protection bepul ishlaydi.
- Sozlamalar (GitHub UI yoki `gh api`): `main` uchun — required status check `ci`, PR orqali merge majburiy, force-push taqiqlangan.

**AC:**
- [ ] GIVEN `main` ga to'g'ridan-to'g'ri push WHEN urinilsa THEN rad etiladi
- [ ] GIVEN CI'siz PR WHEN merge qilinmoqchi bo'lsin THEN taqiqlanadi
- [ ] GitHub'da "Branch protected" belgisi ko'rinadi

**QA:** Test branch'dan PR ochib, himoya qoidalari ishlashini ko'rish.

---

### EPIC E2 — GitHub presentatsiyasi

#### ALF-24-04 · Root README.md · **Must** · M (5 soat)
**Story:** Men, tashrif buyuruvchi (yoki kelajakdagi hamkor/o'quvchi) sifatida, GitHub sahifasiga kirganimda loyiha nima ekanini 30 soniyada tushunishimni xohlayman.

**Texnik eslatma:**
- Yangi fayl: `README.md` (root). Tuzilish:
  1. **Nomi + bir gaplik tavsif** + demo havola (`https://www.zukkokids.uz`)
  2. **2–3 ta skrinshot** (`docs/design/` dan — lekin `06_ozbek_alifbosi_29_harf.jpg`, `04_bosh_sahifa_xarita.jpg`, `08_ovozli_imtihon.jpg`; har biri < 300 KB ga siqilgan nusxa, masalan `docs/design/preview/`)
  3. **Xususiyatlar:** 4 bosqichli pedagogik model, ovozli AI (STT), PWA, Telegram bot, ota-ona paneli
  4. **Texnologiyalar** jadvali (React 18, TS strict, Vite 5, Vercel, Neon, FastConformer ONNX)
  5. **Arxitektura sxemasi** (ASCII — TAHLIL.md §1.2 dan qisqartirilgan)
  6. **Tez boshlash:** `npm ci`, `.env.example` → `.env` nusxa, `npm run dev:all` (frontend + lokal STT)
  7. **Buyruqlar:** `npm test`, `npm run typecheck`, `npm run build`, `npm run check:release`
  8. **Muhit o'zgaruvchilari** jadvali (faqat NOMLAR va tavsif, qiymatlar yo'q — ALF-24-01 dagi ro'yxat)
  9. **Maxfiylik bo'limi:** "Bolalar ovozi saqlanmaydi" — asosiy sotuv argumenti, `docs/MAXFIYLIK.md` ga havola
  10. **Litsenziya** + kontakt (Telegram)

**AC:**
- [ ] README GitHub'da to'g'ri ko'rinadi (skrinshotlar yuklanadi, badge ishlaydi)
- [ ] Yangi kelgan dasturchi README asosida lokal ishga tushira oladi (o'zingiz sinab ko'ring)
- [ ] Maxfiy joy yo'q: `.env` qiymatlari, token, ID yozilmagan

**QA:** Inkognito oynada README'ni "raw → render" ko'rish, barcha havolalarni bosish.

---

#### ALF-24-05 · Repo tozalash: LICENSE, topics, domen, docs/ tuzilishi · **Must** · M (4 soat)
**Story:** Men, loyiha egasi sifatida, GitHub'dagi repo tartibli va huquqan himoyalangan bo'lishini xohlayman.

**Texnik eslatma:**
- **LICENSE** — qaror: (a) yopiq — `LICENSE` da "Proprietary — All rights reserved" (B2B sotuv uchun tavsiya), yoki (b) MIT (ochiq ekotizim uchun). Tanlov egasida; backlog "yopiq" taxmin qiladi.
- **GitHub meta:** `gh repo edit` bilan:
  - description: `ZukkoKids — bolalar uchun o'zbek alifbosi va o'qish o'yini (ovozli AI, PWA) · zukkokids.uz`
  - homepageUrl: `https://www.zukkokids.uz` (hozir `alifbo-eight.vercel.app` — nomuvofiqlik, TAHLIL.md §2.1-③)
  - topics: `uzbek`, `edtech`, `education`, `kids`, `pwa`, `react`, `typescript`, `vite`, `ai`, `speech-recognition`
- **Fayllarni ko'chirish** (`git mv` — kod emas, hujjatlar):
  - `REPORT.md` → `docs/REPORT.md`
  - `audio_review.csv` → `docs/audio_review.csv`
  - `letter_sound_recording_checklist.csv` → `docs/letter_sound_recording_checklist.csv`
- `check_release.mjs` va testlar yo'llarni ishlatmasligini tekshirish (hozircha faqat `.env.example` yo'li ishlatiladi — tegmaydi).

**AC:**
- [ ] `LICENSE` fayli root'da va README'da bog'langan
- [ ] GitHub sahifasida description, topics, `zukkokids.uz` homepage ko'rinadi
- [ ] Root'da faqat loyiha fayllari qoladi (README, TAHLIL.md, BACKLOG_2.4.md — keyinchalik `docs/` ga)
- [ ] `npm test && npm run build` barqaror (yo'l o'zgarishi hech narsani buzmaydi)

**QA:** `git status`, GitHub UI'da ko'rinish.

---

### EPIC E3 — Huquqiy qatlam (bolalar mahsuloti uchun majburiy)

#### ALF-24-06 · Maxfiylik siyosati sahifasi (`/maxfiylik`) · **Must** · M (6 soat)
**Story:** Men, ota-ona sifatida, bolamning ovozi va ma'lumotlari bilan nima bo'lishini bilishni xohlayman; va men, sotuvchi sifatida, maktabga/bozorga hujjat ko'rsata olishim kerak.

**Texnik eslatma:**
- Router emas: `App.tsx` dagi `gateView` patterniga qo'shish — `window.location.pathname` (`/maxfiylik`) ni startda tekshirib, `PrivacyScreen` ko'rsatish; `window.history.replaceState` usuli allaqachon qo'llanilgan (App.tsx ~177). `vercel.json` SPA rewrite'i bu yo'lni avtomatik `index.html` ga yuboradi — yangi endpoint SHART EMAS (AGENTS.md §3 qoidasi saqlanadi).
- Yangi komponent: `src/components/LegalScreen.tsx` (Privacy + Terms uchun umumiy, `kind` prop bilan).
- Kontent (o'zbekcha, sodda tilda) — bo'limlar:
  1. Kim ma'lumot to'playdi (ZukkoKids, aloqa)
  2. Qanday ma'lumotlar: akkaunt (telefon/pochta), progress, **ovoz: faqat real vaqtda qayta ishlanadi, SAQLANMAYDI, yozilmaydi, loglanmaydi** (bu sizning kuchli tomoningiz — qalin shrift bilan!)
  3. Nima uchun: o'qish mashqini tekshirish (STT), ota-ona hisobotlari
  4. Uchinchi tomonlar: VoiceLab/UzbekVoice (STT-TTS), Google/Telegram (auth), Neon (DB), Vercel (hosting) — har biri *nima uchun*
  5. Cookie'lar: faqat texnik (sessiya) — analitika cookiesiz (ALF-24-10 shart shu!)
  6. Ota-ona huquqlari: o'chirish, eksport (progress JSON eksport allaqachon bor — unga havola), savol berish
  7. Yosh chegarasi va ota-ona roziligi
  8. O'zgarishlar tarixi (sana bilan)
- Himoya: `parentSession` yoki PIN talab qilinmaydi — hamma uchun ochiq sahifa.

**AC:**
- [ ] GIVEN kiruvchi `https://…/maxfiylik` yozsa THEN sahifa ochiladi (auth'siz), mobil 360px da o'qish qulay
- [ ] "Ovoz saqlanmaydi" degan qism aniq va ajratib ko'rsatilgan
- [ ] Sahifa FAQ (JSON-LD) va README bilan mos keladi
- [ ] `npm test` o'tadi (LegalScreen uchun smoke test)

**QA:** Android Chrome, iOS Safari, Telegram WebView'da ochish.

---

#### ALF-24-07 · Foydalanish shartlari + footer havolalari + sitemap · **Must** · S (3 soat)
**Story:** Men, ota-ona sifatida, ilova qoidalarini bilishni xohlayman; men, SEO uchun, yangi sahifalar qidiruvda ko'rinishini xohlayman.

**Texnik eslatma:**
- `/shartlar` — umumiy qoidalar: litsenziya (shaxsiy foydalanish), ta'limiy maqsad, javobgarlik cheklovi (tibbiy/terapevtik emas — ya'ni "logoped emas" ogohlantirishi), o'zgarishlar.
- Footer havolalari: `WelcomeScreen.tsx` (footer bor), `AuthScreen.tsx`, `ParentCorner.tsx` pastiga "Maxfiylik · Shartlar" matnli havolalar (bolalar ekraniga YO'Q — AGENTS.md §4: bolalar ekranida tashqi havolalar bo'lmasin; faqat kirish/ota-ona ekranlarida).
- `public/sitemap.xml` ga `/maxfiylik` va `/shartlar` qo'shish; `index.html` JSON-LD FAQ'dan ham bog'lash (faqat `relatedLink` sifatida).

**AC:**
- [ ] Ikkala sahifa ochiladi, footer havolalari ishlaydi
- [ ] Sitemap valid (Google Search Console'da "Submitted" bo'lishi mumkin)
- [ ] Bolalar ekranida (ChildHome) havola YO'Q

**QA:** Sitemap validator + mobil ko'rinish.

---

### EPIC E4 — Analitika va KPI

#### ALF-24-10 · Cookiesiz analitika + event taksonomiyasi · **Must** · M (6 soat)
**Story:** Men, mahsulot egasi sifatida, qancha bola kirishi, qaysi darsda to'xtashini bilishni xohlayman — lekin bolalar ma'lumotlari yig'ilmasligi shart.

**Texnik eslatma:**
- Tanlov (birini tanlash): **(a) Vercel Web Analytics** (Hobby'da bepul limit, cookiesiz, 1 qator skript) yoki **(b) Umami** (self-host/Umami Cloud, cookiesiz, ochiq kod). Tavsiya: **Vercel Analytics** — kam ish, infrastrukturaga mos.
- Yangi modul: `src/services/analytics.ts` — `track(event, props?)` (fire-and-forget, `navigator.sendBeacon` yoki provider SDK); `track()` hech qachon xato bermaydi (try/catch), ilova ishlashini sekinlashtirmaydi.
- **Event taksonomiyasi (faqat shular ruxsat etilgan):**

| Event | Props (faqat shular) | Qayerda |
|---|---|---|
| `app_open` | `provider: guest\|google\|telegram\|password` | App start |
| `onboarding_complete` | — | Onboarding yakuni |
| `lesson_started` | `world: 1..5`, `kind: letter\|syllable\|word\|sentence` | LessonPlayer start |
| `lesson_completed` | `world`, `stars`, `durationSec` | LessonPlayer yakuni |
| `lesson_abandoned` | `world`, `stepIndex` | LessonPlayer chiqish |
| `voice_attempt` | `result: ok\|fail`, `reason? (mic_blocked\|no_speech\|server)` — **matn EMAS** | STT javobi |
| `pwa_install` | `result: accepted\|dismissed` | PWA banner |
| `guest_registered` | — | Ro'yxatdan o'tish |
| `parent_corner_opened` | — | PIN orqali kirish |
| `feedback_sent` | — | FeedbackModal |

- **TAQIQLANGAN (kod review checklist):** ism, publicId, telefon/pochta, transkript, audio, IP, `expected` so'z, istalgan `state` maydoni.
- Test: `src/logic/__tests__/analytics.test.ts` — event nomlari ro'yxati qat'iy, propsda PII kalitlari yo'qligini tekshiruvchi.

**AC:**
- [ ] GIVEN dars tugasa THEN dashboard'da `lesson_completed` ko'rinadi (< 5 daqiqa kechikish)
- [ ] Network tab'da yuborilgan payload'da PII yo'q (qo'lda tekshirilgan)
- [ ] Analitika bloklansa/yiqilsa — ilova ishlashda davom etadi (hech qanday xato UI'ga chiqmaydi)
- [ ] `npm test` yangi test bilan o'tadi
- [ ] Cookie banner SHART EMAS (cookiesiz variant tanlangani tekshirilgan)

**QA:** Rejim (production preview) da real hodisalar kelishini kuzatish.

---

#### ALF-24-11 · KPI dashboard · **Should** · S (3 soat)
**Story:** Men, 15 daqiqada haftalik holatni ko'rmoqchiman: DAU, D7, dars yakunlash, STT muvaffaqiyati.

**Texnik eslatma:**
- 2.4 uchun engil variant: provider dashboard (Vercel Analytics yoki Umami) ga **qo'lda ko'rsatkichlar paneli** (saved views) + haftalik eksport (CSV/Notion jadval). TAHLIL.md §10 dagi KPI ro'yxati asosida.
- Soddalashtirilgan hisob-kitob: D7 retensiya = (7-kun faol / 1-kun faol). Umami'da "Retention" o'zi bor.
- Keyingi bosqichda (2.5) avtomatlashtirish.

**AC:**
- [ ] 10 ta savolga (TAHLIL.md §10) dashboard'dan javob topish mumkin
- [ ] Haftalik 15 daqiqalik ritual uchun yo'riqnoma (`docs/ANALITIKA.md` — 1 sahifa)

**QA:** Boshqa odam (ota-ona/do'st) yo'riqnoma bo'yicha topa olishi.

---

### EPIC E5 — Xavfsizlik

#### ALF-24-08 · Xavfsizlik sarlavhalari (CSP) · **Must** · M (5 soat)
**Story:** Men, loyiha egasi sifatida, saytni clickjacking va keraksiz skriptlardan himoyalashni xohlayman, chunki bolalar mahsuloti — standartlar yuqori.

**Texnik eslatma:**
- Faqat `vercel.json` dagi `headers` bo'limiga qo'shish (kod o'zgarmaydi):
  - `Content-Security-Policy` — asosiy direktivalar:
    - `default-src 'self'`
    - `script-src 'self'` (+ analitika domeni: `va.vercel-scripts.com` yoki Umami domeni)
    - `style-src 'self' 'unsafe-inline' https://fonts.googleapis.com` (React-inlinesizlash hozircha kerak — keyin qisqartiriladi)
    - `font-src https://fonts.gstatic.com`
    - `img-src 'self' data: blob:`
    - `media-src 'self' blob:` (Howler/blob audio)
    - `connect-src 'self'` (+ analitika)
    - `frame-ancestors 'none'`, `base-uri 'self'`, `form-action 'self'`
    - `worker-src 'self'` (sw.js)
  - `X-Content-Type-Options: nosniff`
  - `X-Frame-Options: DENY`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `Permissions-Policy: microphone=(self), camera=(), geolocation=(), payment=()`
- **Xavf:** CSP juda qattiq bo'lsa Google Fonts/Telegram WebView buzilishi mumkin — staging (preview deployment) da majburiy sinash.

**AC:**
- [ ] Browser console'da CSP xatolari YO'Q (barcha ekranlarni aylanib chiqish)
- [ ] Google Fonts yuklanadi, audio o'ynaydi, mikrofon ishlaydi, Telegram WebView'da ilova ochiladi
- [ ] SecurityHeaders.com yoki Lighthouse: A → olingan (yoki ≥ 95 Best Practices)
- [ ] `npm run build` o'tadi (vercel.json o'zgarishi)

**QA:** Preview URL'da: Chrome DevTools Console + Lighthouse + Telegram'da ochish.

---

#### ALF-24-09 · Xato monitoring (PII'siz) · **Must** · M (5 soat)
**Story:** Men, ilovada xato bo'lsa, ertasiga emas, o'sha zahoti Telegram orqali ogohlantirilishni xohlayman.

**Texnik eslatma:**
- **Tavsiya: variant B — ichki yechim (0 ta yangi endpoint, Hobby limit saqlanadi):**
  - Klient: `src/services/errorMonitor.ts` — `window.onerror` + `unhandledrejection` handler; payload = { message (200 belgi), stack (500 belgi, fayl nomlari), url (faqat pathname — query YO'Q), buildId, ts }.
  - Server: mavjud `/api/notifications?action=admin-alert` (api/notifications.ts ~694) — `TELEGRAM_ADMIN_CHAT_ID` ga yuboradi. Beacon uchun alohida `?action=error-report` yoki mavjud alert bilan birlashtirish (AGENTS.md §3: yangi fayl emas!).
  - Serverda ham xato matni uchun 200 belgi cheklov + kunlik limit (rateLimit.ts dan `consumeRateLimit`) — spam himoyasi.
- **Variant A (ixtiyoriy):** Sentry free tier — lekin `beforeSend` bilan PII scrubbing majburiy, kontekst diskda saqlanmasligi uchun konfiguratsiya tekshiriladi. Variant B arzonroq va maxfiylik hikoyasiga mos.

**AC:**
- [ ] GIVEN sinov xatosi yuborilsa THEN 1 daqiqa ichida admin Telegram'ida xabar (buildId bilan)
- [ ] Yuborilgan payload'da query string, ism, state, audio YO'Q
- [ ] Xato monitoring o'zi ishlamasa — ilova sekinlashmaydi (timeout + try/catch)
- [ ] Bir xil xato 10 marta kelsa — 1 ta xabar (dedup, 10 daqiqa oynasi)

**QA:** `window.onerror` chaqirib, Telegram'ni kutish.

---

### EPIC E6 — Chiqarish (release)

#### ALF-24-12 · 2.4.0 QA matritsasi va chiqarish · **Must** · M (5 soat)
**Story:** Men, versiyani chiqarishdan oldin asosiy qurilmalarda ishonch bilan sinovdan o'tkazishni xohlayman.

**QA matritsasi (qo'lda, 1 soat):**

| Scenariy | Android Chrome (360px) | iPhone Safari (375px) | Desktop (1280px) | Telegram WebView |
|---|---|---|---|---|
| Kirish → 1 dars yakunlash | ☐ | ☐ | ☐ | ☐ |
| Ovozli mashq (mikrofon) | ☐ | ☐ | ☐ | ☐ |
| PWA o'rnatish banneri | ☐ | ☐ | — | — |
| `/maxfiylik`, `/shartlar` | ☐ | ☐ | ☐ | ☐ |
| Ota-ona PIN → ParentCorner | ☐ | ☐ | ☐ | ☐ |
| Offline (avion rejim) — shell ochiladi | ☐ | ☐ | — | — |

- **Release checklist:**
  - [ ] `npm run typecheck && npm test && npm run build && npm run check:release` — hammasi yashil
  - [ ] `git status` — maxfiy fayl yo'q; `.env.example` commit qilingan
  - [ ] CI yashil; README badge ishlaydi
  - [ ] Vercel production deploy → `zukkokids.uz` da smoke test
  - [ ] Analitikada hodisalar kelyapti; xato beacon sinovdan o'tgan
  - [ ] `AGENTS.md` ga moslik tekshiruvi (§2 pedagogik qoidalarga tegilmagan — `git diff` faqat ruxsat etilgan fayllar)
  - [ ] GitHub'da `v2.4.0` release (tag + qisqa reliz notisi) — birinchi rasmiy release!

**AC:**
- [ ] Yuqoridagi matritsa to'liq to'ldirilgan
- [ ] `v2.4.0` tegi GitHub'da mavjud
- [ ] TAHLIL.md §2.1 dagi 5 ta P0/P1 muammo yopilgan

---

## 3. Sprint rejalashtirish

### Sprint 1 — «Poydevor» (hafta 1)
| Story | Soat | Natija |
|---|---|---|
| ALF-24-01 `.env.example` | 2 | Testlar 100% yashil |
| ALF-24-02 CI | 4 | Har bir push tekshiriladi |
| ALF-24-03 Branch himoyasi | 1 | main himoyalangan |
| ALF-24-04 README | 5 | GitHub sahifasi tirik |
| ALF-24-05 Repo tozalash + LICENSE | 4 | Tartib va huquqiy asos |
| **Jami** | **16 soat** | ~2 ish kuni + buffer |

### Sprint 2 — «Ishonch» (hafta 2)
| Story | Soat | Natija |
|---|---|---|
| ALF-24-06 Maxfiylik sahifasi | 6 | Huquqiy qatlam #1 |
| ALF-24-07 Shartlar + footer + sitemap | 3 | Huquqiy qatlam #2 |
| ALF-24-08 CSP headerlar | 5 | Xavfsizlik |
| ALF-24-09 Xato monitoring | 5 | Observability |
| **Jami** | **19 soat** | ~2.5 ish kuni + buffer |

### Sprint 3 — «Ko'rish va chiqarish» (hafta 3)
| Story | Soat | Natija |
|---|---|---|
| ALF-24-10 Analitika + event'lar | 6 | Ma'lumot oqimi |
| ALF-24-11 KPI dashboard | 3 | Qarorlar uchun asos |
| ALF-24-12 QA matritsasi + release | 5 | v2.4.0 chiqdi 🚀 |
| Buffer (xato/buffer) | 6 | — |
| **Jami** | **20 soat** | ~3 ish kuni + buffer |

**Jami taxmin:** ~55 soat sof ish / 3 hafta real (AI agent bilan tezroq).

---

## 4. Bog'liqlik grafigi

```
ALF-24-01 (.env.example)
   └→ ALF-24-02 (CI) ─→ ALF-24-03 (branch himoyasi)
              └→ ALF-24-04 (README badge uchun CI kerak)
   ALF-24-05 (LICENSE/topics) ─→ ALF-24-04 (README'da litsenziya)
   ALF-24-06 (Maxfiylik) ─→ ALF-24-07 (footer/sitemap) ─→ ALF-24-04 (README link)
   ALF-24-08 (CSP) ─× ALF-24-10 (analitika domeni CSP'ga kiritiladi — birga sinash)
   ALF-24-09 (monitoring) ─→ ALF-24-12 (release)
   Hammasi ─→ ALF-24-12 (QA + release)
```

---

## 5. Risklar (2.4 uchun)

| Risk | Ehtimol | Yengish |
|---|---|---|
| CSP Google Fonts/Telegram'ni buzadi | O'rta | Preview'da majburiy sinash; fallback: `style-src` ga fonts.googleapis.com kiritilgan |
| Analitika PII yig'ib qo'yadi | Past | Analytics.test.ts — PII kalitlari taqiqlovchi test; code review checklist |
| `.env.example` yangi fayl `check_release.mjs` ni buzadi | Past | U skript faqat `public/audio/` ni tekshiradi — tegmaydi |
| Vercel Analytics Hobby'da limitga uradi | Past | Umami'ga o'tish varianti ochiq qoldirilgan |
| 3 hafta cho'zilib ketadi | O'rta | Scope himoyasi (§1.4) — 2.5 ga suriladi, sifat emas |

---

## 6. Versiya muvaffaqiyati (KPI)

| Metrika | Maqsad |
|---|---|
| Testlar | 0 failed (195+ passed) |
| CI | 100% yashil, o'rtacha < 2 daqiqa |
| Maxfiylik sahifasi | Live, footer'dan topiladi |
| Analitika | kamida 8 xil event turi real ma'lumot keltirmoqda |
| Xato monitoring | Sinov xatosi Telegram'da ko'rindi |
| Lighthouse (mobil) | Performance ≥ 85, Best Practices ≥ 95, SEO ≥ 95 |
| TAHLIL.md P0/P1 | 5/5 yopilgan |

---

## 7. Keyingi qadam — 2.5 «Biznes qatlami» (pre-backlog)

2.4 tugagach darhol boshlanadigan story'lar (batafsil backlog alohida yoziladi):
1. Click/Payme merchant integratsiyasi (ariza shu hafta topshirilsin — javob 1–2 hafta)
2. Oila Pro obunasi (UI + server nazorat)
3. TWA → Google Play chiqish
4. Ota-ona haftalik Telegram hisoboti
5. SW audio kesh (haqiqiy offline)
6. API testlari + Playwright smoke
7. STT failover (Modal FastConformer zaxira)

---

*Backlog `TAHLIL.md` dagi tahlil asosida tayyorlangan. Kod fayllariga tegilmagan — bu hujjat reja sifatida yozilgan.*
