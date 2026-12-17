import { useEffect, useRef } from 'react';
import type { MoodTheme } from '../types/theme';

interface EmberCanvasProps {
  isPlaying: boolean;
  theme: MoodTheme;
  reducedMotion: boolean;
  sampleBass: () => number;
  intensityScale?: number;
}

interface Ember {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  alpha: number;
  phase: number;
}

export function EmberCanvas({
  isPlaying,
  theme,
  reducedMotion,
  sampleBass,
  intensityScale = 1,
}: EmberCanvasProps) {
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

    const embers: Ember[] = Array.from({ length: 56 }, () => ({
      x: Math.random() * width,
      y: height * (0.2 + Math.random() * 0.85),
      vx: -14 + Math.random() * 28,
      vy: 22 + Math.random() * 48,
      r: 1.2 + Math.random() * 2.6,
      alpha: 0.35 + Math.random() * 0.55,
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
      if (!rm) t += dt;

      ctx.clearRect(0, 0, width, height);

      const hearth = ctx.createRadialGradient(
        width * 0.5,
        height * 1.04,
        10,
        width * 0.5,
        height * 0.96,
        Math.max(width, height) * 0.58
      );
      hearth.addColorStop(0, `rgba(245, 166, 91, ${(0.22 + smoothBass * 0.18) * Math.min(1.2, scale)})`);
      hearth.addColorStop(0.45, `${th.swatch}1c`);
      hearth.addColorStop(1, 'transparent');
      ctx.fillStyle = hearth;
      ctx.fillRect(0, 0, width, height);

      const count = Math.min(embers.length, Math.round(embers.length * Math.min(1.2, 0.55 + scale * 0.45)));
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      for (let i = 0; i < count; i++) {
        const e = embers[i];
        if (!rm) {
          const speedMult = (0.8 + smoothBass * 0.7) * Math.max(0.6, scale);
          e.y -= e.vy * speedMult * dt;
          e.x += (e.vx + Math.sin(t * 1.6 + e.phase) * 18) * dt;
          if (e.y < -12) {
            e.y = height + 10;
            e.x = Math.random() * width;
          }
        }
        const flicker = 0.45 + 0.55 * Math.sin(t * 4.2 + e.phase);
        const rad = e.r * (1 + smoothBass * 0.45 * scale);
        const grad = ctx.createRadialGradient(e.x, e.y, 0, e.x, e.y, rad * 3.2);
        grad.addColorStop(0, `rgba(255, 240, 196, ${(e.alpha * flicker).toFixed(3)})`);
        grad.addColorStop(0.4, `rgba(245, 166, 91, ${(e.alpha * flicker * 0.55).toFixed(3)})`);
        grad.addColorStop(1, 'transparent');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(e.x, e.y, rad * 3.2, 0, Math.PI * 2);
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
