import type { LyricLine } from '../types/lyrics';

interface LyricStageProps {
  lines: LyricLine[];
  currentTime: number;
  offsetSec?: number;
  reducedMotion: boolean;
}

const EXIT_DURATION = 1.45;
const CHAR_BLOOM_DURATION = 0.34;

function easeOutCubic(t: number): number {
  const clamped = Math.min(1, Math.max(0, t));
  return 1 - Math.pow(1 - clamped, 3);
}

function easeOutQuart(t: number): number {
  const clamped = Math.min(1, Math.max(0, t));
  return 1 - Math.pow(1 - clamped, 4);
}

function getCharRevealTimes(line: LyricLine): number[] {
  const chars = Array.from(line.text);
  const total = chars.length;
  if (total === 0) return [];

  if (line.words && line.words.length > 0) {
    const times: number[] = [];
    for (const word of line.words) {
      const wordChars = Array.from(word.text);
      const count = wordChars.length;
      const span = Math.max(0.06, word.endTime - word.startTime);
      for (let i = 0; i < count; i++) {
        const frac = count > 1 ? i / count : 0;
        times.push(word.startTime + frac * span * 0.88);
      }
    }
    while (times.length < total) {
      times.push(times[times.length - 1] ?? line.startTime);
    }
    return times.slice(0, total);
  }

  const lineSpan = Math.max(0.6, line.endTime - line.startTime);
  const typingWindow = Math.min(lineSpan * 0.68, Math.max(0.95, total * 0.042));
  const times: number[] = [];
  for (let i = 0; i < total; i++) {
    const frac = total > 1 ? i / (total - 1) : 0;
    times.push(line.startTime + frac * typingWindow);
  }
  return times;
}

export function LyricStage({
  lines,
  currentTime,
  offsetSec = 0,
  reducedMotion,
}: LyricStageProps) {
  if (lines.length === 0) {
    return null;
  }

  const clockTime = currentTime + offsetSec;

  let activeLine: LyricLine | null = null;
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
    }
  }

  const lastExiting = exitingLines.length > 0 ? exitingLines[exitingLines.length - 1] : null;

  if (!activeLine && !lastExiting) {
    return <div className="lyric-stage" aria-live="polite" />;
  }

  return (
    <div className="lyric-stage" aria-live="polite">
      {lastExiting && (
        <div
          key={`exit-${lastExiting.line.id}`}
          className="lyric-line lyric-line-exiting"
          style={
            reducedMotion
              ? {
                  opacity: 1 - easeOutCubic(lastExiting.progress),
                }
              : {
                  opacity: 1 - easeOutCubic(lastExiting.progress),
                  transform: `translate3d(0, ${-6 - easeOutCubic(lastExiting.progress) * 34}px, 0) scale(${
                    1 + easeOutCubic(lastExiting.progress) * 0.025
                  })`,
                  filter: `blur(${easeOutCubic(lastExiting.progress) * 7}px)`,
                }
          }
        >
          {lastExiting.line.text}
        </div>
      )}

      {activeLine && (
        <div
          key={`active-${activeLine.id}`}
          className="lyric-line lyric-line-active"
          style={
            reducedMotion
              ? undefined
              : (() => {
                  const span = Math.max(0.6, activeLine.endTime - activeLine.startTime);
                  const life = Math.min(1, Math.max(0, (clockTime - activeLine.startTime) / span));
                  const driftY = 4 - life * 10;
                  return {
                    transform: `translate3d(0, ${driftY.toFixed(2)}px, 0)`,
                  };
                })()
          }
        >
          {reducedMotion ? (
            <span>{activeLine.text}</span>
          ) : (
            (() => {
              const chars = Array.from(activeLine.text);
              const revealTimes = getCharRevealTimes(activeLine);

              // Group into words so lines wrap cleanly at spaces on narrow screens
              const segments: { chars: { ch: string; idx: number }[]; isSpace: boolean }[] = [];
              let currentWord: { ch: string; idx: number }[] = [];

              chars.forEach((ch, idx) => {
                if (ch === ' ') {
                  if (currentWord.length > 0) {
                    segments.push({ chars: currentWord, isSpace: false });
                    currentWord = [];
                  }
                  segments.push({ chars: [{ ch: ' ', idx }], isSpace: true });
                } else {
                  currentWord.push({ ch, idx });
                }
              });
              if (currentWord.length > 0) {
                segments.push({ chars: currentWord, isSpace: false });
              }

              return segments.map((seg, segIdx) => {
                if (seg.isSpace) {
                  return <span key={`sp-${segIdx}`}> </span>;
                }

                return (
                  <span key={`w-${segIdx}`} className="lyric-word">
                    {seg.chars.map(({ ch, idx }) => {
                      const startT = revealTimes[idx] ?? activeLine.startTime;
                      const rawP = (clockTime - startT) / CHAR_BLOOM_DURATION;

                      if (rawP <= 0) {
                        return (
                          <span key={idx} className="lyric-char is-hidden" aria-hidden="true">
                            {ch}
                          </span>
                        );
                      }

                      if (rawP >= 1) {
                        return (
                          <span key={idx} className="lyric-char is-settled">
                            {ch}
                          </span>
                        );
                      }

                      const e = easeOutQuart(rawP);
                      const blurPx = (1 - e) * 5.5;
                      const yPx = (1 - e) * 7;
                      const scale = 0.94 + e * 0.06;

                      return (
                        <span
                          key={idx}
                          className="lyric-char is-blooming"
                          style={{
                            opacity: e,
                            transform: `translate3d(0, ${yPx.toFixed(2)}px, 0) scale(${scale.toFixed(3)})`,
                            filter: blurPx > 0.2 ? `blur(${blurPx.toFixed(2)}px)` : undefined,
                          }}
                        >
                          {ch}
                        </span>
                      );
                    })}
                  </span>
                );
              });
            })()
          )}
        </div>
      )}
    </div>
  );
}
