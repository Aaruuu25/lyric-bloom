import { memo, useEffect, useRef } from 'react';
import type { FlowerSpeciesId, MoodTheme } from '../types/theme';

interface FlowerCanvasProps {
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  hasMedia: boolean;
  theme: MoodTheme;
  flowerId: FlowerSpeciesId;
  reducedMotion: boolean;
  sampleBass: (clockTime: number) => number;
  burstRef?: React.MutableRefObject<((x: number, y: number) => void) | null>;
}

interface TouchRipple {
  x: number;
  y: number;
  bornAt: number;
}

interface BurstPetal {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vRot: number;
  size: number;
  bornAt: number;
}

interface CompanionSpec {
  offsetXFactor: number;
  tipYFactor: number;
  scale: number;
  startAt: number;
  endAt: number;
  swayPhase: number;
}

const COMPANIONS: CompanionSpec[] = [
  { offsetXFactor: -0.17, tipYFactor: 0.56, scale: 0.52, startAt: 0.18, endAt: 0.56, swayPhase: 1.1 },
  { offsetXFactor: 0.18, tipYFactor: 0.51, scale: 0.58, startAt: 0.28, endAt: 0.66, swayPhase: 2.4 },
  { offsetXFactor: -0.10, tipYFactor: 0.36, scale: 0.42, startAt: 0.42, endAt: 0.78, swayPhase: 3.7 },
  { offsetXFactor: 0.11, tipYFactor: 0.64, scale: 0.44, startAt: 0.52, endAt: 0.86, swayPhase: 4.9 },
  { offsetXFactor: -0.24, tipYFactor: 0.44, scale: 0.38, startAt: 0.34, endAt: 0.72, swayPhase: 5.5 },
  { offsetXFactor: 0.25, tipYFactor: 0.39, scale: 0.40, startAt: 0.48, endAt: 0.84, swayPhase: 0.6 },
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
}

const EDGE_BLOOMS: EdgeBloomSpec[] = [
  { baseX: () => 18, baseY: () => 0, tipX: (w) => Math.min(w * 0.24, 305), tipY: () => 68, curveX: 45, scale: 0.42, startAt: 0.04, endAt: 0.45, swayPhase: 0.9 },
  { baseX: () => 0, baseY: () => 74, tipX: () => 54, tipY: () => 126, curveX: -14, scale: 0.36, startAt: 0.12, endAt: 0.55, swayPhase: 2.1 },
  { baseX: (w) => w - 16, baseY: () => 0, tipX: (w) => w - Math.min(w * 0.12, 120), tipY: () => 92, curveX: -32, scale: 0.46, startAt: 0.16, endAt: 0.58, swayPhase: 3.3 },
  { baseX: (w) => w, baseY: () => 38, tipX: (w) => w - Math.min(w * 0.06, 58), tipY: () => 142, curveX: 16, scale: 0.34, startAt: 0.3, endAt: 0.72, swayPhase: 4.2 },
  { baseX: (w) => Math.max(12, w * 0.03), baseY: (h) => h, tipX: (w) => Math.max(46, w * 0.09), tipY: (h) => h * 0.74, curveX: -24, scale: 0.48, startAt: 0.08, endAt: 0.52, swayPhase: 1.7 },
  { baseX: (w) => Math.max(24, w * 0.06), baseY: (h) => h, tipX: (w) => Math.max(82, w * 0.15), tipY: (h) => h * 0.84, curveX: 18, scale: 0.36, startAt: 0.26, endAt: 0.68, swayPhase: 5.1 },
  { baseX: (w) => Math.min(w - 12, w * 0.97), baseY: (h) => h, tipX: (w) => Math.min(w - 46, w * 0.91), tipY: (h) => h * 0.73, curveX: 24, scale: 0.5, startAt: 0.1, endAt: 0.54, swayPhase: 2.9 },
  { baseX: (w) => Math.min(w - 24, w * 0.94), baseY: (h) => h, tipX: (w) => Math.min(w - 82, w * 0.85), tipY: (h) => h * 0.83, curveX: -18, scale: 0.36, startAt: 0.32, endAt: 0.74, swayPhase: 4.5 },
];

type PetalShape = 'broad' | 'cupped' | 'tulip' | 'notched' | 'slender' | 'star';

interface PetalSprites {
  outer: HTMLCanvasElement;
  mid: HTMLCanvasElement;
  inner: HTMLCanvasElement;
  leaf: HTMLCanvasElement;
}

const SPRITE_W = 92;
const SPRITE_H = 132;

function getPetalShapeForSpecies(species: FlowerSpeciesId): PetalShape {
  switch (species) {
    case 'rose-up':
    case 'peony':
      return 'cupped';
    case 'tulip':
    case 'bellflower':
      return 'tulip';
    case 'sakura':
      return 'notched';
    case 'sunflower':
    case 'daisy':
    case 'dahlia':
      return 'slender';
    case 'lily':
      return 'star';
    default:
      return 'broad';
  }
}

function createPetalSprite(colors: [string, string], shape: PetalShape): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = SPRITE_W;
  c.height = SPRITE_H;
  const g = c.getContext('2d');
  if (!g) return c;

  const cx = SPRITE_W / 2;
  const baseY = SPRITE_H - 6;
  const len = 114;

  g.translate(cx, baseY);

  const grad = g.createLinearGradient(0, 0, 0, -len);
  grad.addColorStop(0, colors[0]);
  grad.addColorStop(1, colors[1]);

  g.beginPath();
  g.moveTo(0, 0);

  if (shape === 'cupped') {
    const w = 40;
    g.bezierCurveTo(-w, -len * 0.25, -w * 1.02, -len * 0.88, 0, -len * 0.96);
    g.bezierCurveTo(w * 1.02, -len * 0.88, w, -len * 0.25, 0, 0);
  } else if (shape === 'tulip') {
    const w = 36;
    g.bezierCurveTo(-w * 1.08, -len * 0.35, -w * 0.72, -len * 0.88, 0, -len);
    g.bezierCurveTo(w * 0.72, -len * 0.88, w * 1.08, -len * 0.35, 0, 0);
  } else if (shape === 'notched') {
    const w = 38;
    g.bezierCurveTo(-w * 0.95, -len * 0.36, -w * 0.95, -len * 0.88, -10, -len);
    g.lineTo(0, -len * 0.86);
    g.lineTo(10, -len);
    g.bezierCurveTo(w * 0.95, -len * 0.88, w * 0.95, -len * 0.36, 0, 0);
  } else if (shape === 'slender') {
    const w = 17;
    g.bezierCurveTo(-w, -len * 0.28, -w * 0.75, -len * 0.78, 0, -len);
    g.bezierCurveTo(w * 0.75, -len * 0.78, w, -len * 0.28, 0, 0);
  } else if (shape === 'star') {
    const w = 26;
    g.bezierCurveTo(-w * 1.1, -len * 0.25, -w * 0.45, -len * 0.75, 0, -len * 1.04);
    g.bezierCurveTo(w * 0.45, -len * 0.75, w * 1.1, -len * 0.25, 0, 0);
  } else {
    const w = 36;
    g.bezierCurveTo(-w, -len * 0.32, -w * 0.85, -len * 0.82, 0, -len);
    g.bezierCurveTo(w * 0.85, -len * 0.82, w, -len * 0.32, 0, 0);
  }

  g.closePath();
  g.fillStyle = grad;
  g.fill();

  g.strokeStyle = 'rgba(255, 248, 240, 0.16)';
  g.lineWidth = 1.2;
  g.stroke();

  g.beginPath();
  g.moveTo(0, -len * 0.12);
  g.lineTo(0, -len * 0.76);
  g.strokeStyle = 'rgba(255, 250, 245, 0.13)';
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
  const scaleY = length / 114;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.scale(scaleX, scaleY);
  ctx.drawImage(sprite, -SPRITE_W / 2, -(SPRITE_H - 6));
  ctx.restore();
}

function drawRing(
  ctx: CanvasRenderingContext2D,
  sprite: HTMLCanvasElement,
  count: number,
  length: number,
  width: number,
  open: number,
  alpha: number,
  angleOffset = 0,
  arcSpan = Math.PI * 2,
  arcCenter = 0
) {
  if (open <= 0.01) return;
  for (let i = 0; i < count; i++) {
    const frac = arcSpan >= Math.PI * 1.99 ? i / count : count === 1 ? 0.5 : i / (count - 1) - 0.5;
    const baseAngle =
      arcSpan >= Math.PI * 1.99
        ? frac * Math.PI * 2 + angleOffset
        : arcCenter + frac * arcSpan + angleOffset;
    const angle =
      arcSpan >= Math.PI * 1.99
        ? baseAngle * (0.25 + open * 0.75)
        : baseAngle * (0.2 + open * 0.8);
    ctx.save();
    ctx.rotate(angle);
    blitPetal(ctx, sprite, length, width, open, alpha);
    ctx.restore();
  }
}

function drawFlowerHead(
  ctx: CanvasRenderingContext2D,
  species: FlowerSpeciesId,
  sprites: PetalSprites,
  flowerProgress: number,
  isMain: boolean,
  bass: number,
  swayOffset: number,
  theme: MoodTheme
) {
  const budGrow = easeOutCubic(rangeProgress(flowerProgress, 0.16, 0.34));
  if (budGrow <= 0.02) return;

  const outerOpen = easeInOutSine(rangeProgress(flowerProgress, 0.24, 0.62));
  const midOpen = easeInOutSine(rangeProgress(flowerProgress, 0.42, 0.78));
  const innerOpen = easeInOutSine(rangeProgress(flowerProgress, 0.60, 0.92));
  const stamenOpen = easeOutCubic(rangeProgress(flowerProgress, 0.5, 0.9));
  const s = isMain ? 1 : 0.74;

  // Initial bud silhouette
  const budFade = 1 - rangeProgress(flowerProgress, 0.35, 0.58) * 0.7;
  if (budFade > 0.05) {
    blitPetal(ctx, sprites.outer, 28 * budGrow * s, 14 * budGrow * s, 0.15, budFade * 0.88);
  }

  switch (species) {
    case 'rose-up': {
      // Cupped upward-facing rose with layered overlapping spiral
      drawRing(ctx, sprites.outer, 5, 68 * s * (0.35 + outerOpen * 0.65), 34 * s, outerOpen, 0.88, swayOffset * 0.003, 1.85, 0);
      drawRing(ctx, sprites.mid, 5, 56 * s * (0.35 + midOpen * 0.65), 30 * s, midOpen, 0.94, 0, 1.15, 0);
      drawRing(ctx, sprites.inner, 3, 42 * s * (0.35 + innerOpen * 0.65), 24 * s, innerOpen, 0.98, 0, 0.58, 0);
      break;
    }
    case 'tulip': {
      // Upright Dutch tulip goblet
      drawRing(ctx, sprites.outer, 3, 76 * s * (0.4 + outerOpen * 0.6), 34 * s, outerOpen, 0.9, 0, 0.72, 0);
      drawRing(ctx, sprites.mid, 2, 70 * s * (0.4 + midOpen * 0.6), 30 * s, midOpen, 0.95, 0, 0.34, 0);
      if (innerOpen > 0.05) {
        blitPetal(ctx, sprites.inner, 58 * s * innerOpen, 22 * s, innerOpen, 0.82);
      }
      break;
    }
    case 'bellflower': {
      // Graceful nodding bell-shaped bloom
      ctx.save();
      ctx.rotate(0.45);
      drawRing(ctx, sprites.outer, 4, 66 * s * (0.4 + outerOpen * 0.6), 28 * s, outerOpen, 0.9, 0, 1.05, 0);
      drawRing(ctx, sprites.inner, 3, 52 * s * (0.4 + midOpen * 0.6), 22 * s, midOpen, 0.92, 0, 0.55, 0);
      ctx.restore();
      break;
    }
    case 'sunflower': {
      // Bold golden-rayed ring + dark textured seed disc
      drawRing(ctx, sprites.outer, isMain ? 16 : 12, 74 * s * (0.35 + outerOpen * 0.65), 22 * s, outerOpen, 0.92, 0);
      drawRing(ctx, sprites.mid, isMain ? 14 : 10, 62 * s * (0.35 + midOpen * 0.65), 18 * s, midOpen, 0.92, 0.22);
      if (stamenOpen > 0.02) {
        const discR = (isMain ? 22 : 15) * stamenOpen * (1 + bass * 0.08);
        ctx.beginPath();
        ctx.arc(0, 0, discR, 0, Math.PI * 2);
        ctx.fillStyle = '#2d1a10';
        ctx.fill();
        ctx.strokeStyle = theme.stamenColor;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
      break;
    }
    case 'daisy': {
      drawRing(ctx, sprites.mid, isMain ? 14 : 10, 68 * s * (0.35 + outerOpen * 0.65), 18 * s, outerOpen, 0.92, 0);
      drawRing(ctx, sprites.inner, isMain ? 10 : 8, 52 * s * (0.35 + midOpen * 0.65), 15 * s, midOpen, 0.9, 0.24);
      if (stamenOpen > 0.02) {
        ctx.beginPath();
        ctx.arc(0, 0, (isMain ? 13 : 9) * stamenOpen * (1 + bass * 0.1), 0, Math.PI * 2);
        ctx.fillStyle = theme.stamenColor;
        ctx.fill();
      }
      break;
    }
    case 'sakura': {
      // 5 notched cherry blossom petals + delicate stamens
      drawRing(ctx, sprites.mid, 5, 68 * s * (0.35 + outerOpen * 0.65), 34 * s, outerOpen, 0.92, swayOffset * 0.004);
      drawRing(ctx, sprites.inner, 5, 44 * s * (0.3 + midOpen * 0.7), 22 * s, midOpen, 0.85, Math.PI / 5);
      if (stamenOpen > 0.02) {
        ctx.strokeStyle = theme.stamenColor;
        ctx.fillStyle = theme.stamenColor;
        ctx.lineWidth = 1;
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2;
          const r = 14 * s * stamenOpen * (1 + bass * 0.15);
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(Math.cos(a) * r, Math.sin(a) * r, 1.6, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      break;
    }
    case 'lily': {
      // 6 long swept star petals + long protruding stamens
      drawRing(ctx, sprites.outer, 3, 82 * s * (0.35 + outerOpen * 0.65), 26 * s, outerOpen, 0.9, 0);
      drawRing(ctx, sprites.inner, 3, 76 * s * (0.35 + midOpen * 0.65), 24 * s, midOpen, 0.95, Math.PI / 3);
      if (stamenOpen > 0.02) {
        ctx.strokeStyle = theme.stamenColor;
        ctx.fillStyle = theme.stamenColor;
        ctx.lineWidth = 1.2;
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2 + 0.25;
          const r = 24 * s * stamenOpen * (1 + bass * 0.15);
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.quadraticCurveTo(Math.cos(a) * r * 0.6, Math.sin(a) * r * 0.6 - 5, Math.cos(a) * r, Math.sin(a) * r);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(Math.cos(a) * r, Math.sin(a) * r, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      break;
    }
    case 'peony': {
      drawRing(ctx, sprites.outer, 8, 72 * s * (0.35 + outerOpen * 0.65), 34 * s, outerOpen, 0.86, 0);
      drawRing(ctx, sprites.mid, 8, 56 * s * (0.35 + midOpen * 0.65), 28 * s, midOpen, 0.92, 0.38);
      drawRing(ctx, sprites.inner, 6, 38 * s * (0.35 + innerOpen * 0.65), 22 * s, innerOpen, 0.96, 0.18);
      break;
    }
    case 'dahlia': {
      drawRing(ctx, sprites.outer, isMain ? 12 : 8, 74 * s * (0.35 + outerOpen * 0.65), 24 * s, outerOpen, 0.88, 0);
      drawRing(ctx, sprites.mid, isMain ? 10 : 7, 56 * s * (0.35 + midOpen * 0.65), 20 * s, midOpen, 0.92, 0.26);
      drawRing(ctx, sprites.inner, isMain ? 8 : 6, 38 * s * (0.35 + innerOpen * 0.65), 16 * s, innerOpen, 0.96, 0.12);
      break;
    }
    case 'orchid': {
      // 3 outer sepals + 2 wide lateral wings + sculpted lip
      drawRing(ctx, sprites.outer, 3, 70 * s * (0.4 + outerOpen * 0.6), 24 * s, outerOpen, 0.88, 0, 2.2, 0);
      drawRing(ctx, sprites.mid, 2, 62 * s * (0.4 + midOpen * 0.6), 34 * s, midOpen, 0.94, 0, 1.35, 0);
      if (innerOpen > 0.05) {
        ctx.save();
        ctx.rotate(Math.PI);
        blitPetal(ctx, sprites.inner, 36 * s * innerOpen, 28 * s, innerOpen, 0.98);
        ctx.restore();
      }
      break;
    }
    case 'hibiscus': {
      drawRing(ctx, sprites.outer, 5, 76 * s * (0.35 + outerOpen * 0.65), 38 * s, outerOpen, 0.9, 0);
      drawRing(ctx, sprites.mid, 5, 52 * s * (0.35 + midOpen * 0.65), 26 * s, midOpen, 0.85, Math.PI / 5);
      if (stamenOpen > 0.02) {
        const colLen = 36 * s * stamenOpen * (1 + bass * 0.1);
        ctx.strokeStyle = theme.stamenColor;
        ctx.fillStyle = theme.stamenColor;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, -colLen);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, -colLen, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'lotus':
    default: {
      drawRing(ctx, sprites.outer, 6, 76 * s * (0.35 + outerOpen * 0.65), 30 * s, outerOpen, 0.88, swayOffset * 0.004);
      drawRing(ctx, sprites.mid, 7, 58 * s * (0.3 + midOpen * 0.7), 24 * s, midOpen, 0.92, 0.45);
      drawRing(ctx, sprites.inner, isMain ? 6 : 4, 38 * s * (0.3 + innerOpen * 0.7), 16 * s, innerOpen, 0.95, 0.25);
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
      break;
    }
  }
}

function drawStemAndFlower(
  ctx: CanvasRenderingContext2D,
  species: FlowerSpeciesId,
  sprites: PetalSprites,
  baseX: number,
  baseY: number,
  tipX: number,
  tipY: number,
  curveOffsetX: number,
  flowerProgress: number,
  headScale: number,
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

  const [hx, hy] = headPos;
  const bassScale = 1 + bass * (isMain ? 0.085 : 0.06);

  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(swayOffset * 0.004);
  ctx.scale(headScale * bassScale, headScale * bassScale);
  drawFlowerHead(ctx, species, sprites, flowerProgress, isMain, bass, swayOffset, theme);
  ctx.restore();
}

function drawBassHalos(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  centerY: number,
  clockTime: number,
  songProgress: number,
  bass: number,
  baseScale: number,
  stamenColor: string
) {
  if (songProgress < 0.14) return;
  ctx.save();
  ctx.strokeStyle = stamenColor;
  for (let i = 0; i < 2; i++) {
    const phase = (clockTime * 0.35 + i * 0.5) % 1;
    const radius = (52 + phase * 115 + bass * 26) * baseScale;
    const alpha = Math.sin(phase * Math.PI) * (0.07 + bass * 0.14);
    ctx.globalAlpha = alpha;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawAmbientBokeh(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  clockTime: number,
  bass: number,
  auraRgba: string
) {
  ctx.save();
  ctx.fillStyle = auraRgba;
  for (let i = 0; i < 6; i++) {
    const x = w * (0.12 + ((i * 0.17) % 0.78)) + Math.sin(clockTime * 0.25 + i * 1.9) * 32;
    const y = h * (0.18 + ((i * 0.23) % 0.65)) + Math.cos(clockTime * 0.22 + i * 1.3) * 24;
    const r = (26 + (i % 3) * 18) * (1 + bass * 0.12);
    ctx.globalAlpha = 0.22 + 0.14 * Math.sin(clockTime * 0.6 + i);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawFireflies(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  clockTime: number,
  songProgress: number,
  bass: number,
  stamenColor: string
) {
  if (songProgress < 0.12) return;
  const count = Math.min(16, 6 + Math.floor(songProgress * 10));
  ctx.save();
  ctx.fillStyle = stamenColor;
  for (let i = 0; i < count; i++) {
    const cycle = 9 + (i % 5) * 2.2;
    const t = ((clockTime + i * 1.37) % cycle) / cycle;
    const x =
      w * (0.14 + ((i * 0.19) % 0.72)) + Math.sin(clockTime * 0.7 + i * 2.1) * 24;
    const y = h * (0.82 - t * 0.64) + Math.cos(clockTime * 0.9 + i) * 10;
    const twinkle = 0.25 + 0.75 * Math.abs(Math.sin(clockTime * 1.8 + i * 1.4));
    const alpha = Math.sin(t * Math.PI) * twinkle * (0.35 + bass * 0.45);
    const r = (1.2 + (i % 3) * 0.6) * (1 + bass * 0.35);

    ctx.globalAlpha = Math.min(0.85, alpha);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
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

export const FlowerCanvas = memo(function FlowerCanvas({
  currentTime,
  duration,
  isPlaying,
  hasMedia,
  theme,
  flowerId,
  reducedMotion,
  sampleBass,
  burstRef,
}: FlowerCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const spritesRef = useRef<{ key: string; sprites: PetalSprites } | null>(null);
  const ripplesRef = useRef<TouchRipple[]>([]);
  const burstPetalsRef = useRef<BurstPetal[]>([]);
  const stateRef = useRef({
    currentTime,
    duration,
    isPlaying,
    hasMedia,
    theme,
    flowerId,
    reducedMotion,
    sampleBass,
  });
  stateRef.current = {
    currentTime,
    duration,
    isPlaying,
    hasMedia,
    theme,
    flowerId,
    reducedMotion,
    sampleBass,
  };

  useEffect(() => {
    if (!burstRef) return;
    burstRef.current = (x: number, y: number) => {
      const now = performance.now() / 1000;
      ripplesRef.current.push({ x, y, bornAt: now });
      if (ripplesRef.current.length > 10) ripplesRef.current.shift();

      if (!stateRef.current.reducedMotion) {
        for (let i = 0; i < 8; i++) {
          const angle = (i / 8) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
          const speed = 38 + Math.random() * 54;
          burstPetalsRef.current.push({
            x,
            y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed - 24,
            rot: Math.random() * Math.PI * 2,
            vRot: (Math.random() - 0.5) * 4.5,
            size: 13 + Math.random() * 7,
            bornAt: now,
          });
        }
        if (burstPetalsRef.current.length > 48) {
          burstPetalsRef.current.splice(0, burstPetalsRef.current.length - 48);
        }
      }
    };
    return () => {
      burstRef.current = null;
    };
  }, [burstRef]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const getSprites = (th: MoodTheme, sp: FlowerSpeciesId): PetalSprites => {
      const shape = getPetalShapeForSpecies(sp);
      const key = `${th.id}:${th.swatch}:${shape}`;
      if (spritesRef.current?.key === key) {
        return spritesRef.current.sprites;
      }
      const sprites: PetalSprites = {
        outer: createPetalSprite(th.outerPetal, shape),
        mid: createPetalSprite(th.midPetal, shape),
        inner: createPetalSprite(th.innerPetal, shape),
        leaf: createLeafSprite(th.leafColor),
      };
      spritesRef.current = { key, sprites };
      return sprites;
    };

    const drawFrame = () => {
      const {
        currentTime: t,
        duration: dur,
        hasMedia: hasTrack,
        theme: th,
        flowerId: sp,
        reducedMotion: rm,
        sampleBass: sb,
      } = stateRef.current;

      const w = window.innerWidth;
      const h = window.innerHeight;
      ctx.clearRect(0, 0, w, h);

      const sprites = getSprites(th, sp);
      // Properly bloomed flower on the idle welcome screen when no song is loaded yet
      const songProgress = !hasTrack ? 1 : dur > 0 ? clamp01(t / dur) : 0.35;
      const mainProgress = Math.max(0.16, songProgress);
      const animClock = hasTrack ? t : performance.now() / 1000;
      const bass = rm ? 0 : sb(animClock);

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

      if (!rm) {
        drawAmbientBokeh(ctx, w, h, animClock, bass, th.auraRgba);
        drawBassHalos(ctx, centerX, centerY, animClock, songProgress, bass, baseScale, th.stamenColor);
      }

      for (const comp of COMPANIONS) {
        const compProg = rangeProgress(songProgress, comp.startAt, comp.endAt);
        if (compProg <= 0.01) continue;
        const sway = rm ? 0 : Math.sin(animClock * 0.85 + comp.swayPhase) * 9;
        const spreadX =
          Math.min(w * Math.abs(comp.offsetXFactor), 185) * Math.sign(comp.offsetXFactor);
        drawStemAndFlower(
          ctx,
          sp,
          sprites,
          centerX + spreadX * 0.25,
          baseY,
          centerX + spreadX,
          h * comp.tipYFactor,
          spreadX * 0.35,
          compProg,
          baseScale * comp.scale,
          false,
          bass,
          sway,
          th
        );
      }

      for (const edge of EDGE_BLOOMS) {
        const edgeProg = Math.max(0.18, rangeProgress(songProgress, edge.startAt, edge.endAt));
        const sway = rm ? 0 : Math.sin(animClock * 0.75 + edge.swayPhase) * 6;
        drawStemAndFlower(
          ctx,
          sp,
          sprites,
          edge.baseX(w),
          edge.baseY(h),
          edge.tipX(w),
          edge.tipY(h),
          edge.curveX,
          edgeProg,
          baseScale * edge.scale,
          false,
          bass,
          sway,
          th
        );
      }

      const mainSway = rm ? 0 : Math.sin(animClock * 0.7) * 7;
      drawStemAndFlower(
        ctx,
        sp,
        sprites,
        centerX,
        baseY,
        centerX,
        centerY,
        -18,
        mainProgress,
        baseScale,
        true,
        bass,
        mainSway,
        th
      );

      if (!rm) {
        drawFireflies(ctx, w, h, animClock, songProgress, bass, th.stamenColor);
        drawDriftingPetals(ctx, sprites.mid, w, h, animClock, songProgress);
      }

      // Draw interactive touch ripples & burst petals
      const realNow = performance.now() / 1000;
      if (ripplesRef.current.length > 0) {
        ctx.save();
        ctx.strokeStyle = th.stamenColor;
        ripplesRef.current = ripplesRef.current.filter((rp) => {
          const age = realNow - rp.bornAt;
          if (age < 0 || age > 1.15) return false;
          const p = age / 1.15;
          const ease = 1 - Math.pow(1 - p, 3);
          ctx.globalAlpha = (1 - p) * 0.45;
          ctx.lineWidth = 1.6 * (1 - p * 0.5);
          ctx.beginPath();
          ctx.arc(rp.x, rp.y, 12 + ease * 88, 0, Math.PI * 2);
          ctx.stroke();
          return true;
        });
        ctx.restore();
      }

      if (burstPetalsRef.current.length > 0) {
        burstPetalsRef.current = burstPetalsRef.current.filter((bp) => {
          const age = realNow - bp.bornAt;
          if (age < 0 || age > 1.65) return false;
          const p = age / 1.65;
          const px = bp.x + bp.vx * age * 0.85;
          const py = bp.y + bp.vy * age + 28 * age * age;
          const alpha = (1 - p) * 0.78;
          ctx.save();
          ctx.translate(px, py);
          ctx.rotate(bp.rot + bp.vRot * age);
          blitPetal(ctx, sprites.mid, bp.size, bp.size * 0.45, 0.8, alpha);
          ctx.restore();
          return true;
        });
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
      const hasInteractiveFx =
        ripplesRef.current.length > 0 || burstPetalsRef.current.length > 0;
      if (
        stateRef.current.isPlaying ||
        !stateRef.current.hasMedia ||
        hasInteractiveFx ||
        now - lastDraw > 120
      ) {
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
});
