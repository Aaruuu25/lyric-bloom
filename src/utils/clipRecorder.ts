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
  getAudioElement?: () => HTMLAudioElement | null;
  getState: () => {
    lines: LyricLine[];
    currentTime: number;
    offsetSec: number;
    meta: TrackMeta;
    fontFamily: string;
    pureGarden: boolean;
    reducedMotion: boolean;
  };
  maxSeconds?: number;
  onTick?: (elapsedSec: number) => void;
  onFinish: (blob: Blob | null, ext: string, error?: string) => void;
}

function drawRibbonConstellationOnCanvas(
  ctx: CanvasRenderingContext2D,
  line: LyricLine,
  clockTime: number,
  w: number,
  h: number,
  fontFamily: string,
  reducedMotion: boolean,
  exitProgress = 0
) {
  const { nodes, densityScale } = getWordNodesCached(line);
  if (nodes.length === 0) return;

  const isExiting = exitProgress > 0;
  const exitEased = easeOutCubic(exitProgress);
  const coords = nodes.map((n) => getAnimatedPoint(n, clockTime, reducedMotion));

  const stageW = Math.min(w * 0.88, 1040);
  const stageH = Math.min(h * 0.28, 230);
  const stageLeft = (w - stageW) / 2;
  const stageTop = h * 0.64;

  const mapX = (vx: number) => stageLeft + (vx / RIBBON_VIEW_W) * stageW;
  const mapY = (vy: number) => stageTop + (vy / RIBBON_VIEW_H) * stageH;

  ctx.save();
  if (isExiting) {
    ctx.globalAlpha = Math.max(0, 1 - exitEased);
    ctx.translate(0, -exitEased * 44);
  }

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

  const baseFontSize = w < 640 ? 22 : 30;
  const fontSize = Math.round(baseFontSize * densityScale);
  ctx.font = `500 ${fontSize}px ${fontFamily}`;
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
  getAudioElement,
  getState,
  maxSeconds = 20,
  onTick,
  onFinish,
}: StartClipOptions): ClipRecorderHandle | null {
  if (typeof MediaRecorder === 'undefined') {
    onFinish(null, 'webm', 'MediaRecorder is not supported in this browser.');
    return null;
  }

  // Match viewport aspect ratio with even pixel dimensions (required by VP9/H264 encoders)
  const vw = Math.max(360, window.innerWidth);
  const vh = Math.max(360, window.innerHeight);
  const scale = Math.min(1, 1280 / Math.max(vw, vh));
  const outW = Math.max(2, Math.floor((vw * scale) / 2) * 2);
  const outH = Math.max(2, Math.floor((vh * scale) / 2) * 2);

  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  // Attach to DOM at 1x1 tiny opacity so browsers never throttle captureStream()
  outCanvas.style.cssText =
    'position:fixed;left:0;bottom:0;width:1px;height:1px;opacity:0.001;pointer-events:none;z-index:-1;';
  document.body.appendChild(outCanvas);

  const ctx = outCanvas.getContext('2d');
  if (!ctx || typeof outCanvas.captureStream !== 'function') {
    outCanvas.remove();
    onFinish(null, 'webm', 'Canvas captureStream is not supported in this browser.');
    return null;
  }

  const videoStream = outCanvas.captureStream(30);
  const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];

  // Attach local <audio> track if an uploaded MP3/M4A is playing
  try {
    const audioEl = getAudioElement?.() as
      | (HTMLAudioElement & { captureStream?: () => MediaStream; mozCaptureStream?: () => MediaStream })
      | null;
    if (audioEl && audioEl.src) {
      const aStream = audioEl.captureStream?.() ?? audioEl.mozCaptureStream?.();
      if (aStream) {
        for (const t of aStream.getAudioTracks()) {
          tracks.push(t);
        }
      }
    }
  } catch {
    // Ignore cross-origin or unsupported audio capture; record video cleanly
  }

  const combinedStream = new MediaStream(tracks);
  const candidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=vp9',
    'video/webm',
    'video/mp4',
  ];
  const mimeType = candidates.find((t) => MediaRecorder.isTypeSupported(t));

  let recorder: MediaRecorder;
  try {
    recorder = mimeType
      ? new MediaRecorder(combinedStream, { mimeType, videoBitsPerSecond: 3_500_000 })
      : new MediaRecorder(combinedStream);
  } catch (err) {
    combinedStream.getTracks().forEach((t) => t.stop());
    outCanvas.remove();
    onFinish(
      null,
      'webm',
      err instanceof Error ? err.message : 'Recording not supported in this browser.'
    );
    return null;
  }

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  let stopped = false;
  let rafId = 0;

  const cleanup = () => {
    cancelAnimationFrame(rafId);
    videoStream.getTracks().forEach((t) => t.stop());
    outCanvas.remove();
  };

  recorder.onstop = () => {
    cleanup();
    const finalMime = recorder.mimeType || mimeType || 'video/webm';
    const ext = finalMime.includes('mp4') ? 'mp4' : 'webm';
    const blob = new Blob(chunks, { type: finalMime });
    if (blob.size === 0) {
      onFinish(null, ext, 'No video frames were captured. Try keeping the tab active.');
      return;
    }
    onFinish(blob, ext);
  };

  recorder.onerror = () => {
    cleanup();
    onFinish(null, 'webm', 'Recording encountered a browser encoder error.');
  };

  const startedAt = performance.now();

  const drawFrame = () => {
    const w = outCanvas.width;
    const h = outCanvas.height;

    const bg = ctx.createRadialGradient(w * 0.5, h * 0.42, 0, w * 0.5, h * 0.42, Math.max(w, h) * 0.72);
    bg.addColorStop(0, '#191d36');
    bg.addColorStop(0.5, '#0c0e1d');
    bg.addColorStop(1, '#05060b');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const fc = getFlowerCanvas();
    if (fc && fc.width > 0 && fc.height > 0) {
      ctx.drawImage(fc, 0, 0, w, h);
    }

    const { lines, currentTime, offsetSec, meta, fontFamily, pureGarden, reducedMotion } =
      getState();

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
        drawRibbonConstellationOnCanvas(
          ctx,
          exiting.line,
          clockTime,
          w,
          h,
          fontFamily,
          reducedMotion,
          exiting.progress
        );
      }
      if (active) {
        drawRibbonConstellationOnCanvas(ctx, active, clockTime, w, h, fontFamily, reducedMotion, 0);
      }
    }

    ctx.save();
    ctx.fillStyle = 'rgba(247, 240, 230, 0.85)';
    ctx.font = '500 18px Inter, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(meta.title || 'Petal & Verse', 26, 36);
    ctx.fillStyle = 'rgba(247, 240, 230, 0.55)';
    ctx.font = '400 14px Inter, sans-serif';
    ctx.fillText(meta.artist || '', 26, 56);
    ctx.restore();
  };

  const drawLoop = () => {
    if (stopped) return;
    const elapsedSec = (performance.now() - startedAt) / 1000;
    onTick?.(elapsedSec);

    if (elapsedSec >= maxSeconds) {
      stop();
      return;
    }

    drawFrame();
    rafId = requestAnimationFrame(drawLoop);
  };

  const stop = () => {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(rafId);
    if (recorder.state === 'recording') {
      try {
        recorder.requestData();
      } catch {
        // ignore
      }
      recorder.stop();
    } else {
      cleanup();
    }
  };

  // Draw initial frame before starting MediaRecorder so first frame is never blank
  drawFrame();
  recorder.start(250);
  rafId = requestAnimationFrame(drawLoop);

  return { stop };
}
