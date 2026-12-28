import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  TRACE_DEFAULT_BRUSH_RADIUS_NORM,
  TRACE_GRID_SIZE,
  applyTraceBrushStroke,
  createTraceCoverageState,
  findNextUncoveredHintPoint,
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

const LOGICAL_MASK_SIZE = 280;
const CANVAS_FONT_STACK = "'Baloo 2', 'Nunito', sans-serif";

function getGlyphFontPx(glyph: string, size: number): number {
  if (glyph.length >= 2) {
    return Math.round(size * 0.52);
  }
  return Math.round(size * 0.72);
}

/**
 * Sample an offscreen 2D canvas rendering of `glyph` into a boolean
 * `gridSize × gridSize` target mask (100% DPR-independent).
 */
function buildGlyphMaskFromOffscreenCanvas(
  glyph: string,
  gridSize: number,
): boolean[] {
  const totalCells = gridSize * gridSize;
  const fallback = new Array<boolean>(totalCells).fill(false);
  if (typeof document === 'undefined') {
    return fallback;
  }

  const offscreen = document.createElement('canvas');
  offscreen.width = LOGICAL_MASK_SIZE;
  offscreen.height = LOGICAL_MASK_SIZE;
  const ctx = offscreen.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return fallback;
  }

  ctx.clearRect(0, 0, LOGICAL_MASK_SIZE, LOGICAL_MASK_SIZE);
  ctx.fillStyle = '#000000';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${getGlyphFontPx(glyph, LOGICAL_MASK_SIZE)}px ${CANVAS_FONT_STACK}`;
  ctx.fillText(glyph, LOGICAL_MASK_SIZE / 2, LOGICAL_MASK_SIZE * 0.54);

  const imageData = ctx.getImageData(0, 0, LOGICAL_MASK_SIZE, LOGICAL_MASK_SIZE).data;
  const cellW = LOGICAL_MASK_SIZE / gridSize;
  const cellH = LOGICAL_MASK_SIZE / gridSize;

  for (let row = 0; row < gridSize; row++) {
    for (let col = 0; col < gridSize; col++) {
      const startX = Math.floor(col * cellW);
      const endX = Math.min(LOGICAL_MASK_SIZE, Math.ceil((col + 1) * cellW));
      const startY = Math.floor(row * cellH);
      const endY = Math.min(LOGICAL_MASK_SIZE, Math.ceil((row + 1) * cellH));

      let hitPixels = 0;
      let samplePixels = 0;
      for (let y = startY; y < endY; y += 2) {
        for (let x = startX; x < endX; x += 2) {
          samplePixels += 1;
          const alpha = imageData[(y * LOGICAL_MASK_SIZE + x) * 4 + 3] ?? 0;
          if (alpha > 64) {
            hitPixels += 1;
          }
        }
      }

      if (samplePixels > 0 && hitPixels / samplePixels >= 0.2) {
        fallback[row * gridSize + col] = true;
      }
    }
  }

  return fallback;
}

/** Interpolate a normalized guide bead position along `guideStrokes` at phase `t in [0, 1)`. */
function sampleGuideBeadPoint(
  strokes: readonly TraceGuideStroke[],
  phase: number,
): NormPoint | null {
  const segments: Array<{ a: NormPoint; b: NormPoint; len: number }> = [];
  let totalLen = 0;
  for (const stroke of strokes) {
    for (let i = 0; i < stroke.length - 1; i++) {
      const a = stroke[i]!;
      const b = stroke[i + 1]!;
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len > 0.001) {
        segments.push({ a, b, len });
        totalLen += len;
      }
    }
  }
  if (segments.length === 0 || totalLen <= 0) {
    return strokes[0]?.[0] ?? null;
  }

  let targetDist = ((phase % 1) + 1) % 1 * totalLen;
  for (const seg of segments) {
    if (targetDist <= seg.len) {
      const localT = seg.len > 0 ? targetDist / seg.len : 0;
      return {
        x: seg.a.x + (seg.b.x - seg.a.x) * localT,
        y: seg.a.y + (seg.b.y - seg.a.y) * localT,
      };
    }
    targetDist -= seg.len;
  }
  return segments[segments.length - 1]!.b;
}

/**
 * Kid-friendly HTML5 2D Canvas letter-tracing surface:
 * - Zero inline SVG illustrations, strict `touch-action: none`, DPR capped at 2×.
 * - Stores strokes in normalized `[0..1]` space so resizing never clears work.
 * - Uses soft grid coverage (`>= 62–65%`) with zero geometric punishment.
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
  const coverageStateRef = useRef<TraceCoverageState>(
    createTraceCoverageState([], TRACE_GRID_SIZE, coverageThreshold),
  );
  const hintActiveUntilRef = useRef<number>(0);

  const [canvasCssSize, setCanvasCssSize] = useState<{ w: number; h: number }>({
    w: 240,
    h: 240,
  });
  const [fontReadyTick, setFontReadyTick] = useState(0);
  const [coveragePct, setCoveragePct] = useState(0);

  // Wait for Baloo 2 webfont before finalizing glyph mask & stroke contour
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

  // Reset strokes & coverage when glyph or resetEpoch changes
  useEffect(() => {
    strokesRef.current = [];
    isDrawingRef.current = false;
    activePointerIdRef.current = null;
    lastPointRef.current = null;
    completedFiredRef.current = isCompleted;
    const mask = buildGlyphMaskFromOffscreenCanvas(glyph, TRACE_GRID_SIZE);
    coverageStateRef.current = createTraceCoverageState(
      mask,
      TRACE_GRID_SIZE,
      coverageThreshold,
    );
    setCoveragePct(isCompleted ? 100 : 0);
    onCoverageChange?.(isCompleted ? 1 : 0);
  }, [glyph, coverageThreshold, resetEpoch, onCoverageChange]);

  // Rebuild mask silently after Baloo 2 finishes loading without wiping child's existing strokes
  useEffect(() => {
    if (fontReadyTick === 0) return;
    const mask = buildGlyphMaskFromOffscreenCanvas(glyph, TRACE_GRID_SIZE);
    let nextState = createTraceCoverageState(mask, TRACE_GRID_SIZE, coverageThreshold);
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
  }, [fontReadyTick, glyph, coverageThreshold]);

  // Trigger extra glowing guide pulse when user taps "Ko‘rsat"
  useEffect(() => {
    if (hintPulseEpoch > 0) {
      hintActiveUntilRef.current = performance.now() + 3400;
    }
  }, [hintPulseEpoch]);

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

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, cssW, cssH);

      // 1. Warm storybook notebook guide lines
      const topLineY = cssH * 0.2;
      const midLineY = cssH * 0.54;
      const baseLineY = cssH * 0.82;

      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(217, 119, 6, 0.16)';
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

      // 2. Large Baloo 2 target letter silhouette + soft dashed outline
      const minDim = Math.min(cssW, cssH);
      const fontPx = getGlyphFontPx(glyph, minDim);
      ctx.font = `800 ${fontPx}px ${CANVAS_FONT_STACK}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const centerX = cssW / 2;
      const centerY = cssH * 0.54;

      if (isCompleted) {
        // Joyful emerald + gold completion fill
        ctx.fillStyle = '#10B981';
        ctx.fillText(glyph, centerX, centerY);
        ctx.lineWidth = Math.max(4, minDim * 0.022);
        ctx.strokeStyle = '#F59E0B';
        ctx.strokeText(glyph, centerX, centerY);
      } else {
        ctx.fillStyle = 'rgba(19, 78, 74, 0.10)';
        ctx.fillText(glyph, centerX, centerY);

        ctx.save();
        ctx.setLineDash([7, 6]);
        ctx.lineWidth = Math.max(2.5, minDim * 0.014);
        ctx.strokeStyle = 'rgba(19, 78, 74, 0.28)';
        ctx.strokeText(glyph, centerX, centerY);
        ctx.restore();
      }

      // 3. Child's tactile orange finger strokes (kept visible underneath completed glow)
      if (!isCompleted && strokesRef.current.length > 0) {
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.lineWidth = Math.max(16, minDim * 0.095);
        ctx.strokeStyle = 'rgba(249, 115, 22, 0.86)';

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

      // 4. Gentle animated guide dot (paused while actively drawing or completed)
      if (!isCompleted && !isDrawingRef.current) {
        const showRequestedHint = nowMs < hintActiveUntilRef.current;
        const uncoveredPoint =
          strokesRef.current.length > 0
            ? findNextUncoveredHintPoint(coverageStateRef.current)
            : null;

        let guidePt: NormPoint | null = null;
        if (uncoveredPoint && (showRequestedHint || coverageStateRef.current.coverage >= 0.25)) {
          guidePt = uncoveredPoint;
        } else {
          const phase = reducedMotion ? 0 : (nowMs / 2800) % 1;
          guidePt = sampleGuideBeadPoint(guideStrokes, phase);
        }

        if (guidePt) {
          const gx = guidePt.x * cssW;
          const gy = guidePt.y * cssH;
          const pulse = reducedMotion ? 1 : 1 + 0.16 * Math.sin(nowMs / 240);
          const outerR = Math.max(12, minDim * 0.056) * pulse;
          const innerR = Math.max(6, minDim * 0.028);

          ctx.save();
          ctx.beginPath();
          ctx.arc(gx, gy, outerR, 0, Math.PI * 2);
          ctx.fillStyle = showRequestedHint
            ? 'rgba(245, 158, 11, 0.36)'
            : 'rgba(249, 115, 22, 0.24)';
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

      ctx.restore();
    },
    [canvasCssSize, glyph, guideStrokes, isCompleted, reducedMotion],
  );

  // Animation loop for the gentle guide bead (stops automatically when reducedMotion or completed)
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
    onCoverageChange?.(nextCoverageState.coverage);

    if (nextCoverageState.isComplete && !completedFiredRef.current) {
      completedFiredRef.current = true;
      isDrawingRef.current = false;
      activePointerIdRef.current = null;
      lastPointRef.current = null;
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
        data-completed={isCompleted ? 'true' : 'false'}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishStroke}
        onPointerCancel={finishStroke}
      />
    </div>
  );
}
