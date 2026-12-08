import type { LyricLine } from '../types/lyrics';

export const RIBBON_EXIT_DURATION = 1.5;
export const WORD_BLOOM_DURATION = 0.42;
export const RIBBON_VIEW_W = 1000;
export const RIBBON_VIEW_H = 220;

export interface WordNode {
  text: string;
  startTime: number;
  endTime: number;
  baseX: number;
  baseY: number;
  phase: number;
  floatAmpX: number;
  floatAmpY: number;
  tiltDeg: number;
}

export function easeOutCubic(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return 1 - Math.pow(1 - c, 3);
}

export function easeOutBack(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  const c1 = 1.4;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(c - 1, 3) + c1 * Math.pow(c - 1, 2);
}

function hashWord(str: string, idx: number): number {
  let h = 2166136261 ^ idx;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

function buildWordNodes(line: LyricLine): { nodes: WordNode[]; densityScale: number } {
  let rawWords: { text: string; startTime: number; endTime: number }[] = [];

  if (line.words && line.words.length > 0) {
    rawWords = line.words
      .map((w) => ({
        text: w.text.trim(),
        startTime: w.startTime,
        endTime: w.endTime,
      }))
      .filter((w) => w.text.length > 0);
  } else {
    const parts = line.text.trim().split(/\s+/).filter(Boolean);
    const totalChars = parts.reduce((acc, p) => acc + p.length, 0) || 1;
    const lineSpan = Math.max(0.7, line.endTime - line.startTime);
    const typingWindow = Math.min(lineSpan * 0.74, Math.max(1.1, totalChars * 0.055));

    let cursor = line.startTime;
    rawWords = parts.map((word) => {
      const share = (word.length / totalChars) * typingWindow;
      const startTime = cursor;
      const endTime = cursor + Math.max(0.14, share);
      cursor = endTime;
      return { text: word, startTime, endTime };
    });
  }

  const count = rawWords.length;
  if (count === 0) return { nodes: [], densityScale: 1 };

  const totalChars = rawWords.reduce((sum, w) => sum + w.text.length, 0);
  const useTwoRows = count > 7 || totalChars > 44;
  const densityScale = count > 11 || totalChars > 64 ? 0.78 : useTwoRows ? 0.88 : 1;

  if (!useTwoRows) {
    const padX = count <= 3 ? 220 : count <= 5 ? 140 : 95;
    const spanX = RIBBON_VIEW_W - padX * 2;

    const nodes = rawWords.map((w, idx) => {
      const t = count === 1 ? 0.5 : idx / (count - 1);
      const h = hashWord(w.text, idx);

      const wave = Math.sin(t * Math.PI * 2.2 + h * 1.4) * 32;
      const stepZig = (idx % 2 === 0 ? -1 : 1) * (11 + h * 15);
      const baseX = padX + t * spanX;
      const baseY = Math.max(66, Math.min(RIBBON_VIEW_H - 34, 128 + wave + stepZig));

      return {
        ...w,
        baseX,
        baseY,
        phase: h * Math.PI * 2 + idx * 0.85,
        floatAmpX: 3.5 + h * 3.5,
        floatAmpY: 6.5 + h * 5.5,
        tiltDeg: (h - 0.5) * 4.2,
      };
    });

    return { nodes, densityScale };
  }

  const splitIdx = Math.ceil(count / 2);
  const row1Count = splitIdx;
  const row2Count = count - splitIdx;

  const nodes = rawWords.map((w, idx) => {
    const isRow1 = idx < splitIdx;
    const rowIdx = isRow1 ? idx : idx - splitIdx;
    const rowTotal = isRow1 ? row1Count : row2Count;
    const t = rowTotal <= 1 ? 0.5 : rowIdx / (rowTotal - 1);
    const h = hashWord(w.text, idx);

    const padX = rowTotal <= 4 ? 150 : 95;
    const spanX = RIBBON_VIEW_W - padX * 2;
    const baseX = padX + t * spanX;

    const rowCenterY = isRow1 ? 82 : 172;
    const wave = Math.sin(t * Math.PI * 1.8 + h) * 14;
    const stepZig = (rowIdx % 2 === 0 ? -1 : 1) * (8 + h * 8);
    const baseY = Math.max(54, Math.min(RIBBON_VIEW_H - 22, rowCenterY + wave + stepZig));

    return {
      ...w,
      baseX,
      baseY,
      phase: h * Math.PI * 2 + idx * 0.85,
      floatAmpX: 2.5 + h * 2.5,
      floatAmpY: 4.5 + h * 4,
      tiltDeg: (h - 0.5) * 3.2,
    };
  });

  return { nodes, densityScale };
}

const wordNodeCache = new Map<string, { nodes: WordNode[]; densityScale: number }>();

export function getWordNodesCached(line: LyricLine): {
  nodes: WordNode[];
  densityScale: number;
} {
  const key = `${line.id}:${line.startTime}:${line.endTime}:${line.text}`;
  const cached = wordNodeCache.get(key);
  if (cached) return cached;
  const built = buildWordNodes(line);
  if (wordNodeCache.size > 60) {
    wordNodeCache.clear();
  }
  wordNodeCache.set(key, built);
  return built;
}

export function getAnimatedPoint(
  node: WordNode,
  clockTime: number,
  reducedMotion: boolean
): { x: number; y: number } {
  if (reducedMotion) {
    return { x: node.baseX, y: node.baseY };
  }
  const dx = Math.sin(clockTime * 1.15 + node.phase) * node.floatAmpX;
  const dy = Math.cos(clockTime * 1.45 + node.phase * 1.3) * node.floatAmpY;
  return {
    x: node.baseX + dx,
    y: node.baseY + dy,
  };
}

export function buildSmoothRibbonPath(points: { x: number; y: number }[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) {
    return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  }

  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const cx1 = p0.x + (p1.x - p0.x) * 0.48;
    const cy1 = p0.y;
    const cx2 = p0.x + (p1.x - p0.x) * 0.52;
    const cy2 = p1.y;
    d += ` C ${cx1.toFixed(1)} ${cy1.toFixed(1)}, ${cx2.toFixed(1)} ${cy2.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  return d;
}
