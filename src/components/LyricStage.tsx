import type { LyricLine } from '../types/lyrics';

interface LyricStageProps {
  lines: LyricLine[];
  currentTime: number;
  offsetSec?: number;
  isPlaying: boolean;
  reducedMotion: boolean;
}

const EXIT_DURATION = 1.5;
const WORD_BLOOM_DURATION = 0.42;
const VIEW_W = 1000;
const VIEW_H = 220;

interface WordNode {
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

function easeOutCubic(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return 1 - Math.pow(1 - c, 3);
}

function easeOutBack(t: number): number {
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
    const spanX = VIEW_W - padX * 2;

    const nodes = rawWords.map((w, idx) => {
      const t = count === 1 ? 0.5 : idx / (count - 1);
      const h = hashWord(w.text, idx);

      const wave = Math.sin(t * Math.PI * 2.2 + h * 1.4) * 32;
      const stepZig = (idx % 2 === 0 ? -1 : 1) * (11 + h * 15);
      const baseX = padX + t * spanX;
      const baseY = Math.max(66, Math.min(VIEW_H - 34, 128 + wave + stepZig));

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

  // Two-tier staggered constellation for dense lines so words never crowd on phones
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
    const spanX = VIEW_W - padX * 2;
    const baseX = padX + t * spanX;

    const rowCenterY = isRow1 ? 82 : 172;
    const wave = Math.sin(t * Math.PI * 1.8 + h) * 14;
    const stepZig = (rowIdx % 2 === 0 ? -1 : 1) * (8 + h * 8);
    const baseY = Math.max(54, Math.min(VIEW_H - 22, rowCenterY + wave + stepZig));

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

function getAnimatedPoint(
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

function buildSmoothRibbonPath(points: { x: number; y: number }[]): string {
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

const wordNodeCache = new Map<string, { nodes: WordNode[]; densityScale: number }>();

function getWordNodesCached(line: LyricLine): { nodes: WordNode[]; densityScale: number } {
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

function renderConstellation(
  line: LyricLine,
  clockTime: number,
  reducedMotion: boolean,
  exitProgress = 0
) {
  const { nodes, densityScale } = getWordNodesCached(line);
  if (nodes.length === 0) return null;

  const isExiting = exitProgress > 0;
  const exitEased = easeOutCubic(exitProgress);

  // Compute animated coordinates for every word
  const coords = nodes.map((n) => getAnimatedPoint(n, clockTime, reducedMotion));

  // Build progressive ribbon points up to the current playback time
  const visiblePoints: { x: number; y: number }[] = [];
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    const pt = coords[i];
    if (clockTime >= node.startTime) {
      visiblePoints.push(pt);
      // If next word hasn't started yet, interpolate the ribbon's leading tip toward it!
      if (i + 1 < nodes.length && clockTime < nodes[i + 1].startTime) {
        const nextNode = nodes[i + 1];
        const nextPt = coords[i + 1];
        const segDur = Math.max(0.08, nextNode.startTime - node.startTime);
        const segP = easeOutCubic((clockTime - node.startTime) / segDur);
        visiblePoints.push({
          x: pt.x + (nextPt.x - pt.x) * segP,
          y: pt.y + (nextPt.y - pt.y) * segP,
        });
      }
    }
  }

  const ribbonPath = buildSmoothRibbonPath(visiblePoints);
  const tipPoint =
    visiblePoints.length > 0 ? visiblePoints[visiblePoints.length - 1] : null;

  const containerStyle = {
    ['--word-scale' as string]: densityScale,
    ...(isExiting
      ? reducedMotion
        ? { opacity: 1 - exitEased }
        : {
            opacity: 1 - exitEased,
            transform: `translate3d(0, ${(-exitEased * 44).toFixed(1)}px, 0) scale(${(
              1 +
              exitEased * 0.04
            ).toFixed(3)})`,
          }
      : {}),
  } as React.CSSProperties;

  return (
    <div
      key={`${isExiting ? 'exit' : 'active'}-${line.id}`}
      className={`constellation-line ${isExiting ? 'is-exiting' : 'is-active'}`}
      style={containerStyle}
    >
      {/* Golden Ribbon Line-Graph SVG */}
      <svg
        className="ribbon-svg"
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`goldGrad-${line.id}`} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#d49b4b" stopOpacity="0.55" />
            <stop offset="45%" stopColor="#f9df9f" stopOpacity="0.95" />
            <stop offset="85%" stopColor="#fff3d1" stopOpacity="1" />
            <stop offset="100%" stopColor="#eab8c2" stopOpacity="0.9" />
          </linearGradient>
        </defs>

        {ribbonPath && (
          <>
            {/* Layered GPU-friendly golden aura (no CPU feGaussianBlur) */}
            <path
              d={ribbonPath}
              fill="none"
              stroke={`url(#goldGrad-${line.id})`}
              strokeWidth="11"
              strokeLinecap="round"
              opacity="0.12"
            />
            <path
              d={ribbonPath}
              fill="none"
              stroke={`url(#goldGrad-${line.id})`}
              strokeWidth="5.2"
              strokeLinecap="round"
              opacity="0.24"
            />
            {/* Core luminous golden ribbon */}
            <path
              d={ribbonPath}
              fill="none"
              stroke={`url(#goldGrad-${line.id})`}
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          </>
        )}

        {/* Word anchor nodes along the line graph */}
        {nodes.map((node, idx) => {
          const p = Math.min(1, Math.max(0, (clockTime - node.startTime) / WORD_BLOOM_DURATION));
          if (p <= 0) return null;
          const pt = coords[idx];
          const r = 3.2 + (1 - p) * 2.5;
          return (
            <g key={`dot-${idx}`}>
              <circle
                cx={pt.x}
                cy={pt.y}
                r={r * 2.6}
                fill="#f9df9f"
                opacity={0.22 * p}
              />
              <circle
                cx={pt.x}
                cy={pt.y}
                r={r}
                fill="#fff5dc"
                opacity={0.95 * p}
              />
            </g>
          );
        })}

        {/* Traveling comet spark at the leading tip of the ribbon */}
        {!isExiting && tipPoint && (
          <g>
            <circle cx={tipPoint.x} cy={tipPoint.y} r="10" fill="#f9df9f" opacity="0.28" />
            <circle cx={tipPoint.x} cy={tipPoint.y} r="3.6" fill="#ffffff" opacity="0.98" />
          </g>
        )}
      </svg>

      {/* Floating Word Nodes */}
      <div className="constellation-words">
        {nodes.map((node, idx) => {
          const rawP = (clockTime - node.startTime) / WORD_BLOOM_DURATION;
          if (rawP <= 0) return null;

          const p = Math.min(1, rawP);
          const e = reducedMotion ? p : easeOutBack(p);
          const pt = coords[idx];
          const leftPct = (pt.x / VIEW_W) * 100;
          const topPct = (pt.y / VIEW_H) * 100;
          const yLift = reducedMotion ? 0 : (1 - e) * 16;

          return (
            <span
              key={`word-${idx}`}
              className={`constellation-word ${p < 1 ? 'is-entering' : 'is-floating'}`}
              style={{
                left: `${leftPct.toFixed(2)}%`,
                top: `${topPct.toFixed(2)}%`,
                opacity: Math.min(1, p * 1.35),
                transform: `translate3d(-50%, calc(-100% - 12px + ${yLift.toFixed(1)}px), 0) scale(${(
                  0.84 +
                  e * 0.16
                ).toFixed(3)}) rotate(${reducedMotion ? 0 : node.tiltDeg.toFixed(2)}deg)`,
              }}
            >
              {node.text}
            </span>
          );
        })}
      </div>
    </div>
  );
}

export function LyricStage({
  lines,
  currentTime,
  offsetSec = 0,
  isPlaying,
  reducedMotion,
}: LyricStageProps) {
  if (lines.length === 0) {
    return null;
  }

  const clockTime = currentTime + offsetSec;

  let activeLine: LyricLine | null = null;
  let nextLyricStart: number | null = null;
  const exitingLines: { line: LyricLine; progress: number }[] = [];

  for (const line of lines) {
    if (line.isInstrumental || !line.text) continue;

    if (clockTime >= line.startTime && clockTime < line.endTime) {
      activeLine = line;
    } else if (clockTime >= line.endTime && clockTime < line.endTime + EXIT_DURATION) {
      exitingLines.push({
        line,
        progress: (clockTime - line.endTime) / EXIT_DURATION,
      });
    } else if (line.startTime > clockTime && nextLyricStart === null) {
      nextLyricStart = line.startTime;
    }
  }

  const lastExiting = exitingLines.length > 0 ? exitingLines[exitingLines.length - 1] : null;

  if (!activeLine && !lastExiting) {
    if (!isPlaying) {
      return <div className="lyric-stage" aria-live="polite" />;
    }

    const timeUntilNext = nextLyricStart !== null ? nextLyricStart - clockTime : 99;
    const preFade = timeUntilNext < 0.7 ? Math.max(0, timeUntilNext / 0.7) : 1;

    return (
      <div className="lyric-stage" aria-live="polite">
        <div className="instrumental-pill" style={{ opacity: preFade }}>
          <span className="instrumental-bars" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </span>
          <span className="instrumental-label">Instrumental</span>
        </div>
      </div>
    );
  }

  return (
    <div className="lyric-stage lyric-stage-constellation" aria-live="polite">
      {lastExiting &&
        renderConstellation(lastExiting.line, clockTime, reducedMotion, lastExiting.progress)}
      {activeLine && renderConstellation(activeLine, clockTime, reducedMotion, 0)}
    </div>
  );
}
