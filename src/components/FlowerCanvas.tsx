import { useEffect, useRef } from 'react';
import type { MoodTheme } from '../types/theme';

interface FlowerCanvasProps {
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  theme: MoodTheme;
  reducedMotion: boolean;
  sampleBass: (clockTime: number) => number;
}

interface CompanionSpec {
  offsetXFactor: number;
  tipYFactor: number;
  scale: number;
  startAt: number;
  endAt: number;
  swayPhase: number;
  petalCount: number;
}

const COMPANIONS: CompanionSpec[] = [
  { offsetXFactor: -0.17, tipYFactor: 0.56, scale: 0.52, startAt: 0.18, endAt: 0.56, swayPhase: 1.1, petalCount: 5 },
  { offsetXFactor: 0.18, tipYFactor: 0.51, scale: 0.58, startAt: 0.28, endAt: 0.66, swayPhase: 2.4, petalCount: 6 },
  { offsetXFactor: -0.10, tipYFactor: 0.36, scale: 0.42, startAt: 0.42, endAt: 0.78, swayPhase: 3.7, petalCount: 5 },
  { offsetXFactor: 0.11, tipYFactor: 0.64, scale: 0.44, startAt: 0.52, endAt: 0.86, swayPhase: 4.9, petalCount: 5 },
  { offsetXFactor: -0.24, tipYFactor: 0.44, scale: 0.38, startAt: 0.34, endAt: 0.72, swayPhase: 5.5, petalCount: 5 },
  { offsetXFactor: 0.25, tipYFactor: 0.39, scale: 0.40, startAt: 0.48, endAt: 0.84, swayPhase: 0.6, petalCount: 5 },
];

interface EdgeBloomSpec {
  baseX: (w: number) => number;
  baseY: (h: number) => number;
  tipX: (w: number) => number;
  tipY: (h: number) => number;
  curveX: number;
  scale: number;
  startAt: number;
  endAt: number;
  swayPhase: number;
  petalCount: number;
}

const EDGE_BLOOMS: EdgeBloomSpec[] = [
  {
    baseX: () => 18,
    baseY: () => 0,
    tipX: (w) => Math.min(w * 0.24, 305),
    tipY: () => 68,
    curveX: 45,
    scale: 0.42,
    startAt: 0.04,
    endAt: 0.45,
    swayPhase: 0.9,
    petalCount: 5,
  },
  {
    baseX: () => 0,
    baseY: () => 74,
    tipX: () => 54,
    tipY: () => 126,
    curveX: -14,
    scale: 0.36,
    startAt: 0.12,
    endAt: 0.55,
    swayPhase: 2.1,
    petalCount: 5,
  },
  {
    baseX: (w) => w - 16,
    baseY: () => 0,
    tipX: (w) => w - Math.min(w * 0.12, 120),
    tipY: () => 92,
    curveX: -32,
    scale: 0.46,
    startAt: 0.16,
    endAt: 0.58,
    swayPhase: 3.3,
    petalCount: 6,
  },
  {
    baseX: (w) => w,
    baseY: () => 38,
    tipX: (w) => w - Math.min(w * 0.06, 58),
    tipY: () => 142,
    curveX: 16,
    scale: 0.34,
    startAt: 0.3,
    endAt: 0.72,
    swayPhase: 4.2,
    petalCount: 5,
  },
  {
    baseX: (w) => Math.max(12, w * 0.03),
    baseY: (h) => h,
    tipX: (w) => Math.max(46, w * 0.09),
    tipY: (h) => h * 0.74,
    curveX: -24,
    scale: 0.48,
    startAt: 0.08,
    endAt: 0.52,
    swayPhase: 1.7,
    petalCount: 5,
  },
  {
    baseX: (w) => Math.max(24, w * 0.06),
    baseY: (h) => h,
    tipX: (w) => Math.max(82, w * 0.15),
    tipY: (h) => h * 0.84,
    curveX: 18,
    scale: 0.36,
    startAt: 0.26,
    endAt: 0.68,
    swayPhase: 5.1,
    petalCount: 5,
  },
  {
    baseX: (w) => Math.min(w - 12, w * 0.97),
    baseY: (h) => h,
    tipX: (w) => Math.min(w - 46, w * 0.91),
    tipY: (h) => h * 0.73,
    curveX: 24,
    scale: 0.5,
    startAt: 0.1,
    endAt: 0.54,
    swayPhase: 2.9,
    petalCount: 6,
  },
  {
    baseX: (w) => Math.min(w - 24, w * 0.94),
    baseY: (h) => h,
    tipX: (w) => Math.min(w - 82, w * 0.85),
    tipY: (h) => h * 0.83,
    curveX: -18,
    scale: 0.36,
    startAt: 0.32,
    endAt: 0.74,
    swayPhase: 4.5,
    petalCount: 5,
  },
];

interface PetalSprites {
  outer: HTMLCanvasElement;
  mid: HTMLCanvasElement;
  inner: HTMLCanvasElement;
  leaf: HTMLCanvasElement;
}

const SPRITE_W = 84;
const SPRITE_H = 128;

function createPetalSprite(colors: [string, string]): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = SPRITE_W;
  c.height = SPRITE_H;
  const g = c.getContext('2d');
  if (!g) return c;

  const cx = SPRITE_W / 2;
  const baseY = SPRITE_H - 6;
  const len = 112;
  const w = 36;

  g.translate(cx, baseY);

  const grad = g.createLinearGradient(0, 0, 0, -len);
  grad.addColorStop(0, colors[0]);
  grad.addColorStop(1, colors[1]);

  g.beginPath();
  g.moveTo(0, 0);
  g.bezierCurveTo(-w, -len * 0.32, -w * 0.85, -len * 0.82, 0, -len);
  g.bezierCurveTo(w * 0.85, -len * 0.82, w, -len * 0.32, 0, 0);
  g.closePath();

  g.fillStyle = grad;
  g.fill();

  g.strokeStyle = 'rgba(255, 248, 240, 0.16)';
  g.lineWidth = 1.2;
  g.stroke();

  g.beginPath();
  g.moveTo(0, -len * 0.12);
  g.lineTo(0, -len * 0.78);
  g.strokeStyle = 'rgba(255, 250, 245, 0.12)';
  g.lineWidth = 1;
  g.stroke();

  return c;
}

function createLeafSprite(color: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 48;
  c.height = 72;
  const g = c.getContext('2d');
  if (!g) return c;

  g.translate(24, 68);
  g.beginPath();
  g.moveTo(0, 0);
  g.quadraticCurveTo(-18, -32, 0, -64);
  g.quadraticCurveTo(18, -32, 0, 0);
  g.fillStyle = color;
  g.fill();
  return c;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function rangeProgress(v: number, start: number, end: number): number {
  if (end <= start) return v >= end ? 1 : 0;
  return clamp01((v - start) / (end - start));
}

function easeOutCubic(t: number): number {
  const c = clamp01(t);
  return 1 - Math.pow(1 - c, 3);
}

function easeInOutSine(t: number): number {
  const c = clamp01(t);
  return -(Math.cos(Math.PI * c) - 1) / 2;
}

function evalQuadBezier(
  p0: [number, number],
  cp: [number, number],
  p1: [number, number],
  t: number
): [number, number] {
  const u = 1 - t;
  return [
    u * u * p0[0] + 2 * u * t * cp[0] + t * t * p1[0],
    u * u * p0[1] + 2 * u * t * cp[1] + t * t * p1[1],
  ];
}

function blitPetal(
  ctx: CanvasRenderingContext2D,
  sprite: HTMLCanvasElement,
  length: number,
  width: number,
  openAmount: number,
  alpha: number
) {
  if (length <= 1 || alpha <= 0.01) return;
  const spread = 0.45 + openAmount * 0.55;
  const scaleX = (width * spread) / 36;
  const scaleY = length / 112;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.scale(scaleX, scaleY);
  ctx.drawImage(sprite, -SPRITE_W / 2, -(SPRITE_H - 6));
  ctx.restore();
}

function drawStemAndFlower(
  ctx: CanvasRenderingContext2D,
  sprites: PetalSprites,
  baseX: number,
  baseY: number,
  tipX: number,
  tipY: number,
  curveOffsetX: number,
  flowerProgress: number,
  headScale: number,
  petalCount: number,
  isMain: boolean,
  bass: number,
  swayOffset: number,
  theme: MoodTheme
) {
  const stemGrow = easeOutCubic(rangeProgress(flowerProgress, 0, 0.24));
  if (stemGrow <= 0.01) return;

  const swayedTipX = tipX + swayOffset;
  const cpX = (baseX + swayedTipX) * 0.5 + curveOffsetX;
  const cpY = (baseY + tipY) * 0.52;

  const steps = 12;
  const maxStep = Math.max(1, Math.floor(steps * stemGrow));
  ctx.beginPath();
  ctx.moveTo(baseX, baseY);
  let headPos: [number, number] = [baseX, baseY];
  for (let i = 1; i <= maxStep; i++) {
    const t = (i / maxStep) * stemGrow;
    headPos = evalQuadBezier([baseX, baseY], [cpX, cpY], [swayedTipX, tipY], t);
    ctx.lineTo(headPos[0], headPos[1]);
  }
  ctx.strokeStyle = theme.stemColor;
  ctx.lineWidth = (isMain ? 3.2 : 2.0) * headScale;
  ctx.lineCap = 'round';
  ctx.stroke();

  const leafGrow = easeOutCubic(rangeProgress(flowerProgress, 0.1, 0.34));
  if (leafGrow > 0.04) {
    const [lx1, ly1] = evalQuadBezier([baseX, baseY], [cpX, cpY], [swayedTipX, tipY], 0.42);
    ctx.save();
    ctx.translate(lx1, ly1);
    ctx.rotate(-0.78);
    ctx.scale(headScale * leafGrow * 0.65, headScale * leafGrow * 0.65);
    ctx.drawImage(sprites.leaf, -24, -68);
    ctx.restore();

    if (isMain) {
      const [lx2, ly2] = evalQuadBezier([baseX, baseY], [cpX, cpY], [swayedTipX, tipY], 0.62);
      ctx.save();
      ctx.translate(lx2, ly2);
      ctx.rotate(0.72);
      ctx.scale(headScale * leafGrow * 0.55, headScale * leafGrow * 0.55);
      ctx.drawImage(sprites.leaf, -24, -68);
      ctx.restore();
    }
  }

  const budGrow = easeOutCubic(rangeProgress(flowerProgress, 0.16, 0.34));
  if (budGrow <= 0.02) return;

  const [hx, hy] = headPos;
  const bassScale = 1 + bass * (isMain ? 0.085 : 0.06);

  ctx.save();
  ctx.translate(hx, hy);
  ctx.scale(headScale * bassScale, headScale * bassScale);

  const budFade = 1 - rangeProgress(flowerProgress, 0.35, 0.58) * 0.65;
  if (budFade > 0.05) {
    blitPetal(ctx, sprites.outer, 26 * budGrow, 12 * budGrow, 0.15, budFade * 0.9);
  }

  const outerOpen = easeInOutSine(rangeProgress(flowerProgress, 0.26, 0.62));
  if (outerOpen > 0.01) {
    const outerLen = (isMain ? 76 : 54) * (0.35 + outerOpen * 0.65);
    const outerWid = (isMain ? 30 : 22) * (0.4 + outerOpen * 0.6);
    for (let i = 0; i < petalCount; i++) {
      const baseAngle = (i / petalCount) * Math.PI * 2;
      const angle = baseAngle * (0.25 + outerOpen * 0.75) + swayOffset * 0.004;
      ctx.save();
      ctx.rotate(angle);
      blitPetal(ctx, sprites.outer, outerLen, outerWid, outerOpen, 0.88);
      ctx.restore();
    }
  }

  const midOpen = easeInOutSine(rangeProgress(flowerProgress, 0.44, 0.78));
  if (midOpen > 0.01) {
    const midCount = petalCount + 1;
    const midLen = (isMain ? 58 : 40) * (0.3 + midOpen * 0.7);
    const midWid = (isMain ? 24 : 17) * (0.35 + midOpen * 0.65);
    for (let i = 0; i < midCount; i++) {
      const baseAngle = ((i + 0.5) / midCount) * Math.PI * 2;
      const angle = baseAngle * (0.2 + midOpen * 0.8);
      ctx.save();
      ctx.rotate(angle);
      blitPetal(ctx, sprites.mid, midLen, midWid, midOpen, 0.92);
      ctx.restore();
    }
  }

  const innerOpen = easeInOutSine(rangeProgress(flowerProgress, 0.64, 0.94));
  if (innerOpen > 0.01) {
    const innerCount = isMain ? 6 : 4;
    const innerLen = (isMain ? 38 : 26) * (0.3 + innerOpen * 0.7);
    const innerWid = (isMain ? 16 : 11) * (0.4 + innerOpen * 0.6);
    for (let i = 0; i < innerCount; i++) {
      const baseAngle = (i / innerCount) * Math.PI * 2 + 0.25;
      const angle = baseAngle * (0.15 + innerOpen * 0.85);
      ctx.save();
      ctx.rotate(angle);
      blitPetal(ctx, sprites.inner, innerLen, innerWid, innerOpen, 0.95);
      ctx.restore();
    }
  }

  const stamenOpen = easeOutCubic(rangeProgress(flowerProgress, 0.52, 0.9));
  if (stamenOpen > 0.02) {
    const dots = isMain ? 9 : 5;
    ctx.fillStyle = theme.stamenColor;
    ctx.globalAlpha = stamenOpen * 0.9;
    for (let i = 0; i < dots; i++) {
      const a = (i / dots) * Math.PI * 2;
      const r = (isMain ? 10 : 6) * stamenOpen * (1 + bass * 0.18);
      ctx.beginPath();
      ctx.arc(Math.cos(a) * r, Math.sin(a) * r, isMain ? 2.1 : 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(0, 0, (isMain ? 4.5 : 3) * stamenOpen, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  ctx.restore();
}

function drawDriftingPetals(
  ctx: CanvasRenderingContext2D,
  sprite: HTMLCanvasElement,
  w: number,
  h: number,
  clockTime: number,
  songProgress: number
) {
  if (songProgress < 0.28) return;
  const activeCount = Math.min(7, Math.floor((songProgress - 0.25) * 10));

  for (let i = 0; i < activeCount; i++) {
    const cycle = 11 + (i % 4) * 2.5;
    const t = ((clockTime + i * 2.17) % cycle) / cycle;
    const startX = w * 0.5 + Math.sin(i * 2.3) * Math.min(w * 0.14, 90);
    const startY = h * 0.44 + Math.cos(i * 1.7) * 25;

    const driftX =
      startX + (i % 2 === 0 ? 1 : -1) * (40 + i * 18) * t + Math.sin(t * 6 + i) * 26;
    const driftY = startY - 95 * t + Math.pow(t, 1.5) * 140;
    const alpha = Math.sin(t * Math.PI) * 0.52;
    const rot = t * 3.4 + i;

    ctx.save();
    ctx.translate(driftX, driftY);
    ctx.rotate(rot);
    blitPetal(ctx, sprite, 18, 8, 0.8, alpha);
    ctx.restore();
  }
}

export function FlowerCanvas({
  currentTime,
  duration,
  isPlaying,
  theme,
  reducedMotion,
  sampleBass,
}: FlowerCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const spritesRef = useRef<{ themeId: string; sprites: PetalSprites } | null>(null);
  const stateRef = useRef({ currentTime, duration, isPlaying, theme, reducedMotion, sampleBass });
  stateRef.current = { currentTime, duration, isPlaying, theme, reducedMotion, sampleBass };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const getSprites = (th: MoodTheme): PetalSprites => {
      if (spritesRef.current?.themeId === th.id) {
        return spritesRef.current.sprites;
      }
      const sprites: PetalSprites = {
        outer: createPetalSprite(th.outerPetal),
        mid: createPetalSprite(th.midPetal),
        inner: createPetalSprite(th.innerPetal),
        leaf: createLeafSprite(th.leafColor),
      };
      spritesRef.current = { themeId: th.id, sprites };
      return sprites;
    };

    const drawFrame = () => {
      const { currentTime: t, duration: dur, theme: th, reducedMotion: rm, sampleBass: sb } =
        stateRef.current;

      const w = window.innerWidth;
      const h = window.innerHeight;
      ctx.clearRect(0, 0, w, h);

      const sprites = getSprites(th);
      const songProgress = dur > 0 ? clamp01(t / dur) : 0.35;
      const mainProgress = Math.max(0.16, songProgress);
      const bass = rm ? 0 : sb(t);

      const centerX = w * 0.5;
      const centerY = h * 0.44;
      const glowR = Math.min(w, h) * (0.32 + bass * 0.05);
      const bgGlow = ctx.createRadialGradient(centerX, centerY, 0, centerX, centerY, glowR);
      bgGlow.addColorStop(0, th.auraRgba);
      bgGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = bgGlow;
      ctx.fillRect(0, 0, w, h);

      const baseScale = Math.min(1.05, Math.max(0.68, Math.min(w, h) / 760));
      const baseY = h * 0.84;

      for (const comp of COMPANIONS) {
        const compProg = rangeProgress(songProgress, comp.startAt, comp.endAt);
        if (compProg <= 0.01) continue;
        const sway = rm ? 0 : Math.sin(t * 0.85 + comp.swayPhase) * 9;
        const spreadX =
          Math.min(w * Math.abs(comp.offsetXFactor), 185) * Math.sign(comp.offsetXFactor);
        drawStemAndFlower(
          ctx,
          sprites,
          centerX + spreadX * 0.25,
          baseY,
          centerX + spreadX,
          h * comp.tipYFactor,
          spreadX * 0.35,
          compProg,
          baseScale * comp.scale,
          comp.petalCount,
          false,
          bass,
          sway,
          th
        );
      }

      for (const edge of EDGE_BLOOMS) {
        const edgeProg = Math.max(0.18, rangeProgress(songProgress, edge.startAt, edge.endAt));
        const sway = rm ? 0 : Math.sin(t * 0.75 + edge.swayPhase) * 6;
        drawStemAndFlower(
          ctx,
          sprites,
          edge.baseX(w),
          edge.baseY(h),
          edge.tipX(w),
          edge.tipY(h),
          edge.curveX,
          edgeProg,
          baseScale * edge.scale,
          edge.petalCount,
          false,
          bass,
          sway,
          th
        );
      }

      const mainSway = rm ? 0 : Math.sin(t * 0.7) * 7;
      drawStemAndFlower(
        ctx,
        sprites,
        centerX,
        baseY,
        centerX,
        centerY,
        -18,
        mainProgress,
        baseScale,
        6,
        true,
        bass,
        mainSway,
        th
      );

      if (!rm) {
        drawDriftingPetals(ctx, sprites.mid, w, h, t, songProgress);
      }
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const w = window.innerWidth;
      const h = window.innerHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawFrame();
    };

    resize();
    window.addEventListener('resize', resize);

    let rafId = 0;
    let lastDraw = 0;
    const loop = (now: number) => {
      if (stateRef.current.isPlaying || now - lastDraw > 120) {
        drawFrame();
        lastDraw = now;
      }
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return <canvas ref={canvasRef} className="flower-canvas" aria-hidden="true" />;
}
