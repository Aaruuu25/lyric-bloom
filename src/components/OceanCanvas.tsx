import { useEffect, useRef } from 'react';
import type { MoodTheme } from '../types/theme';

interface OceanCanvasProps {
  isPlaying: boolean;
  theme: MoodTheme;
  reducedMotion: boolean;
  sampleBass: () => number;
  intensityScale?: number;
}

export function OceanCanvas({
  isPlaying,
  theme,
  reducedMotion,
  sampleBass,
  intensityScale = 1,
}: OceanCanvasProps) {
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

    const particles = Array.from({ length: 42 }, () => ({
      x: Math.random(),
      y: 0.52 + Math.random() * 0.45,
      r: 1 + Math.random() * 2.2,
      vy: 0.015 + Math.random() * 0.035,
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
      smoothBass += (rawBass - smoothBass) * 0.16;
      if (!rm) t += dt * (0.7 + smoothBass * 0.7) * Math.max(0.6, scale);

      ctx.clearRect(0, 0, width, height);

      const layers = [
        { yFrac: 0.68, amp: 18, freq: 0.005, speed: 0.7, alpha: 0.18, color: th.outerPetal[1] },
        { yFrac: 0.75, amp: 22, freq: 0.007, speed: -0.9, alpha: 0.24, color: th.midPetal[1] },
        { yFrac: 0.82, amp: 24, freq: 0.009, speed: 1.15, alpha: 0.3, color: th.swatch },
      ];

      for (let i = 0; i < layers.length; i++) {
        const layer = layers[i];
        const baseY = height * layer.yFrac;
        const amp = layer.amp * (0.8 + smoothBass * 0.85 * scale);

        ctx.beginPath();
        ctx.moveTo(0, height);
        const step = Math.max(16, Math.floor(width / 36));
        for (let x = 0; x <= width + step; x += step) {
          const y =
            baseY +
            Math.sin(x * layer.freq + t * layer.speed + i * 1.4) * amp +
            Math.cos(x * layer.freq * 0.5 - t * 0.4) * (amp * 0.35);
          ctx.lineTo(x, y);
        }
        ctx.lineTo(width, height);
        ctx.closePath();

        const grad = ctx.createLinearGradient(0, baseY - amp, 0, height);
        grad.addColorStop(0, `${layer.color}${Math.round(Math.min(110, layer.alpha * 255 * scale)).toString(16).padStart(2, '0')}`);
        grad.addColorStop(1, 'rgba(6, 10, 24, 0.78)');
        ctx.fillStyle = grad;
        ctx.fill();

        ctx.strokeStyle = `${th.innerPetal[1]}44`;
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }

      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      for (const p of particles) {
        if (!rm) {
          p.y -= p.vy * dt * Math.max(0.6, scale);
          if (p.y < 0.42) {
            p.y = 0.96;
            p.x = Math.random();
          }
        }
        const glow = (0.3 + 0.5 * Math.sin(t * 2 + p.phase)) * Math.min(1.2, scale);
        ctx.fillStyle = `${th.innerPetal[1]}${Math.round(Math.max(15, glow * 160)).toString(16).padStart(2, '0')}`;
        ctx.beginPath();
        ctx.arc(p.x * width, p.y * height, p.r, 0, Math.PI * 2);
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
