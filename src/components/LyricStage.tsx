import type { LyricLine } from '../types/lyrics';

interface LyricStageProps {
  lines: LyricLine[];
  currentTime: number;
  reducedMotion: boolean;
}

const EXIT_DURATION = 1.35;

function easeOutCubic(t: number): number {
  const clamped = Math.min(1, Math.max(0, t));
  return 1 - Math.pow(1 - clamped, 3);
}

function getRevealedCharCount(line: LyricLine, currentTime: number): number {
  const totalChars = Array.from(line.text).length;
  if (totalChars === 0) return 0;

  if (line.words && line.words.length > 0) {
    let revealed = 0;
    for (const word of line.words) {
      const wordChars = Array.from(word.text).length;
      if (currentTime >= word.endTime) {
        revealed += wordChars;
      } else if (currentTime > word.startTime) {
        const span = Math.max(0.05, word.endTime - word.startTime);
        const p = (currentTime - word.startTime) / span;
        revealed += Math.floor(p * wordChars) + 1;
        break;
      } else {
        break;
      }
    }
    return Math.min(totalChars, Math.max(0, revealed));
  }

  const lineSpan = Math.max(0.5, line.endTime - line.startTime);
  const typingWindow = Math.min(lineSpan * 0.72, Math.max(0.85, totalChars * 0.045));
  const elapsed = Math.max(0, currentTime - line.startTime);
  const progress = Math.min(1, elapsed / typingWindow);
  return Math.min(totalChars, Math.floor(progress * totalChars) + (elapsed > 0 ? 1 : 0));
}

export function LyricStage({ lines, currentTime, reducedMotion }: LyricStageProps) {
  if (lines.length === 0) {
    return null;
  }

  let activeLine: LyricLine | null = null;
  const exitingLines: { line: LyricLine; progress: number }[] = [];

  for (const line of lines) {
    if (line.isInstrumental || !line.text) continue;

    if (currentTime >= line.startTime && currentTime < line.endTime) {
      activeLine = line;
    } else if (currentTime >= line.endTime && currentTime < line.endTime + EXIT_DURATION) {
      exitingLines.push({
        line,
        progress: (currentTime - line.endTime) / EXIT_DURATION,
      });
    }
  }

  // Keep at most the most recent exiting line for clean one-line-at-a-time cinema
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
                  transform: `translate3d(0, ${-easeOutCubic(lastExiting.progress) * 34}px, 0)`,
                  filter: `blur(${easeOutCubic(lastExiting.progress) * 6}px)`,
                }
          }
        >
          {lastExiting.line.text}
        </div>
      )}

      {activeLine && (
        <div key={`active-${activeLine.id}`} className="lyric-line lyric-line-active">
          {reducedMotion ? (
            <span>{activeLine.text}</span>
          ) : (
            (() => {
              const chars = Array.from(activeLine.text);
              const revealed = getRevealedCharCount(activeLine, currentTime);
              const visibleText = chars.slice(0, revealed).join('');
              const hiddenText = chars.slice(revealed).join('');
              const isTyping = revealed < chars.length;

              return (
                <>
                  <span className="lyric-typed">{visibleText}</span>
                  {isTyping && <span className="lyric-caret" aria-hidden="true" />}
                  {hiddenText && (
                    <span className="lyric-untyped" aria-hidden="true">
                      {hiddenText}
                    </span>
                  )}
                </>
              );
            })()
          )}
        </div>
      )}
    </div>
  );
}
