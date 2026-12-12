import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, FileText, Pencil, Search, X } from 'lucide-react';
import type { LyricLine } from '../types/lyrics';

interface LyricsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  lines: LyricLine[];
  currentTime: number;
  offsetSec: number;
  trackTitle: string;
  onSeekToLine: (time: number) => void;
  onNudgeOffset: (delta: number) => void;
  onOpenEditor: () => void;
}

function formatLineTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

export function LyricsDrawer({
  isOpen,
  onClose,
  lines,
  currentTime,
  offsetSec,
  trackTitle,
  onSeekToLine,
  onNudgeOffset,
  onOpenEditor,
}: LyricsDrawerProps) {
  const activeRef = useRef<HTMLButtonElement | null>(null);
  const [query, setQuery] = useState('');
  const [copied, setCopied] = useState(false);
  const clockTime = currentTime + offsetSec;

  const activeIndex = lines.findIndex(
    (l) => !l.isInstrumental && l.text && clockTime >= l.startTime && clockTime < l.endTime
  );

  const normalizedQuery = query.trim().toLowerCase();
  const visibleLines = useMemo(() => {
    if (!normalizedQuery) return lines;
    return lines.filter(
      (l) => !l.isInstrumental && l.text && l.text.toLowerCase().includes(normalizedQuery)
    );
  }, [lines, normalizedQuery]);

  const handleCopyLyrics = async () => {
    const plain = lines
      .filter((l) => !l.isInstrumental && l.text)
      .map((l) => l.text)
      .join('\n');
    if (!plain) return;
    try {
      await navigator.clipboard.writeText(plain);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  useEffect(() => {
    if (isOpen && !normalizedQuery && activeRef.current) {
      activeRef.current.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }, [isOpen, activeIndex, normalizedQuery]);

  useEffect(() => {
    if (!isOpen) {
      setQuery('');
      setCopied(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div
      className="lyrics-drawer-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Full Lyrics"
    >
      <aside className="lyrics-drawer" onClick={(e) => e.stopPropagation()}>
        <div className="lyrics-drawer-header">
          <div className="lyrics-drawer-title-wrap">
            <FileText size={16} />
            <div>
              <h3>Full Lyrics</h3>
              <span>{trackTitle || 'Tap any line to jump'}</span>
            </div>
          </div>
          <div className="lyrics-drawer-header-actions">
            {lines.length > 0 && (
              <button
                type="button"
                className="studio-close"
                onClick={() => void handleCopyLyrics()}
                title={copied ? 'Copied lyrics!' : 'Copy all lyrics'}
                aria-label="Copy all lyrics"
              >
                {copied ? <Check size={15} /> : <Copy size={15} />}
              </button>
            )}
            <button
              type="button"
              className="studio-close"
              onClick={() => {
                onClose();
                onOpenEditor();
              }}
              title="Edit or Tap-Along lyrics"
              aria-label="Edit lyrics"
            >
              <Pencil size={15} />
            </button>
            <button
              type="button"
              className="studio-close"
              onClick={onClose}
              aria-label="Close lyrics drawer"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {lines.length > 0 && (
          <div className="lyrics-drawer-search">
            <Search size={14} className="lyrics-drawer-search-icon" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Jump to a lyric line…"
              aria-label="Filter lyrics"
            />
            {query && (
              <button
                type="button"
                className="lyrics-drawer-clear"
                onClick={() => setQuery('')}
                aria-label="Clear filter"
              >
                <X size={13} />
              </button>
            )}
          </div>
        )}

        <div className="lyrics-drawer-list">
          {lines.length === 0 ? (
            <div className="yt-empty-hint">
              No timed lyrics loaded for this track yet. Click the edit icon above to paste or
              tap-along lyrics.
            </div>
          ) : visibleLines.length === 0 ? (
            <div className="yt-empty-hint">No lyric lines match &ldquo;{query}&rdquo;.</div>
          ) : (
            visibleLines.map((line) => {
              if (line.isInstrumental || !line.text) {
                return (
                  <div key={line.id} className="lyrics-drawer-inst">
                    <span>♪ Instrumental</span>
                    <span>{formatLineTime(line.startTime)}</span>
                  </div>
                );
              }
              const isActive = activeIndex >= 0 && lines[activeIndex]?.id === line.id;
              const isPast = clockTime >= line.endTime;
              return (
                <button
                  key={line.id}
                  ref={isActive ? activeRef : undefined}
                  type="button"
                  className={`lyrics-drawer-row ${isActive ? 'is-active' : ''} ${
                    isPast ? 'is-past' : ''
                  }`}
                  onClick={() => onSeekToLine(Math.max(0, line.startTime - offsetSec))}
                >
                  <span className="lyrics-drawer-time">{formatLineTime(line.startTime)}</span>
                  <span className="lyrics-drawer-text">{line.text}</span>
                </button>
              );
            })
          )}
        </div>

        {lines.length > 0 && (
          <div className="lyrics-drawer-footer">
            <span>Sync Offset</span>
            <div className="studio-offset-controls">
              <button
                type="button"
                className="studio-btn-ghost"
                onClick={() => onNudgeOffset(-0.5)}
              >
                -0.5s
              </button>
              <span className="studio-offset-val">
                {offsetSec > 0 ? `+${offsetSec.toFixed(1)}s` : `${offsetSec.toFixed(1)}s`}
              </span>
              <button
                type="button"
                className="studio-btn-ghost"
                onClick={() => onNudgeOffset(0.5)}
              >
                +0.5s
              </button>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
