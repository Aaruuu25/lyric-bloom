import { useEffect, useRef } from 'react';
import type { MoodTheme, SlideId } from '../types/theme';

export type TapBurstFn = (x: number, y: number, slideId: SlideId) => void;

interface TapBurstCanvasProps {
  theme: MoodTheme;
  reducedMotion: boolean;
  tapRef: React.MutableRefObject<TapBurstFn | null>;
}

interface TapParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  kind: 'spark' | 'ring' | 'streak';
}

export function TapBurstCanvas({ theme, reducedMotion, tapRef }: TapBurstCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const particlesRef = useRef<TapParticle[]>([]);
  const themeRef = useRef(theme);
  themeRef.current = theme;

  useEffect(() => {
    tapRef.current = (x: number, y: number, slideId: SlideId) => {
      if (reducedMotion) return;
      const th = themeRef.current;
      const list = particlesRef.current;

      if (slideId === 'aurora' || slideId === 'ocean' || slideId === 'rain') {
        list.push({
          x,
          y,
          vx: 0,
          vy: 0,
          life: 0,
          maxLife: 0.85,
          size: 10,
          color: th.innerPetal[1],
          kind: 'ring',
        });
      } else if (slideId === 'meteors') {
        list.push({
          x,
          y,
          vx: -420,
          vy: 230,
          life: 0,
          maxLife: 0.55,
          size: 2.4,
          color: '#fff6e0',
          kind: 'streak',
        });
      }

      const count = slideId === 'flowers' ? 6 : 12;
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + Math.random() * 0.4;
        const speed = 55 + Math.random() * 110;
        list.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 20,
          life: 0,
          maxLife: 0.55 + Math.random() * 0.35,
          size: 1.8 + Math.random() * 2.4,
          color: i % 2 === 0 ? th.swatch : th.innerPetal[1],
          kind: 'spark',
        });
      }
      if (list.length > 140) list.splice(0, list.length - 140);
    };

    return () => {
      tapRef.current = null;
    };
  }, [reducedMotion, tapRef]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      const w = canvas.clientWidth || window.innerWidth;
      const h = canvas.clientHeight || window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    let rafId = 0;
    let lastTs = performance.now();

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      const list = particlesRef.current;

      if (list.length > 0) {
        ctx.clearRect(0, 0, canvas.clientWidth || window.innerWidth, canvas.clientHeight || window.innerHeight);
        for (let i = list.length - 1; i >= 0; i--) {
          const p = list[i];
          p.life += dt;
          if (p.life >= p.maxLife) {
            list.splice(i, 1);
            continue;
          }
          const t = p.life / p.maxLife;
          const alpha = 1 - t;

          if (p.kind === 'ring') {
            ctx.strokeStyle = `${p.color}${Math.round(alpha * 165).toString(16).padStart(2, '0')}`;
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size + t * 84, 0, Math.PI * 2);
            ctx.stroke();
          } else if (p.kind === 'streak') {
            const nx = p.x + p.vx * dt;
            const ny = p.y + p.vy * dt;
            ctx.strokeStyle = `rgba(255, 246, 224, ${alpha.toFixed(3)})`;
            ctx.lineWidth = p.size;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(nx, ny);
            ctx.stroke();
            p.x = nx;
            p.y = ny;
          } else {
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.vy += 120 * dt;
            ctx.globalAlpha = alpha;
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size * (1 - t * 0.4), 0, Math.PI * 2);
            ctx.fill();
            ctx.globalAlpha = 1;
          }
        }
        if (list.length === 0) {
          ctx.clearRect(0, 0, canvas.clientWidth || window.innerWidth, canvas.clientHeight || window.innerHeight);
        }
      }

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return <canvas ref={canvasRef} className="tap-burst-canvas" aria-hidden="true" />;
}
