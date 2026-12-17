import { useEffect, useRef } from 'react';
import type { MoodTheme } from '../types/theme';

interface AuroraCanvasProps {
  isPlaying: boolean;
  theme: MoodTheme;
  reducedMotion: boolean;
  sampleBass: () => number;
  intensityScale?: number;
}

export function AuroraCanvas({
  isPlaying,
  theme,
  reducedMotion,
  sampleBass,
  intensityScale = 1,
}: AuroraCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef({ isPlaying, theme, reducedMotion, sampleBass, intensityScale });
  propsRef.current = { isPlaying, theme, reducedMotion, sampleBass, intensityScale };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = canvas.clientWidth || window.innerWidth;
    let height = canvas.clientHeight || window.innerHeight;
    const resize = () => {
      width = canvas.clientWidth || window.innerWidth;
      height = canvas.clientHeight || window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const stars = Array.from({ length: 48 }, () => ({
      x: Math.random(),
      y: Math.random() * 0.65,
      r: 0.6 + Math.random() * 1.2,
      phase: Math.random() * Math.PI * 2,
    }));

    let rafId = 0;
    let lastTs = performance.now();
    let t = 0;
    let smoothBass = 0;

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;

      const { isPlaying: playing, theme: th, reducedMotion: rm, sampleBass: bassFn, intensityScale: scale } =
        propsRef.current;

      const rawBass = playing ? bassFn() : 0.08;
      smoothBass += (rawBass - smoothBass) * 0.14;
      if (!rm) t += dt * (0.45 + smoothBass * 0.65) * Math.max(0.6, scale);

      ctx.clearRect(0, 0, width, height);

      for (const s of stars) {
        const tw = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(t * 1.4 + s.phase));
        ctx.fillStyle = `rgba(247, 240, 230, ${tw.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(s.x * width, s.y * height, s.r, 0, Math.PI * 2);
        ctx.fill();
      }

      const bands = [
        { yFrac: 0.24, amp: 44, freq: 0.0032, speed: 1, color: th.innerPetal[1] },
        { yFrac: 0.31, amp: 56, freq: 0.0024, speed: -0.75, color: th.swatch },
        { yFrac: 0.38, amp: 38, freq: 0.004, speed: 0.6, color: th.midPetal[1] },
      ];

      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      for (let b = 0; b < bands.length; b++) {
        const band = bands[b];
        const baseY = height * band.yFrac;
        const ribbonH = height * (0.22 + smoothBass * 0.1 * scale);

        ctx.beginPath();
        ctx.moveTo(0, baseY);
        const step = Math.max(24, Math.floor(width / 26));
        for (let x = 0; x <= width + step; x += step) {
          const wave =
            Math.sin(x * band.freq + t * band.speed + b * 1.7) * band.amp * (0.75 + smoothBass * 0.5 * scale) +
            Math.cos(x * band.freq * 0.6 - t * 0.5) * 18;
          ctx.lineTo(x, baseY + wave);
        }
        ctx.lineTo(width, baseY - ribbonH);
        ctx.lineTo(0, baseY - ribbonH);
        ctx.closePath();

        const grad = ctx.createLinearGradient(0, baseY - ribbonH, 0, baseY + band.amp);
        grad.addColorStop(0, 'transparent');
        grad.addColorStop(0.55, `${band.color}${Math.round(Math.min(72, 34 * scale)).toString(16).padStart(2, '0')}`);
        grad.addColorStop(1, 'transparent');
        ctx.fillStyle = grad;
        ctx.fill();
      }
      ctx.restore();

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return <canvas ref={canvasRef} className="meteor-canvas" aria-hidden="true" />;
}
