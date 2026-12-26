import type { MouseEvent } from 'react';
import { ArrowLeft } from './Icons';
import { StorybookBackdrop } from './StorybookBackdrop';

export type LegalKind = 'privacy' | 'terms';

export const LEGAL_PATHS: Record<LegalKind, string> = {
  privacy: '/maxfiylik',
  terms: '/shartlar',
};

export const LEGAL_UPDATED_DATE = '2026-12-26';

export function resolveLegalKind(pathname: string): LegalKind | null {
  const normalized = (pathname || '').trim().toLowerCase().replace(/\/+$/, '') || '/';
  if (normalized === LEGAL_PATHS.privacy) return 'privacy';
  if (normalized === LEGAL_PATHS.terms) return 'terms';
  return null;
}

export function createLegalLinkHandler(
  kind: LegalKind,
  onOpenLegal?: (next: LegalKind) => void,
  onBeforeOpen?: () => void,
): (event: MouseEvent<HTMLAnchorElement>) => void {
  return (event) => {
    if (!onOpenLegal) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
      return;
    }
    event.preventDefault();
    onBeforeOpen?.();
    onOpenLegal(kind);
  };
}

interface LegalScreenProps {
  kind: LegalKind;
  onBack: () => void;
  onSwitchKind: (next: LegalKind) => void;
}

export function LegalScreen({ kind, onBack, onSwitchKind }: LegalScreenProps) {
  const isPrivacy = kind === 'privacy';

  return (
    <div className="fullscreen-flow-shell legal-page-shell">
      <StorybookBackdrop />

      <div className="fullscreen-flow-topbar legal-topbar">
        <a
          href="/"
          className="fullscreen-flow-brand"
          aria-label="ZukkoKids — Bosh sahifa"
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
            e.preventDefault();
            onBack();
          }}
        >
          <img
            src="/images/logo.webp"
            alt="ZukkoKids"
            className="brand-logo-img"
            draggable={false}
          />
        </a>

        <button
          type="button"
          className="btn-3d-cream btn-compact btn-with-icon"
          onClick={onBack}
        >
          <ArrowLeft size={16} />
          <span>Bosh sahifaga qaytish</span>
        </button>
      </div>

      <main className="fullscreen-flow-card legal-flow-card">
        <nav className="legal-tab-switcher" aria-label="Huquqiy hujjatlar">
          <a
            href={LEGAL_PATHS.privacy}
            className={`legal-tab-link ${isPrivacy ? 'legal-tab-link-active' : ''}`}
            aria-current={isPrivacy ? 'page' : undefined}
            onClick={createLegalLinkHandler('privacy', onSwitchKind)}
          >
            Maxfiylik siyosati
          </a>
          <a
            href={LEGAL_PATHS.terms}
            className={`legal-tab-link ${!isPrivacy ? 'legal-tab-link-active' : ''}`}
            aria-current={!isPrivacy ? 'page' : undefined}
            onClick={createLegalLinkHandler('terms', onSwitchKind)}
          >
            Foydalanish shartlari
          </a>
        </nav>

        {isPrivacy ? (
          <article className="legal-article" aria-labelledby="legal-heading">
            <h1 id="legal-heading" className="fullscreen-flow-title legal-title">
              Maxfiylik siyosati
            </h1>
            <p className="legal-meta">
              Oxirgi yangilanish: <strong>{LEGAL_UPDATED_DATE}</strong> · ZukkoKids (zukkokids.uz)
            </p>

            <div className="legal-voice-callout" role="note">
              <strong>Bolalar ovozi saqlanmaydi</strong>
              <p>
                Mikrofon yozuvlari faqat real vaqtda, o‘qish mashqini tekshirish uchun server
                xotirasida (in-memory) qayta ishlanadi. Ovoz fayllari diskka yozilmaydi,
                saqlanmaydi va transkriptlar logga tushmaydi.
              </p>
            </div>

            <section className="legal-section">
              <h2>1. Kim ma’lumot to‘playdi?</h2>
              <p>
                <strong>ZukkoKids</strong> (<a href="https://www.zukkokids.uz">zukkokids.uz</a>) —
                5–7 yoshli bolalar uchun o‘zbek alifbosini o‘rgatuvchi ta’lim o‘yini. Maxfiylik
                bo‘yicha savollar uchun Telegram bot:{' '}
                <a href="https://t.me/zukkokidsuz_bot" target="_blank" rel="noopener noreferrer">
                  @zukkokidsuz_bot
                </a>
                .
              </p>
            </section>

            <section className="legal-section">
              <h2>2. Qanday ma’lumotlar qayta ishlanadi?</h2>
              <ul className="legal-section-list">
                <li>
                  <strong>Ota-ona hisobi:</strong> agar Google yoki Telegram orqali kirsangiz,
                  hisobni bog‘lash uchun pochta/Telegram ID, taxallus va 8 xonali ichki hisob
                  raqami. Sinov rejimida (Guest) bulutga hisob yaratilmaydi.
                </li>
                <li>
                  <strong>O‘qish progressi:</strong> o‘zlashtirilgan so‘zlar, yulduzlar, mashq
                  sanasi, o‘yindagi ism (taxallus), avatar va kunlik ekran vaqti chegarasi.
                </li>
                <li>
                  <strong>Ovoz:</strong> faqat real vaqtda qayta ishlanadi va{' '}
                  <strong>SAQLANMAYDI</strong>.
                </li>
              </ul>
            </section>

            <section className="legal-section">
              <h2>3. Ma’lumotlardan nima uchun foydalanamiz?</h2>
              <ul className="legal-section-list">
                <li>Bolaning o‘qish mashqlarini ovozli tekshirish (STT) va qiyin harflarni aniqlash;</li>
                <li>4 bosqichli adaptiv darslarni moslashtirish va natijalarni saqlash;</li>
                <li>Ota-ona panelidagi hisobotlar va (yoqilgan bo‘lsa) Telegram eslatmalarini yuborish.</li>
              </ul>
            </section>

            <section className="legal-section">
              <h2>4. Uchinchi tomon xizmatlari</h2>
              <p>Ilova ishlashi uchun faqat quyidagi ishonchli xizmatlardan foydalanamiz:</p>
              <ul className="legal-section-list">
                <li>
                  <strong>VoiceLab / UzbekVoice:</strong> real vaqtli o‘zbekcha nutqni matnga
                  aylantirish (STT) va zarur hollarda ovoz sintez qilish (TTS).
                </li>
                <li>
                  <strong>Google / Telegram:</strong> ota-onaning tezkor, xavfsiz kirishi hamda
                  kunlik eslatmalarni yetkazish.
                </li>
                <li>
                  <strong>Neon (Postgres):</strong> hisob va o‘qish progressini bulutda xavfsiz
                  saqlash.
                </li>
                <li>
                  <strong>Vercel:</strong> ilova va API serverlarini joylashtirish (hosting).
                </li>
                <li>
                  <strong>Umami:</strong> cookiesiz, bolalar shaxsiy ma’lumotlarisiz (PII’siz)
                  umumiy foydalanish statistikasi.
                </li>
              </ul>
            </section>

            <section className="legal-section">
              <h2>5. Cookie’lar va mahalliy xotira</h2>
              <p>
                ZukkoKids faqat texnik maqsadlarda — tizimga kirish sessiyasi (xavfsiz HttpOnly
                cookie) va offline o‘qish progressini qurilmada saqlash (localStorage) uchun
                ishlatiladi. Reklama cookie’lari va kuzatuv piksel’lari yo‘q.
              </p>
            </section>

            <section className="legal-section">
              <h2>6. Ota-ona huquqlari</h2>
              <ul className="legal-section-list">
                <li>
                  <strong>JSON eksport:</strong> PIN-kod ortidagi «Ota-ona kuzatuvi → Sozlamalar»
                  bo‘limidan barcha progressni JSON fayl sifatida yuklab olishingiz mumkin.
                </li>
                <li>
                  <strong>Natijalarni tozalash:</strong> o‘sha bo‘limda bolaning o‘quv natijalarini
                  istalgan payt o‘chirib tashlash mumkin.
                </li>
                <li>
                  <strong>Hisobni to‘liq o‘chirish va savollar:</strong>{' '}
                  <a href="https://t.me/zukkokidsuz_bot" target="_blank" rel="noopener noreferrer">
                    @zukkokidsuz_bot
                  </a>{' '}
                  orqali murojaat qilishingiz mumkin.
                </li>
              </ul>
            </section>

            <section className="legal-section">
              <h2>7. Yosh chegarasi va ota-ona roziligi</h2>
              <p>
                ZukkoKids 5–7 yoshli bolalar uchun ota-ona nazorati ostida foydalanishga
                mo‘ljallangan. Ro‘yxatdan o‘tish va barcha muhim sozlamalar ota-ona tomonidan
                PIN-kod (PinModal) ortida boshqariladi.
              </p>
            </section>

            <section className="legal-section">
              <h2>8. O‘zgarishlar tarixi</h2>
              <p>{LEGAL_UPDATED_DATE} — Maxfiylik siyosatining birinchi rasmiy nashri.</p>
            </section>
          </article>
        ) : (
          <article className="legal-article" aria-labelledby="legal-heading">
            <h1 id="legal-heading" className="fullscreen-flow-title legal-title">
              Foydalanish shartlari
            </h1>
            <p className="legal-meta">
              Oxirgi yangilanish: <strong>{LEGAL_UPDATED_DATE}</strong> · ZukkoKids (zukkokids.uz)
            </p>

            <div className="legal-notice-callout" role="note">
              <strong>Tibbiy yoki logopedik xizmat emas</strong>
              <p>
                ZukkoKids faqat interaktiv ta’limiy o‘yin bo‘lib, shifokor, psixolog yoki logoped
                tashxisi, maslahati hamda davolash xizmatining o‘rnini bosmaydi.
              </p>
            </div>

            <section className="legal-section">
              <h2>1. Umumiy qoidalar va litsenziya</h2>
              <p>
                ZukkoKids (<a href="https://www.zukkokids.uz">zukkokids.uz</a>) sizga va
                farzandingizga ilovadan shaxsiy, oilaviy va notijoriy maqsadlarda foydalanish
                uchun cheklangan ruxsat beradi. Ilova kodi, ovoz paketi va illustratsiyalar mualliflik
                huquqi bilan himoyalangan.
              </p>
            </section>

            <section className="legal-section">
              <h2>2. Ta’limiy maqsad va javobgarlik cheklovi</h2>
              <p>
                Ilova 5–7 yoshli bolalarga harflar, bo‘g‘inlar va ravon o‘qishni mustahkamlashda
                yordam berish uchun yaratilgan. Ovozli AI (STT) natijalari shovqin, internet
                tezligi yoki talaffuz xususiyatlari sababli ba’zan farq qilishi mumkin — shu bois
                ilovadan ota-ona ko‘magida foydalanish tavsiya etiladi.
              </p>
            </section>

            <section className="legal-section">
              <h2>3. Ota-ona nazorati va xavfsizlik</h2>
              <p>
                Ilovaning bolalar qismida tashqi reklama yoki agressiv to‘lov oynalari yo‘q.
                Kunlik ekran vaqti chegarasi, bildirishnomalar, zaxira nusxa (JSON eksport) va
                natijalarni tozalash amallari PIN-kod ortidagi ota-ona bo‘limida joylashgan.
              </p>
            </section>

            <section className="legal-section">
              <h2>4. O‘zgarishlar tartibi</h2>
              <p>
                ZukkoKids mazmuni va ushbu shartlar xizmatni yaxshilash jarayonida yangilanishi
                mumkin. Yangilangan sana har doim sahifa yuqorisida ko‘rsatiladi.
              </p>
            </section>

            <section className="legal-section">
              <h2>5. Aloqa</h2>
              <p>
                Savol va takliflar uchun:{' '}
                <a href="https://t.me/zukkokidsuz_bot" target="_blank" rel="noopener noreferrer">
                  @zukkokidsuz_bot
                </a>{' '}
                yoki <a href="https://www.zukkokids.uz">https://www.zukkokids.uz</a>.
              </p>
            </section>
          </article>
        )}

        <footer className="legal-card-footer">
          <button type="button" className="btn-3d-emerald" onClick={onBack}>
            Bosh sahifaga qaytish
          </button>
        </footer>
      </main>
    </div>
  );
}
