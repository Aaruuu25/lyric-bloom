import type { LyricLine, TrackMeta } from '../types/lyrics';
import {
  easeOutBack,
  easeOutCubic,
  getAnimatedPoint,
  getWordNodesCached,
  RIBBON_EXIT_DURATION,
  RIBBON_VIEW_H,
  RIBBON_VIEW_W,
  WORD_BLOOM_DURATION,
} from './ribbonMath';

export interface ClipRecorderHandle {
  stop: () => void;
}

interface StartClipOptions {
  getFlowerCanvas: () => HTMLCanvasElement | null;
  getState: () => {
    lines: LyricLine[];
    currentTime: number;
    offsetSec: number;
    meta: TrackMeta;
    pureGarden: boolean;
    reducedMotion: boolean;
  };
  maxSeconds?: number;
  onTick?: (elapsedSec: number) => void;
  onFinish: (blob: Blob | null, error?: string) => void;
}

function drawRibbonConstellationOnCanvas(
  ctx: CanvasRenderingContext2D,
  line: LyricLine,
  clockTime: number,
  w: number,
  h: number,
  reducedMotion: boolean,
  exitProgress = 0
) {
  const { nodes, densityScale } = getWordNodesCached(line);
  if (nodes.length === 0) return;

  const isExiting = exitProgress > 0;
  const exitEased = easeOutCubic(exitProgress);
  const coords = nodes.map((n) => getAnimatedPoint(n, clockTime, reducedMotion));

  const stageW = Math.min(w * 0.88, 1040);
  const stageH = Math.min(h * 0.3, 240);
  const stageLeft = (w - stageW) / 2;
  const stageTop = h * 0.64;

  const mapX = (vx: number) => stageLeft + (vx / RIBBON_VIEW_W) * stageW;
  const mapY = (vy: number) => stageTop + (vy / RIBBON_VIEW_H) * stageH;

  ctx.save();
  if (isExiting) {
    ctx.globalAlpha = Math.max(0, 1 - exitEased);
    ctx.translate(0, -exitEased * 44);
  }

  // Visible ribbon points
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    const pt = coords[i];
    if (clockTime >= node.startTime) {
      pts.push({ x: mapX(pt.x), y: mapY(pt.y) });
      if (i + 1 < nodes.length && clockTime < nodes[i + 1].startTime) {
        const nextNode = nodes[i + 1];
        const nextPt = coords[i + 1];
        const segDur = Math.max(0.08, nextNode.startTime - node.startTime);
        const segP = easeOutCubic((clockTime - node.startTime) / segDur);
        pts.push({
          x: mapX(pt.x + (nextPt.x - pt.x) * segP),
          y: mapY(pt.y + (nextPt.y - pt.y) * segP),
        });
      }
    }
  }

  if (pts.length > 1) {
    const trace = () => {
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[i];
        const p1 = pts[i + 1];
        ctx.bezierCurveTo(
          p0.x + (p1.x - p0.x) * 0.48,
          p0.y,
          p0.x + (p1.x - p0.x) * 0.52,
          p1.y,
          p1.x,
          p1.y
        );
      }
    };

    const grad = ctx.createLinearGradient(stageLeft, 0, stageLeft + stageW, 0);
    grad.addColorStop(0, 'rgba(212, 155, 75, 0.6)');
    grad.addColorStop(0.5, 'rgba(249, 223, 159, 0.96)');
    grad.addColorStop(1, 'rgba(234, 184, 194, 0.92)');

    ctx.lineCap = 'round';
    ctx.strokeStyle = grad;

    ctx.save();
    ctx.globalAlpha *= 0.22;
    ctx.lineWidth = 8;
    trace();
    ctx.stroke();
    ctx.restore();

    ctx.lineWidth = 2.4;
    trace();
    ctx.stroke();
  }

  // Words & anchor dots
  const fontSize = Math.round(32 * densityScale);
  ctx.font = `500 ${fontSize}px "Cormorant Garamond", Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';

  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    const rawP = (clockTime - node.startTime) / WORD_BLOOM_DURATION;
    if (rawP <= 0) continue;

    const p = Math.min(1, rawP);
    const e = reducedMotion ? p : easeOutBack(p);
    const pt = coords[i];
    const sx = mapX(pt.x);
    const sy = mapY(pt.y);

    ctx.fillStyle = '#fff5dc';
    ctx.beginPath();
    ctx.arc(sx, sy, 3.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.globalAlpha *= Math.min(1, p * 1.35);
    ctx.translate(sx, sy - 12 + (reducedMotion ? 0 : (1 - e) * 16));
    ctx.scale(0.84 + e * 0.16, 0.84 + e * 0.16);
    ctx.fillStyle = '#f7f0e6';
    ctx.fillText(node.text, 0, 0);
    ctx.restore();
  }

  ctx.restore();
}

export function startClipRecording({
  getFlowerCanvas,
  getState,
  maxSeconds = 20,
  onTick,
  onFinish,
}: StartClipOptions): ClipRecorderHandle | null {
  if (typeof MediaRecorder === 'undefined') {
    onFinish(null, 'MediaRecorder is not supported in this browser.');
    return null;
  }

  const outCanvas = document.createElement('canvas');
  outCanvas.width = 1280;
  outCanvas.height = 720;
  const ctx = outCanvas.getContext('2d');
  if (!ctx || !outCanvas.captureStream) {
    onFinish(null, 'Canvas recording is not supported in this browser.');
    return null;
  }

  const stream = outCanvas.captureStream(30);
  const candidates = ['video/webm;codecs=vp9', 'video/webm', 'video/mp4'];
  const mimeType = candidates.find((t) => MediaRecorder.isTypeSupported(t));

  let recorder: MediaRecorder;
  try {
    recorder = mimeType
      ? new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 3_500_000 })
      : new MediaRecorder(stream);
  } catch (err) {
    stream.getTracks().forEach((t) => t.stop());
    onFinish(null, err instanceof Error ? err.message : 'Recording not supported in this browser.');
    return null;
  }

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  let stopped = false;
  let rafId = 0;

  recorder.onstop = () => {
    cancelAnimationFrame(rafId);
    const blob = new Blob(chunks, { type: recorder.mimeType || mimeType || 'video/webm' });
    onFinish(blob);
  };

  const startedAt = performance.now();

  const drawLoop = () => {
    if (stopped) return;
    const elapsedSec = (performance.now() - startedAt) / 1000;
    onTick?.(elapsedSec);

    if (elapsedSec >= maxSeconds) {
      stop();
      return;
    }

    const w = outCanvas.width;
    const h = outCanvas.height;

    // Midnight gradient backdrop
    const bg = ctx.createRadialGradient(w * 0.5, h * 0.42, 0, w * 0.5, h * 0.42, w * 0.72);
    bg.addColorStop(0, '#191d36');
    bg.addColorStop(0.5, '#0c0e1d');
    bg.addColorStop(1, '#05060b');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Composite live FlowerCanvas
    const fc = getFlowerCanvas();
    if (fc && fc.width > 0 && fc.height > 0) {
      ctx.drawImage(fc, 0, 0, w, h);
    }

    // Composite Golden Ribbon lyrics
    const { lines, currentTime, offsetSec, meta, pureGarden, reducedMotion } = getState();
    if (!pureGarden && lines.length > 0) {
      const clockTime = currentTime + offsetSec;
      let active: LyricLine | null = null;
      let exiting: { line: LyricLine; progress: number } | null = null;

      for (const line of lines) {
        if (line.isInstrumental || !line.text) continue;
        if (clockTime >= line.startTime && clockTime < line.endTime) {
          active = line;
        } else if (clockTime >= line.endTime && clockTime < line.endTime + RIBBON_EXIT_DURATION) {
          exiting = { line, progress: (clockTime - line.endTime) / RIBBON_EXIT_DURATION };
        }
      }

      if (exiting) {
        drawRibbonConstellationOnCanvas(ctx, exiting.line, clockTime, w, h, reducedMotion, exiting.progress);
      }
      if (active) {
        drawRibbonConstellationOnCanvas(ctx, active, clockTime, w, h, reducedMotion, 0);
      }
    }

    // Subtle top-left title watermark
    ctx.save();
    ctx.fillStyle = 'rgba(247, 240, 230, 0.85)';
    ctx.font = '500 18px Inter, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(meta.title || 'Petal & Verse', 28, 38);
    ctx.fillStyle = 'rgba(247, 240, 230, 0.55)';
    ctx.font = '400 14px Inter, sans-serif';
    ctx.fillText(meta.artist || '', 28, 58);
    ctx.restore();

    rafId = requestAnimationFrame(drawLoop);
  };

  const stop = () => {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(rafId);
    if (recorder.state !== 'inactive') {
      recorder.stop();
    }
    stream.getTracks().forEach((t) => t.stop());
  };

  recorder.start(250);
  rafId = requestAnimationFrame(drawLoop);

  return { stop };
}
