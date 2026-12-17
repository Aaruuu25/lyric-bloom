import { useEffect, useRef } from 'react';
import type { MoodTheme } from '../types/theme';

interface LanternCanvasProps {
  isPlaying: boolean;
  theme: MoodTheme;
  reducedMotion: boolean;
  sampleBass: () => number;
  intensityScale?: number;
}

interface Lantern {
  x: number;
  y: number;
  size: number;
  speed: number;
  swayPhase: number;
  swayAmp: number;
  alpha: number;
}

export function LanternCanvas({
  isPlaying,
  theme,
  reducedMotion,
  sampleBass,
  intensityScale = 1,
}: LanternCanvasProps) {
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

    const lanterns: Lantern[] = Array.from({ length: 22 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      size: 10 + Math.random() * 18,
      speed: 14 + Math.random() * 24,
      swayPhase: Math.random() * Math.PI * 2,
      swayAmp: 12 + Math.random() * 20,
      alpha: 0.45 + Math.random() * 0.45,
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

      const count = Math.min(lanterns.length, Math.round(lanterns.length * Math.min(1.2, 0.55 + scale * 0.45)));
      for (let i = 0; i < count; i++) {
        const l = lanterns[i];
        if (!rm) {
          l.y -= l.speed * (0.85 + smoothBass * 0.55) * Math.max(0.6, scale) * dt;
          if (l.y < -l.size * 3) {
            l.y = height + l.size * 2;
            l.x = Math.random() * width;
          }
        }
        const cx = l.x + Math.sin(t * 0.7 + l.swayPhase) * l.swayAmp;
        const cy = l.y;
        const w = l.size * 0.76;
        const h = l.size;
        const pulse = 0.82 + 0.18 * Math.sin(t * 3 + l.swayPhase) + smoothBass * 0.25 * scale;

        const halo = ctx.createRadialGradient(cx, cy, 0, cx, cy, l.size * 2.5);
        halo.addColorStop(0, `rgba(255, 224, 158, ${(l.alpha * 0.45 * pulse).toFixed(3)})`);
        halo.addColorStop(0.5, `${th.swatch}22`);
        halo.addColorStop(1, 'transparent');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(cx, cy, l.size * 2.5, 0, Math.PI * 2);
        ctx.fill();

        const bodyGrad = ctx.createLinearGradient(cx, cy - h * 0.5, cx, cy + h * 0.5);
        bodyGrad.addColorStop(0, `rgba(255, 198, 128, ${(l.alpha * 0.88).toFixed(3)})`);
        bodyGrad.addColorStop(1, `rgba(255, 244, 210, ${(l.alpha * 0.96).toFixed(3)})`);
        ctx.fillStyle = bodyGrad;
        ctx.beginPath();
        ctx.roundRect(cx - w * 0.5, cy - h * 0.5, w, h, w * 0.28);
        ctx.fill();
      }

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
