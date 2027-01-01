# DESIGN.md — ZukkoKids Dizayn Tizimi

> Yagona vizual manba (`src/index.css`, `src/styles/*.css`, `index.html`). ZukkoKids — 5–7 yoshli bolalar uchun mo‘ljallangan iliq bolalar kitobi uslubidagi o‘zbekcha ta’lim ekotizimi. Og‘ir glassmorphism (`atmospheric-glass`) va 4K parallax (`nano-banana-parallax`) qo‘llanilmaydi.

## 1. Visual Direction & Two-Zone Rule (Ikki zona qoidasi)

Tizim faqat **kunduzgi rejimda** ishlaydi (`prefers-color-scheme: dark` yo‘q) — bolalar o‘qishi uchun yuqori kontrastli, issiq qog‘oz kayfiyati saqlanadi.

| Zona | Ekranlar | Kayfiyat va qat’iy qoidalar |
| --- | --- | --- |
| **Bolalar zonasi** | `ChildHome`, `LessonPlayer`, `StoryPlayerScreen`, `src/components/games/*` | Iliq bolalar kitobi (`--bg-cream: #FFFBF2`), `100dvh` nol-skroll o‘yin/ertak sahifalari, `>= 56×56px` taktil 3D tugmalar (`2px` chegara + `4–6px` pastki qirra), qizil «X»/jazo/salbiy ovoz yo‘q, illyustratsiyalar faqat `public/images/games/*.webp` va `public/images/*.webp` (inline `<svg>` illyustratsiya taqiqlangan; `lucide-react` kichik UI ikonkalari bundan mustasno), `backdrop-filter` blur ishlatilmaydi, reklama/to‘lov/obuna/PIN-siz ota-ona amali mutlaqo yo‘q. |
| **Ota-onalar va tashrif zonasi** | `WelcomeScreen`, `ParentCorner`, `/obuna`, `/maqolalar`, `/maxfiylik`, `/shartlar` | Sokin, tiniq, ishonchli ota-ona interfeysi (`--parent-bg: #FAF9F5`, `--surface: #FFFFFF`). Barcha sozlama va hisob amallari `PinModal` ortida. Aniq bo‘lim ierarxiyasi va yig‘iladigan `<details>` accordionlar. |

## 2. Color Palette & Contrast (Ranglar va WCAG AA)

Manba: `src/index.css` (`:root`). Yangi ekranlarda taxminiy hex emas, quyidagi CSS custom property’lardan foydalaniladi.

### Asosiy yuzalar va matn

| Token | Qiymat | Vazifa |
| --- | --- | --- |
| `--bg-cream` | `#FFFBF2` | Bolalar zonasi va ertak sahifasi foni |
| `--parent-bg` | `#FAF9F5` | Ota-ona va sokin ma’lumot ekranlari foni |
| `--surface` | `#FFFFFF` | Kartalar, modal va o‘qish paneli yuzasi |
| `--text-teal` | `#134E4A` | Asosiy sarlavha va matn rangi |
| `--text-brown` | `#5C3A21` | Iliq aksent va yulduzcha/sariq tugma matni |
| `--muted` | `#64748B` | Ikkinchi darajali yorliq va yordamchi matn |
| `--border-warm` | `#EDE2CE` | Kartalar va iliq konteyner chegarasi |
| `--border-soft` | `#E5E7EB` | Neytral ajratgich va forma chegarasi |

### Brend, taktil 3D juftliklar va fonetika

| Token (asos / qirra) | Qiymat | Vazifa |
| --- | --- | --- |
| `--emerald` / `--emerald-dark` | `#059669` / `#065F46` | Asosiy harakat (CTA), muvaffaqiyat, «Keyingi» |
| `--orange` / `--orange-dark` | `#F97316` / `#C2410C` | Diqqat, faol tugma, tinglash/play urg‘usi |
| `--gold` / `--gold-dark` | `#FBBF24` / `#D97706` | Yulduzlar (`⭐`), rag‘bat, yumshoq ishora |
| `--sky` / `--sky-dark` | `#38BDF8` / `#0369A1` | Bo‘g‘in pufakchalari va ma’lumot aksenti |
| `--purple` / `--purple-dark` | `#A855F7` / `#7E22CE` | Qo‘shimcha konstruktor tugmalari |
| `--coral` / `--coral-dark` | `#EF4444` / `#B91C1C` | Faqat chiqish (`×`) va xavfli ota-ona amali — **javob jazolash uchun emas** |
| `--vowel` / `--vowel-bg` | `#EF4444` / `#FFF1F2` | Unli harflarni ajratish (pedagogika) |
| `--consonant` / `--consonant-bg` | `#2563EB` / `#EFF6FF` | Undosh harflarni ajratish (pedagogika) |
| Read-Along faol so‘z | `#FFE57F` / `#134E4A` | Ertakda ayni damda o‘qilayotgan so‘z foni va matni (`stories.css`) |

### Tasdiqlangan WCAG AA kontrastlari

- **O‘tadi (`>= 4.5:1`):** `#134E4A` / `#FFFBF2` (`9.17:1`), `#134E4A` / `#FFFFFF` (`9.48:1`), `#134E4A` / `#FAF9F5` (`8.99:1`), `#5C3A21` / `#FBBF24` (`6.04:1`), `#64748B` / `#FFFFFF` (`4.76:1`), `#64748B` / `#FFFBF2` (`4.61:1`), `#065F46` / `#ECFDF5` (`7.29:1`), `#C2410C` / `#FFF7ED` (`4.88:1`), `#92400E` / `#FFFBEB` (`6.84:1`), `#FFFFFF` / `#C2410C` (`5.18:1`), `#FFFFFF` / `#065F46` (`7.68:1`), `#2563EB` / `#EFF6FF` (`4.75:1`).
- **Kontrast ogohlantirishi:**
  - `#FFFFFF` ustida `--orange` (`#F97316`) atigi **`2.80:1`** — kichik matnli tugma/badgelarda `#C2410C` (`5.18:1`) yoki `#FFF7ED` + `#C2410C` (`4.88:1`) ishlatilsin.
  - `#FFFFFF` ustida `--emerald` (`#059669`) **`3.77:1`** — faqat yirik/qalin (`>= 18px` bold) CTA tugmalarga ruxsat etiladi; kichik yorliqlar uchun `#ECFDF5` + `#065F46` ishlatiladi.
  - `--vowel` (`#EF4444`) / `--vowel-bg` (`#FFF1F2`) **`3.43:1`** — faqat yirik harf kartochkalari uchun.

## 3. Typography & Copy Hygiene (Shriftlar va matn gigiyenasi)

### Shrift juftligi (`index.html`)

- **Display:** `--font-display: 'Baloo 2', 'Nunito', system-ui, sans-serif` (`600, 700, 800`) — sarlavhalar, CTA tugmalar, o‘qish kartalari va o‘yin yorliqlari.
- **Body:** `--font-body: 'Nunito', 'Segoe UI', system-ui, -apple-system, sans-serif` (`500, 600, 700, 800, 900`) — ertak, maqola, izoh va ota-ona matnlari.

### Real `clamp()` o‘lcham shkalasi

| Rol | Qiymat |
| --- | --- |
| Welcome Hero H1 | `clamp(2.15rem, 4.4vw, 3.55rem)` (`line-height: 1.08`) |
| Sahifa H1 / Bo‘lim H2 | `clamp(26px, 4vw, 38px)` / `clamp(22px, 3vw, 30px)` |
| Mashq so‘z kartasi | `clamp(1.65rem, 6.2vw, 3.75rem)` |
| Ertak matni (mobil → planshet → desktop) | `clamp(1.18rem, 5.1vw, 1.42rem)` → `clamp(1.5rem, 2.6vw, 1.8rem)` → `clamp(1.28rem, 1.72vw, 1.58rem)` |
| Bolalar CTA tugmasi / Ota-ona kompakt | `18px–19px` (`min-height: 52px–58px`) / `14px–15px` (`min-height: 44px`) |

### Matn gigiyenasi

- **O‘qish ustuni eni:** `<= 65ch` (`max-width: 580px`–`720px` ertak va maqolalarda).
- **Foyda bilan boshlanadigan sarlavhalar:** aniq natija va harakat (masalan, *«O‘qishni o‘yin orqali o‘rganamiz!»*); bo‘sh shiorlar ishlatilmaydi.
- **Toza UI:** ortiqcha `ALL CAPS` eyebrow/kicker (`text-transform: uppercase`) va bezakli chip/badge to‘dalari qo‘shilmaydi (faqat promokod inputi istisno).
- **O‘zbek tili imlosi:** barcha UI faqat o‘zbekcha; kanonik `oʻ` / `gʻ` uchun `ʻ` (`U+02BB`) va tutuq belgisi uchun `ʼ` (`U+02BC`) standarti pedagogik yadro bilan izchil qo‘llanadi.

## 4. Layout, Spacing & Responsive Geometry

- **Touch targetlar:** bolalar harakat tugmalari `>= 56×56px` (har doim rasm/ikonka + qisqa o‘zbekcha yorliq), ovoz (`🔊`) va ota-ona boshqaruvi `>= 44×44px` (`button` bazasi `48px`).
- **Padding va safe-area:** `--shell-pad-x: 24px` (mobil `12px–16px`), `--safe-top` / `--safe-bottom` majburiy.
- **Konteyner max-width:** Welcome `1180px`, Maqolalar / Ertak spread `1020px`, Ertaklar katalogi `960px`, Topshiriq kartasi `820px`, Modallar / dock `480px–560px`.
- **Border-radius:** tugmalar `14px–18px`, kartalar `20px–28px`, pill/doira tugmalar `999px`.
- **Taktil chuqurlik va soya:** `border: 2px solid ...; border-bottom-width: 4px–6px;`, yumshoq teal soyalar (`0 8px 18px rgba(19, 78, 74, 0.07)` / `0 18px 40px rgba(19, 78, 74, 0.08)`); xira neon glow yo‘q.
- **Sticky / fixed clearance:** pastki dock bor ekranlarda konteyner `padding-bottom: calc(var(--home-dock-h, 132px) + 24px + var(--safe-bottom))` va `lastCard.bottom <= dock.top - 16`.

### Majburiy 5 viewport va orientatsiya

| Viewport | Layout qoidasi | Majburiy tekshiruv |
| --- | --- | --- |
| `360×740` (Android mobil) | 1 ustun, dock 2 qator (`width: 100%`) | `overflow-x: 0`, nol dock ustma-ust tushishi |
| `375×667` (iPhone SE) | Ixcham padding va rasm (`max-height: 27dvh`) | `100dvh` nol vertikal skroll |
| `768×1024` (portret planshet) | **1 ustun yuqoridan-pastga** (rasm tepada, matn pastda) | Muvozanatli nisbat, `0` clipping |
| `1032×1376` (iPad Pro portret) | **1 ustun yuqoridan-pastga** | Katta o‘qish eni `<= 680px` |
| `1366×768` (`>= 960px`, landscape) | **2 ustun yonma-yon** (`orientation: landscape` bilan cheklangan) | `top >= 0`, `rectsIntersect === false` |

## 5. Motion & Performance (Harakat va tezkorlik)

- **Timing:** standart o‘tish `140ms–240ms`, egri chiziq `cubic-bezier(0.22, 1, 0.36, 1)`; taktil tugma bosilishi `80ms–120ms` (`translateY(2px–3px)`).
- **Faqat GPU xossalari:** `transform` va `opacity` animatsiya qilinadi (`width`, `height`, `top`, `left` bilan layout thrashing qilinmaydi).
- **Reduced motion:** har bir CSS animatsiya `@media (prefers-reduced-motion: reduce)` va Framer Motion `useReducedMotion()` ni hurmat qilishi shart.
- **Chalg‘ituvchi harakatsiz:** doimiy cheksiz sakrash/bobbing animatsiyalari taqiqlangan; faqat funktsional holat indikatori (yuklanish spinneri yoki audio tugagach «Keyingi» tugmasi impulsi) ruxsat etiladi va u ham reduced-motion’da to‘xtaydi.
- **Tezkorlik:** og‘ir `backdrop-filter` blur, 4K parallax qatlamlar va WebGL/3D effektlar qo‘shilmaydi; illyustratsiyalar optimallashtirilgan `.webp` da yuklanadi.

## 6. Strict Do / Don’t

- **Do:**
  - Bolalar va ota-ona zonalarini qat’iy ajrat; barcha ota-ona sozlamalarini `PinModal` ortiga joyla.
  - `src/index.css` dagi `:root` tokenlaridan foydalan va WCAG AA kontrastini saqla.
  - Bolalar tugmalarini `>= 56×56px`, 3D qirrali va qisqa o‘zbekcha yorliqli qil.
  - Illyustratsiyalarni `public/images/**/*.webp` qilib qo‘sh; ovozni faqat `/audio/*.mp3` yoki `/api/tts` dan chal.
  - Har bir UI o‘zgarishini 5 viewportda (`100dvh`, `overflow-x: 0`, `rectsIntersect === false`) tekshir.
- **Don’t:**
  - Bolalar ekranida birorta ham to‘lov/obuna havolasi, reklama, qizil «X», salbiy buzzer yoki «Yutqazding» chiqarma.
  - Tashqi `atmospheric-glass` (og‘ir glassmorphism) va `nano-banana-parallax` (4K parallax) qo‘shma.
  - Inline `<svg>` illyustratsiya yoki `window.speechSynthesis` ishlatma.
  - Ortiqcha `ALL CAPS` eyebrow, dekorativ chip/badge to‘dasi, yangi taxminiy hex rang yoki tasodifiy breakpoint o‘ylab topma.
