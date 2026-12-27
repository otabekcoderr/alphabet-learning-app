---
name: 2d-games
description: >-
  Provides 2D game craft principles including sprites, layering, animation
  timing, tilemaps, cameras, and teardown discipline. Use when refining 2D
  visual layering, sprite alignment, or animation feel in browser games. Don't
  use for ZukkoKids mini-game shell rules (use zukko-game-shell) or for
  editing pedagogy logic.
---

# 2D Game Development

> Principles for 2D game systems. Pair with `web-games` for runtime and browser performance constraints.

---

## Shell vs guest (web)

| Setup | 2D systems live… |
|-------|------------------|
| Full-screen 2D game | Entire app (Phaser/Kaplay/Pixi/Canvas) |
| Hybrid DOM + challenges | Only inside guest viewports; tear down when done |

---

## 1. Sprite Systems

| Component | Purpose |
|-----------|---------|
| **Atlas** | Combine textures, reduce draw calls |
| **Animation** | Frame sequences (often 8-24 FPS) |
| **Pivot** | Rotation/scale origin |
| **Layering** | Z-order control |

### Animation Principles

- Squash and stretch for impact
- Anticipation before action
- Follow-through after action

---

## 2. Tilemap Design

| Factor | Recommendation |
|--------|----------------|
| **Size** | 16x16, 32x32, 64x64 |
| **Auto-tiling** | Use for terrain |
| **Collision** | Simplified shapes |

| Layer | Content |
|-------|---------|
| Background | Non-interactive scenery |
| Terrain | Walkable ground |
| Props | Interactive objects |
| Foreground | Parallax overlay |

---

## 3. 2D Physics

| Shape | Use Case |
|-------|----------|
| Box | Rectangular objects |
| Circle | Balls, rounded |
| Capsule | Characters |
| Polygon | Complex shapes |

- Choose a movement/collision model per mechanic; pixel-art rendering can coexist with physics
- Fixed timestep for consistency
- Layers for filtering

---

## 4. Camera Systems

| Type | Use |
|------|-----|
| **Follow** | Track player |
| **Look-ahead** | Anticipate movement |
| **Multi-target** | Two-player |
| **Room-based** | Metroidvania |
| **Static** | Board games, modal skill-checks |

### Screen Shake

- Short duration (50-200ms)
- Diminishing intensity
- Use sparingly

---

## 5. Genre Patterns

### Platformer

- Coyote time (leniency after edge)
- Jump buffering
- Variable jump height

### Top-down

- 8-directional or free movement
- Aim-based or auto-aim
- Decide whether rotation matters

---

## 6. Anti-Patterns

| ❌ Don't | ✅ Do |
|----------|-------|
| Separate textures | Use atlases |
| Complex collision shapes | Simplified collision |
| Jittery camera | Smooth following |
| Uncoordinated movement and physics | Define one authority per body |
| Orphaned RAF/listeners after a guest closes | Full teardown |

---

> **Remember:** 2D is about clarity. Every pixel should communicate.

## When to Use

Use for 2D sprite layering, animation feel, camera framing, or teardown discipline inside hybrid web apps.

## Example

**User request:**

> Add coyote time and jump buffering to our platformer while preserving the fixed physics timestep and testing corner collisions.

## Limitations

- Use this skill only when the task clearly matches the scope described above.
- Do not treat the output as a substitute for environment-specific validation, testing, or expert review.
- Stop and ask for clarification if required inputs, permissions, safety boundaries, or success criteria are missing.

## Attribution

- Source: `sickn33/antigravity-awesome-skills` (`skills/game-development/2d-games/SKILL.md`), adapted from `vudovn/ag-kit`.
- License: MIT (see `./LICENSE`).

## ZukkoKids Override
- ZukkoKids’da WebGL/Phaser/Three.js/PixiJS emas — React + DOM + 2D `.webp` (`public/images/games/`) + CSS/Framer Motion animatsiya ustuvor.
- Yangi o‘yin dvigateli qo‘shilmaydi; audio faqat `howler` + `/audio/*.mp3` yoki `/api/tts`, `window.speechSynthesis` taqiqlangan.
- Screen shake, «lose condition», game over, qizil «X» va bosimli taymer 5–7 yoshli bolalar uchun ishlatilmaydi.
- Pedagogik yadro (`pedagogy.ts`, `scaffoldingTimer.ts`, `wordPoolEngine.ts`, `sttValidator.ts`, `optionShuffle.ts`, `src/data/curriculum.ts`) va `AGENTS.md` bu skill’dan ustun.
- Amaliy qurish protokoli uchun `zukko-game-shell` skill’ini ishlat.
