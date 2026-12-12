import { memo, useEffect, useRef } from 'react';
import type { MoodTheme } from '../types/theme';

interface MeteorCanvasProps {
  currentTime: number;
  isPlaying: boolean;
  theme: MoodTheme;
  reducedMotion: boolean;
  sampleBass: (clockTime: number) => number;
}

interface Star {
  x: number; // 0..1 normalized
  y: number; // 0..1 normalized
  r: number;
  baseAlpha: number;
  twinkleSpeed: number;
  phase: number;
}

interface Meteor {
  x: number;
  y: number;
  vx: number;
  vy: number;
  length: number;
  thickness: number;
  alpha: number;
  depth: number; // 0.5..1.25
  sparkSeed: number;
}

function createStar(): Star {
  return {
    x: Math.random(),
    y: Math.random(),
    r: 0.6 + Math.random() * 1.4,
    baseAlpha: 0.16 + Math.random() * 0.48,
    twinkleSpeed: 0.8 + Math.random() * 1.8,
    phase: Math.random() * Math.PI * 2,
  };
}

function spawnMeteor(w: number, h: number, scatterInView = false): Meteor {
  const depth = 0.52 + Math.random() * 0.78;
  // Direction: from top-right corner toward bottom-left (~144 deg)
  const angle = (140 + (Math.random() - 0.5) * 9) * (Math.PI / 180);
  // Smooth, unhurried cinematic speed scaled by depth
  const speed = (220 + depth * 175) * (0.9 + Math.random() * 0.24);
  const vx = Math.cos(angle) * speed;
  const vy = Math.sin(angle) * speed;

  let x: number;
  let y: number;
  if (scatterInView) {
    x = Math.random() * w * 1.25;
    y = Math.random() * h * 0.95 - h * 0.15;
  } else if (Math.random() < 0.68) {
    // Spawn along top edge biased toward top-right
    x = w * (0.28 + Math.random() * 0.96);
    y = -40 - Math.random() * 140;
  } else {
    // Spawn along right edge biased toward upper half
    x = w + 40 + Math.random() * 140;
    y = -40 + Math.random() * (h * 0.65);
  }

  return {
    x,
    y,
    vx,
    vy,
    length: 95 + depth * 155 + Math.random() * 55,
    thickness: 1.1 + depth * 1.8,
    alpha: 0.38 + depth * 0.52,
    depth,
    sparkSeed: Math.random() * 100,
  };
}

export const MeteorCanvas = memo(function MeteorCanvas({
  currentTime,
  isPlaying,
  theme,
  reducedMotion,
  sampleBass,
}: MeteorCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef({ currentTime, isPlaying, theme, reducedMotion, sampleBass });
  propsRef.current = { currentTime, isPlaying, theme, reducedMotion, sampleBass };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = canvas.clientWidth || window.innerWidth;
    let height = canvas.clientHeight || window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 1.5);

    const resize = () => {
      width = canvas.clientWidth || window.innerWidth;
      height = canvas.clientHeight || window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const stars: Star[] = Array.from({ length: 58 }, createStar);
    const meteorCount = 18;
    const meteors: Meteor[] = Array.from({ length: meteorCount }, () =>
      spawnMeteor(width, height, true)
    );

    let rafId = 0;
    let lastTs = performance.now();

    const draw = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const {
        currentTime: clock,
        isPlaying: playing,
        theme: activeTheme,
        reducedMotion: reduce,
        sampleBass: bassFn,
      } = propsRef.current;

      const bass = playing && !reduce ? bassFn(clock) : 0;
      const tSec = now * 0.001;

      ctx.clearRect(0, 0, width, height);

      // Soft atmospheric blend matching FlowerCanvas mood & chosen theme color
      const topRightGlow = ctx.createRadialGradient(
        width * 0.88,
        height * 0.12,
        0,
        width * 0.82,
        height * 0.18,
        Math.max(width, height) * 0.78
      );
      topRightGlow.addColorStop(0, activeTheme.auraRgba);
      topRightGlow.addColorStop(0.42, `${activeTheme.swatch}22`);
      topRightGlow.addColorStop(1, 'transparent');
      ctx.fillStyle = topRightGlow;
      ctx.fillRect(0, 0, width, height);

      const centerBlend = ctx.createRadialGradient(
        width * 0.48,
        height * 0.5,
        0,
        width * 0.48,
        height * 0.5,
        Math.min(width, height) * (0.48 + bass * 0.06)
      );
      centerBlend.addColorStop(0, `${activeTheme.swatch}1c`);
      centerBlend.addColorStop(0.55, `${activeTheme.outerPetal[1]}0d`);
      centerBlend.addColorStop(1, 'transparent');
      ctx.fillStyle = centerBlend;
      ctx.fillRect(0, 0, width, height);

      // Subtle twinkling starfield
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        const twinkle = reduce
          ? 0.8
          : 0.55 + 0.45 * Math.sin(tSec * s.twinkleSpeed + s.phase);
        const a = Math.min(1, s.baseAlpha * twinkle + bass * 0.12);
        ctx.fillStyle = `rgba(255, 248, 238, ${a.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(s.x * width, s.y * height, s.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Meteoroids streaking from top-right corner
      const speedFactor = reduce ? 0.25 : 1 + bass * 0.16;
      for (let i = 0; i < meteors.length; i++) {
        const m = meteors[i];
        m.x += m.vx * dt * speedFactor;
        m.y += m.vy * dt * speedFactor;

        if (m.x < -m.length - 120 || m.y > height + m.length + 120) {
          meteors[i] = spawnMeteor(width, height, false);
          continue;
        }

        const mag = Math.hypot(m.vx, m.vy) || 1;
        const ux = m.vx / mag;
        const uy = m.vy / mag;
        const tailX = m.x - ux * m.length;
        const tailY = m.y - uy * m.length;

        const grad = ctx.createLinearGradient(m.x, m.y, tailX, tailY);
        grad.addColorStop(0, '#fffaf2');
        grad.addColorStop(0.14, activeTheme.swatch);
        grad.addColorStop(0.55, `${activeTheme.outerPetal[1]}88`);
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');

        ctx.save();
        ctx.globalAlpha = Math.min(1, m.alpha + bass * 0.15);
        ctx.lineCap = 'round';

        // Soft outer glow trail
        ctx.strokeStyle = activeTheme.auraRgba;
        ctx.lineWidth = m.thickness * 3.4;
        ctx.beginPath();
        ctx.moveTo(m.x, m.y);
        ctx.lineTo(m.x - ux * m.length * 0.68, m.y - uy * m.length * 0.68);
        ctx.stroke();

        // Crisp luminous meteor core trail
        ctx.strokeStyle = grad;
        ctx.lineWidth = m.thickness;
        ctx.beginPath();
        ctx.moveTo(m.x, m.y);
        ctx.lineTo(tailX, tailY);
        ctx.stroke();

        // Glowing meteoroid head
        const headGlow = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.thickness * 4.5);
        headGlow.addColorStop(0, '#ffffff');
        headGlow.addColorStop(0.35, activeTheme.swatch);
        headGlow.addColorStop(1, 'transparent');
        ctx.fillStyle = headGlow;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.thickness * 4.5, 0, Math.PI * 2);
        ctx.fill();

        // Tiny trailing ember sparks for closer meteors
        if (!reduce && m.depth > 0.92) {
          for (let sp = 1; sp <= 2; sp++) {
            const dist = m.length * (0.18 + sp * 0.17);
            const jitter = Math.sin(tSec * 7 + m.sparkSeed + sp * 2.1) * 3.2;
            const sx = m.x - ux * dist - uy * jitter;
            const sy = m.y - uy * dist + ux * jitter;
            ctx.fillStyle = activeTheme.swatch;
            ctx.beginPath();
            ctx.arc(sx, sy, 0.9, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        ctx.restore();
      }

      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return <canvas ref={canvasRef} className="meteor-canvas" aria-hidden="true" />;
});
