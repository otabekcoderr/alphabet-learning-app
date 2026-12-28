#!/usr/bin/env python3
"""Convert raw PNG/JPG game assets to .webp (with optional border flood-fill
transparency) and verify outputs against a ZukkoKids ASSET_MANIFEST JSON file.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from collections import deque
from pathlib import Path
from typing import Any

try:
    from PIL import Image, ImageFilter
except ImportError as exc:  # pragma: no cover
    sys.stderr.write(f"ERROR: Pillow (PIL) is required: {exc}\n")
    sys.exit(2)

CREAM_RGB = (255, 251, 242)  # #FFFBF2
QUALITY_STEPS = (92, 88, 84, 80, 75, 70, 65, 60)
SRC_EXTENSIONS = (".png", ".jpeg", ".jpg", ".webp")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        prog="check_and_convert_webp.py",
        description=(
            "Convert raw PNG/JPG game art to manifest-compliant .webp files "
            "(with optional border flood-fill background removal) and/or "
            "verify existing .webp files against docs/ASSET_MANIFEST_*.json."
        ),
    )
    parser.add_argument(
        "--manifest",
        required=True,
        help="Path to docs/ASSET_MANIFEST_*.json (required).",
    )
    parser.add_argument(
        "--root",
        default=".",
        help="Repository root used to resolve targetPath (default: current directory).",
    )
    parser.add_argument(
        "--src",
        default="assets-src",
        help="Source directory containing raw art (also checks <src>/renders/) (default: assets-src).",
    )
    parser.add_argument(
        "--out",
        default=None,
        help="Optional override output directory (writes <out>/<file> instead of manifest targetPath).",
    )
    parser.add_argument(
        "--ids",
        nargs="+",
        default=None,
        help="Optional list of manifest asset IDs to process/verify (default: all assets in manifest).",
    )
    parser.add_argument(
        "--verify-only",
        action="store_true",
        help="Skip conversion and only verify existing .webp files against the manifest.",
    )
    parser.add_argument(
        "--remove-bg",
        action="store_true",
        help="Apply border-only flood-fill to make near-white outer background transparent (alpha=true assets only).",
    )
    parser.add_argument(
        "--white-thresh",
        type=int,
        default=238,
        help="Minimum RGB channel value to consider a pixel near-white background (default: 238).",
    )
    parser.add_argument(
        "--chroma-thresh",
        type=int,
        default=18,
        help="Maximum (max(R,G,B) - min(R,G,B)) spread for background candidates (default: 18).",
    )
    parser.add_argument(
        "--json",
        action="store_true",
        help="Emit machine-readable JSON verification summary to stdout.",
    )
    return parser.parse_args()


def border_flood_fill_rgba(img: Image.Image, white_thresh: int, chroma_thresh: int) -> Image.Image:
    """Remove only near-white, low-chroma background pixels reachable from the 4 borders."""
    rgba = img.convert("RGBA")
    w, h = rgba.size
    data = bytearray(rgba.tobytes())
    total = w * h

    candidate = bytearray(total)
    for idx in range(total):
        off = idx * 4
        r, g, b, a = data[off], data[off + 1], data[off + 2], data[off + 3]
        if a == 0:
            candidate[idx] = 1
            continue
        lo = r if r < g else g
        if b < lo:
            lo = b
        hi = r if r > g else g
        if b > hi:
            hi = b
        if lo >= white_thresh and (hi - lo) <= chroma_thresh:
            candidate[idx] = 1

    visited = bytearray(total)
    queue: deque[int] = deque()

    def seed(px: int, py: int) -> None:
        i = py * w + px
        if candidate[i] and not visited[i]:
            visited[i] = 1
            queue.append(i)

    for x in range(w):
        seed(x, 0)
        seed(x, h - 1)
    for y in range(h):
        seed(0, y)
        seed(w - 1, y)

    while queue:
        i = queue.popleft()
        x = i % w
        y = i // w
        if x > 0:
            ni = i - 1
            if candidate[ni] and not visited[ni]:
                visited[ni] = 1
                queue.append(ni)
        if x + 1 < w:
            ni = i + 1
            if candidate[ni] and not visited[ni]:
                visited[ni] = 1
                queue.append(ni)
        if y > 0:
            ni = i - w
            if candidate[ni] and not visited[ni]:
                visited[ni] = 1
                queue.append(ni)
        if y + 1 < h:
            ni = i + w
            if candidate[ni] and not visited[ni]:
                visited[ni] = 1
                queue.append(ni)

    for idx in range(total):
        if visited[idx]:
            data[idx * 4 + 3] = 0

    out = Image.frombytes("RGBA", (w, h), bytes(data))
    # Gentle alpha edge smoothing while keeping interior fully opaque
    r_ch, g_ch, b_ch, a_ch = out.split()
    a_soft = a_ch.filter(ImageFilter.SMOOTH_MORE)
    a_blended = Image.composite(a_ch, a_soft, a_ch.point(lambda v: 255 if v == 255 else 0))
    return Image.merge("RGBA", (r_ch, g_ch, b_ch, a_blended))


def find_source_file(src_dir: Path, asset_id: str) -> Path | None:
    search_dirs = [src_dir, src_dir / "renders"]
    for directory in search_dirs:
        if not directory.is_dir():
            continue
        for ext in SRC_EXTENSIONS:
            candidate = directory / f"{asset_id}{ext}"
            if candidate.is_file():
                return candidate
    return None


def resolve_output_path(root: Path, out_override: Path | None, spec: dict[str, Any]) -> Path:
    if out_override is not None:
        return out_override / spec["file"]
    return root / spec["targetPath"]


def convert_asset(
    spec: dict[str, Any],
    src_path: Path,
    dst_path: Path,
    remove_bg: bool,
    white_thresh: int,
    chroma_thresh: int,
) -> dict[str, Any]:
    target_w = int(spec["width"])
    target_h = int(spec["height"])
    want_alpha = bool(spec["alpha"])
    max_bytes = int(spec["maxBytes"])

    with Image.open(src_path) as raw:
        if want_alpha:
            img = border_flood_fill_rgba(raw, white_thresh, chroma_thresh) if remove_bg else raw.convert("RGBA")
        else:
            if raw.mode in ("RGBA", "LA") or "A" in raw.getbands():
                rgba = raw.convert("RGBA")
                bg = Image.new("RGB", rgba.size, CREAM_RGB)
                bg.paste(rgba, mask=rgba.split()[-1])
                img = bg
            else:
                img = raw.convert("RGB")

        resized = img.resize((target_w, target_h), Image.Resampling.LANCZOS)

    dst_path.parent.mkdir(parents=True, exist_ok=True)
    chosen_q = None
    size_bytes = 0
    for q in QUALITY_STEPS:
        resized.save(dst_path, format="WEBP", quality=q, method=6)
        size_bytes = dst_path.stat().st_size
        if size_bytes <= max_bytes:
            chosen_q = q
            break

    if chosen_q is None:
        raise RuntimeError(
            f"{spec['id']} exceeded maxBytes ({max_bytes}) even at quality={QUALITY_STEPS[-1]} "
            f"(got {size_bytes} bytes)."
        )

    return {
        "id": spec["id"],
        "src": str(src_path),
        "dst": str(dst_path),
        "quality": chosen_q,
        "bytes": size_bytes,
    }


def verify_asset(spec: dict[str, Any], target_path: Path) -> dict[str, Any]:
    errors: list[str] = []
    expected_w = int(spec["width"])
    expected_h = int(spec["height"])
    expected_alpha = bool(spec["alpha"])
    max_bytes = int(spec["maxBytes"])

    if not target_path.is_file():
        return {
            "id": spec["id"],
            "file": spec["file"],
            "path": str(target_path),
            "ok": False,
            "errors": ["file not found"],
        }

    size_bytes = target_path.stat().st_size
    with target_path.open("rb") as fh:
        header = fh.read(16)

    is_webp = header[:4] == b"RIFF" and header[8:12] == b"WEBP"
    fourcc = header[12:16].decode("ascii", errors="ignore") if len(header) >= 16 else ""
    if not is_webp:
        errors.append("invalid RIFF/WEBP header")

    with Image.open(target_path) as im:
        actual_w, actual_h = im.size
        actual_alpha = "A" in im.getbands()

    if (actual_w, actual_h) != (expected_w, expected_h):
        errors.append(f"size {actual_w}x{actual_h} != {expected_w}x{expected_h}")
    if actual_alpha != expected_alpha:
        errors.append(f"alpha {actual_alpha} != {expected_alpha}")
    if size_bytes > max_bytes:
        errors.append(f"bytes {size_bytes} > {max_bytes}")

    return {
        "id": spec["id"],
        "file": spec["file"],
        "path": str(target_path),
        "expectedSize": f"{expected_w}x{expected_h}",
        "actualSize": f"{actual_w}x{actual_h}",
        "expectedAlpha": expected_alpha,
        "actualAlpha": actual_alpha,
        "bytes": size_bytes,
        "maxBytes": max_bytes,
        "fourcc": fourcc,
        "ok": len(errors) == 0,
        "errors": errors,
    }


def main() -> int:
    args = parse_args()
    root = Path(args.root).resolve()
    manifest_path = Path(args.manifest)
    if not manifest_path.is_absolute():
        manifest_path = (root / manifest_path).resolve()

    if not manifest_path.is_file():
        sys.stderr.write(f"ERROR: Manifest not found: {manifest_path}\n")
        return 1

    with manifest_path.open("r", encoding="utf-8") as fh:
        manifest = json.load(fh)

    assets: list[dict[str, Any]] = manifest.get("assets", [])
    by_id = {a["id"]: a for a in assets}

    if args.ids:
        missing = [i for i in args.ids if i not in by_id]
        if missing:
            sys.stderr.write(f"ERROR: Unknown manifest ID(s): {', '.join(missing)}\n")
            return 1
        selected = [by_id[i] for i in args.ids]
    else:
        selected = assets

    src_dir = Path(args.src)
    if not src_dir.is_absolute():
        src_dir = (root / src_dir).resolve()
    out_override = Path(args.out).resolve() if args.out else None

    conversions: list[dict[str, Any]] = []
    if not args.verify_only:
        for spec in selected:
            src_path = find_source_file(src_dir, spec["id"])
            if src_path is None:
                sys.stderr.write(
                    f"ERROR: Source image for '{spec['id']}' not found in {src_dir} or {src_dir / 'renders'}\n"
                )
                return 1
            dst_path = resolve_output_path(root, out_override, spec)
            conversions.append(
                convert_asset(
                    spec,
                    src_path,
                    dst_path,
                    remove_bg=args.remove_bg,
                    white_thresh=args.white_thresh,
                    chroma_thresh=args.chroma_thresh,
                )
            )

    results = [verify_asset(spec, resolve_output_path(root, out_override, spec)) for spec in selected]
    all_ok = all(r["ok"] for r in results)

    if args.json:
        print(json.dumps({"ok": all_ok, "converted": conversions, "verified": results}, indent=2))
    else:
        if conversions:
            print(f"Converted {len(conversions)} asset(s):")
            for c in conversions:
                print(f"  - {c['id']}: q={c['quality']}, {c['bytes']} B -> {c['dst']}")
        print(f"\nManifest verification ({len(results)} asset(s)):")
        print(f"{'File':<30} {'Expected':<11} {'Actual':<11} {'Alpha':<11} {'KB / Limit':<16} {'Status'}")
        print("-" * 92)
        for r in results:
            if "bytes" not in r:
                print(f"{r['file']:<30} {'-':<11} {'MISSING':<11} {'-':<11} {'-':<16} FAIL ({', '.join(r['errors'])})")
                continue
            kb = r["bytes"] / 1024.0
            lim = r["maxBytes"] / 1024.0
            alpha_col = f"{r['expectedAlpha']}/{r['actualAlpha']}"
            status = f"PASS ({r['fourcc']})" if r["ok"] else f"FAIL ({'; '.join(r['errors'])})"
            print(f"{r['file']:<30} {r['expectedSize']:<11} {r['actualSize']:<11} {alpha_col:<11} {kb:5.1f}/{lim:5.1f} KB   {status}")
        print("-" * 92)
        print("RESULT:", "PASS" if all_ok else "FAIL")

    return 0 if all_ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
