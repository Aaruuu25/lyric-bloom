import { useState } from 'react';
import {
  Eye,
  EyeOff,
  FileText,
  Flower2,
  Heart,
  ListMusic,
  Maximize2,
  Minimize2,
  Moon,
  Pause,
  Play,
  Radio,
  Search,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Square,
  Video,
} from 'lucide-react';
import {
  FLOWER_SPECIES,
  type FlowerSpeciesId,
  MOOD_THEME_LIST,
  MOOD_THEMES,
  type MoodThemeId,
} from '../types/theme';

interface PlayerControlsProps {
  visible: boolean;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  isFullscreen: boolean;
  reducedMotion: boolean;
  hasMedia: boolean;
  themeId: MoodThemeId;
  flowerId: FlowerSpeciesId;
  offsetSec: number;
  isRoomConnected: boolean;
  autoPlayMode: 'off' | 'queue' | 'shuffle';
  pureGarden: boolean;
  sleepMinutesLeft: number | null;
  isRecording: boolean;
  recordingSec: number;
  onTogglePlay: () => void;
  onSeek: (time: number) => void;
  onToggleFullscreen: () => void;
  onToggleReducedMotion: () => void;
  onTogglePureGarden: () => void;
  onToggleRecord: () => void;
  onSetSleepTimer: (minutes: number | null) => void;
  onCycleAutoPlay: () => void;
  onSelectTheme: (id: MoodThemeId) => void;
  onSelectFlower: (id: FlowerSpeciesId) => void;
  onNudgeOffset: (delta: number) => void;
  onOpenConnected: () => void;
  onOpenLyrics: () => void;
  onOpenLibrary: () => void;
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
  flowerId,
  offsetSec,
  isRoomConnected,
  autoPlayMode,
  pureGarden,
  sleepMinutesLeft,
  isRecording,
  recordingSec,
  onTogglePlay,
  onSeek,
  onToggleFullscreen,
  onToggleReducedMotion,
  onTogglePureGarden,
  onToggleRecord,
  onSetSleepTimer,
  onCycleAutoPlay,
  onSelectTheme,
  onSelectFlower,
  onNudgeOffset,
  onOpenConnected,
  onOpenLyrics,
  onOpenLibrary,
  onOpenSearch,
  onOpenStudio,
}: PlayerControlsProps) {
  const [gardenOpen, setGardenOpen] = useState(false);

  const maxDur = duration > 0 ? duration : 1;
  const pct = Math.min(100, Math.max(0, (currentTime / maxDur) * 100));
  const theme = MOOD_THEMES[themeId];

  return (
    <div
      className={`player-controls-wrap ${visible || gardenOpen ? 'is-visible' : 'is-hidden'}`}
      role="region"
      aria-label="Playback controls"
    >
      {gardenOpen && (
        <div className="garden-popover" role="dialog" aria-label="Flower and mood selector">
          <div className="garden-popover-header">
            <span>Flower Variety (12)</span>
            <button
              type="button"
              className="garden-close-btn"
              onClick={() => setGardenOpen(false)}
            >
              Done
            </button>
          </div>
          <div className="garden-flower-grid">
            {FLOWER_SPECIES.map((sp) => (
              <button
                key={sp.id}
                type="button"
                className={`garden-flower-pill ${flowerId === sp.id ? 'is-active' : ''}`}
                onClick={() => onSelectFlower(sp.id)}
              >
                <span className="garden-flower-name">{sp.label}</span>
                <span className="garden-flower-tag">{sp.tag}</span>
              </button>
            ))}
          </div>

          <div className="garden-popover-header garden-mood-header">
            <span>Mood Theme</span>
          </div>
          <div className="garden-mood-row">
            {MOOD_THEME_LIST.map((m) => (
              <button
                key={m.id}
                type="button"
                className={`garden-mood-pill ${themeId === m.id ? 'is-active' : ''}`}
                onClick={() => onSelectTheme(m.id)}
              >
                <span
                  className="ctrl-theme-dot"
                  style={{ backgroundColor: m.swatch, boxShadow: `0 0 8px ${m.swatch}` }}
                />
                <span>{m.label}</span>
              </button>
            ))}
          </div>

          <div className="garden-popover-header garden-mood-header">
            <span className="garden-sleep-label">
              <Moon size={12} /> Sleep Timer
              {sleepMinutesLeft !== null ? ` • ${sleepMinutesLeft}m left` : ''}
            </span>
          </div>
          <div className="garden-sleep-row">
            {[null, 15, 30, 60].map((mins) => {
              const active =
                mins === null ? sleepMinutesLeft === null : sleepMinutesLeft !== null && Math.abs(sleepMinutesLeft - mins) <= 15 && (mins === 15 ? sleepMinutesLeft <= 15 : mins === 30 ? sleepMinutesLeft > 15 && sleepMinutesLeft <= 30 : sleepMinutesLeft > 30);
              return (
                <button
                  key={String(mins)}
                  type="button"
                  className={`garden-mood-pill ${active ? 'is-active' : ''}`}
                  onClick={() => onSetSleepTimer(mins)}
                >
                  {mins === null ? 'Off' : `${mins}m`}
                </button>
              );
            })}
          </div>
        </div>
      )}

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

        <div className="ctrl-sync-group" title="Sync lyrics earlier (-0.5s) or later (+0.5s)">
          <button
            type="button"
            className="ctrl-sync-btn"
            onClick={() => onNudgeOffset(-0.5)}
            aria-label="Delay lyrics by 0.5 seconds"
            title="Lyrics too early? Delay -0.5s"
          >
            -
          </button>
          <span className="ctrl-sync-val">
            {offsetSec === 0
              ? 'Sync'
              : offsetSec > 0
                ? `+${offsetSec.toFixed(1)}s`
                : `${offsetSec.toFixed(1)}s`}
          </span>
          <button
            type="button"
            className="ctrl-sync-btn"
            onClick={() => onNudgeOffset(0.5)}
            aria-label="Advance lyrics by 0.5 seconds"
            title="Lyrics too late? Advance +0.5s"
          >
            +
          </button>
        </div>

        <button
          type="button"
          className={`ctrl-btn ${gardenOpen ? 'is-active' : ''}`}
          onClick={() => setGardenOpen((v) => !v)}
          aria-label="Choose flower variety and mood theme"
          title={`Flower & Mood (${theme.label})`}
        >
          <Flower2 size={16} style={{ color: theme.swatch }} />
        </button>

        <button
          type="button"
          className={`ctrl-btn ${isRoomConnected ? 'is-connected' : ''}`}
          onClick={onOpenConnected}
          aria-label="Connect screens"
          title={isRoomConnected ? 'Connected Screens (Live)' : 'Connect Screens'}
        >
          <Radio size={15} />
        </button>

        <button
          type="button"
          className={`ctrl-btn ${autoPlayMode !== 'off' ? 'is-active' : ''}`}
          onClick={onCycleAutoPlay}
          aria-label={`Auto-play: ${autoPlayMode}`}
          title={
            autoPlayMode === 'queue'
              ? 'Auto-Play: Queue (On)'
              : autoPlayMode === 'shuffle'
                ? 'Auto-Play: Shuffle'
                : 'Auto-Play: Off'
          }
        >
          {autoPlayMode === 'shuffle' ? <Shuffle size={15} /> : <ListMusic size={15} />}
        </button>

        <button
          type="button"
          className="ctrl-btn"
          onClick={onOpenLyrics}
          aria-label="Full lyrics list"
          title="Full Lyrics (L)"
        >
          <FileText size={15} />
        </button>

        <button
          type="button"
          className="ctrl-btn"
          onClick={onOpenLibrary}
          aria-label="Favorites and 24-hour recents"
          title="Favorites & 24h Recents"
        >
          <Heart size={15} />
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
          className={`ctrl-btn ${isRecording ? 'is-recording' : ''}`}
          onClick={onToggleRecord}
          aria-label={isRecording ? 'Stop recording clip' : 'Record 20s video clip'}
          title={
            isRecording
              ? `Recording ${Math.floor(recordingSec)}s / 20s (Click to save)`
              : 'Record 20s Clip'
          }
        >
          {isRecording ? <Square size={13} fill="currentColor" /> : <Video size={15} />}
        </button>

        <button
          type="button"
          className={`ctrl-btn ${pureGarden ? 'is-active' : ''}`}
          onClick={onTogglePureGarden}
          aria-label={pureGarden ? 'Show lyrics' : 'Pure Garden mode (hide lyrics)'}
          title={pureGarden ? 'Show Lyrics (G)' : 'Pure Garden: Hide Lyrics (G)'}
        >
          {pureGarden ? <EyeOff size={15} /> : <Eye size={15} />}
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
