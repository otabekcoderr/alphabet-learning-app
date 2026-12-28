---
name: zukko-layout-polish
description: >-
  Enforces ZukkoKids UI layout geometry, Child-First Home rules, button symmetry,
  sticky-bar clearance, zero edge clipping, clear child affordances, and live
  /browser getBoundingClientRect() checks on 360x740 mobile and 1366x768 desktop.
  Use when designing, fixing, or auditing layouts in src/components/ and
  src/index.css. Don't use for pedagogy-core logic, backend api/ routes, or raw
  .webp asset export.
---

# ZukkoKids Layout Polish & Geometry Protocol

Apply these rules whenever creating, fixing, or auditing UI layouts in `src/components/` and `src/index.css`. Every rule is verifiable in pixels via `/browser` on **mobile `360×740`** and **desktop `1366×768`**.

## 1. Child-First Home Discipline (Mandatory)

- **Zero adult chrome on `ChildHome`:** Never render `GuestSaveBanner`, `PwaInstallBanner`, `AccountIdBadge`, profile editors (`Rasm/Ism`), time-pressure counters (`N daq qoldi`), unnamed progress bars, or global mastery stats (`0/138 mustaqil`) on the child's home screen or round victory screen. All adult controls belong behind the PIN-gated `ParentCorner` (a subtle dot on `Ota-ona 🔒` may indicate pending parent notices).
- **Minimal 3-slot top bar:** Left = static `ZukkoKids` logo (never navigates child to landing page), Center = large `⭐ N`, Right = compact `Ota-ona 🔒`.
- **Map is the hero (`>= 70%` of screen):** Compact 1-row spoken greeting (`«Keling, o‘qiymiz!»` or `«Salom, [Ism]! Keling, o‘qiymiz!»` + `🔊`) above the 5-world adventure map. Active world stands out with a bright halo and `zukko.webp` positioned on its safe inward shoulder; inactive worlds remain visually calmer.
- **Simple 2-button bottom dock:**
  1. Primary CTA (`min-height: 56px`, `100%` width on mobile): `▶ O‘yinni boshlash!` / `▶ Davom etamiz!`
  2. Secondary hub trigger (`min-height: 56px`): `🎮 O‘yinlar` → opens the illustrated, voice-assisted `GamesHubModal` (mini-games + `Harflar`).
  - Desktop (`>= 768px`): single compact row (`1.65fr 1fr`, `max-width: 560px`) so the map fits cleanly without scroll.
  - Mobile (`<= 767px`): 2 stacked full-width rows in a fixed bottom dock.

## 2. Button Hierarchy & Grid Symmetry

- **Primary CTA:** Always spans `width: 100%` on mobile (`min-height: 56px`).
- **Multi-item grids (e.g., `GamesHubModal`):** Use a symmetric 2-column mobile grid (3-column on desktop `>= 680px`) where an odd final card spans `1 / -1` on mobile:
  ```css
  .games-hub-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
    width: 100%;
  }
  .games-hub-grid > :last-child:nth-child(odd) {
    grid-column: 1 / -1;
  }
  ```
- **Never** leave a narrow orphan button dangling centered below a full-width button. Sibling buttons in the same row must match height within `<= 2px`.

## 3. Zero Sticky / Fixed Overlap

- Whenever a screen uses a `position: sticky` or `position: fixed` bottom dock (such as `.child-home-action-dock`), the scrollable page container above it **must** reserve explicit bottom clearance:
  ```css
  padding-bottom: calc(var(--home-dock-h, 132px) + 24px + var(--safe-bottom));
  ```
- Verify at maximum scroll (`window.scrollTo(0, document.documentElement.scrollHeight)`): the bottom-most interactive card (`.island-node-coming-soon`) must satisfy `lastCard.bottom <= dock.top - 16`.

## 4. Zero Edge Clipping (`1366×768` & `360×740`)

- Headers, active-world Zukko buddy (`island-zukko-buddy`), and primary panels must satisfy `top >= 0`, `left >= 0`, and `right <= window.innerWidth` on initial load.
- Horizontal overflow must remain strictly `0`: `document.documentElement.scrollWidth <= window.innerWidth`.

## 5. Clear Child Affordances (`>= 56px` Touch Targets)

- **Child action buttons** (start round, `O‘yinlar`, game cards, answer cards): **never** use a label-less mystery icon square. Always combine a recognizable illustration/icon with a short Uzbek label and `min-height: 56px`.
- **Voice replay buttons (`🔊`)** on greeting bars and `GamesHubModal` cards: `min-width >= 44px`, `min-height >= 44px`, with a clear active/playing pulse state and spam-tap guard.
- **PWA / Guest banners:** Keep strictly inside `ParentCorner` (`variant="settings"` / `variant="card"`).

## 6. Mandatory `/browser` DOM Geometry Audit

After any layout change in `src/components/` or `src/index.css`, open the live app in `/browser` at both **`360×740`** and **`1366×768`** and evaluate geometry with `getBoundingClientRect()`:

```js
(() => {
  const vw = window.innerWidth, vh = window.innerHeight;
  const overflowX = document.documentElement.scrollWidth - vw;
  const header = document.querySelector('.app-header')?.getBoundingClientRect();
  const stars = document.querySelector('.stars-pill-hero')?.getBoundingClientRect();
  const greeting = document.querySelector('.child-home-greeting-bar')?.getBoundingClientRect();
  const mapStage = document.querySelector('.child-home-map-stage')?.getBoundingClientRect();
  const zukko = document.querySelector('.island-zukko-buddy')?.getBoundingClientRect();
  const dock = document.querySelector('.child-home-action-dock')?.getBoundingClientRect();
  const lastCard = document.querySelector('.island-node-coming-soon')?.getBoundingClientRect();
  const dockBtns = [...document.querySelectorAll('.child-home-action-grid > button')].map((el) => {
    const r = el.getBoundingClientRect();
    return { text: el.textContent?.trim(), w: Math.round(r.width), h: Math.round(r.height) };
  });
  return {
    viewport: `${vw}x${vh}`,
    overflowX,
    headerTop: header ? Math.round(header.top) : null,
    starsCenterDelta: stars ? Math.round(Math.abs((stars.left + stars.right) / 2 - vw / 2)) : null,
    greetingHeight: greeting ? Math.round(greeting.height) : null,
    mapHeightPct: mapStage ? Math.round((mapStage.height / vh) * 100) : null,
    zukkoRect: zukko ? { left: Math.round(zukko.left), right: Math.round(zukko.right) } : null,
    dockTop: dock ? Math.round(dock.top) : null,
    dockHeight: dock ? Math.round(dock.height) : null,
    lastCardBottom: lastCard ? Math.round(lastCard.bottom) : null,
    dockButtons: dockBtns,
  };
})();
```

**Pass criteria (all must hold):**
- [ ] `overflowX <= 0` on both `360×740` and `1366×768`.
- [ ] `headerTop >= 0`, `starsCenterDelta <= 24`, and `zukkoRect.left >= 0 && zukkoRect.right <= vw`.
- [ ] On `360×740` scrolled to bottom: `lastCardBottom <= dockTop - 16`.
- [ ] Both dock buttons have `h >= 56` and non-empty Uzbek labels.
- [ ] `GamesHubModal` opens cleanly with `overflowX <= 0`, all `.webp` images loaded (`naturalWidth > 0`), and `0` console/404 errors.
