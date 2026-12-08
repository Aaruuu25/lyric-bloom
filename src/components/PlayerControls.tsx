import { Maximize2, Minimize2, Pause, Play, Search, SlidersHorizontal, Sparkles } from 'lucide-react';
import { MOOD_THEMES, type MoodThemeId } from '../types/theme';

interface PlayerControlsProps {
  visible: boolean;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  isFullscreen: boolean;
  reducedMotion: boolean;
  hasMedia: boolean;
  themeId: MoodThemeId;
  onTogglePlay: () => void;
  onSeek: (time: number) => void;
  onToggleFullscreen: () => void;
  onToggleReducedMotion: () => void;
  onCycleTheme: () => void;
  onOpenSearch: () => void;
  onOpenStudio: () => void;
}

function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function PlayerControls({
  visible,
  isPlaying,
  currentTime,
  duration,
  isFullscreen,
  reducedMotion,
  hasMedia,
  themeId,
  onTogglePlay,
  onSeek,
  onToggleFullscreen,
  onToggleReducedMotion,
  onCycleTheme,
  onOpenSearch,
  onOpenStudio,
}: PlayerControlsProps) {
  const maxDur = duration > 0 ? duration : 1;
  const pct = Math.min(100, Math.max(0, (currentTime / maxDur) * 100));
  const theme = MOOD_THEMES[themeId];

  return (
    <div
      className={`player-controls-wrap ${visible ? 'is-visible' : 'is-hidden'}`}
      role="region"
      aria-label="Playback controls"
    >
      <div className="player-controls-bar">
        <button
          type="button"
          className="ctrl-btn ctrl-btn-primary"
          onClick={onTogglePlay}
          disabled={!hasMedia}
          aria-label={isPlaying ? 'Pause' : 'Play'}
          title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
        >
          {isPlaying ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}
        </button>

        <span className="ctrl-time" aria-label="Current time">
          {formatClock(currentTime)}
        </span>

        <div className="ctrl-seek-wrap">
          <input
            type="range"
            className="ctrl-seek"
            min={0}
            max={maxDur}
            step={0.05}
            value={Math.min(currentTime, maxDur)}
            disabled={!hasMedia || duration <= 0}
            onChange={(e) => onSeek(parseFloat(e.target.value))}
            aria-label="Seek timeline"
            style={{
              background: `linear-gradient(to right, rgba(246, 231, 216, 0.85) ${pct}%, rgba(255, 255, 255, 0.14) ${pct}%)`,
            }}
          />
        </div>

        <span className="ctrl-time" aria-label="Total duration">
          {formatClock(duration)}
        </span>

        <div className="ctrl-divider" aria-hidden="true" />

        <button
          type="button"
          className="ctrl-btn"
          onClick={onCycleTheme}
          aria-label={`Mood theme: ${theme.label}. Click to switch`}
          title={`Mood: ${theme.label}`}
        >
          <span
            className="ctrl-theme-dot"
            style={{ backgroundColor: theme.swatch, boxShadow: `0 0 10px ${theme.swatch}` }}
          />
        </button>

        <button
          type="button"
          className="ctrl-btn"
          onClick={onOpenSearch}
          aria-label="Search YouTube songs"
          title="Search YouTube"
        >
          <Search size={16} />
        </button>

        <button
          type="button"
          className={`ctrl-btn ${reducedMotion ? 'is-active' : ''}`}
          onClick={onToggleReducedMotion}
          aria-label={reducedMotion ? 'Disable reduced motion' : 'Enable reduced motion'}
          title={reducedMotion ? 'Reduced motion: On' : 'Reduced motion: Off'}
        >
          <Sparkles size={16} />
        </button>

        <button
          type="button"
          className="ctrl-btn"
          onClick={onOpenStudio}
          aria-label="Upload audio and edit lyrics"
          title="Files, Lyrics & Tap-Along"
        >
          <SlidersHorizontal size={16} />
        </button>

        <button
          type="button"
          className="ctrl-btn"
          onClick={onToggleFullscreen}
          aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
          title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
        >
          {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
        </button>
      </div>
    </div>
  );
}
