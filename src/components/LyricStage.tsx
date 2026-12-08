import type { LyricLine } from '../types/lyrics';
import {
  buildSmoothRibbonPath,
  easeOutBack,
  easeOutCubic,
  getAnimatedPoint,
  getWordNodesCached,
  RIBBON_EXIT_DURATION,
  RIBBON_VIEW_H,
  RIBBON_VIEW_W,
  WORD_BLOOM_DURATION,
} from '../utils/ribbonMath';

export type LyricPosition = 'lower' | 'center' | 'notch';

interface LyricStageProps {
  lines: LyricLine[];
  currentTime: number;
  offsetSec?: number;
  isPlaying: boolean;
  reducedMotion: boolean;
  position?: LyricPosition;
  coverUrl?: string | null;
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
  const coords = nodes.map((n) => getAnimatedPoint(n, clockTime, reducedMotion));

  const visiblePoints: { x: number; y: number }[] = [];
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    const pt = coords[i];
    if (clockTime >= node.startTime) {
      visiblePoints.push(pt);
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
      <svg
        className="ribbon-svg"
        viewBox={`0 0 ${RIBBON_VIEW_W} ${RIBBON_VIEW_H}`}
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
            <path
              d={ribbonPath}
              fill="none"
              stroke={`url(#goldGrad-${line.id})`}
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          </>
        )}

        {nodes.map((node, idx) => {
          const p = Math.min(1, Math.max(0, (clockTime - node.startTime) / WORD_BLOOM_DURATION));
          if (p <= 0) return null;
          const pt = coords[idx];
          const r = 3.2 + (1 - p) * 2.5;
          return (
            <g key={`dot-${idx}`}>
              <circle cx={pt.x} cy={pt.y} r={r * 2.6} fill="#f9df9f" opacity={0.22 * p} />
              <circle cx={pt.x} cy={pt.y} r={r} fill="#fff5dc" opacity={0.95 * p} />
            </g>
          );
        })}

        {!isExiting && tipPoint && (
          <g>
            <circle cx={tipPoint.x} cy={tipPoint.y} r="10" fill="#f9df9f" opacity="0.28" />
            <circle cx={tipPoint.x} cy={tipPoint.y} r="3.6" fill="#ffffff" opacity="0.98" />
          </g>
        )}
      </svg>

      <div className="constellation-words">
        {nodes.map((node, idx) => {
          const rawP = (clockTime - node.startTime) / WORD_BLOOM_DURATION;
          if (rawP <= 0) return null;

          const p = Math.min(1, rawP);
          const e = reducedMotion ? p : easeOutBack(p);
          const pt = coords[idx];
          const leftPct = (pt.x / RIBBON_VIEW_W) * 100;
          const topPct = (pt.y / RIBBON_VIEW_H) * 100;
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
  position = 'lower',
  coverUrl = null,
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
    } else if (clockTime >= line.endTime && clockTime < line.endTime + RIBBON_EXIT_DURATION) {
      exitingLines.push({
        line,
        progress: (clockTime - line.endTime) / RIBBON_EXIT_DURATION,
      });
    } else if (line.startTime > clockTime && nextLyricStart === null) {
      nextLyricStart = line.startTime;
    }
  }

  const lastExiting = exitingLines.length > 0 ? exitingLines[exitingLines.length - 1] : null;

  // Compact Dynamic Island / Top Notch Pill Mode
  if (position === 'notch') {
    if (!activeLine && !isPlaying) return null;

    const chars = activeLine ? Array.from(activeLine.text) : [];
    const span = activeLine ? Math.max(0.5, activeLine.endTime - activeLine.startTime) : 1;
    const typingWin = Math.min(span * 0.72, Math.max(0.85, chars.length * 0.042));
    const revealed = activeLine
      ? reducedMotion
        ? chars.length
        : Math.min(
            chars.length,
            Math.floor((Math.max(0, clockTime - activeLine.startTime) / typingWin) * chars.length) + 1
          )
      : 0;

    return (
      <div className="notch-lyric-wrap" aria-live="polite">
        <div className="notch-lyric-pill">
          {coverUrl ? (
            <img src={coverUrl} alt="" className="notch-cover" />
          ) : (
            <span className="notch-dot" aria-hidden="true" />
          )}

          {activeLine ? (
            <span className="notch-text">
              <span className="notch-typed">{chars.slice(0, revealed).join('')}</span>
              {revealed < chars.length && (
                <span className="notch-untyped" aria-hidden="true">
                  {chars.slice(revealed).join('')}
                </span>
              )}
            </span>
          ) : (
            <span className="notch-inst">
              <span className="instrumental-bars" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              <span>Instrumental</span>
            </span>
          )}
        </div>
      </div>
    );
  }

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
