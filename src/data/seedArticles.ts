export type ArticleCategoryId = 'reading_method' | 'screen_time' | 'parent_tips' | 'science';

export type ArticleContentType = 'article' | 'fact';

export type ArticleCoverKey =
  | 'zukko_reading'
  | 'world_forest'
  | 'world_valley'
  | 'world_digraphs'
  | 'world_castle'
  | 'world_space'
  | 'book_kitob'
  | 'clock_soat'
  | 'pencil_qalam';

export interface ArticleCategoryMeta {
  id: ArticleCategoryId;
  labelUz: string;
}

export const ARTICLE_CATEGORIES: readonly ArticleCategoryMeta[] = [
  { id: 'reading_method', labelUz: 'O‘qish uslubi' },
  { id: 'screen_time', labelUz: 'Ekran vaqti' },
  { id: 'parent_tips', labelUz: 'Ota-ona maslahati' },
  { id: 'science', labelUz: 'Ilmiy asoslar' },
] as const;

export interface ArticleCoverMeta {
  key: ArticleCoverKey;
  labelUz: string;
  imageSrc: string;
  altUz: string;
  accentBg: string;
}

export const ARTICLE_COVER_CATALOG: Record<ArticleCoverKey, ArticleCoverMeta> = {
  zukko_reading: {
    key: 'zukko_reading',
    labelUz: 'Zukko tulki',
    imageSrc: '/images/zukko.webp',
    altUz: 'Zukko tulki bilan o‘qish mashqi',
    accentBg: '#FEF3C7',
  },
  world_forest: {
    key: 'world_forest',
    labelUz: '1-olam: Harflar o‘rmoni',
    imageSrc: '/images/worlds/world-1-forest.webp',
    altUz: 'Harflar o‘rmoni illustratsiyasi',
    accentBg: '#DCFCE7',
  },
  world_valley: {
    key: 'world_valley',
    labelUz: '2-olam: Bo‘g‘inlar vodiysi',
    imageSrc: '/images/worlds/world-2-valley.webp',
    altUz: 'Bo‘g‘inlar vodiysi illustratsiyasi',
    accentBg: '#E0F2FE',
  },
  world_digraphs: {
    key: 'world_digraphs',
    labelUz: '3-olam: O‘, G‘, Sh, Ch',
    imageSrc: '/images/worlds/world-3-digraphs.webp',
    altUz: 'Qo‘shma harflar olami illustratsiyasi',
    accentBg: '#FFEDD5',
  },
  world_castle: {
    key: 'world_castle',
    labelUz: '4-olam: So‘zlar qal’asi',
    imageSrc: '/images/worlds/world-4-castle.webp',
    altUz: 'So‘zlar qal’asi illustratsiyasi',
    accentBg: '#EDE9FE',
  },
  world_space: {
    key: 'world_space',
    labelUz: '5-olam: Ravon o‘qish fazosi',
    imageSrc: '/images/worlds/world-5-space.webp',
    altUz: 'Ravon o‘qish fazosi illustratsiyasi',
    accentBg: '#DBEAFE',
  },
  book_kitob: {
    key: 'book_kitob',
    labelUz: 'Kitob',
    imageSrc: '/images/words/kitob.webp',
    altUz: 'O‘qish kitobi illustratsiyasi',
    accentBg: '#FEF3C7',
  },
  clock_soat: {
    key: 'clock_soat',
    labelUz: 'Soat (ekran vaqti)',
    imageSrc: '/images/words/soat.webp',
    altUz: 'Kunlik ekran vaqti soati',
    accentBg: '#E0F2FE',
  },
  pencil_qalam: {
    key: 'pencil_qalam',
    labelUz: 'Qalam (maktabga tayyorgarlik)',
    imageSrc: '/images/words/qalam.webp',
    altUz: 'Maktabga tayyorgarlik qalami',
    accentBg: '#FCE7F3',
  },
};

export interface ArticleRecord {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  body: string;
  category: ArticleCategoryId;
  contentType?: ArticleContentType;
  sourceLabel?: string | null;
  coverKey: ArticleCoverKey;
  coverUrl?: string | null;
  readMinutes: number;
  isPublished: boolean;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  isSeed?: boolean;
}

export interface NeverDoPromise {
  num: string;
  titleUz: string;
  bodyUz: string;
}

export const NEVER_DO_SIX_ITEMS: readonly NeverDoPromise[] = [
  {
    num: '01',
    titleUz: 'Tashqi reklama va chalg‘ituvchi bannerlar yo‘q',
    bodyUz:
      'Bola o‘qish paytida hech qachon tasodifiy reklamaga yoki tashqi saytga bosib ketmaydi.',
  },
  {
    num: '02',
    titleUz: 'Cheksiz skroll va qaramlik mexanizmlari yo‘q',
    bodyUz:
      'Kunlik 10–20 daqiqalik yumshoq «Dam olish vaqti» chegarasi sog‘lom o‘qish odatini shakllantiradi.',
  },
  {
    num: '03',
    titleUz: 'Bolaga agressiv to‘lov oynasi ko‘rsatilmaydi',
    bodyUz:
      'Obuna va tariflar faqat ota-ona nazorati hamda PIN-kod ortida joylashgan.',
  },
  {
    num: '04',
    titleUz: 'Bola ovozi serverda saqlanmaydi',
    bodyUz:
      'Mikrofon faqat real vaqtda o‘qishni tekshiradi — audio fayllar yozib olinmaydi va saqlanmaydi.',
  },
  {
    num: '05',
    titleUz: 'Jazolovchi «xato!» signallari va shoshirish yo‘q',
    bodyUz:
      '3 bosqichli yumshoq yordam (yaxlit so‘z → bo‘g‘in chizig‘i → ovozli ishora) bolaning ishonchini asraydi.',
  },
  {
    num: '06',
    titleUz: 'Tushunarsiz tarjima so‘zlar yo‘q',
    bodyUz:
      'Barcha mashqlar 1-sinf o‘zbek «Alifbe» ketma-ketligi va o‘zbek grafemalari (o‘, g‘, sh, ch, ng) asosida tuzilgan.',
  },
] as const;

export interface SciencePillar {
  badgeUz: string;
  titleUz: string;
  bodyUz: string;
}

export const SCIENCE_PILLARS: readonly SciencePillar[] = [
  {
    badgeUz: '1-tamoyil',
    titleUz: 'Sintetik fonika va bo‘g‘inlab o‘qish',
    bodyUz:
      'Bola avval harf tovushini, so‘ng ochiq va yopiq bo‘g‘inlarni ulashni o‘rganadi. Har bir olam faqat oldin o‘rganilgan harflardan tuzilgan 100% o‘qiladigan so‘zlardan iborat.',
  },
  {
    badgeUz: '2-tamoyil',
    titleUz: 'Bosqichma-bosqich yordam (Scaffolding)',
    bodyUz:
      'So‘z chiqqanda bola avval mustaqil o‘qishga urinadi (0–4.5 s); qiynalsa bo‘g‘in chizig‘i ko‘rinadi, so‘ng yumshoq ovozli ishora yordam beradi.',
  },
  {
    badgeUz: '3-tamoyil',
    titleUz: 'Interval takrorlash (Spaced Repetition)',
    bodyUz:
      'Mustaqil o‘qilgan so‘zlar 3 kundan so‘ng qayta tekshiriladi va keyingi oraliq 2.5 barobar uzayib, uzoq muddatli xotiraga mustahkam o‘tadi.',
  },
] as const;

export const SEED_ARTICLES: readonly ArticleRecord[] = [
  {
    id: 'seed_boginlab_oqish',
    slug: 'bolani-boginlab-oqishga-qanday-orgatish-kerak',
    title: '5–7 yoshli bolani bo‘g‘inlab o‘qishga qanday o‘rgatish kerak?',
    excerpt:
      'Harflarni biladigan, lekin ularni qo‘shib o‘qishga qiynaladigan bola bilan uyda stresssiz mashq qilishning 4 ta sinalgan qadami.',
    category: 'reading_method',
    coverKey: 'world_forest',
    readMinutes: 4,
    isPublished: true,
    publishedAt: '2026-12-20T09:00:00.000Z',
    createdAt: '2026-12-20T09:00:00.000Z',
    updatedAt: '2026-12-26T09:00:00.000Z',
    isSeed: true,
    body: `Ko‘plab ota-onalar tanish vaziyatga duch keladi: bola alifbodagi deyarli barcha harflarni taniydi, lekin **O-N-A** ni ko‘rganda «o... n... a...» deb alohida aytadi-yu, so‘zni birlashtira olmaydi. Bu tabiiy bosqich — harf tanish va bo‘g‘in ulash miyada ikki xil ko‘nikma hisoblanadi.

## 1. Harf nomi emas, tovushini ayting
Eng ko‘p uchraydigan xato — bolaga **«em»**, **«en»**, **«be»** deb harf nomini o‘rgatishdir. Natijada bola «ON-A» o‘rniga «O-EN-A» deb o‘qiydi va chalkashadi.

- Undoshlarni qisqa tovush bilan ayting: **«m»**, **«n»**, **«l»**, **«s»**.
- Unlilarni esa cho‘zib kuylash mumkin: **«aaa»**, **«ooo»**, **«uuu»**.

## 2. Avval ochiq bo‘g‘inlarni cho‘zib ulang
Bola uchun eng oson ko‘prik — unli va sirg‘aluvchi undosh (m, n, l, s) birikmasidir.

> Maslahat: Barmoqingizni birinchi harfdan ikkinchisiga silliq yurgizing: **O → NA**, **O → TA**, **LO → LA**. Tovushlar orasida pauza qilmang.

## 3. Kuniga 10–15 daqiqa, lekin har kuni
Bir haftada bir marta 1 soat o‘tirishdan ko‘ra, har kuni kechqurun 10 daqiqa o‘yin tarzida mashq qilish 3 barobar yaxshiroq natija beradi. Bola charchamasdan tugatgan darsdan ertasi kuni yana zavq bilan qaytadi.

## 4. Mustaqil urinishga 4–5 soniya vaqt bering
Bola so‘zga qarab jim turib qolsa, darhol o‘rniga o‘qib bermang. 4–5 soniya sokin kuting — miyada tovushlarni bog‘lash jarayoni aynan shu soniyalarda kechadi. ZukkoKids’dagi 3 bosqichli yordam ham xuddi shu qoidaga asoslangan.`,
  },
  {
    id: 'seed_ekran_vaqti',
    slug: 'kuniga-15-daqiqa-soglom-ekran-vaqti-qoidasi',
    title: 'Kuniga 15 daqiqa: 5–7 yoshli bola uchun sog‘lom ekran vaqti qoidasi',
    excerpt:
      'Telefon va planshet bolaga zarar yetkazmasligi, aksincha o‘qish ko‘nikmasini rivojlantirishi uchun faol va passiv ekran farqi.',
    category: 'screen_time',
    coverKey: 'clock_soat',
    readMinutes: 4,
    isPublished: true,
    publishedAt: '2026-12-22T09:00:00.000Z',
    createdAt: '2026-12-22T09:00:00.000Z',
    updatedAt: '2026-12-26T09:00:00.000Z',
    isSeed: true,
    body: `Ota-onalarni eng ko‘p o‘ylantiradigan savol: *«Farzandim ekranga ko‘p qarab qolmaydimi?»* Bu juda to‘g‘ri xavotir. Pediatriya va bolalar psixologiyasida ekran vaqti faqat daqiqalar bilan emas, balki **ekran sifati** bilan ham o‘lchanadi.

## Passiv va faol ekran farqi
- **Passiv ekran** — qisqa videolar va cheksiz multfilmlar. Bola faqat tomoshabin bo‘ladi, diqqat tez charchaydi.
- **Faol ta’limiy ekran** — bola o‘zi harf tanlaydi, bo‘g‘in yig‘adi va **ovoz chiqarib o‘qiydi**. Bu yerda miya faol ishlaydi.

## 5–7 yosh uchun oltin me’yor
1. **Bir seansda 10–15 daqiqa** — ko‘z mushaklari va diqqat uchun eng maqbul davomiylik.
2. **Yorug‘ xonada, ekrandan 35–40 sm masofada** — qorong‘ida va uxlashdan 1 soat oldin ekran bermagan ma’qul.
3. **Yumshoq yakun** — telefonni keskin tortib olish o‘rniga oldindan kelishilgan signal bilan tugatish bolada norozilik uyg‘otmaydi.

> ZukkoKids’da «Dam olish vaqti» tizimi ota-ona belgilagan 10, 15 yoki 20 daqiqalik chegaraga yetganda Zukko tulki orqali bolani muloyimlik bilan dam olishga taklif qiladi.`,
  },
  {
    id: 'seed_uzbek_digraphs',
    slug: 'ozbek-alifbosida-o-g-sh-ch-ng-harflarini-orgatish',
    title: 'O‘zbek alifbosida O‘, G‘, Sh, Ch, Ng harflarini oson o‘rgatish',
    excerpt:
      'Boshlang‘ich sinf bolalari eng ko‘p adashtiradigan qo‘shma va tutuq belgili harflarni qiyinchiliksiz o‘zlashtirish usullari.',
    category: 'reading_method',
    coverKey: 'world_digraphs',
    readMinutes: 5,
    isPublished: true,
    publishedAt: '2026-12-23T09:00:00.000Z',
    createdAt: '2026-12-23T09:00:00.000Z',
    updatedAt: '2026-12-26T09:00:00.000Z',
    isSeed: true,
    body: `O‘zbek lotin alifbosini o‘rganayotgan bolalar oddiy harflarni tez o‘zlashtiradi, lekin **O‘, G‘, Sh, Ch, Ng** ga kelganda ko‘pincha to‘xtab qolishadi. Sababi oddiy: ko‘z ikkita belgini ko‘radi, lekin quloq **bitta tovush** eshitadi.

## Nega bularni alohida o‘rgatish kerak?
Agar bola **SH** ni «s» va «h» deb ajratib o‘qisa, *shar* so‘zini «s-h-a-r» deb chalkashtiradi. Shu bois ZukkoKids’da **sh, ch, ng, o‘, g‘** harflari 3-olamda alohida «egizak do‘st harflar» sifatida bitta blokda beriladi.

## Uyda qo‘llash mumkin bo‘lgan 3 ta o‘yin
- **Juftlik qiyosi:** *olma* (O) va *o‘rdak* (O‘), *gul* (G) va *g‘oz* (G‘) so‘zlarini yonma-yon talaffuz qilib farqini eshittiring.
- **Bitta rang bilan belgilash:** Qog‘ozda *sh* yoki *ch* ni bitta yorqin rangli qalam bilan o‘rab qo‘ying — bola ularni ajralmas juftlik deb qabul qiladi.
- **Qisqa takror:** Bir kunda barcha 5 ta murakkab harfni emas, haftasiga 1–2 tasini mustahkamlang.

> Ota-ona kuzatuvi bo‘limidagi «Ko‘p qiynalgan harflar» bloki farzandingiz aynan qaysi harfda ko‘proq to‘xtayotganini avtomatik ko‘rsatib beradi.`,
  },
  {
    id: 'seed_ovozli_oqish_foydasi',
    slug: 'ovoz-chiqarib-oqish-bola-nutqi-va-xotirasiga-tasiri',
    title: 'Ovoz chiqarib o‘qish bolaning nutqi va xotirasiga qanday ta’sir qiladi?',
    excerpt:
      'Nima uchun ekranga shunchaki barmoq bosish emas, balki so‘zni ovoz chiqarib aytish o‘qish ko‘nikmasini tezlashtiradi?',
    category: 'science',
    coverKey: 'zukko_reading',
    readMinutes: 4,
    isPublished: true,
    publishedAt: '2026-12-24T09:00:00.000Z',
    createdAt: '2026-12-24T09:00:00.000Z',
    updatedAt: '2026-12-26T09:00:00.000Z',
    isSeed: true,
    body: `Ko‘p bolalar ilovalari faqat barmoq bilan rasmni tanlashga qurilgan. Bola 4 ta rasmdan birini taxmin qilib topadi va yulduz oladi, ammo aslida so‘zni o‘qimagan bo‘lishi mumkin.

## «Ishlab chiqarish effekti» (Production Effect)
Ta’lim psixologiyasidagi tadqiqotlar shuni ko‘rsatadiki, so‘zni **ovoz chiqarib o‘qish** uni ichda o‘qishga qaraganda xotirada ancha mustahkam saqlanadi. Chunki bir vaqtning o‘zida 3 ta kanal ishlaydi:

1. **Ko‘rish** — harf va bo‘g‘in shaklini tanish;
2. **Artikulyatsiya** — lab va til orqali tovush hosil qilish;
3. **Eshitish** — o‘z ovozini eshitib to‘g‘riligini tekshirish.

## Uyda ovozli mashqni qanday qo‘llab-quvvatlash kerak?
- Xonada televizor yoki baland shovqinni pasaytiring.
- Bola sekin yoki duduqlanib o‘qisa, kesib qo‘ymang — oxirigacha aytib olishiga imkon bering.
- Har bir mustaqil o‘qilgan so‘zdan keyin kichik maqtov ayting: *«Barakalla, o‘zing o‘qiding!»*

> ZukkoKids’da mikrofon yozuvlari faqat real vaqtda o‘qishni tekshirish uchun ishlatiladi va hech qayerda saqlanmaydi.`,
  },
  {
    id: 'seed_maktabga_tayyorgarlik',
    slug: '1-sinfga-tayyorgarlik-ota-ona-uchun-cheklis',
    title: '1-sinfga tayyorgarlik: o‘qish bo‘yicha ota-onalar uchun 5 bandlik cheklis',
    excerpt:
      'Maktabgacha yoshdagi bola 1-sinfgacha aslida nimalarni bilishi kerak va nimadan ortiqcha xavotir olmaslik lozim?',
    category: 'parent_tips',
    coverKey: 'pencil_qalam',
    readMinutes: 5,
    isPublished: true,
    publishedAt: '2026-12-25T09:00:00.000Z',
    createdAt: '2026-12-25T09:00:00.000Z',
    updatedAt: '2026-12-26T09:00:00.000Z',
    isSeed: true,
    body: `1-sinf arafasida ko‘plab ota-onalar: *«Farzandim daqiqasiga 40 ta so‘z o‘qishi shartmi?»* deb xavotirlanadi. Aslida 6–7 yoshli bola uchun eng muhimi tezlik emas, balki **o‘qishga qiziqish va bo‘g‘in mantiqini tushunishdir**.

## Ota-onalar uchun 5 bandlik amaliy cheklis
- **1. Tovushni eshitib ajratish:** «Olma» so‘zi qaysi tovush bilan boshlanishini ayta oladi.
- **2. 29 ta harfning asosiy qismini tanish:** Ayniqsa unlilar (A, O, U, I, E, O‘) va ko‘p uchraydigan undoshlar.
- **3. 2 bo‘g‘inli oddiy so‘zlarni o‘qish:** *o-na, o-ta, bo-la, ki-tob, ol-ma* kabi so‘zlarni tushunib o‘qiydi.
- **4. O‘qigan so‘z ma’nosini aytib berish:** Mexanik o‘qish emas, so‘z nimani anglatishini bilish.
- **5. 10–15 daqiqa diqqatni jamlay olish:** Kichik mashqni oxirigacha chalg‘imasdan bajarish.

## Nimadan saqlanish kerak?
Bolani boshqa tengdoshlari bilan solishtirish yoki xato qilganda urishish o‘qishdan ko‘nglini sovitadi. O‘yin, iliq muhit va muntazam qisqa mashqlar 1-sinfga eng ishonchli poydevor yaratadi.`,
  },
] as const;

export const SEED_FACTS: readonly ArticleRecord[] = [
  {
    id: 'seed_fact_print_pointing',
    slug: 'fakt-matnni-korsatib-oqish',
    title: 'Birga o‘qiganda barmoq bilan matnni ko‘rsatib borish',
    excerpt:
      'Ertak o‘qiyotganda bola nigohi ko‘proq rasmga qaraydi; so‘zlarni barmoq bilan kuzatish yozuv mantiqini ilg‘ashga yordam beradi.',
    body: 'Kuzatuv tadqiqotlari shuni ko‘rsatadiki, ota-ona ertak o‘qiyotganda bola nigohining deyarli barcha qismini matnga emas, rasmga qaratadi. Agar o‘qish paytida barmoq bilan so‘zlarni sekin kuzatib borsangiz va harflarga e’tibor qaratsangiz, bola yozuv yo‘nalishi hamda so‘z chegaralarini tabiiy ravishda ilg‘ay boshlaydi.',
    category: 'reading_method',
    contentType: 'fact',
    sourceLabel: 'Evans & Saint-Aubin, 2005',
    coverKey: 'book_kitob',
    readMinutes: 1,
    isPublished: true,
    publishedAt: '2026-12-27T09:00:00.000Z',
    createdAt: '2026-12-27T09:00:00.000Z',
    updatedAt: '2026-12-27T09:00:00.000Z',
    isSeed: true,
  },
  {
    id: 'seed_fact_letter_sounds',
    slug: 'fakt-harf-nomi-emas-tovush',
    title: 'Harf nomidan ko‘ra tovushni bilish o‘qishni osonlashtiradi',
    excerpt:
      'Harf tovushlarini ajrata olish va qo‘shish ilk o‘qish ko‘nikmasining asosiy tayanchidir.',
    body: 'Boshlang‘ich o‘qish bo‘yicha uzoq muddatli tadqiqotlarda harf tovushlarini ajrata olish va ularni qo‘shish qobiliyati ilk o‘qish muvaffaqiyatining eng kuchli omillaridan biri sifatida qayd etilgan. Bolaga «em», «en» kabi harf nomlarini emas, qisqa «m», «n» tovushlarini o‘rgatish bo‘g‘inlarni birlashtirishdagi chalkashlikni kamaytiradi.',
    category: 'science',
    contentType: 'fact',
    sourceLabel: 'Muter va hamkasblari, 2004',
    coverKey: 'zukko_reading',
    readMinutes: 1,
    isPublished: true,
    publishedAt: '2026-12-28T09:00:00.000Z',
    createdAt: '2026-12-28T09:00:00.000Z',
    updatedAt: '2026-12-28T09:00:00.000Z',
    isSeed: true,
  },
  {
    id: 'seed_fact_daily_picture_book',
    slug: 'fakt-har-kuni-bitta-qisqa-kitob',
    title: 'Har kuni bitta qisqa kitob va bolaning so‘z boyligi',
    excerpt:
      'Har kuni bitta qisqa rasm-kitob o‘qish maktabgacha yoshdagi bolaning eshitgan so‘zlar zaxirasini boyitadi.',
    body: 'Maktabgacha yoshdagi bolalar bilan har kuni kamida bitta qisqa rasm-kitobni ovoz chiqarib o‘qish ularni kundalik suhbatda kam uchraydigan so‘zlar bilan tanishtiradi. Tadqiqot hisob-kitoblariga ko‘ra, bunday muntazam odat maktabgacha bo‘lgan davrda bolaning eshitgan so‘zlar zaxirasini sezilarli darajada boyitadi.',
    category: 'parent_tips',
    contentType: 'fact',
    sourceLabel: 'Logan va hamkasblari, 2019',
    coverKey: 'pencil_qalam',
    readMinutes: 1,
    isPublished: true,
    publishedAt: '2026-12-29T09:00:00.000Z',
    createdAt: '2026-12-29T09:00:00.000Z',
    updatedAt: '2026-12-29T09:00:00.000Z',
    isSeed: true,
  },
] as const;

export function getCategoryLabelUz(category: ArticleCategoryId): string {
  return ARTICLE_CATEGORIES.find((c) => c.id === category)?.labelUz ?? 'O‘qish uslubi';
}

export function getCoverMeta(coverKey: ArticleCoverKey): ArticleCoverMeta {
  return ARTICLE_COVER_CATALOG[coverKey] ?? ARTICLE_COVER_CATALOG.zukko_reading;
}
