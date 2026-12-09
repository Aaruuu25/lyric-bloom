import type { LyricLine, TrackMeta } from '../types/lyrics';
import { sanitizeImageUrl } from './sanitize';

interface PipState {
  lines: LyricLine[];
  currentTime: number;
  offsetSec: number;
  isPlaying: boolean;
  meta: TrackMeta;
  fontFamily: string;
}

export interface PipController {
  close: () => void;
}

interface DocumentPipApi {
  requestWindow: (opts?: { width?: number; height?: number }) => Promise<Window>;
  window?: Window | null;
}

function getActiveLyricText(lines: LyricLine[], clockTime: number): {
  text: string;
  revealed: number;
  isInstrumental: boolean;
} {
  for (const line of lines) {
    if (line.isInstrumental || !line.text) continue;
    if (clockTime >= line.startTime && clockTime < line.endTime) {
      const chars = Array.from(line.text);
      const span = Math.max(0.5, line.endTime - line.startTime);
      const typingWin = Math.min(span * 0.72, Math.max(0.85, chars.length * 0.042));
      const revealed = Math.min(
        chars.length,
        Math.floor((Math.max(0, clockTime - line.startTime) / typingWin) * chars.length) + 1
      );
      return { text: line.text, revealed, isInstrumental: false };
    }
  }
  return { text: 'Instrumental', revealed: 12, isInstrumental: true };
}

export async function openFloatingLyricPip(opts: {
  getState: () => PipState;
  onTogglePlay: () => void;
  onClose: () => void;
}): Promise<PipController | null> {
  const docPip = (window as unknown as { documentPictureInPicture?: DocumentPipApi })
    .documentPictureInPicture;

  if (docPip && typeof docPip.requestWindow === 'function') {
    try {
      const pipWin = await docPip.requestWindow({ width: 520, height: 96 });
      try {
        const targetX = Math.max(0, Math.round((window.screen.availWidth - 520) / 2));
        pipWin.moveTo?.(targetX, 0);
      } catch {
        // Browsers ignore moveTo on PiP for anti-spoofing; user can drag once
      }
      const doc = pipWin.document;

      doc.head.innerHTML = `
        <title>Petal & Verse — Live Lyrics</title>
        <style>
          * { box-sizing: border-box; margin: 0; padding: 0; }
          body {
            background: radial-gradient(circle at 30% 30%, #1b1e36, #070811);
            color: #f7f0e6;
            font-family: Inter, -apple-system, BlinkMacSystemFont, sans-serif;
            height: 100vh;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
            padding: 10px 14px;
            overflow: hidden;
            user-select: none;
          }
          .left {
            display: flex;
            align-items: center;
            gap: 10px;
            min-width: 0;
            flex: 1;
          }
          .cover {
            width: 42px;
            height: 42px;
            border-radius: 8px;
            object-fit: cover;
            flex-shrink: 0;
            border: 1px solid rgba(247,240,230,0.14);
          }
          .meta { min-width: 0; flex: 1; }
          .title {
            font-size: 11px;
            color: rgba(247,240,230,0.58);
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            margin-bottom: 3px;
          }
          .lyric {
            font-size: 19px;
            font-weight: 500;
            line-height: 1.25;
            color: #f7f0e6;
            text-shadow: 0 0 16px rgba(249,223,159,0.4);
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
          }
          .lyric.inst {
            font-style: italic;
            color: rgba(247,240,230,0.62);
            font-size: 15px;
          }
          .untyped { opacity: 0.2; }
          .btn {
            width: 34px;
            height: 34px;
            border-radius: 50%;
            border: 1px solid rgba(247,240,230,0.18);
            background: rgba(247,240,230,0.1);
            color: #f7f0e6;
            cursor: pointer;
            display: grid;
            place-items: center;
            flex-shrink: 0;
            font-size: 13px;
          }
          .btn:hover { background: rgba(247,240,230,0.2); }
        </style>
      `;

      const left = doc.createElement('div');
      left.className = 'left';
      const coverImg = doc.createElement('img');
      coverImg.className = 'cover';
      const metaDiv = doc.createElement('div');
      metaDiv.className = 'meta';
      const titleEl = doc.createElement('div');
      titleEl.className = 'title';
      const lyricEl = doc.createElement('div');
      lyricEl.className = 'lyric';
      metaDiv.append(titleEl, lyricEl);
      left.append(coverImg, metaDiv);

      const playBtn = doc.createElement('button');
      playBtn.className = 'btn';
      playBtn.type = 'button';
      playBtn.onclick = () => opts.onTogglePlay();

      doc.body.append(left, playBtn);

      const syncUi = () => {
        const st = opts.getState();
        const safeCover = sanitizeImageUrl(st.meta.coverUrl);
        if (safeCover) {
          coverImg.style.display = 'block';
          if (coverImg.src !== safeCover) coverImg.src = safeCover;
        } else {
          coverImg.style.display = 'none';
        }
        titleEl.textContent = `${st.meta.title || 'Petal & Verse'}${st.meta.artist ? ` — ${st.meta.artist}` : ''}`;
        lyricEl.style.fontFamily = st.fontFamily;
        playBtn.textContent = st.isPlaying ? '❚❚' : '▶';

        const active = getActiveLyricText(st.lines, st.currentTime + st.offsetSec);
        if (active.isInstrumental) {
          lyricEl.className = 'lyric inst';
          lyricEl.textContent = '♪ Instrumental';
        } else {
          lyricEl.className = 'lyric';
          const chars = Array.from(active.text);
          lyricEl.textContent = '';
          const typedSpan = doc.createElement('span');
          typedSpan.textContent = chars.slice(0, active.revealed).join('');
          const untypedSpan = doc.createElement('span');
          untypedSpan.className = 'untyped';
          untypedSpan.textContent = chars.slice(active.revealed).join('');
          lyricEl.append(typedSpan, untypedSpan);
        }
      };

      syncUi();
      const timer = window.setInterval(syncUi, 80);

      const handlePageHide = () => {
        window.clearInterval(timer);
        opts.onClose();
      };
      pipWin.addEventListener('pagehide', handlePageHide);

      return {
        close: () => {
          window.clearInterval(timer);
          if (!pipWin.closed) pipWin.close();
        },
      };
    } catch {
      // Fall through to Canvas-Video PiP
    }
  }

  // Universal fallback: Canvas -> <video>.requestPictureInPicture()
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 140;
  const ctx = canvas.getContext('2d');
  if (!ctx || typeof canvas.captureStream !== 'function') return null;

  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.style.cssText = 'position:fixed;left:-9999px;top:-9999px;width:1px;height:1px;';
  document.body.appendChild(video);

  const stream = canvas.captureStream(15);
  video.srcObject = stream;

  const drawPipCanvas = () => {
    const st = opts.getState();
    const w = canvas.width;
    const h = canvas.height;
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#181c34');
    bg.addColorStop(1, '#070811');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(247, 240, 230, 0.58)';
    ctx.font = '500 13px Inter, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(st.meta.title || 'Petal & Verse', 22, 34);

    const active = getActiveLyricText(st.lines, st.currentTime + st.offsetSec);
    ctx.fillStyle = active.isInstrumental ? 'rgba(247,240,230,0.6)' : '#f7f0e6';
    ctx.font = `500 24px ${st.fontFamily}`;
    const line = active.isInstrumental
      ? '♪ Instrumental'
      : Array.from(active.text).slice(0, active.revealed).join('');
    ctx.fillText(line, 22, 78, w - 44);
  };

  drawPipCanvas();
  const intervalId = window.setInterval(drawPipCanvas, 90);

  const cleanup = () => {
    window.clearInterval(intervalId);
    stream.getTracks().forEach((t) => t.stop());
    video.remove();
    opts.onClose();
  };

  try {
    await video.play();
    if (typeof video.requestPictureInPicture === 'function') {
      await video.requestPictureInPicture();
      video.addEventListener('leavepictureinpicture', cleanup, { once: true });
      return {
        close: () => {
          if (document.pictureInPictureElement === video) {
            document.exitPictureInPicture().catch(() => {});
          }
          cleanup();
        },
      };
    }
  } catch {
    cleanup();
    return null;
  }

  cleanup();
  return null;
}
