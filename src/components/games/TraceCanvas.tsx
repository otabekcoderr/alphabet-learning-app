import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  TRACE_CENTERLINE_HIT_RADIUS_NORM,
  TRACE_COMPLETION_DELAY_MS,
  TRACE_DOT_ARC_LENGTH_MAX,
  applyCenterlineBrushStroke,
  createTraceCenterlineState,
  findNextUncoveredCenterlineHint,
  mapCenterlineStrokesToInkBox,
  measurePolylineLength,
  type NormInkBox,
  type NormPoint,
  type TraceCenterlineState,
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
  readonly inkBox: NormInkBox;
  /** Font size expressed as a fraction of the canvas logical size (`0..1`). */
  readonly fontScaleNorm: number;
  /** X/Y draw anchor in normalized `[0..1]` canvas coordinates so ink is dead-center. */
  readonly drawXNorm: number;
  readonly drawYNorm: number;
}

const LOGICAL_PROBE_SIZE = 280;
const SAFE_MARGIN_FRAC = 0.12;
const CANVAS_FONT_STACK = "'Baloo 2', 'Nunito', sans-serif";
/** Constant-speed demo pacing: smooth uniform speed across all strokes + brief pen-lift pauses. */
const DEMO_DRAW_SPEED_NORM_PER_SEC = 1.25;
const DEMO_DOT_HOLD_MS = 240;
const DEMO_PEN_LIFT_PAUSE_MS = 140;
const DEMO_FADE_MS = 280;

const DEFAULT_INK_BOX: NormInkBox = {
  left: SAFE_MARGIN_FRAC,
  top: SAFE_MARGIN_FRAC,
  right: 1 - SAFE_MARGIN_FRAC,
  bottom: 1 - SAFE_MARGIN_FRAC,
};

/**
 * Measure the true non-transparent ink bounding box of `glyph` in `Baloo 2` 800-weight
 * and compute the exact scale + offset that centers the ink at `(W/2, H/2)` with ~12% margin.
 */
function measureAndCenterGlyph(glyph: string): MeasuredGlyphLayout {
  const fallback: MeasuredGlyphLayout = {
    inkBox: DEFAULT_INK_BOX,
    fontScaleNorm: glyph.length >= 2 ? 0.5 : 0.68,
    drawXNorm: 0.5,
    drawYNorm: 0.54,
  };

  if (typeof document === 'undefined') {
    return fallback;
  }

  const probeSize = LOGICAL_PROBE_SIZE;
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

  return {
    inkBox,
    fontScaleNorm: finalFontPx / probeSize,
    drawXNorm: drawX / probeSize,
    drawYNorm: drawY / probeSize,
  };
}

interface DemoScheduleEntry {
  readonly stroke: TraceGuideStroke;
  readonly isDot: boolean;
  readonly arcLen: number;
  readonly startMs: number;
  readonly drawMs: number;
}

function buildDemoSchedule(strokes: readonly TraceGuideStroke[]): {
  entries: DemoScheduleEntry[];
  totalDrawMs: number;
} {
  const entries: DemoScheduleEntry[] = [];
  let cursorMs = 0;

  for (let i = 0; i < strokes.length; i++) {
    const stroke = strokes[i]!;
    const arcLen = measurePolylineLength(stroke);
    const isDot = stroke.length <= 2 && arcLen <= TRACE_DOT_ARC_LENGTH_MAX;
    const drawMs = isDot
      ? DEMO_DOT_HOLD_MS
      : Math.max(260, (arcLen / DEMO_DRAW_SPEED_NORM_PER_SEC) * 1000);

    entries.push({
      stroke,
      isDot,
      arcLen,
      startMs: cursorMs,
      drawMs,
    });
    cursorMs += drawMs;
    if (i < strokes.length - 1) {
      cursorMs += DEMO_PEN_LIFT_PAUSE_MS;
    }
  }

  return { entries, totalDrawMs: Math.max(300, cursorMs) };
}

/** Sample constant-velocity demo state at `elapsedMs` along uniformly-resampled strokes. */
function sampleConstantSpeedDemo(
  strokes: readonly TraceGuideStroke[],
  elapsedMs: number,
): {
  active: boolean;
  fadeAlpha: number;
  completedStrokes: readonly TraceGuideStroke[];
  activeStrokePoints: NormPoint[];
  headPoint: NormPoint | null;
} {
  if (strokes.length === 0 || elapsedMs < 0) {
    return {
      active: false,
      fadeAlpha: 0,
      completedStrokes: [],
      activeStrokePoints: [],
      headPoint: null,
    };
  }

  const { entries, totalDrawMs } = buildDemoSchedule(strokes);
  const totalMs = totalDrawMs + DEMO_FADE_MS;
  if (elapsedMs > totalMs) {
    return {
      active: false,
      fadeAlpha: 0,
      completedStrokes: [],
      activeStrokePoints: [],
      headPoint: null,
    };
  }

  const fadeAlpha =
    elapsedMs <= totalDrawMs
      ? 1
      : Math.max(0, 1 - (elapsedMs - totalDrawMs) / DEMO_FADE_MS);

  const completedStrokes: TraceGuideStroke[] = [];
  let activeStrokePoints: NormPoint[] = [];
  let headPoint: NormPoint | null = null;

  for (const entry of entries) {
    if (elapsedMs >= entry.startMs + entry.drawMs) {
      completedStrokes.push(entry.stroke);
      headPoint = entry.stroke[entry.stroke.length - 1] ?? headPoint;
      continue;
    }
    if (elapsedMs < entry.startMs) {
      // Currently in pen-lift pause before next stroke
      break;
    }

    const localRatio = Math.max(0, Math.min(1, (elapsedMs - entry.startMs) / entry.drawMs));
    const pts = entry.stroke;

    if (entry.isDot || pts.length <= 1) {
      const p = pts[0] ?? null;
      activeStrokePoints = p ? [p] : [];
      headPoint = p;
      break;
    }

    // Uniformly-resampled polyline -> linear index interpolation = 100% constant speed!
    const exactFloatIdx = localRatio * (pts.length - 1);
    const wholeIdx = Math.floor(exactFloatIdx);
    const frac = exactFloatIdx - wholeIdx;

    activeStrokePoints = pts.slice(0, wholeIdx + 1);
    const a = pts[wholeIdx]!;
    const b = pts[Math.min(pts.length - 1, wholeIdx + 1)]!;
    headPoint = {
      x: a.x + (b.x - a.x) * frac,
      y: a.y + (b.y - a.y) * frac,
    };
    activeStrokePoints.push(headPoint);
    break;
  }

  return {
    active: true,
    fadeAlpha,
    completedStrokes,
    activeStrokePoints,
    headPoint,
  };
}

/**
 * Kid-friendly Duolingo-ABC-style HTML5 2D Canvas letter-tracing surface:
 * - Zero inline SVG illustrations, strict `touch-action: none`, DPR capped at 2×.
 * - Centers every glyph by its true non-transparent ink bounding box (`W/2, H/2`).
 * - Evaluates natural single-pass strokes along smooth mathematical centerlines
 *   (no "coloring-in the thick outline" required!), while still requiring every
 *   stroke and diacritic dot (`Ö` dots, `Ğ` breve, `Ş/Ç` cedilla).
 * - Plays a butter-smooth constant-velocity «Ko‘rsat» demo on entry and button tap.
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
  const completionTimerRef = useRef<number | null>(null);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const clearCompletionTimer = useCallback(() => {
    if (completionTimerRef.current !== null) {
      window.clearTimeout(completionTimerRef.current);
      completionTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearCompletionTimer();
    };
  }, [clearCompletionTimer]);

  const layoutRef = useRef<MeasuredGlyphLayout>({
    inkBox: DEFAULT_INK_BOX,
    fontScaleNorm: 0.68,
    drawXNorm: 0.5,
    drawYNorm: 0.54,
  });
  const demoStrokesRef = useRef<TraceGuideStroke[]>([]);
  const centerlineStateRef = useRef<TraceCenterlineState>(
    createTraceCenterlineState([], coverageThreshold),
  );
  const demoStartMsRef = useRef<number | null>(null);

  const [canvasCssSize, setCanvasCssSize] = useState<{ w: number; h: number }>({
    w: 240,
    h: 240,
  });
  const [fontReadyTick, setFontReadyTick] = useState(0);
  const [coveragePct, setCoveragePct] = useState(0);
  const [componentsDone, setComponentsDone] = useState(false);

  // Wait for Baloo 2 webfont before finalizing ink-box centering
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

  // Reset strokes, measure ink box, build smooth uniform centerlines, and trigger 1 auto-demo
  useEffect(() => {
    clearCompletionTimer();
    strokesRef.current = [];
    isDrawingRef.current = false;
    activePointerIdRef.current = null;
    lastPointRef.current = null;
    completedFiredRef.current = isCompleted;

    const measured = measureAndCenterGlyph(glyph);
    layoutRef.current = measured;

    const fineDemoStrokes = mapCenterlineStrokesToInkBox(
      guideStrokes,
      measured.inkBox,
      0.014,
    );
    const checkpointStrokes = mapCenterlineStrokesToInkBox(
      guideStrokes,
      measured.inkBox,
    );
    demoStrokesRef.current = fineDemoStrokes;
    centerlineStateRef.current = createTraceCenterlineState(
      checkpointStrokes,
      coverageThreshold,
    );

    demoStartMsRef.current = !isCompleted && !reducedMotion ? performance.now() : null;
    setCoveragePct(isCompleted ? 100 : 0);
    setComponentsDone(isCompleted);
    onCoverageChange?.(isCompleted ? 1 : 0);
  }, [glyph, coverageThreshold, guideStrokes, resetEpoch, reducedMotion, onCoverageChange, clearCompletionTimer]);

  // Re-measure silently after Baloo 2 finishes loading without wiping child's strokes
  useEffect(() => {
    if (fontReadyTick === 0) return;
    const measured = measureAndCenterGlyph(glyph);
    layoutRef.current = measured;

    demoStrokesRef.current = mapCenterlineStrokesToInkBox(
      guideStrokes,
      measured.inkBox,
      0.014,
    );
    const checkpointStrokes = mapCenterlineStrokesToInkBox(
      guideStrokes,
      measured.inkBox,
    );
    let nextState = createTraceCenterlineState(checkpointStrokes, coverageThreshold);
    for (const stroke of strokesRef.current) {
      for (let i = 1; i < stroke.length; i++) {
        nextState = applyCenterlineBrushStroke(
          nextState,
          stroke[i - 1]!,
          stroke[i]!,
          TRACE_CENTERLINE_HIT_RADIUS_NORM,
        );
      }
    }
    centerlineStateRef.current = nextState;
  }, [fontReadyTick, glyph, coverageThreshold, guideStrokes]);

  // Replay full constant-speed demo whenever «Ko‘rsat» is tapped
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

      // 1. Notebook guide lines aligned to the centered glyph's real vertical bounds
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
        ctx.lineWidth = Math.max(2, minDim * 0.012);
        ctx.strokeStyle = 'rgba(19, 78, 74, 0.28)';
        ctx.strokeText(glyph, drawX, drawY);
        ctx.restore();

        // Subtle dashed centerline guide inside the glyph so the child knows the exact natural path
        const guidePaths = demoStrokesRef.current;
        if (guidePaths.length > 0) {
          ctx.save();
          ctx.setLineDash([5, 7]);
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.lineWidth = Math.max(2.2, minDim * 0.012);
          ctx.strokeStyle = 'rgba(217, 119, 6, 0.34)';
          for (const st of guidePaths) {
            if (st.length <= 1) continue;
            ctx.beginPath();
            ctx.moveTo(st[0]!.x * cssW, st[0]!.y * cssH);
            for (let i = 1; i < st.length; i++) {
              ctx.lineTo(st[i]!.x * cssW, st[i]!.y * cssH);
            }
            ctx.stroke();
          }
          ctx.restore();
        }
      }

      // 3. Child's tactile warm-orange strokes (natural single-pass width)
      if (!isCompleted && strokesRef.current.length > 0) {
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.lineWidth = Math.max(16, minDim * 0.088);
        ctx.strokeStyle = 'rgba(249, 115, 22, 0.88)';

        for (const stroke of strokesRef.current) {
          if (stroke.length === 0) continue;
          ctx.beginPath();
          const first = stroke[0]!;
          ctx.moveTo(first.x * cssW, first.y * cssH);
          if (stroke.length === 1) {
            ctx.lineTo(first.x * cssW + 0.2, first.y * cssH + 0.2);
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

      // 4. Constant-velocity «Ko‘rsat» demo OR next uncovered centerline checkpoint dot
      if (!isCompleted && !isDrawingRef.current) {
        const guides = demoStrokesRef.current;
        const demoStart = demoStartMsRef.current;
        const demo =
          !reducedMotion && demoStart !== null
            ? sampleConstantSpeedDemo(guides, nowMs - demoStart)
            : null;

        if (demo && demo.active) {
          ctx.save();
          ctx.globalAlpha = demo.fadeAlpha;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.lineWidth = Math.max(11, minDim * 0.068);
          ctx.strokeStyle = 'rgba(245, 158, 11, 0.56)';

          const drawTrailStroke = (pts: readonly NormPoint[]) => {
            if (pts.length === 0) return;
            if (pts.length === 1) {
              ctx.beginPath();
              ctx.arc(
                pts[0]!.x * cssW,
                pts[0]!.y * cssH,
                Math.max(8, minDim * 0.036),
                0,
                Math.PI * 2,
              );
              ctx.fillStyle = 'rgba(245, 158, 11, 0.62)';
              ctx.fill();
              return;
            }
            ctx.beginPath();
            ctx.moveTo(pts[0]!.x * cssW, pts[0]!.y * cssH);
            for (let i = 1; i < pts.length; i++) {
              ctx.lineTo(pts[i]!.x * cssW, pts[i]!.y * cssH);
            }
            ctx.stroke();
          };

          for (const st of demo.completedStrokes) {
            drawTrailStroke(st);
          }
          drawTrailStroke(demo.activeStrokePoints);

          if (demo.headPoint) {
            const hx = demo.headPoint.x * cssW;
            const hy = demo.headPoint.y * cssH;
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
          if (demoStart !== null) {
            demoStartMsRef.current = null;
          }

          if (reducedMotion) {
            // Reduced motion: static numbered stroke start markers along the centerline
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
            // Idle ready state: gentle pulsing dot at the first uncovered checkpoint of the next stroke
            const nextHint = findNextUncoveredCenterlineHint(centerlineStateRef.current);
            if (nextHint) {
              const gx = nextHint.x * cssW;
              const gy = nextHint.y * cssH;
              const pulse = 1 + 0.16 * Math.sin(nowMs / 240);
              const outerR = Math.max(11, minDim * 0.048) * pulse;
              const innerR = Math.max(6, minDim * 0.025);

              ctx.save();
              ctx.beginPath();
              ctx.arc(gx, gy, outerR, 0, Math.PI * 2);
              ctx.fillStyle = 'rgba(249, 115, 22, 0.26)';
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

  // Smooth animation loop for constant-speed demo & gentle pulsing start dot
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
    const nextState = applyCenterlineBrushStroke(
      centerlineStateRef.current,
      from,
      to,
      TRACE_CENTERLINE_HIT_RADIUS_NORM,
    );
    centerlineStateRef.current = nextState;

    const pct = Math.min(100, Math.round(nextState.coverage * 100));
    setCoveragePct(pct);
    setComponentsDone(nextState.allStrokesComplete);
    onCoverageChange?.(nextState.coverage);
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (isCompleted || completedFiredRef.current) return;
    if (activePointerIdRef.current !== null) return;
    const pt = toNormalizedPoint(e);
    if (!pt) return;

    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture errors in synthetic test environments
    }

    // Cancel any pending 1.5s completion timer if the child keeps refining their drawing
    clearCompletionTimer();
    demoStartMsRef.current = null;
    activePointerIdRef.current = e.pointerId;
    isDrawingRef.current = true;
    lastPointRef.current = pt;
    strokesRef.current.push([pt]);
    applyStrokePoint(pt, pt);
    drawFrame(performance.now());
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || isCompleted || completedFiredRef.current) return;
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

    // Wait 1.5s after the child finishes lifting their finger before showing the result
    if (centerlineStateRef.current.isComplete && !completedFiredRef.current) {
      clearCompletionTimer();
      completionTimerRef.current = window.setTimeout(() => {
        completionTimerRef.current = null;
        if (
          !completedFiredRef.current &&
          centerlineStateRef.current.isComplete &&
          !isDrawingRef.current
        ) {
          completedFiredRef.current = true;
          demoStartMsRef.current = null;
          onCompleteRef.current();
        }
      }, TRACE_COMPLETION_DELAY_MS);
    }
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
