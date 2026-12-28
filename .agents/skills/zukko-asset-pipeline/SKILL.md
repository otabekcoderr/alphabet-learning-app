---
name: zukko-asset-pipeline
description: >-
  Converts raw PNG/JPG game illustrations from assets-src/ into
  transparent-background .webp files using border flood-fill and validates
  pixel dimensions, alpha channels, and byte caps against
  docs/ASSET_MANIFEST_*.json. Use when adding, re-exporting, or verifying 2D
  game images for public/images/games/. Don't use for writing React UI code
  or processing audio (.mp3) files.
---

# ZukkoKids 2D Asset Pipeline

Use this workflow to convert raw game art (`assets-src/`) into production `.webp` assets (`public/images/games/`) and verify every asset against the manifest.

## 1. Discover Script Usage First (Black-Box Rule)

Do **not** read the helper script's Python source code into context. Run `--help` to inspect its flags and defaults:

```bash
python .agents/skills/zukko-asset-pipeline/scripts/check_and_convert_webp.py --help
```

## 2. Prepare & Convert Raw Art

1. Confirm the asset's `id`, `width`, `height`, `alpha`, `maxBytes`, and `targetPath` in `docs/ASSET_MANIFEST_2.5A.json` (or the active `docs/ASSET_MANIFEST_*.json`).
2. Place raw source art in `assets-src/<id>.{png,jpg,jpeg}` or `assets-src/renders/<id>.png` (`assets-src/` stays gitignored and is never committed).
3. Run conversion with border flood-fill background removal for transparent sprites (`--remove-bg` removes only near-white pixels connected to the image border, preserving interior eye whites and cream fur):

```bash
python .agents/skills/zukko-asset-pipeline/scripts/check_and_convert_webp.py \
  --manifest docs/ASSET_MANIFEST_2.5A.json \
  --src assets-src \
  --ids <asset-id> \
  --remove-bg
```

- For non-alpha backgrounds (`alpha: false` in manifest), omit `--remove-bg`; the script flattens onto ZukkoKids warm cream (`#FFFBF2`) and strips the alpha channel.
- To test output without touching `public/`, pass `--out <temp-dir>`.
- If soft anti-aliased edges leave light fringes or clip cream highlights, tune `--white-thresh` (default `238`) and `--chroma-thresh` (default `18`).

## 3. Verify Against Manifest

Always run verification across the full manifest after converting:

```bash
python .agents/skills/zukko-asset-pipeline/scripts/check_and_convert_webp.py \
  --manifest docs/ASSET_MANIFEST_2.5A.json \
  --verify-only
```

Verify that every entry reports `PASS`:
- Valid `RIFF...WEBP` binary header.
- Exact `width × height` match.
- Exact `alpha` channel presence (`true` vs `false`).
- File size strictly `<= maxBytes`.

## 4. Safety & Cleanup Rules

- Never place `ASSET_MANIFEST_*.json` inside `public/` (Vite would copy it into `dist/`).
- Never commit raw files in `assets-src/` — confirm `git status -s` shows only intended `public/images/games/*.webp` files.
- Keep all `zukko-*.webp` character art visually consistent with `public/images/zukko.webp` (`440×512`).
- After updating production assets, run `npm test` (including `visualCoverage.test.ts`).
