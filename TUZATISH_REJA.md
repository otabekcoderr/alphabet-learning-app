# Xatolarni tuzatish reja + AI agent promptlari

> **Maqsad:** TAHLIL.md da topilgan xato va kamchiliklarni tartib bilan tuzatish, har bir qadam uchun AI agentga **tayyor prompt** va ish tugagach **qayta tekshirish (reviewer) prompti** bilan ta'minlash.
> **Ishlatiladigan agent:** Antigravity Orchestrator (planner: Neon/Carbon, executor: Hydrogen) — yoki istalgan boshqa kod agenti.
> **Qoida:** Kodga faqat agent tegadi (shu hujjatdagi promptlar orqali), siz — faqat PR'ni ko'rib merge qilasiz.

---

## 0. Ishlash tartibi (muhim!)

1. Har bir vazifa = **alohida branch + alohida PR** (bir vazifa — bir PR, review oson).
2. Promptni agentga bering → agent ishlasin → **TEKSHIRISH promptini** yangi sessiyada bering (yoki xuddi shu agentga "endi reviewer sifatida..." deb).
3. Faqat TEKSHIRISH prompti **PASS** bergandan keyin PR'ni merge qiling.
4. Har bir session boshida **PROMPT-0** (umumiy kontekst) ni birinchi yuboring.

**Antigravity rejim tavsiyalari:**

| Vazifa turi | Antigravity rejimi |
|---|---|
| E-01…E-09 (oddiy tuzatishlar) | **Orchestrator (Neon)** — standart |
| E-04 (maxfiylik sahifasi kontenti) | Orchestrator (Neon), kontentni o'zing tasdiqlang |
| E-10 (LessonPlayer refaktori) | **Standalone Carbon yoki Neon (xhigh)** — murakkab, planner chuqur o'ylashi kerak |
| Har qanday tekshirish prompti | Standalone (arzon model ham bo'ladi — reviewer mustaqil bo'lishi muhim) |

---

## 1. Xato va kamchiliklar registri

| ID | Turi | Daraja | Muammo | Root cause (sabab) | Isbot | Holat |
|---|---|---|---|---|---|---|
| E-01 | 🐛 Xato | **P0** | 1 ta test yiqilyapti: `phase1.guestAndNotifications.test.ts` `.env.example` ni topa olmaydi (ENOENT) | `.gitignore` dagi `.env.*` qoidasi `.env.example` ni ham yashiradi → fayl reposida yo'q | Test ~469-qator; `.gitignore` 3-qator (`​.env.*`) | Ochiq |
| E-02 | 🕳️ Kamchilik | **P0** | CI/CD yo'q — push/PR avtomatik tekshirilmaydi | `.github/` papkasi umuman yaratilmagan | `ls .github` → yo'q | Ochiq |
| E-03 | 🕳️ Kamchilik | **P0** | Root README.md, LICENSE, GitHub topics/description yo'q | Repo hech qachon "ochiq hujjat" sifatida tayyorlanmagan | `ls README*` → yo'q; `gh repo view` → description bo'sh | Ochiq |
| E-04 | 🕳️ Kamchilik | **P0** | Maxfiylik siyosati / Foydalanish shartlari sahifasi yo'q — bolalar mahsuloti uchun xavf | Hech qachon yaratilmagan | `grep privacy\|maxfiylik` → 0 natija | Ochiq |
| E-05 | 🕳️ Kamchilik | **P1** | Analitika yo'q — foydalanuvchi metrikalari (DAU, retensiya) noma'lum | Analytics o'rnatilmagan | `index.html`, `main.tsx` da 0 analytics | Ochiq |
| E-06 | 🕳️ Kamchilik | **P1** | Xavfsizlik sarlavhalari yo'q (CSP, X-Frame-Options, Permissions-Policy) | `vercel.json` da faqat Cache-Control bor | `vercel.json` headers bo'limi | Ochiq |
| E-07 | 🕳️ Kamchilik | **P1** | Xato monitoring yo'q — production xatosi ertasiga bilinadi | Error tracking o'rnatilmagan | — | Ochiq |
| E-08 | 🕳️ Kamchilik | **P2** | Service Worker audio keshlamaydi — offline'da 524 ta mp3 ishlamaydi | `sw.js` da faqat `/assets/` cache-first, `/audio/` uchun qoida yo'q | `public/sw.js` fetch handler | Ochiq |
| E-09 | 🕳️ Kamchilik | **P2** | Lokal (localStorage) hisoblar: parol **SHA-256** + minimal 6 belgi — zaif | `hashAccountPassword` sha256Hex ishlatadi; server tomonda scrypt bor, lokal ombor zaif | `src/logic/auth.ts` ~238-241, ~327 | Ochiq |
| E-10 | 🧱 Qarz | **P2** | `LessonPlayer.tsx` — 3 380 qator, `ParentCorner.tsx` — 1 658, `App.tsx` — 1 322 | Modullar vaqt o'tishi bilan kattalashgan | `wc -l src/components/*.tsx` | Ochiq |
| E-11 | 🕳️ Kamchilik | **P2** | Domen nomuvofiqligi: GitHub `homepageUrl` = `alifbo-eight.vercel.app`, SEO canonical = `zukkokids.uz` | Repo meta yangilanmagan | `gh repo view` vs `index.html` | Ochiq |
| E-12 | 🧹 Tartib | **P3** | Repo root'da ish hujjatlari (`REPORT.md`, `audio_review.csv`, `letter_sound_recording_checklist.csv`), `docs/design/` 4.9 MB JPG | Hech qachon tartibga solinmagan | `ls` root | Ochiq |

**Tartib (bajarish rejasi):**

```
Bosqich A (1 kun):     E-01                          → testlar 100% yashil
Bosqich B (hafta 1):   E-02, E-03, E-11              → CI + GitHub presentatsiyasi
Bosqich C (hafta 2):   E-04, E-06, E-07              → huquqiy + xavfsizlik + monitoring
Bosqich D (hafta 3):   E-05, E-08, E-09              → analitika + offline + auth
Bosqich E (keyin):     E-10, E-12                    → refaktor + tozalash (BACKLOG_2.5 bilan)
```

---

## 2. AI agent promptlari

> Barcha promptlar **nusxa olib** agentga yuborish uchun tayyor. `[...]` joylarini o'zingiz to'ldirasiz.

---

### PROMPT-0 — Sessiya boshida (har bir yangi sessiyada BIRINCHI yuboriladi)

```
Sen ZukkoKids (Alifbo) loyihasida ishlaydigan kod agentisan. Ishonchli ishla, lekin qoidalarga qat'iy amal qil.

LOYIHA: React 18 + TypeScript (strict) + Vite 5 (frontend), Vercel Serverless + Neon Postgres (api/),
Python FastConformer STT (backend/). Brend: ZukkoKids (https://www.zukkokids.uz) — 6–10 yoshli bolalar
uchun o'zbek alifbosini o'rgatuvchi ovozli o'yin. Repo: otabekcoderr/alphabet-learning-app.

MAJBURIY QOIDALAR (AGENTS.md — buzilmasin):
1. src/logic/pedagogy.ts, scaffoldingTimer.ts, wordPoolEngine.ts, sttValidator.ts, optionShuffle.ts
   fayllariga TEGMA (pedagogik yadro — buzilmasligi shart).
2. VITE_* o'zgaruvchilarga maxfiy kalit (bot token, API key, DB URL) QO'SHMA.
3. Vercel Hobby: api/ papkasida maksimum 12 serverless funksiya (hozir 8) — yangi fayl ochma,
   kerak bo'lsa mavjud faylga ?action= bilan qo'sh (AGENTS.md §3).
4. UI matnlari faqat o'zbekcha. Bolalar ekraniga reklama, to'lov oynasi yoki o'chirish tugmasi qo'yma.
5. Har bir o'zgarishdan keyin majburiy tekshiruv:
   npm run typecheck && npm test && npm run build
   — uchalasi ham xatosiz o'tishi SHART. Test yiqilsa, tuzatib bo'lmaguncha to'xtama.
6. Ishlash tartibi: alohida branch yarat (fix/[qisqa-nom]), o'sha erga ishla, commit qil, push qil
   va PR och (base: main). main'ga to'g'ridan-to'g'ri push QILMA.
7. .env, .env.*, api.txt, kalit yoki shaxsiy fayllarni hech qachon commit qilma.
8. TypeScript strict saqlansin — `any` ishlatma.

HISOBOT FORMATI (har bir vazifadan keyin shu formatda javob ber):
1. ROOT CAUSE (agar xato bo'lsa) — fayl:qator bilan
2. QILINGAN O'ZGARISHLAR — fayllar ro'yxati + har birida nima qilindi
3. TEKSHIRUV NATIJALARI — buyruqlar va xulosasi (real output, "o'tdi" deb yozma)
4. QOLGAN RISKLAR / savollar
```

---

### PROMPT-1 (E-01) — `.env.example` tuzatish → testlar yashil · **Birinchi vazifa**

```
VAZIFA: Yiqilgan testni tuzat — .env.example faylini yarat va .gitignore ni to'g'rila.

ROOT CAUSE: .gitignore dagi `.env.*` qoidasi `.env.example` ni ham yashiradi → fayl reposida yo'q
→ src/logic/__tests__/phase1.guestAndNotifications.test.ts (~469-qator) ENOENT bilan yiqilyapti.

QADAMLAR:
1. .gitignore ga quyidagi qoidani qo'sh (`.env.*` dan KEYIN, tartib muhim):
   !.env.example
2. Loyiha root'ida .env.example yarat — quyidagi tarkibda (barcha qiymatlar BO'SH, faqat nomlar
   va izohlar; hech qanday haqiqiy kalit/token YO'Q):
   - DATABASE_URL= (Neon Postgres)
   - SESSION_SECRET=
   - GOOGLE_CLIENT_ID= / GOOGLE_CLIENT_SECRET=
   - TELEGRAM_BOT_TOKEN= / TELEGRAM_BOT_USERNAME= / TELEGRAM_CHAT_ID= / TELEGRAM_ADMIN_CHAT_ID=
   - TELEGRAM_WEBHOOK_SECRET= / TELEGRAM_SETUP_SECRET=
   - VOICELAB_API_KEY= / UZBEKVOICE_API_KEY= / STT_BACKEND_URL=
   - STT_GUEST_DAILY_LIMIT= / STT_USER_DAILY_LIMIT= / STT_DAILY_GLOBAL_CAP= / TTS_DAILY_GLOBAL_CAP=
   - PUBLIC_APP_URL= / CRON_SECRET=
   + oxirida izoh: "DIQQAT: VITE_ prefiksli maxfiy kalitlar bu faylga YOZILMAYDI (AGENTS.md §3).
   TELEGRAM_BOT_USERNAME oshkor (public) — VITE_TELEGRAM_BOT_USERNAME sifatida ishlatiladi."
3. MAJBURIY: .env.example tarkibida `VITE_TG_BOT_TOKEN` matni UMUMAN bo'lmasin
   (test aynan shuni tekshiradi: expect(envExample).not.toContain('VITE_TG_BOT_TOKEN')).
4. npm run typecheck && npm test && npm run build — barchasi xatosiz o'tishi kerak.
   Testlar hisobi: 0 failed (hozir 1 failed / 194 passed / 2 skipped).

CHEKLOV: Faqat .gitignore va .env.example tegiladi. BOSHQA HECH BIR FAYLGA TEGMA.
```

**PROMPT-1-T — Qayta tekshirish (yangi sessiyada yuboring):**

```
Sen mustaqil code reviewer san. Ishonma — hamma narsani o'zing mustaqil tekshir.
Vazifa: ".env.example tuzatish" (E-01) ishini qabul qilishdan oldin tekshir.

TEKSHIRUV RO'YXATI:
1. git diff origin/main...HEAD — faqat 2 fayl teganganmi (.gitignore, .env.example)?
   Boshqa faylga tegilgan bo'lsa — ❌ FAIL.
2. .gitignore da `!.env.example` qoidasi `.env.*` dan KEYIN turibdi? `git check-ignore .env.example`
   buyrug'i faylni ignore QILMASLIGI kerak (bo'sh chiqishi kerak).
3. .env.example da `VITE_TG_BOT_TOKEN` va boshqa haqiqiy kalit/token yo'qmi?
   (grep bilan tekshir: kalitga o'xshash uzun satrlar, "Bearer", "sk-", raqamli tokenlar)
4. npm ci (agar kerak bo'lsa) && npm run typecheck && npm test && npm run build
   — REAL ishga tushirib ko'r, men aytganimni emas, natijani ko'rsat.
   Kutilgan: 0 failed. Test fayli: phase1.guestAndNotifications.test.ts — endi o'tishi kerak.
5. Agar 2 ta skip qolgan bo'lsa — bu normal (maxfiy muhitga bog'liq testlar).

XULOSA FORMATI:
✅ PASS yoki ❌ FAIL
DALILLAR: (har bir band uchun buyruq natijasi — qisqartirilgan)
AGAR FAIL BO'LSA: aniq tuzatish yo'riqnomasi (qaysi fayl, nima o'zgarishi kerak)
```

---

### PROMPT-2 (E-02) — GitHub Actions CI + branch himoyasi

```
VAZIFA: GitHub Actions CI workflow yarat va main branch himoyasini yo'lga qoy.

QADAMLAR:
1. .github/workflows/ci.yml yarat:
   - trigger: push (main ham, fix/* ham) va pull_request
   - Node 22 LTS, npm cache bilan npm ci
   - Bosqichlar (ketma-ket): npm run typecheck → npm test → npm run build → npm run check:release
   - timeout-minutes: 15
   - Job nomi: ci (branch protection shu nomga bog'lanadi)
2. README.md ga CI badge qo'sh (PROMPT-3 dan KEYIN ham bo'lishi mumkin — agar README hali
   bo'lmasa, badge kodini hisobotda yozib qoldir).
3. gh buyrug'i bilan branch protection sozlang (repo ochiq, free plan ishlaydi):
   gh api repos/otabekcoderr/alphabet-learning-app/branches/main/protection \
     --method PUT -H "Accept: application/vnd.github+json" \
     -f 'required_status_checks[strict]=true' -f 'required_status_checks[contexts][]=ci' \
     -f 'enforce_admins=true' -f 'required_pull_request_reviews[required_approving_review_count]=0' \
     -f 'restrictions=null' -f 'allow_force_pushes=false'
   (agar gh api ishlamasa — GitHub UI yo'riqnomasini hisobotda yozib qoldir: Settings → Branches →
   Add rule → main → Require status checks → "ci")
4. CI xatosiz o'tishini tekshir: o'zgarmagan kodda ham u yashil bo'lishi kerak
   (ESLATMA: E-01 tugallanmagani uchun test qizil bo'lsa, avval PROMPT-1 ni bajaring).

CHEKLOV: Faqat .github/workflows/ci.yml (yangi fayl) + ixtiyoriy README badge. Kod fayllariga TEGMA.
```

**PROMPT-2-T — Qayta tekshirish:**

```
Sen mustaqil reviewer san. "CI + branch himoyasi" (E-02) ishini tekshir, ISHONMA.

1. .github/workflows/ci.yml syntax to'g'rimi? (yaml validate — onlayn yoki python -c "import yaml; yaml.safe_load(open('.github/workflows/ci.yml'))")
2. 4 ta bosqich borligini tekshir: typecheck, test, build, check:release. Hech biri tushib qolmaganmi?
3. Trigger to'g'ri: push + pull_request.
4. Branch protection haqiqatan yo'lga qo'yilganmi? gh api repos/otabekcoderr/alphabet-learning-app/branches/main/protection
   buyrug'i bilan tekshir (yoki GitHub UI screenshot talab qil).
5. Hisobotda ko'rsatilgan CI run'ining haqiqiy natijasini ko'rsatilsin (link yoki log).
6. Kod fayllariga tegilmaganini git diff bilan tasdiqla.

XULOSA: ✅ PASS / ❌ FAIL + dalillar + (FAIL bo'lsa) aniq tuzatish.
```

---

### PROMPT-3 (E-03, E-11) — README + LICENSE + GitHub meta (domen bir xillashtirish)

```
VAZIFA: GitHub presentatsiyasini tayyorla — README.md, LICENSE, repo meta, domen bir xil.

QADAMLAR:
1. Root README.md yarat (o'zbekcha), tuzilishi:
   - Nomi + 1 gaplik tavsif + demo: https://www.zukkokids.uz
   - 2-3 ta skrinshot: docs/design/ dan — 06_ozbek_alifbosi_29_harf.jpg, 04_bosh_sahifa_xarita.jpg,
     08_ovozli_imtihon.jpg — lekin ular katta (docs/design/ ~5MB), docs/design/preview/ ga
     ~300KB li siqilgan nusxalarini tayyorla (magick yoki sips bilan) va README'dan shularni link qil
   - Xususiyatlar: 4 bosqichli pedagogik model, ovozli AI (STT), PWA, Telegram bot, ota-ona paneli
   - Texnologiyalar jadvali (React 18, TS strict, Vite 5, Vercel, Neon Postgres, FastConformer ONNX)
   - Tez boshlash: npm ci → .env.example dan .env nusxala → npm run dev:all
   - Buyruqlar: npm test, npm run typecheck, npm run build, npm run check:release
   - Muhit o'zgaruvchilari jadvali: FAQAT nomlar + tavsif (qiymat emas!)
   - Maxfiylik bo'limi: "Bolalar ovozi saqlanmaydi" + maxfiylik sahifasi havolasi
     (agar /maxfiylik hali tayyor bo'lmasa — "tayyorlanmoqda" deb yoz)
   - Litsenziya + kontakt
2. LICENSE yarat: yopiq litsenziya (tavsiya — B2B uchun):
   "Proprietary — All rights reserved. Copyright (c) 2026 [ism]. See LICENSE terms."
   (Agar ochiq litsenziya xohlasangiz — MIT; hisobotda ikkala variant kodini ham ber.)
3. GitHub meta (gh repo edit bilan):
   gh repo edit otabekcoderr/alphabet-learning-app \
     --description "ZukkoKids — bolalar uchun o'zbek alifbosi va o'qish o'yini (ovozli AI, PWA) · zukkokids.uz" \
     --homepage "https://www.zukkokids.uz" \
     --add-topic uzbek --add-topic edtech --add-topic education --add-topic kids \
     --add-topic pwa --add-topic react --add-topic typescript --add-topic vite \
     --add-topic ai --add-topic speech-recognition
   (ESLATMA: hozir homepageUrl = alifbo-eight.vercel.app — nomuvofiqlik, E-11 shu yerda yopiladi)
4. Ish hujjatlarini ko'chir (agar rozilik bo'lsa): git mv REPORT.md docs/ ; git mv audio_review.csv
   docs/ ; git mv letter_sound_recording_checklist.csv docs/ — VA keyin npm test ishlashini
   tekshir (testlar ularning yo'llarini ishlatmasligi kerak — ishlatgan bo'lsa, testdagi yo'lni
   ham yangilash kerak, lekin test mantig'iga TEGMA).
5. npm run typecheck && npm test && npm run build — xatosiz.

CHEKLOV: src/, api/, backend/ fayllariga TEGMA. Faqat README.md, LICENSE, docs/ tuzilishi, GitHub meta.
```

**PROMPT-3-T — Qayta tekshirish:**

```
Sen mustaqil reviewer san. "README + LICENSE + GitHub meta" (E-03, E-11) ishini tekshir.

1. README.md render qilinishini tekshir — barcha rasm havolalari ishlaydi (fayllar mavjud),
   badge (agar bo'lsa) ko'rinadi. Raw holda ham o'qiladi.
2. Maxfiylik: README da .env qiymati, token, ID, kalit yo'qmi? (grep: "token", "secret", "key",
   uzun satrlar) — agar biror kalit qochib ketgan bo'lsa ❌ FAIL.
3. LICENSE fayli root'da mavjud va README'da bog'langan.
4. gh repo view otabekcoderr/alphabet-learning-app bilan tekshir: description, homepage
   (https://www.zukkokids.uz), topics (kamida 5 ta) to'g'ri ko'rsatilgan.
5. Domen bir xil: index.html canonical = https://www.zukkokids.uz/ va GitHub homepage ham shu.
6. Ko'chirilgan fayllar (REPORT.md va boshqalar) yo'qolmagan, docs/ da turganini ko'rsat.
7. npm run typecheck && npm test && npm run build — real natija.

XULOSA: ✅ PASS / ❌ FAIL + dalillar.
```

---

### PROMPT-4 (E-04) — Maxfiylik siyosati + Foydalanish shartlari

```
VAZIFA: /maxfiylik va /shartlar sahifalarini yarat — bolalar mahsuloti uchun huquqiy qatlam.

TEXNIK YONDASHUV (router KERAK EMAS — AGENTS.md §3 ga mos):
1. src/components/LegalScreen.tsx yarat — bitta komponent, `kind: 'privacy' | 'terms'` prop bilan.
2. App.tsx da startda window.location.pathname ni tekshirish qoidasini qo'sh (mavjud pattern ga mos —
   App.tsx ~177 da history.replaceState allaqachon ishlatilgan):
   pathname === '/maxfiylik' → <LegalScreen kind="privacy" /> render qil (boshqa ekranlarsiz)
   pathname === '/shartlar' → <LegalScreen kind="terms" />
   Boshqa route tizimi, kutubxona QO'SHMA. vercel.json SPA rewrite'i bu yo'llarni allaqachon
   index.html ga yuboradi — yangi serverless endpoint SHART EMAS.
3. Footer havolalari: WelcomeScreen.tsx (footer bor), AuthScreen.tsx, ParentCorner.tsx ga
   kichik matnli havola: "Maxfiylik · Shartlar". ChildHome (bolalar ekraniga) QO'SHMA
   (AGENTS.md §4: bolalar ekranida tashqi havolalar bo'lmasin).
4. public/sitemap.xml ga /maxfiylik va /shartlar qatorlarini qo'sh.

KONTENT — /maxfiylik (o'zbekcha, sodda tilda, har bo'lim 2-4 gap):
1. Kim ma'lumot to'playdi (ZukkoKids, aloqa uchun [Telegram/pochta])
2. Qanday ma'lumotlar: akkaunt (telefon/pochta), o'qish progressi, va eng muhimi:
   **OVOZ: faqat real vaqtda ovozli tekshiruv uchun qayta ishlanadi — SAQLANMAYDI, YOZILMAYDI,
   LOGGA TUSHMAYDI** (bu bo'limni qalin shrift bilan ajrat — bu mahsulotning ishonch argumenti)
3. Nima uchun: o'qish mashqini tekshirish (STT), ota-ona hisobotlari
4. Uchinchi tomonlar: VoiceLab/UzbekVoice (STT/TTS), Google/Telegram (auth), Neon (ma'lumotlar
   bazasi), Vercel (hosting) — har biri NIMA UCHUN ishlatilishini yoz
5. Cookie'lar: faqat texnik (sessiya) — reklama cookie'lari yo'q
6. Ota-ona huquqlari: ma'lumotni o'chirish, eksport (JSON eksport funksiyasi bor — havola berish),
   savol berish
7. Yosh chegarasi va ota-ona roziligi
8. O'zgarishlar tarixi (sana: 2026-12-XX)

KONTENT — /shartlar: umumiy qoidalar (shaxsiy foydalanish litsenziyasi), ta'limiy maqsad,
javobgarlik cheklovi (bu tibbiy/logopedik xizmat EMAS — ogohlantirish), o'zgarishlar tartibi.

5. LegalScreen uchun 1 ta smoke test yoz (src/logic/__tests__/ ichida yoki src/__tests__/ da):
   komponent render bo'ladi, ikkala kind uchun asosiy bo'limlar mavjud.

6. npm run typecheck && npm test && npm run build — xatosiz.

CHEKLOV: Yangi serverless endpoint OCHMA (Vercel Hobby limit). UI faqat o'zbekcha.
Pedagogik fayllarga TEGMA. Kontent — huquqiy matn emas, Foydalanuvchi tushunadigan oddiy til.
```

**PROMPT-4-T — Qayta tekshirish:**

```
Sen mustaqil reviewer san. "Maxfiylik siyosati + Shartlar" (E-04) ishini tekshir.

1. /maxfiylik va /shartlar sahifalari ochiladi (npm run dev bilan ko'r, pathname orqali).
   Mobil 360px kenglikda o'qish qulayligini tekshir (overflow-x yo'q).
2. "Ovoz saqlanmaydi" degan qism aniq, qalin va ajratib ko'rsatilganmi?
3. Uchinchi tomonlar ro'yxati to'liq: VoiceLab/UzbekVoice, Google/Telegram, Neon, Vercel.
4. Bolalar ekranida (ChildHome) footer havolasi YO'Q — kodni o'qib tasdiqla.
5. Yangi api/ fayli yaratilmagan: ls api/ — 8 ta endpoint qolgan (limit 12).
6. Sitemap yangilangan va XML valid.
7. Smoke test bor va npm test da o'tadi.
8. npm run typecheck && npm run build — xatosiz.

QO'SHIMCHA (muhim): Kontentni o'zbek tilida o'qib chiq — tushunarsiz yuridik jargon yoki
botilgan o'zbekcha bo'lsa, ❌ FAIL deb belgilab, taklif qilingan tahrirni yoz.

XULOSA: ✅ PASS / ❌ FAIL + dalillar.
```

---

### PROMPT-5 (E-06) — Xavfsizlik sarlavhalari (CSP)

```
VAZIFA: vercel.json ga xavfsizlik sarlavhalarini qo'sh.

QADAMLAR:
1. vercel.json dagi headers massiviga yangi qoida qo'sh ("source": "/(.*)" uchun, mavjud
   Cache-Control qoidalariga TEGMASDAN):
   - Content-Security-Policy:
     default-src 'self';
     script-src 'self' https://va.vercel-scripts.com;
     style-src 'self' 'unsafe-inline' https://fonts.googleapis.com;
     font-src https://fonts.gstatic.com;
     img-src 'self' data: blob:;
     media-src 'self' blob:;
     connect-src 'self' https://vitals.vercel-insights.com;
     worker-src 'self';
     frame-ancestors 'none';
     base-uri 'self';
     form-action 'self'
     (ESLATMA: Google Fonts index.html da yuklanadi — fonts.googleapis.com va fonts.gstatic.com
     SHART; Howler blob audio — media-src 'self' blob: SHART; sw.js — worker-src 'self')
   - X-Content-Type-Options: nosniff
   - X-Frame-Options: DENY
   - Referrer-Policy: strict-origin-when-cross-origin
   - Permissions-Policy: microphone=(self), camera=(), geolocation=(), payment=()
2. JSON syntax tekshir (python -c "import json; json.load(open('vercel.json'))").
3. npm run build — xatosiz (vercel.json o'zgarishi build'ga ta'sir qilmasligi kerak).

OGOHLANTIRISH: CSP juda qattiq bo'lsa Google Fonts yuklanmaydi yoki audio ishlamaydi.
Agar preview deployment bo'lsa — barcha ekranlarni aylanib, brauzer Console'idagi CSP
xatolarini tekshir. Xato bo'lsa — directive ni kengaytir (lekin frame-ancestors 'none'
va base-uri 'none' emas 'self' qat'iy qoladi).

CHEKLOV: Faqat vercel.json tegiladi. Kod fayllariga TEGMA.
```

**PROMPT-5-T — Qayta tekshirish:**

```
Sen mustaqil reviewer san. "Xavfsizlik sarlavhalari" (E-06) ishini tekshir.

1. vercel.json JSON valid.
2. Barcha 5 ta sarlavha bor: CSP, X-Content-Type-Options, X-Frame-Options,
   Referrer-Policy, Permissions-Policy. frame-ancestors 'none' bor.
3. CSP Google Fonts (fonts.googleapis.com, fonts.gstatic.com) va blob: (audio) uchun
   ruxsat beradi — aks holda ilova buziladi.
4. npm run build — xatosiz. Agar preview bo'lsa — curl -I bilan sarlavhalarni ko'rsat.
5. Kod fayllariga tegilmagan (git diff).

XULOSA: ✅ PASS / ❌ FAIL + dalillar.
```

---

### PROMPT-6 (E-07) — Xato monitoring (PII'siz, yangi endpoint'siz)

```
VAZIFA: Production xatolari Telegram orqali ogohlantirish tizimini yarat.

YONDASHUV (variant B — 0 ta yangi serverless funksiya, Hobby limit saqlanadi):
1. src/services/errorMonitor.ts yarat:
   - window.onerror va unhandledrejection handlerlari
   - Payload (faqat shular): message (200 belgiga kesilgan), stack (500 belgi),
     pathname (query string YO'Q!), buildId, timestamp
   - TAQIQLANGAN: query params, ism, publicId, state, audio, transkript, IP
   - sendBeacon bilan yuborish; timeout 3s; yuborilsa-yuborilmasa — ilova ishlashda davom etsin
     (try/catch, hech qanday xato UI'ga chiqmasin)
   - Dedup: bir xil xato (message hash) 10 daqiqa ichida 1 marta yuborilsin
2. Server tomon: api/notifications.ts da mavjud admin-alert action'ini kengaytir YOKI
   qo'shimcha action qo'sh (?action=error-report — yangi fayl EMAS, AGENTS.md §3):
   - Body dan faqat yuqoridagi maydonlarni qabul qil, ularni ham chekla (200/500 belgi)
   - kunlik limit (api/_lib/rateLimit.ts dan consumeRateLimit) — spam himoyasi
   - TELEGRAM_ADMIN_CHAT_ID ga yuborish (mavjud telegramBot helperlaridan foydalan)
3. App.tsx (yoki main.tsx) da errorMonitor ni ishga tushirish chaqirig'i (1-2 qator).
4. errorMonitor uchun unit test: payload tarkibida PII yo'qligini tekshiruvchi test.
5. npm run typecheck && npm test && npm run build — xatosiz.

CHEKLOV: Yangi api/ fayli OCHMA. Maxfiylik: payload da hech qanday foydalanuvchi ma'lumotlari bo'lmasin.
```

**PROMPT-6-T — Qayta tekshirish:**

```
Sen mustaqil reviewer san. "Xato monitoring" (E-07) ishini tekshir.

1. src/services/errorMonitor.ts da PII yo'q: kodni o'qib tekshir — query string, ism, publicId,
   state, audio, transkript YIG'ILMAYDI. (git diff bilan o'qib ko'r)
2. api/ papkasida fayl soni oshganmi? ls api/*.ts — 8 tadan oshmasligi kerak (yangi fayl
   ochilgan bo'lsa ❌ FAIL — AGENTS.md §3 buzilgan).
3. Dedup mantiqi bor (bir xil xato 10 daqiqada 1 marta).
4. Unit test payload PII tekshiruvi uchun bor va o'tadi.
5. npm run typecheck && npm test && npm run build — real natija.
6. (Agar imkon bo'lsa) sinov: window.onerror ni chaqirib, /api/notifications endpointiga
   so'rov ketganini Network tabdan ko'rsat.

XULOSA: ✅ PASS / ❌ FAIL + dalillar.
```

---

### PROMPT-7 (E-05) — Analitika (cookiesiz, PII'siz)

```
VAZIFA: Cookiesiz analitika o'rnat + event taksonomiyasini qo'sh.

YONDASHUV (variantlardan birini tanla — tavsiya: Vercel Web Analytics, Hobby'da bepul limit):
1. Tanlangan yechimni o'rnat (Vercel Analytics uchun @vercel/analytics paketi + main.tsx ga
   <Analytics /> — yoki Umami: index.html ga skript).
2. src/services/analytics.ts yarat: track(event, props?) funksiyasi — fire-and-forget,
   try/catch, hech qachon ilovani sekinlashtirmasin yoki xato bermasin.
3. Event taksonomiyasi (faqat shular ruxsat etilgan — boshqa prop QO'SHMA):
   - app_open {provider: guest|google|telegram|password}
   - onboarding_complete {}
   - lesson_started {world: 1..5, kind: letter|syllable|word|sentence}
   - lesson_completed {world, stars, durationSec}
   - lesson_abandoned {world, stepIndex}
   - voice_attempt {result: ok|fail, reason?: mic_blocked|no_speech|server} — MATN EMAS!
   - pwa_install {result: accepted|dismissed}
   - guest_registered {}
   - parent_corner_opened {}
   - feedback_sent {}
4. Chaqiruv joylari: App.tsx (app_open), LessonPlayer (lesson_*, voice_attempt),
   PwaInstallBanner (pwa_install), AuthScreen (guest_registered), ParentCorner
   (parent_corner_opened), FeedbackModal (feedback_sent).
5. src/logic/__tests__/analytics.test.ts: event nomlari qat'iy ro'yxat bilan mosligi VA
   props kalitlarida PII (name, publicId, contact, transcript, audio) yo'qligini tekshiruvchi test.
6. npm run typecheck && npm test && npm run build — xatosiz.

CHEKLOV: Cookie banner SHART EMAS (cookiesiz variant majburiy). VITE_* ga maxfiylik qo'shma.
Bolalar ma'lumotlari — hech qanday holatda analytics'ga tushmasin (AGENTS.md §3).
```

**PROMPT-7-T — Qayta tekshirish:**

```
Sen mustaqil reviewer san. "Analitika" (E-05) ishini tekshir.

1. analytics.ts o'qib chiq — har bir event props ro'yxati yuqoridagi jadvalga mosmi?
   Qo'shimcha prop qo'shilgan bo'lsa — ❌ FAIL.
2. PII testi bor va npm test da o'tadi.
3. Analitika bloklansa (adblock) — ilova ishlashda davom etadi: analytics.ts da
   try/catch borligini tasdiqla.
4. Cookie banner qo'shilmagan (cookiesiz variant).
5. Chaqiruv joylari to'g'ri: LessonPlayer, App, PwaInstallBanner da track() chaqiruvi bor.
6. npm run typecheck && npm test && npm run build — real natija.
7. Agar preview bo'lsa — dashboard'da hodisa kelishini ko'rsat.

XULOSA: ✅ PASS / ❌ FAIL + dalillar.
```

---

### PROMPT-8 (E-08) — Service Worker audio keshi (haqiqiy offline)

```
VAZIFA: sw.js ga /audio/ uchun runtime caching qo'sh — offline'da ovoz ishlashi uchun.

QADAMLAR:
1. public/sw.js dagi fetch handlerga yangi qoida qo'sh (mavjud /assets/ qoidasiga TEGMASDAN):
   - url.pathname.startsWith('/audio/') bo'lsa → stale-while-revalidate:
     keshdan bersin (tez), fon rejimida yangilasin; agar keshda yo'q bo'lsa — tarmoqdan
     olib keshga qo'ysin. 404/xato bo'lsa — cache'ga QO'YMAY, oddiy response qaytarsin.
   - Cache hajmi nazorati: audio keshi uchun ~30 MB chegara (agar bo'lsa — eski yozuvlarni
     o'chirish; oddiy usul: CACHE_NAME bilan versiyalash ham bo'ladi).
2. Eng muhim audio fayllarni install bosqichida precache qilish (ixtiyoriy, lekin tavsiya):
   kamida 30-50 ta eng ko'p ishlatiladigan fayl (item_*.mp3, instr_*.mp3 dan asosiylari).
   ESLATMA: 524 fayl / 17MB — hammasini precache QILMA (birinchi yuklanish sekinlashadi),
   faqat yadro to'plamini.
3. sw.js BUILD_ID placeholder allaqachon bor — audio cache nomini ham CACHE_NAME bilan bog'la.
4. npm run build && npm run check:release — xatosiz.

TEKSHIRUV USULI (o'zing ham ko'r): npm run dev → ilovani och → DevTools → Application →
Cache Storage → audio fayllar keshlanganini ko'r → Network "Offline" → sahifani qayta yukla
→ ovozli mashq ishlashini sinab ko'r.

CHEKLOV: Faqat public/sw.js tegiladi (va ixtiyoriy ro'yxat fayli). Kod fayllariga TEGMA.
AGENTS.md §4: ovoz faqat pre-generatsiya qilingan mp3 — sw.js uni faqat KESHLAYDI.
```

**PROMPT-8-T — Qayta tekshirish:**

```
Sen mustaqil reviewer san. "SW audio keshi" (E-08) ishini tekshir.

1. sw.js o'qib chiq: /audio/ uchun stale-while-revalidate qoidasi to'g'ri yozilgan
   (keshdan beradi → fon yangilash; xatoda cache'ga yozmaydi).
2. Barcha audio (17MB) precache QILINMAGAN — faqat kichik yadro to'plami.
3. npm run build — xatosiz. sw.js serviceworker sifatida valid (syntax).
4. (Agar imkon bo'lsa) DevTools Application → Cache Storage da audio keshlanganini ko'rsat.
5. Kod fayllariga tegilmagan.

XULOSA: ✅ PASS / ❌ FAIL + dalillar.
```

---

### PROMPT-9 (E-09) — Lokal auth xavfsizligini kuchaytirish

```
VAZIFA: localStorage hisoblaridagi parol himoyasini kuchaytir.

MUAMMO: src/logic/auth.ts ~238-241 — hashAccountPassword salt+password ni SHA-256 bilan
hashlaydi (zaif — localStorage dump'dan brute-force oson). Minimal parol 6 belgi (~327-qator).

QADAMLAR (ikkala variantdan birini tanla — hisobotda sababini yoz):
VARIANT A (tavsiya — kamroq xavf): Lokal hisoblar faqat OFFLINE DEMO ekanini rasmiylashtir:
1. AuthScreen da lokal ro'yxatdan o'tish formasi yonida kichik izoh: "Bu mahalliy (demo) hisob —
   ma'lumotlar faqat shu qurilmada saqlanadi. To'liq himoyalangan hisob uchun Google/Telegram
   orqali kiring."
2. Parol minimal uzunligini 8 belgiga oshir + kamida 1 raqam talab qil.
3. Lokal hash'ni scrypt ga o'tkazish (browser uchun WebCrypto PBKDF2 — scrypt emas, PBKDF2
   100 000+ iteratsiya) YOKI hashAccountPassword ni salt bilan 2 marta SHA-256 (kamida better).
4. progressStorage schemaVersion ni O'ZGARTIRMA (AGENTS.md §5 backward compatibility) —
   eski hisoblar ishlashda davom etsin (migrate funksiyasi orqali).

VARIANT B: Lokal auth'ni olib tashlash (faqat Google/Telegram/server auth qoladi).
— bu katta o'zgarish, faqat mahsulot qarori bilan.

5. src/logic/__tests__/authAndOnboarding.test.ts ga yangi testlar: yangi parol siyosati,
   PBKDF2/xashlash mantiqi.
6. npm run typecheck && npm test && npm run build — xatosiz.

CHEKLOV: schemaVersion o'zgarmasin yoki migrate to'g'ri ishlasin (eski ma'lumot YO'QOLMASIN —
AGENTS.md §5). Server tomondagi scrypt (api/_lib/crypto.ts) ga TEGMA — u allaqachon kuchli.
```

**PROMPT-9-T — Qayta tekshirish:**

```
Sen mustaqil reviewer san. "Lokal auth" (E-09) ishini tekshir.

1. auth.ts dagi xashlash kuchaytirilgan (PBKDF2 yoki yaxshilangan usul) — kodni o'qib tasdiqla.
2. Parol siyosati: minimal 8 belgi + raqam — xato xabari o'zbekcha.
3. Backward compatibility: eski localStorage hisoblar hali ishlaydi (migrate bor yoki
   schemaVersion mos) — test bilan tasdiqlangan.
4. AGENTS.md §5 ga tegilmagan: progressStorage schemaVersion o'zgarmagan yoki migrate ishonchli.
5. npm run typecheck && npm test && npm run build — real natija.

XULOSA: ✅ PASS / ❌ FAIL + dalillar.
```

---

### PROMPT-10 (E-10) — LessonPlayer.tsx refaktori (katta vazifa — ehtiyotkorlik bilan!)

```
VAZIFA: LessonPlayer.tsx (3380 qator) ni mashq turlari bo'yicha komponentlarga ajrat.
BU KATTA VAZIFA — AVVAL REJA YOZ, KEYIN BOSQICHLAB BAJAR.

MUHIM — BU VAZIFA UCHUN REJIM: Antigravity'da Standalone Carbon yoki Neon (xhigh) ishlating.
Orchestrator (Hydrogen executor) uchun bu vazifa juda katta — birinchi bosqichda faqat
TAHLIL va REJA so'rang, keyin bosqichma-bosqich bajaravering.

1-BOSQICH (faqat o'qish + reja — KOD O'ZGARTIRMA):
- LessonPlayer.tsx ni tahlil qil: qanday mashq turlari bor (bubble, constructor, word hunter,
  voice exam, offline exam, sentence, spotlight...) va ular qanday state/props ishlatadi.
- REJA YOZ: qaysi komponentga nima ko'chadi, qaysi state umumiy qoladi (LessonPlayer —
  faqat sessiya orchestratori bo'ladi). Har bir bosqich = 1 ta mashq turi = 1 ta PR.
- Bu rejani foydalanuvchiga tasdiqlat.

2-BOSQICH va keyingilari (har biri alohida PR, ehtiyotkorlik bilan):
- Bir vaqtda FAQAT BIR mashq turini ajrat (masalan, word hunter → src/components/exercises/WordHunter.tsx)
- Har bir ajratishdan keyin: npm run typecheck && npm test && npm run build — VA qo'lda
  sinov: o'sha mashq turi darsda ishlayaptimi (audio, mikrofon, keyingi qadam tugmasi).
- PEDAGOGIK MANTIQGA TEGMA: scaffoldingTimer, pedagogy chaqiruvi, vaqt chegaralari,
  2:2:1 sessiya nisbati — hammasi avvalgidek ishlashi SHART.
- Hech bir o'zgarishda vizual o'zgarish bo'lmasin (dizayn bir xil qoladi — DESIGN_SPEC.md ga amal qil).

CHEKLOV: Har bir PR da 1 ta mashq turi. src/logic/ (pedagogik yadro) ga TEGMA.
Testlar yo'qolmasin, yangilansin (migratsiya emas — refaktor).
```

**PROMPT-10-T — Qayta tekshirish (har bir bosqich PR'i uchun):**

```
Sen mustaqil reviewer san. "LessonPlayer refaktor — [N] bosqich" ishini tekshir.

1. git diff — faqat kerakli mashq turiga tegilgan. Pedagogik yadro (src/logic/pedagogy.ts,
   scaffoldingTimer.ts, wordPoolEngine.ts, sttValidator.ts, optionShuffle.ts) — UMUMAN
   tegilmagan (diff da yo'qligini ko'rsat).
2. Testlar: npm test — yo'qolgan test yo'q, yangi testlar qo'shilgan (refaktor qilingan
   komponent uchun).
3. Vizual o'zgarish yo'q: eski va yangi kod o'qib solishtiriladi — markup/mantiq bir xil.
4. npm run typecheck && npm run build — xatosiz.
5. (Agar imkon bo'lsa) darsni qo'lda o'tab ko'r — o'sha mashq turi to'liq ishlaydi.

XULOSA: ✅ PASS / ❌ FAIL + dalillar.
```

---

### PROMPT-FINAL — Yakuniy qabul (hamma tuzatishlar tugagach, BIR MARTA)

```
Sen mustaqil tekshiruvchi (auditor) san. "Xatolarni tuzatish" dasturining yakuniy qabulini
o'tkaz — barcha ishlar tugaganini tasdiqlash yoki rad etish uchun.

REESTR BO'YICHA TEKSHIR (har biri uchun dalil kerak — buyruq natijasi yoki fayl:qator):
E-01: npm test — 0 failed? .env.example mavjud va maxfiylik yo'q?
E-02: .github/workflows/ci.yml ishlayapti (oxirgi CI run yashil)? Branch protection yoqilgan?
E-03: README, LICENSE, topics, homepage (zukkokids.uz) — hammasi joyida?
E-04: /maxfiylik va /shartlar ochiladi, footer'da havola, bolalar ekranida YO'Q?
E-05: Analitika ishlayapti, event'lar keladi, PII yo'q (test bilan)?
E-06: CSP va 4 ta xavfsizlik sarlavhasi — curl -I yoki vercel.json dan tasdiqla.
E-07: Xato monitoring ishlayapti (sinov xatosi Telegram'da), payload PII'siz?
E-08: SW audio keshlaydi (DevTools Cache Storage da ko'rinadi)?
E-09: Lokal auth kuchaytirilgan, eski ma'lumotlar yo'qolmagan?
E-11: Domen bir xil (GitHub homepage = zukkokids.uz)?

UMUMIY:
- npm run typecheck && npm test && npm run build && npm run check:release — hammasi yashil.
- git log --stat: har bir PR bir vazifa, kod o'zgarishlari mantiqiy.
- AGENTS.md qoidalari buzilmagan (pedagogik yadro, VITE_ maxfiylik, Hobby limit, o'zbekcha UI).

XULOSA FORMATI:
📊 BAHOLAR: E-01…E-11 har biri ✅ yoki ❌ (dalil bilan)
🚀 STATUS: "v2.4 tayyor" yoki "hali emas — [ro'yxat]"
📋 KEYINGI QADAM: (aniq 1-3 ta buyruq yoki vazifa)
```

---

## 3. Ishlash jadvali (xulosa)

| Kun | Vazifa | Prompt | Rejim |
|---|---|---|---|
| 1 | E-01 `.env.example` | PROMPT-1 → 1-T | Neon |
| 2 | E-02 CI + himoya | PROMPT-2 → 2-T | Neon |
| 3 | E-03 + E-11 README/meta | PROMPT-3 → 3-T | Neon |
| 4-5 | E-04 Maxfiylik sahifasi | PROMPT-4 → 4-T | Neon (kontentni ko'rib chiqing) |
| 6 | E-06 CSP | PROMPT-5 → 5-T | Neon |
| 7 | E-07 Monitoring | PROMPT-6 → 6-T | Neon |
| 8 | E-05 Analitika | PROMPT-7 → 7-T | Neon |
| 9 | E-08 SW kesh | PROMPT-8 → 8-T | Neon |
| 10 | E-09 Lokal auth | PROMPT-9 → 9-T | Neon |
| 11+ | E-10 Refaktor | PROMPT-10 (bosqichma-bosqich) → 10-T | **Carbon/Neon xhigh** |
| Yakun | Qabul | PROMPT-FINAL | istalgan |

**Qoida:** Har kuni 1-2 vazifa. T kechirasiz — ishni davom ettirmang, avval tuzatish kerak.

---

*Ushbu hujjat TAHLIL.md va BACKLOG_2.4.md asosida tayyorlangan. Kod fayllariga tegilmagan —
promptlar agentga berish uchun, tuzatishlarni agent bajaradi, siz esa faqat tekshirib merge qilasiz.*
