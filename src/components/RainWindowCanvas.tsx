import { useEffect, useRef } from 'react';
import type { MoodTheme } from '../types/theme';

interface RainWindowCanvasProps {
  isPlaying: boolean;
  theme: MoodTheme;
  reducedMotion: boolean;
  intensityScale?: number;
}

interface Raindrop {
  x: number;
  y: number;
  len: number;
  speed: number;
  alpha: number;
  width: number;
}

interface BokehOrb {
  x: number;
  y: number;
  r: number;
  hue: string;
  alpha: number;
  phase: number;
}

export function RainWindowCanvas({
  isPlaying,
  theme,
  reducedMotion,
  intensityScale = 1,
}: RainWindowCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef({ isPlaying, theme, reducedMotion, intensityScale });
  propsRef.current = { isPlaying, theme, reducedMotion, intensityScale };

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

    const bokehPalette = [theme.swatch, '#93b8f5', '#f2cb79', '#eab8c2'];
    const orbs: BokehOrb[] = Array.from({ length: 18 }, (_, i) => ({
      x: Math.random(),
      y: 0.25 + Math.random() * 0.65,
      r: 22 + Math.random() * 54,
      hue: bokehPalette[i % bokehPalette.length],
      alpha: 0.045 + Math.random() * 0.07,
      phase: Math.random() * Math.PI * 2,
    }));

    const drops: Raindrop[] = Array.from({ length: 85 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      len: 14 + Math.random() * 28,
      speed: 260 + Math.random() * 340,
      alpha: 0.14 + Math.random() * 0.26,
      width: 0.8 + Math.random() * 1.1,
    }));

    let rafId = 0;
    let lastTs = performance.now();
    let t = 0;

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      const { isPlaying: playing, reducedMotion: rm, intensityScale: scale } = propsRef.current;

      if (!rm) t += dt;
      ctx.clearRect(0, 0, width, height);

      for (const orb of orbs) {
        const cx = orb.x * width;
        const cy = orb.y * height;
        const pulse = 0.85 + 0.15 * Math.sin(t * 0.9 + orb.phase);
        const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, orb.r);
        grad.addColorStop(0, `${orb.hue}26`);
        grad.addColorStop(0.65, `${orb.hue}0c`);
        grad.addColorStop(1, 'transparent');
        ctx.globalAlpha = pulse * Math.min(1.2, scale);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(cx, cy, orb.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      const activeDrops = Math.min(drops.length, Math.round(drops.length * Math.min(1.2, 0.55 + scale * 0.45)));
      const speedMult = (playing ? 1.15 : 0.78) * Math.max(0.55, scale);

      ctx.lineCap = 'round';
      for (let i = 0; i < activeDrops; i++) {
        const d = drops[i];
        if (!rm) {
          d.y += d.speed * speedMult * dt;
          d.x -= 24 * speedMult * dt;
          if (d.y > height + d.len) {
            d.y = -d.len;
            d.x = Math.random() * (width + 80);
          }
        }
        ctx.strokeStyle = `rgba(220, 232, 255, ${d.alpha})`;
        ctx.lineWidth = d.width;
        ctx.beginPath();
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x - 2.4, d.y + d.len);
        ctx.stroke();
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
