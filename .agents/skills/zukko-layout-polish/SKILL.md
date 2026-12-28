---
name: zukko-layout-polish
description: >-
  Enforces ZukkoKids UI layout geometry, button symmetry, sticky-bar clearance,
  zero edge clipping, clear child affordances, compact banner discipline, and
  live /browser getBoundingClientRect() checks on 360x740 mobile and 1366x768
  desktop. Use when designing, fixing, or auditing layouts in src/components/
  and src/index.css. Don't use for pedagogy-core logic, backend api/ routes,
  or raw .webp asset export.
---

# ZukkoKids Layout Polish & Geometry Protocol

Apply these rules whenever creating, fixing, or auditing UI layouts in `src/components/` and `src/index.css`. Every rule is verifiable in pixels via `/browser` on **mobile `360×740`** and **desktop `1366×768`**.

## 1. Button Hierarchy & Grid Symmetry

- **Primary CTA:** Always spans `width: 100%` (e.g., `O‘yinni boshlash!`).
- **Secondary game buttons (2+ items):** Place inside a symmetric 2-column CSS grid:
  ```css
  .secondary-games-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
    width: 100%;
  }
  .secondary-games-grid > :last-child:nth-child(odd) {
    grid-column: 1 / -1;
  }
  ```
- **Never** leave a narrow orphan button dangling centered below a full-width button. Sibling buttons in the same row must match width and height within `<= 2px`.
- When adding a 3rd or 4th mini-game later, keep it inside the same symmetric grid rather than stacking another full-width vertical button.

## 2. Zero Sticky / Fixed Overlap

- Whenever a screen uses a `position: sticky` or `position: fixed` bottom bar (such as `.mobile-sticky-thumb-zone`), the scrollable content container above it **must** reserve explicit bottom clearance:
  ```css
  padding-bottom: calc(var(--sticky-bar-h) + 24px);
  ```
  (Or, when the sticky bar is in-flow at the end of a flex column, give the preceding map/content container `padding-bottom >= 24px` plus clear separation so scrolled content never hides under the bar's gradient or buttons.)
- Verify at maximum scroll (`window.scrollTo(0, document.documentElement.scrollHeight)`): the bottom-most interactive card must satisfy `lastCard.bottom <= stickyBar.top - 16`.

## 3. Zero Edge Clipping (`1366×768` & `360×740`)

- Headers, mascot hero cards, and primary panels must satisfy `top >= 0`, `left >= 0`, and `right <= window.innerWidth` on initial load without requiring awkward vertical scrolling to see the mascot's head.
- On `1366×768` desktop, keep left-column cards compact enough to fit inside `viewportHeight - headerHeight - 24px` even in **worst-case** states (e.g., `GuestSaveBanner` or `AccountIdBadge` visible).
- Prefer `align-items: safe center` (or `flex-start` fallback) on tall flex/grid columns so an unexpectedly tall card never clips upward past `y = 0`.
- Horizontal overflow must remain strictly `0`: `document.documentElement.scrollWidth <= window.innerWidth`.

## 4. Clear Child Affordances (`>= 56px` Touch Targets)

- **Child action buttons** (start round, mini-games, answer cards): **never** use a label-less mystery icon square. Always combine a recognizable icon/avatar with a short Uzbek label (`O‘yinni boshlash!`, `Poyga!`, `Xatoni top!`) and `min-height: 56px`.
- **Helper/chrome micro-controls** (dismiss `×`, compact profile chip `Rasm/Ism`, audio replay dot): explicitly override global `button { min-height: 48px }` where appropriate (`36–44px`) so auxiliary chrome never inflates card height while staying easy to tap.
- Never cram 3 text+icon buttons into one `360px` row (leaves `< 75px` per secondary button). Use a 2-row hierarchy: Row 1 full-width primary CTA, Row 2 `1fr 1fr` secondary games.

## 5. Banner & Promo Discipline

- Auxiliary banners (PWA install prompt, Telegram bridge, guest-save reminder) must **never** stretch the child's main home card or push the 5-world adventure map below the fold.
- **PWA install banner (`variant="home"`):**
  - On desktop (`min-width: 1024px` + fine pointer): hide the "telefonga o‘rnatish" home banner (keep full install card in parent `settings`).
  - On mobile/touch: render as a compact **1-row strip** (`<= 52px` tall) with short label + compact install button + dismiss `×` (keep multi-line copy for `settings` only).

## 6. Mandatory `/browser` DOM Geometry Audit

After any layout change in `src/components/` or `src/index.css`, open the live app in `/browser` at both **`360×740`** and **`1366×768`** and evaluate geometry with `getBoundingClientRect()`:

```js
(() => {
  const vw = window.innerWidth, vh = window.innerHeight;
  const overflowX = document.documentElement.scrollWidth - vw;
  const header = document.querySelector('.app-header')?.getBoundingClientRect();
  const mascot = document.querySelector('.home-mascot-card')?.getBoundingClientRect();
  const sticky = document.querySelector('.mobile-sticky-thumb-zone')?.getBoundingClientRect();
  const lastCard = document.querySelector('.island-node-coming-soon')?.getBoundingClientRect();
  const secBtns = [...document.querySelectorAll('.home-secondary-games-grid > button, .mobile-thumb-secondary-grid > button')]
    .filter((el) => el.getBoundingClientRect().width > 0)
    .map((el) => {
      const r = el.getBoundingClientRect();
      return { text: el.textContent?.trim(), w: Math.round(r.width), h: Math.round(r.height) };
    });
  return {
    viewport: `${vw}x${vh}`,
    overflowX,
    headerTop: header ? Math.round(header.top) : null,
    mascotTop: mascot ? Math.round(mascot.top) : null,
    mascotBottom: mascot ? Math.round(mascot.bottom) : null,
    stickyTop: sticky && sticky.height > 0 ? Math.round(sticky.top) : null,
    stickyHeight: sticky ? Math.round(sticky.height) : 0,
    lastCardBottom: lastCard ? Math.round(lastCard.bottom) : null,
    secondaryButtons: secBtns,
  };
})();
```

**Pass criteria (all must hold):**
- [ ] `overflowX <= 0` on both `360×740` and `1366×768`.
- [ ] `headerTop >= 0` and `mascotTop >= 0` on initial load (`1366×768`: `mascotBottom <= 768` or comfortably visible without clipping).
- [ ] On `360×740` scrolled to bottom: `lastCardBottom <= stickyTop - 16`.
- [ ] Visible sibling secondary buttons share equal width (`|w1 - w2| <= 2px`) and height (`>= 56px`, `|h1 - h2| <= 2px`), each with non-empty Uzbek text.
- [ ] `0` uncaught console errors and `0` broken image/audio 404s.
