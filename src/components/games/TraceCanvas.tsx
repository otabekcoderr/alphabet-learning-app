import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  TRACE_COMPONENT_COVERAGE_THRESHOLD,
  TRACE_DEFAULT_BRUSH_RADIUS_NORM,
  TRACE_GRID_SIZE,
  applyTraceBrushStroke,
  buildSnappedGuideStrokes,
  createTraceCoverageState,
  findNextUncoveredHintPoint,
  type NormInkBox,
  type NormPoint,
  type TraceCoverageState,
  type TraceGuideStroke,
} from '../../logic/letterIslandEngine';

export interface TraceCanvasProps {
  glyph: string;
  coverageThreshold: number;
  guideStrokes: readonly TraceGuideStroke[];
  resetEpoch: number;
  hintPulseEpoch: number;
  isCompleted: boolean;
  reducedMotion: boolean;
  ariaLabel: string;
  onCoverageChange?: (coverage: number) => void;
  onComplete: () => void;
}

interface MeasuredGlyphLayout {
  readonly mask: boolean[];
  readonly inkBox: NormInkBox;
  /** Font size expressed as a fraction of the canvas logical size (`0..1`). */
  readonly fontScaleNorm: number;
  /** X/Y draw anchor in normalized `[0..1]` canvas coordinates so ink is dead-center. */
  readonly drawXNorm: number;
  readonly drawYNorm: number;
}

const LOGICAL_MASK_SIZE = 280;
const SAFE_MARGIN_FRAC = 0.12;
const CANVAS_FONT_STACK = "'Baloo 2', 'Nunito', sans-serif";
const DEMO_DRAW_MS = 1750;
const DEMO_FADE_MS = 280;
const DEMO_TOTAL_MS = DEMO_DRAW_MS + DEMO_FADE_MS;

const DEFAULT_INK_BOX: NormInkBox = {
  left: SAFE_MARGIN_FRAC,
  top: SAFE_MARGIN_FRAC,
  right: 1 - SAFE_MARGIN_FRAC,
  bottom: 1 - SAFE_MARGIN_FRAC,
};

/**
 * Measure the true non-transparent ink bounding box of `glyph` in `Baloo 2` 800-weight,
 * compute the exact scale + offset that centers the ink at `(W/2, H/2)` with ~12% margin,
 * and sample the centered `gridSize × gridSize` alpha mask (`alpha > 128`).
 */
function measureAndCenterGlyph(
  glyph: string,
  gridSize: number,
): MeasuredGlyphLayout {
  const emptyMask = new Array<boolean>(gridSize * gridSize).fill(false);
  const fallback: MeasuredGlyphLayout = {
    mask: emptyMask,
    inkBox: DEFAULT_INK_BOX,
    fontScaleNorm: glyph.length >= 2 ? 0.5 : 0.68,
    drawXNorm: 0.5,
    drawYNorm: 0.54,
  };

  if (typeof document === 'undefined') {
    return fallback;
  }

  const probeSize = LOGICAL_MASK_SIZE;
  const probeFontPx = glyph.length >= 2 ? 140 : 196;
  const probeAnchorX = probeSize / 2;
  const probeAnchorY = probeSize * 0.56;

  const probe = document.createElement('canvas');
  probe.width = probeSize;
  probe.height = probeSize;
  const pCtx = probe.getContext('2d', { willReadFrequently: true });
  if (!pCtx) return fallback;

  pCtx.clearRect(0, 0, probeSize, probeSize);
  pCtx.fillStyle = '#000000';
  pCtx.textAlign = 'center';
  pCtx.textBaseline = 'middle';
  pCtx.font = `800 ${probeFontPx}px ${CANVAS_FONT_STACK}`;
  pCtx.fillText(glyph, probeAnchorX, probeAnchorY);

  const probeData = pCtx.getImageData(0, 0, probeSize, probeSize).data;
  let minX = probeSize;
  let minY = probeSize;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < probeSize; y++) {
    for (let x = 0; x < probeSize; x++) {
      const alpha = probeData[(y * probeSize + x) * 4 + 3] ?? 0;
      if (alpha > 32) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX <= minX || maxY <= minY) {
    return fallback;
  }

  const inkW = maxX - minX + 1;
  const inkH = maxY - minY + 1;
  const targetSpan = probeSize * (1 - 2 * SAFE_MARGIN_FRAC);
  const scale = Math.min(targetSpan / inkW, targetSpan / inkH);

  const inkCenterX = (minX + maxX) / 2;
  const inkCenterY = (minY + maxY) / 2;
  const finalFontPx = probeFontPx * scale;
  const drawX = probeSize / 2 + (probeAnchorX - inkCenterX) * scale;
  const drawY = probeSize / 2 + (probeAnchorY - inkCenterY) * scale;

  const destW = inkW * scale;
  const destH = inkH * scale;
  const inkBox: NormInkBox = {
    left: (probeSize - destW) / 2 / probeSize,
    right: (probeSize + destW) / 2 / probeSize,
    top: (probeSize - destH) / 2 / probeSize,
    bottom: (probeSize + destH) / 2 / probeSize,
  };

  // Render centered glyph onto clean logical canvas so mask matches rendered ink 1:1
  const centered = document.createElement('canvas');
  centered.width = probeSize;
  centered.height = probeSize;
  const cCtx = centered.getContext('2d', { willReadFrequently: true });
  if (!cCtx) return fallback;

  cCtx.clearRect(0, 0, probeSize, probeSize);
  cCtx.fillStyle = '#000000';
  cCtx.textAlign = 'center';
  cCtx.textBaseline = 'middle';
  cCtx.font = `800 ${finalFontPx}px ${CANVAS_FONT_STACK}`;
  cCtx.fillText(glyph, drawX, drawY);

  const centeredData = cCtx.getImageData(0, 0, probeSize, probeSize).data;
  const mask = new Array<boolean>(gridSize * gridSize).fill(false);
  const cellW = probeSize / gridSize;
  const cellH = probeSize / gridSize;

  for (let row = 0; row < gridSize; row++) {
    for (let col = 0; col < gridSize; col++) {
      const startX = Math.floor(col * cellW);
      const endX = Math.min(probeSize, Math.ceil((col + 1) * cellW));
      const startY = Math.floor(row * cellH);
      const endY = Math.min(probeSize, Math.ceil((row + 1) * cellH));

      let hitPixels = 0;
      let samplePixels = 0;
      for (let y = startY; y < endY; y += 2) {
        for (let x = startX; x < endX; x += 2) {
          samplePixels += 1;
          const alpha = centeredData[(y * probeSize + x) * 4 + 3] ?? 0;
          if (alpha > 128) {
            hitPixels += 1;
          }
        }
      }

      if (samplePixels > 0 && hitPixels / samplePixels >= 0.25) {
        mask[row * gridSize + col] = true;
      }
    }
  }

  return {
    mask,
    inkBox,
    fontScaleNorm: finalFontPx / probeSize,
    drawXNorm: drawX / probeSize,
    drawYNorm: drawY / probeSize,
  };
}

/** Compute cumulative segment lengths across all strokes for smooth stroke-by-stroke demo playback. */
function getDemoTrailState(
  strokes: readonly TraceGuideStroke[],
  progress: number,
): {
  completedStrokes: readonly TraceGuideStroke[];
  activeStrokePoints: NormPoint[];
  headPoint: NormPoint | null;
} {
  const strokeMeta = strokes.map((stroke) => {
    let len = 0;
    for (let i = 1; i < stroke.length; i++) {
      len += Math.hypot(
        stroke[i]!.x - stroke[i - 1]!.x,
        stroke[i]!.y - stroke[i - 1]!.y,
      );
    }
    // Give short diacritic dot strokes enough visual duration to be clearly seen
    return { stroke, len: Math.max(len, 0.14) };
  });

  const totalWeight = strokeMeta.reduce((acc, s) => acc + s.len, 0);
  if (totalWeight <= 0) {
    return { completedStrokes: [], activeStrokePoints: [], headPoint: null };
  }

  const clamped = Math.max(0, Math.min(1, progress));
  let remaining = clamped * totalWeight;
  const completedStrokes: TraceGuideStroke[] = [];

  for (const meta of strokeMeta) {
    if (remaining >= meta.len) {
      completedStrokes.push(meta.stroke);
      remaining -= meta.len;
      continue;
    }

    const localRatio = meta.len > 0 ? remaining / meta.len : 0;
    const pts = meta.stroke;
    if (pts.length <= 1) {
      const p = pts[0] ?? null;
      return {
        completedStrokes,
        activeStrokePoints: p ? [p] : [],
        headPoint: p,
      };
    }

    let segTotal = 0;
    for (let i = 1; i < pts.length; i++) {
      segTotal += Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.y - pts[i - 1]!.y);
    }

    if (segTotal <= 0.001) {
      const p = pts[0]!;
      return { completedStrokes, activeStrokePoints: [p], headPoint: p };
    }

    let distLeft = localRatio * segTotal;
    const activeStrokePoints: NormPoint[] = [pts[0]!];
    let headPoint = pts[0]!;

    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1]!;
      const b = pts[i]!;
      const segLen = Math.hypot(b.x - a.x, b.y - a.y);
      if (distLeft >= segLen) {
        activeStrokePoints.push(b);
        headPoint = b;
        distLeft -= segLen;
      } else {
        const t = segLen > 0 ? distLeft / segLen : 0;
        headPoint = {
          x: a.x + (b.x - a.x) * t,
          y: a.y + (b.y - a.y) * t,
        };
        activeStrokePoints.push(headPoint);
        break;
      }
    }

    return { completedStrokes, activeStrokePoints, headPoint };
  }

  const lastStroke = strokes[strokes.length - 1];
  const lastPt = lastStroke?.[lastStroke.length - 1] ?? null;
  return { completedStrokes, activeStrokePoints: [], headPoint: lastPt };
}

/**
 * Kid-friendly HTML5 2D Canvas letter-tracing surface:
 * - Zero inline SVG illustrations, strict `touch-action: none`, DPR capped at 2×.
 * - Centers every glyph by its true non-transparent ink bounding box (`W/2, H/2`).
 * - Snaps all guide/demo coordinates strictly inside the glyph alpha mask.
 * - Plays a stroke-by-stroke animated demo on entry and whenever «Ko‘rsat» is tapped.
 * - Requires both overall coverage (`>= 82%`) and every connected component (`>= 60%`).
 */
export function TraceCanvas({
  glyph,
  coverageThreshold,
  guideStrokes,
  resetEpoch,
  hintPulseEpoch,
  isCompleted,
  reducedMotion,
  ariaLabel,
  onCoverageChange,
  onComplete,
}: TraceCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const strokesRef = useRef<NormPoint[][]>([]);
  const isDrawingRef = useRef(false);
  const activePointerIdRef = useRef<number | null>(null);
  const lastPointRef = useRef<NormPoint | null>(null);
  const completedFiredRef = useRef(false);

  const layoutRef = useRef<MeasuredGlyphLayout>({
    mask: [],
    inkBox: DEFAULT_INK_BOX,
    fontScaleNorm: 0.68,
    drawXNorm: 0.5,
    drawYNorm: 0.54,
  });
  const snappedGuidesRef = useRef<TraceGuideStroke[]>([]);
  const coverageStateRef = useRef<TraceCoverageState>(
    createTraceCoverageState(
      [],
      TRACE_GRID_SIZE,
      coverageThreshold,
      TRACE_COMPONENT_COVERAGE_THRESHOLD,
    ),
  );
  const demoStartMsRef = useRef<number | null>(null);

  const [canvasCssSize, setCanvasCssSize] = useState<{ w: number; h: number }>({
    w: 240,
    h: 240,
  });
  const [fontReadyTick, setFontReadyTick] = useState(0);
  const [coveragePct, setCoveragePct] = useState(0);
  const [componentsDone, setComponentsDone] = useState(false);

  // Wait for Baloo 2 webfont before finalizing glyph measurement
  useEffect(() => {
    if (typeof document === 'undefined' || !('fonts' in document)) return;
    let cancelled = false;
    void document.fonts.ready.then(() => {
      if (!cancelled) {
        setFontReadyTick((t) => t + 1);
      }
    });
    const onLoadingDone = () => {
      if (!cancelled) {
        setFontReadyTick((t) => t + 1);
      }
    };
    document.fonts.addEventListener?.('loadingdone', onLoadingDone);
    return () => {
      cancelled = true;
      document.fonts.removeEventListener?.('loadingdone', onLoadingDone);
    };
  }, []);

  // Observe container dimensions for crisp DPR scaling
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const syncSize = () => {
      const rect = el.getBoundingClientRect();
      const w = Math.max(160, Math.round(rect.width));
      const h = Math.max(160, Math.round(rect.height));
      setCanvasCssSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    };

    syncSize();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(syncSize);
      observer.observe(el);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', syncSize);
    return () => window.removeEventListener('resize', syncSize);
  }, []);

  // Reset strokes, re-measure ink box, snap guide paths, and trigger 1 auto-demo on new glyph
  useEffect(() => {
    strokesRef.current = [];
    isDrawingRef.current = false;
    activePointerIdRef.current = null;
    lastPointRef.current = null;
    completedFiredRef.current = isCompleted;

    const measured = measureAndCenterGlyph(glyph, TRACE_GRID_SIZE);
    layoutRef.current = measured;

    const initialCov = createTraceCoverageState(
      measured.mask,
      TRACE_GRID_SIZE,
      coverageThreshold,
      TRACE_COMPONENT_COVERAGE_THRESHOLD,
    );
    coverageStateRef.current = initialCov;
    snappedGuidesRef.current = buildSnappedGuideStrokes(
      guideStrokes,
      measured.inkBox,
      initialCov.targetIndices,
      TRACE_GRID_SIZE,
    );

    demoStartMsRef.current = !isCompleted && !reducedMotion ? performance.now() : null;
    setCoveragePct(isCompleted ? 100 : 0);
    setComponentsDone(isCompleted);
    onCoverageChange?.(isCompleted ? 1 : 0);
  }, [glyph, coverageThreshold, guideStrokes, resetEpoch, reducedMotion, onCoverageChange]);

  // Re-measure silently after Baloo 2 finishes loading without wiping child's existing strokes
  useEffect(() => {
    if (fontReadyTick === 0) return;
    const measured = measureAndCenterGlyph(glyph, TRACE_GRID_SIZE);
    layoutRef.current = measured;

    let nextState = createTraceCoverageState(
      measured.mask,
      TRACE_GRID_SIZE,
      coverageThreshold,
      TRACE_COMPONENT_COVERAGE_THRESHOLD,
    );
    for (const stroke of strokesRef.current) {
      for (let i = 1; i < stroke.length; i++) {
        nextState = applyTraceBrushStroke(
          nextState,
          stroke[i - 1]!,
          stroke[i]!,
          TRACE_DEFAULT_BRUSH_RADIUS_NORM,
        );
      }
    }
    coverageStateRef.current = nextState;
    snappedGuidesRef.current = buildSnappedGuideStrokes(
      guideStrokes,
      measured.inkBox,
      nextState.targetIndices,
      TRACE_GRID_SIZE,
    );
  }, [fontReadyTick, glyph, coverageThreshold, guideStrokes]);

  // Replay full stroke-by-stroke demo whenever «Ko‘rsat» is tapped
  useEffect(() => {
    if (hintPulseEpoch > 0 && !isCompleted && !reducedMotion) {
      demoStartMsRef.current = performance.now();
    }
  }, [hintPulseEpoch, isCompleted, reducedMotion]);

  const drawFrame = useCallback(
    (nowMs: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssW = canvasCssSize.w;
      const cssH = canvasCssSize.h;
      const targetW = Math.round(cssW * dpr);
      const targetH = Math.round(cssH * dpr);

      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const layout = layoutRef.current;
      const minDim = Math.min(cssW, cssH);

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, cssW, cssH);

      // 1. Notebook guide lines aligned directly to the centered glyph's real vertical bounds
      const topLineY = layout.inkBox.top * cssH;
      const baseLineY = layout.inkBox.bottom * cssH;
      const midLineY = ((layout.inkBox.top + layout.inkBox.bottom) / 2) * cssH;

      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(217, 119, 6, 0.17)';
      ctx.beginPath();
      ctx.moveTo(16, topLineY);
      ctx.lineTo(cssW - 16, topLineY);
      ctx.moveTo(16, baseLineY);
      ctx.lineTo(cssW - 16, baseLineY);
      ctx.stroke();

      ctx.save();
      ctx.setLineDash([6, 6]);
      ctx.strokeStyle = 'rgba(217, 119, 6, 0.22)';
      ctx.beginPath();
      ctx.moveTo(16, midLineY);
      ctx.lineTo(cssW - 16, midLineY);
      ctx.stroke();
      ctx.restore();

      // 2. Centered Baloo 2 target letter silhouette + crisp dashed outline
      const fontPx = layout.fontScaleNorm * minDim;
      const drawX = layout.drawXNorm * cssW;
      const drawY = layout.drawYNorm * cssH;

      ctx.font = `800 ${fontPx}px ${CANVAS_FONT_STACK}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      if (isCompleted) {
        ctx.fillStyle = '#10B981';
        ctx.fillText(glyph, drawX, drawY);
        ctx.lineWidth = Math.max(3.5, minDim * 0.02);
        ctx.strokeStyle = '#F59E0B';
        ctx.strokeText(glyph, drawX, drawY);
      } else {
        ctx.fillStyle = 'rgba(19, 78, 74, 0.11)';
        ctx.fillText(glyph, drawX, drawY);

        ctx.save();
        ctx.setLineDash([7, 6]);
        ctx.lineWidth = Math.max(2.2, minDim * 0.013);
        ctx.strokeStyle = 'rgba(19, 78, 74, 0.30)';
        ctx.strokeText(glyph, drawX, drawY);
        ctx.restore();
      }

      // 3. Child's tactile orange finger strokes (proportional to logical brush radius)
      if (!isCompleted && strokesRef.current.length > 0) {
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.lineWidth = Math.max(12, minDim * TRACE_DEFAULT_BRUSH_RADIUS_NORM * 1.45);
        ctx.strokeStyle = 'rgba(249, 115, 22, 0.88)';

        for (const stroke of strokesRef.current) {
          if (stroke.length === 0) continue;
          ctx.beginPath();
          const first = stroke[0]!;
          ctx.moveTo(first.x * cssW, first.y * cssH);
          if (stroke.length === 1) {
            ctx.lineTo(first.x * cssW + 0.1, first.y * cssH + 0.1);
          } else {
            for (let i = 1; i < stroke.length; i++) {
              const pt = stroke[i]!;
              ctx.lineTo(pt.x * cssW, pt.y * cssH);
            }
          }
          ctx.stroke();
        }
        ctx.restore();
      }

      // 4. Stroke-by-stroke animated «Ko‘rsat» demo OR gentle next-uncovered guide dot
      if (!isCompleted && !isDrawingRef.current) {
        const guides = snappedGuidesRef.current;
        const demoStart = demoStartMsRef.current;
        const demoElapsed = demoStart !== null ? nowMs - demoStart : -1;

        if (!reducedMotion && demoStart !== null && demoElapsed >= 0 && demoElapsed <= DEMO_TOTAL_MS && guides.length > 0) {
          const drawRatio = Math.min(1, demoElapsed / DEMO_DRAW_MS);
          const fadeAlpha =
            demoElapsed <= DEMO_DRAW_MS
              ? 1
              : Math.max(0, 1 - (demoElapsed - DEMO_DRAW_MS) / DEMO_FADE_MS);
          const trail = getDemoTrailState(guides, drawRatio);

          ctx.save();
          ctx.globalAlpha = fadeAlpha;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.lineWidth = Math.max(10, minDim * 0.068);
          ctx.strokeStyle = 'rgba(245, 158, 11, 0.56)';

          const drawTrailStroke = (pts: readonly NormPoint[]) => {
            if (pts.length === 0) return;
            ctx.beginPath();
            ctx.moveTo(pts[0]!.x * cssW, pts[0]!.y * cssH);
            if (pts.length === 1) {
              ctx.lineTo(pts[0]!.x * cssW + 0.2, pts[0]!.y * cssH + 0.2);
            } else {
              for (let i = 1; i < pts.length; i++) {
                ctx.lineTo(pts[i]!.x * cssW, pts[i]!.y * cssH);
              }
            }
            ctx.stroke();
          };

          for (const st of trail.completedStrokes) {
            drawTrailStroke(st);
          }
          drawTrailStroke(trail.activeStrokePoints);

          if (trail.headPoint) {
            const hx = trail.headPoint.x * cssW;
            const hy = trail.headPoint.y * cssH;
            ctx.beginPath();
            ctx.arc(hx, hy, Math.max(13, minDim * 0.055), 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(245, 158, 11, 0.35)';
            ctx.fill();

            ctx.beginPath();
            ctx.arc(hx, hy, Math.max(7, minDim * 0.03), 0, Math.PI * 2);
            ctx.fillStyle = '#F97316';
            ctx.fill();
            ctx.lineWidth = 2.5;
            ctx.strokeStyle = '#FFFBF2';
            ctx.stroke();
          }
          ctx.restore();
        } else {
          if (demoStart !== null && demoElapsed > DEMO_TOTAL_MS) {
            demoStartMsRef.current = null;
          }

          if (reducedMotion) {
            // Reduced motion: render crisp static numbered start markers inside each stroke
            guides.forEach((st, idx) => {
              const startPt = st[0];
              if (!startPt) return;
              const sx = startPt.x * cssW;
              const sy = startPt.y * cssH;
              ctx.save();
              ctx.beginPath();
              ctx.arc(sx, sy, 10, 0, Math.PI * 2);
              ctx.fillStyle = '#F97316';
              ctx.fill();
              ctx.lineWidth = 2;
              ctx.strokeStyle = '#FFFBF2';
              ctx.stroke();
              ctx.fillStyle = '#FFFFFF';
              ctx.font = `800 11px ${CANVAS_FONT_STACK}`;
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(String(idx + 1), sx, sy + 0.5);
              ctx.restore();
            });
          } else {
            // Idle ready state: gentle pulsing dot strictly inside the next uncovered part (or stroke 1 start)
            const nextHint =
              strokesRef.current.length > 0
                ? findNextUncoveredHintPoint(coverageStateRef.current)
                : (guides[0]?.[0] ?? findNextUncoveredHintPoint(coverageStateRef.current));

            if (nextHint) {
              const gx = nextHint.x * cssW;
              const gy = nextHint.y * cssH;
              const pulse = 1 + 0.16 * Math.sin(nowMs / 240);
              const outerR = Math.max(11, minDim * 0.048) * pulse;
              const innerR = Math.max(6, minDim * 0.025);

              ctx.save();
              ctx.beginPath();
              ctx.arc(gx, gy, outerR, 0, Math.PI * 2);
              ctx.fillStyle = 'rgba(249, 115, 22, 0.25)';
              ctx.fill();

              ctx.beginPath();
              ctx.arc(gx, gy, innerR, 0, Math.PI * 2);
              ctx.fillStyle = '#F97316';
              ctx.fill();
              ctx.lineWidth = 2.5;
              ctx.strokeStyle = '#FFFBF2';
              ctx.stroke();
              ctx.restore();
            }
          }
        }
      }

      ctx.restore();
    },
    [canvasCssSize, glyph, isCompleted, reducedMotion],
  );

  // Animation loop for demo playback and gentle idle guide dot
  useEffect(() => {
    drawFrame(performance.now());
    if (reducedMotion || isCompleted) {
      return;
    }

    let rafId = 0;
    const tick = (now: number) => {
      drawFrame(now);
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [drawFrame, reducedMotion, isCompleted, fontReadyTick, resetEpoch, hintPulseEpoch]);

  const toNormalizedPoint = (e: ReactPointerEvent<HTMLCanvasElement>): NormPoint | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    return { x, y };
  };

  const applyStrokePoint = (from: NormPoint, to: NormPoint) => {
    const nextCoverageState = applyTraceBrushStroke(
      coverageStateRef.current,
      from,
      to,
      TRACE_DEFAULT_BRUSH_RADIUS_NORM,
    );
    coverageStateRef.current = nextCoverageState;

    const pct = Math.min(100, Math.round(nextCoverageState.coverage * 100));
    setCoveragePct(pct);
    setComponentsDone(nextCoverageState.allComponentsCovered);
    onCoverageChange?.(nextCoverageState.coverage);

    if (nextCoverageState.isComplete && !completedFiredRef.current) {
      completedFiredRef.current = true;
      isDrawingRef.current = false;
      activePointerIdRef.current = null;
      lastPointRef.current = null;
      demoStartMsRef.current = null;
      onComplete();
    }
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (isCompleted) return;
    if (activePointerIdRef.current !== null) return;
    const pt = toNormalizedPoint(e);
    if (!pt) return;

    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture errors in synthetic test environments
    }

    // Cancel any active demo immediately so the child can trace without waiting
    demoStartMsRef.current = null;
    activePointerIdRef.current = e.pointerId;
    isDrawingRef.current = true;
    lastPointRef.current = pt;
    strokesRef.current.push([pt]);
    applyStrokePoint(pt, pt);
    drawFrame(performance.now());
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || isCompleted) return;
    if (activePointerIdRef.current !== e.pointerId) return;
    const pt = toNormalizedPoint(e);
    const prev = lastPointRef.current;
    if (!pt || !prev) return;

    e.preventDefault();
    const activeStroke = strokesRef.current[strokesRef.current.length - 1];
    if (activeStroke) {
      activeStroke.push(pt);
    }
    lastPointRef.current = pt;
    applyStrokePoint(prev, pt);
    drawFrame(performance.now());
  };

  const finishStroke = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore capture release errors
    }
    activePointerIdRef.current = null;
    isDrawingRef.current = false;
    lastPointRef.current = null;
    drawFrame(performance.now());
  };

  return (
    <div
      ref={containerRef}
      className={`trace-canvas-frame ${isCompleted ? 'is-completed' : ''}`}
    >
      <canvas
        ref={canvasRef}
        className="trace-canvas-el"
        role="application"
        aria-label={ariaLabel}
        data-testid="trace-canvas"
        data-glyph={glyph}
        data-coverage={coveragePct}
        data-components-done={componentsDone ? 'true' : 'false'}
        data-completed={isCompleted ? 'true' : 'false'}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishStroke}
        onPointerCancel={finishStroke}
      />
    </div>
  );
}
