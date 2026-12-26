# ZukkoKids (Alifbo)

[![CI](https://github.com/otabekcoderr/alphabet-learning-app/actions/workflows/ci.yml/badge.svg)](https://github.com/otabekcoderr/alphabet-learning-app/actions/workflows/ci.yml)

**ZukkoKids** — 5–7 yoshli bolalar uchun o‘zbek alifbosi, bo‘g‘inlab o‘qish va ravon o‘qishni ovozli AI (STT) yordamida o‘rgatuvchi interaktiv ta’lim o‘yini (PWA).

- **Jonli sayt:** [https://www.zukkokids.uz](https://www.zukkokids.uz)
- **Telegram bot:** [@zukkokidsuz_bot](https://t.me/zukkokidsuz_bot)

---

## Ko‘rinishlar

| Bosh sahifa va 5 ta olam xaritasi | O‘zbek alifbosi (29 harf + tutuq belgisi) | Ovozli imtihon |
| :---: | :---: | :---: |
| ![Bosh sahifa xaritasi](docs/design/04_bosh_sahifa_xarita.jpg) | ![O‘zbek alifbosi 29 harf](docs/design/06_ozbek_alifbosi_29_harf.jpg) | ![Ovozli imtihon](docs/design/08_ovozli_imtihon.jpg) |

---

## Asosiy imkoniyatlar

- **4 bosqichli pedagogik model (`src/logic/pedagogy.ts`):** `new → assisted → syllable → mastered` holatlari, dinamik o‘qish vaqti chegaralari va intervalli takrorlash (spaced repetition: `3 kun → interval × 2.5`).
- **Progressive Scaffolding (`src/logic/scaffoldingTimer.ts`):** `0–4.5s` yaxlit so‘z → `4.5s` bo‘g‘in chizig‘i → `8.0s` ovozli ishora (bola gapira boshlaganda taymer to‘xtaydi).
- **O‘zbek grafemalari va STT validatsiyasi (`src/logic/sttValidator.ts`):** `sh`, `ch`, `ng`, `oʻ`, `gʻ` yagona grafema tokenlari, apostroflarni `ʻ` (`U+02BB`) ga normallashtirish, qisqa so‘zlarda fonetik juftliklar va leksikon tekshiruvi.
- **5 ta o‘qish olami va alifbo bo‘limi:** 138 ta dinamik so‘z/gap (`2:2:1` sessiya nisbati, Fisher–Yates + Anti-Streak aralashtirish) va alohida 29 ta harf + tutuq belgisi (jami 30 ta katakcha).
- **Ovoz paketi (TTS):** 526 ta oldindan generatsiya qilingan `/audio/*.mp3` fayl (14.9 MB, VoiceLab Lison v2 — Malika) + dinamik `/api/tts` zaxirasi.
- **PWA va Telegram integratsiyasi:** Android/iOS bosh ekraniga o‘rnatish, Telegram Mini App va `@zukkokidsuz_bot` orqali kunlik eslatmalar hamda bir martalik kirish havolasi.
- **Xavfsiz ota-ona nazorati:** PIN-kod (`PinModal`) ortidagi ota-ona paneli, kunlik ekran vaqti chegarasi, JSON eksport/import zaxirasi (`<= 512 KB`), bolalar ekranida reklama va agressiv to‘lov oynalari yo‘q.
- **Guest Trial → Hisob migratsiyasi:** Ro‘yxatdan o‘tmasdan darhol sinash; Telegram yoki Google bilan kirilganda progress `mergeAlifboStates` orqali yo‘qotishsiz ko‘chiriladi.

---

## Texnologiyalar

| Qatlam | Texnologiya |
| --- | --- |
| Frontend | React 18, TypeScript (`strict`), Vite 5, Framer Motion, Howler, Lottie |
| PWA | Web App Manifest, Service Worker (`public/sw.js`) |
| Backend / API | Vercel Serverless Functions (**8 / 12** Hobby limiti), Neon Postgres |
| Avtorizatsiya | HttpOnly signed session cookie, Google OAuth, Telegram Bot & Mini App auth, Upstash Redis / Vercel KV |
| Ovoz AI (STT/TTS) | FastConformer RNNT ONNX (`backend/server.py`, `backend/modal_app.py`), UzbekVoice, VoiceLab Lison v2 |
| Test va CI | Vitest, TypeScript compiler (`tsc --noEmit`), GitHub Actions (Node 22) |

---

## Arxitektura

```text
┌────────────────────────────────────────────────────────────────┐
│  BRAUZER / PWA / TELEGRAM MINI APP                             │
│  React 18 + TypeScript strict + Vite 5 + Service Worker        │
│  Offline-first progress ombori (localStorage + SHA-256)        │
├────────────────────────────────────────────────────────────────┤
│  VERCEL SERVERLESS API (8 / 12 funksiya)                       │
│  /api/state · /api/stt · /api/tts · /api/notifications         │
│  /api/auth/{google,session,telegram} · /api/telegram-webhook   │
│  _lib: db (Neon) · session · rateLimit · crypto · stt · tgBot  │
├────────────────────────────────────────────────────────────────┤
│  OVOZ VA MA’LUMOT                                              │
│  STT: FastConformer ONNX (STT_BACKEND_URL — Modal/HF/lokal)    │
│       + ixtiyoriy bulut fallback (ENABLE_CLOUD_STT_FALLBACK=1) │
│  TTS: 526 ta statik /audio/*.mp3 + /api/tts (VoiceLab)         │
│  DB:  Neon Postgres (foydalanuvchilar, progress, rate-limit)   │
└────────────────────────────────────────────────────────────────┘
```

---

## Tez boshlash (lokal)

**Talablar:** Node.js 22 LTS (yoki 20+), npm, ixtiyoriy Python 3.11+ (lokal STT uchun).

```bash
git clone https://github.com/otabekcoderr/alphabet-learning-app.git
cd alphabet-learning-app
npm ci
```

Muhit o‘zgaruvchilari faylini yarating va kerakli qiymatlarni to‘ldiring:

- **macOS / Linux:** `cp .env.example .env`
- **Windows (PowerShell):** `Copy-Item .env.example .env`

Ilovani ishga tushirish:

```bash
# Faqat frontend (Vite dev server)
npm run dev

# Frontend + lokal FastConformer STT serveri
npm run dev:all
```

---

## Buyruqlar

| Buyruq | Tavsif |
| --- | --- |
| `npm run typecheck` | TypeScript `strict` tekshiruvi (`tsc --noEmit`) |
| `npm test` | Vitest testlar to‘plami (26 fayl) |
| `npm run build` | Typecheck + Vite production build (`dist/`) |
| `npm run check:release` | `public/audio/` da vaqtinchalik audio fayllar qolmaganini tekshirish |

Har bir PR va push GitHub Actions CI orqali shu 4 ta tekshiruvdan avtomatik o‘tadi.

---

## Muhit o‘zgaruvchilari

Barcha nomlar [.env.example](.env.example) faylida keltirilgan. Quyida faqat o‘zgaruvchi nomlari va vazifalari (hech qanday maxfiy qiymatsiz):

| O‘zgaruvchi | Turi | Tavsif |
| --- | --- | --- |
| `DATABASE_URL` | Server | Neon Postgres ulanish satri |
| `SESSION_SECRET` | Server | Sessiya cookie imzolash kaliti |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Server | Google OAuth sozlamalari |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME` | Server | `@zukkokidsuz_bot` tokeni va nomi |
| `TELEGRAM_CHAT_ID`, `TELEGRAM_ADMIN_CHAT_ID` | Server | Admin xabarnoma va ogohlantirish chat ID lari |
| `TELEGRAM_WEBHOOK_SECRET`, `TELEGRAM_SETUP_SECRET` | Server | Telegram webhook himoya kalitlari |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Server | Vercel KV (Telegram kirish tokenlari xotirasi) |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Server | Upstash Redis zaxira xotira sozlamalari |
| `VOICELAB_API_KEY`, `VOICELAB_TTS_URL`, `VOICELAB_STT_URL` | Server | VoiceLab TTS/STT xizmati |
| `UZBEKVOICE_API_KEY`, `UZBEKVOICE_STT_URL`, `UZBEKVOICE_STT_MODEL` | Server | UzbekVoice STT xizmati |
| `STT_BACKEND_URL` | Server | Self-hosted FastConformer ONNX STT server manzili |
| `ENABLE_CLOUD_STT_FALLBACK` | Server | `0` — pullik bulut STT ga bexosdan o‘tib ketmaslik |
| `STT_PROXY_TIMEOUT_MS`, `STT_HEALTH_TIMEOUT_MS` | Server | STT proxy va health tekshiruvi timeoutlari (ms) |
| `STT_GUEST_DAILY_LIMIT`, `STT_USER_DAILY_LIMIT` | Server | Guest va ro‘yxatdan o‘tgan foydalanuvchi kunlik STT limitlari |
| `STT_DAILY_GLOBAL_CAP`, `TTS_DAILY_GLOBAL_CAP` | Server | Global kunlik STT/TTS byudjet chegaralari |
| `PUBLIC_APP_URL` | Server | Ilovaning asosiy manzili (`https://www.zukkokids.uz`) |
| `CRON_SECRET` | Server | Kunlik Telegram eslatma cron endpoint himoyasi |
| `VITE_TELEGRAM_BOT_USERNAME` | Public | Frontend uchun oshkor Telegram bot nomi |
| `VITE_ASR_URL` | Public | Ixtiyoriy tashqi ASR health tekshiruvi manzili |

> **Xavfsizlik eslatmasi:** Brauzer kodiga (`VITE_*`) hech qachon bot tokeni, API kalit yoki ma’lumotlar bazasi URL kiritilmaydi.

---

## Maxfiylik

- **Bolalar ovozi saqlanmaydi:** mikrofon yozuvlari faqat real vaqt rejimida xotirada (in-memory) qayta ishlanadi, diskka yozilmaydi va transkriptlar loglanmaydi.
- Batafsil **Maxfiylik siyosati** sahifasi: [https://www.zukkokids.uz/maxfiylik](https://www.zukkokids.uz/maxfiylik) *(Alifbo 2.4 Sprint 2 da ishga tushiriladi)*.
- Tarixiy ichki hisobot: [docs/REPORT.md](docs/REPORT.md).

---

## Litsenziya va aloqa

- **Litsenziya:** Yopiq (Proprietary — barcha huquqlar himoyalangan). Batafsil: [LICENSE](LICENSE).
- **Veb-sayt:** [https://www.zukkokids.uz](https://www.zukkokids.uz)
- **Telegram:** [@zukkokidsuz_bot](https://t.me/zukkokidsuz_bot)
