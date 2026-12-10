import { useState } from 'react';
import {
  Camera,
  Eye,
  EyeOff,
  FileText,
  Flower2,
  Heart,
  LayoutGrid,
  ListMusic,
  Maximize2,
  Minimize2,
  Moon,
  Pause,
  PictureInPicture2,
  Play,
  Radio,
  Search,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Square,
  Video,
  Wand2,
  Wind,
} from 'lucide-react';
import { SOUNDSCAPES, type SoundscapeId } from '../hooks/useAmbientSanctuary';
import {
  FLOWER_SPECIES,
  type FlowerSpeciesId,
  LYRIC_FONTS,
  type LyricFontId,
  MOOD_THEME_LIST,
  MOOD_THEMES,
  type MoodThemeId,
} from '../types/theme';
import type { LyricPosition } from './LyricStage';

interface PlayerControlsProps {
  visible: boolean;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  isFullscreen: boolean;
  reducedMotion: boolean;
  hasMedia: boolean;
  themeId: MoodThemeId;
  customColor: string;
  hasCoverArt: boolean;
  flowerId: FlowerSpeciesId;
  fontId: LyricFontId;
  lyricPosition: LyricPosition;
  offsetSec: number;
  isRoomConnected: boolean;
  autoPlayMode: 'off' | 'queue' | 'shuffle';
  pureGarden: boolean;
  mirrorMode: boolean;
  sleepMinutesLeft: number | null;
  isRecording: boolean;
  recordingSec: number;
  isPipOpen: boolean;
  soundscape: SoundscapeId;
  ambientVolume: number;
  breatheMode: boolean;
  onSelectSoundscape: (id: SoundscapeId) => void;
  onChangeAmbientVolume: (vol: number) => void;
  onToggleBreatheMode: () => void;
  onTogglePlay: () => void;
  onSeek: (time: number) => void;
  onToggleFullscreen: () => void;
  onToggleReducedMotion: () => void;
  onTogglePureGarden: () => void;
  onToggleMirrorMode: () => void;
  onToggleRecord: () => void;
  onTogglePip: () => void;
  onSetSleepTimer: (minutes: number | null) => void;
  onCycleAutoPlay: () => void;
  onSelectTheme: (id: MoodThemeId) => void;
  onSelectCustomColor: (hex: string) => void;
  onAutoPaletteFromCover: () => void;
  onSelectFlower: (id: FlowerSpeciesId) => void;
  onSelectFont: (id: LyricFontId) => void;
  onSelectLyricPosition: (pos: LyricPosition) => void;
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
  customColor,
  hasCoverArt,
  flowerId,
  fontId,
  lyricPosition,
  offsetSec,
  isRoomConnected,
  autoPlayMode,
  pureGarden,
  mirrorMode,
  sleepMinutesLeft,
  isRecording,
  recordingSec,
  isPipOpen,
  soundscape,
  ambientVolume,
  breatheMode,
  onSelectSoundscape,
  onChangeAmbientVolume,
  onToggleBreatheMode,
  onTogglePlay,
  onSeek,
  onToggleFullscreen,
  onToggleReducedMotion,
  onTogglePureGarden,
  onToggleMirrorMode,
  onToggleRecord,
  onTogglePip,
  onSetSleepTimer,
  onCycleAutoPlay,
  onSelectTheme,
  onSelectCustomColor,
  onAutoPaletteFromCover,
  onSelectFlower,
  onSelectFont,
  onSelectLyricPosition,
  onNudgeOffset,
  onOpenConnected,
  onOpenLyrics,
  onOpenLibrary,
  onOpenSearch,
  onOpenStudio,
}: PlayerControlsProps) {
  const [openPanel, setOpenPanel] = useState<'none' | 'garden' | 'tools' | 'sanctuary'>('none');

  const maxDur = duration > 0 ? duration : 1;
  const pct = Math.min(100, Math.max(0, (currentTime / maxDur) * 100));
  const activeSwatch = themeId === 'custom' ? customColor : MOOD_THEMES[themeId].swatch;
  const activeThemeLabel = themeId === 'custom' ? 'Custom' : MOOD_THEMES[themeId].label;

  const togglePanel = (panel: 'garden' | 'tools' | 'sanctuary') => {
    setOpenPanel((prev) => (prev === panel ? 'none' : panel));
  };

  return (
    <div
      className={`player-controls-wrap ${visible || openPanel !== 'none' ? 'is-visible' : 'is-hidden'}`}
      role="region"
      aria-label="Playback controls"
    >
      {openPanel === 'sanctuary' && (
        <div className="garden-popover sanctuary-popover" role="dialog" aria-label="Sanctuary ambient soundscapes">
          <div className="garden-popover-header">
            <span>Ambient Sanctuary</span>
            <button
              type="button"
              className="garden-close-btn"
              onClick={() => setOpenPanel('none')}
            >
              Done
            </button>
          </div>

          <div className="garden-flower-grid">
            <button
              type="button"
              className={`garden-flower-pill ${soundscape === 'off' ? 'is-active' : ''}`}
              onClick={() => onSelectSoundscape('off')}
            >
              <span className="garden-flower-name">Silent</span>
              <span className="garden-flower-tag">Off</span>
            </button>
            {SOUNDSCAPES.map((s) => (
              <button
                key={s.id}
                type="button"
                className={`garden-flower-pill ${soundscape === s.id ? 'is-active' : ''}`}
                onClick={() => onSelectSoundscape(s.id)}
              >
                <span className="garden-flower-name">{s.label}</span>
                <span className="garden-flower-tag">{s.tag}</span>
              </button>
            ))}
          </div>

          <div className="tools-sync-row">
            <span>Sound Volume</span>
            <input
              type="range"
              min={0.05}
              max={1}
              step={0.05}
              value={ambientVolume}
              onChange={(e) => onChangeAmbientVolume(parseFloat(e.target.value))}
              aria-label="Ambient soundscape volume"
              style={{ width: 130, accentColor: '#f9df9f' }}
            />
          </div>

          <button
            type="button"
            className={`tools-tile ${breatheMode ? 'is-active' : ''}`}
            onClick={onToggleBreatheMode}
            style={{ width: '100%' }}
          >
            <Wind size={16} />
            <div>
              <span className="tools-tile-title">
                Guided Breathing {breatheMode ? '• On' : ''}
              </span>
              <span className="tools-tile-sub">Calm 4-4-6 inhale, hold &amp; exhale halo</span>
            </div>
          </button>
        </div>
      )}

      {openPanel === 'garden' && (
        <div className="garden-popover" role="dialog" aria-label="Flower and mood selector">
          <div className="garden-popover-header">
            <span>Flower Variety (12)</span>
            <button
              type="button"
              className="garden-close-btn"
              onClick={() => setOpenPanel('none')}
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

          <div className="garden-custom-palette-row">
            <label
              className={`garden-mood-pill garden-color-picker ${
                themeId === 'custom' ? 'is-active' : ''
              }`}
              title="Pick custom flower & aura color"
            >
              <input
                type="color"
                value={customColor}
                onChange={(e) => onSelectCustomColor(e.target.value)}
                aria-label="Pick custom flower color"
              />
              <span
                className="ctrl-theme-dot"
                style={{ backgroundColor: customColor, boxShadow: `0 0 8px ${customColor}` }}
              />
              <span>Custom Color</span>
            </label>

            {hasCoverArt && (
              <button
                type="button"
                className="garden-mood-pill"
                onClick={onAutoPaletteFromCover}
                title="Extract flower palette from current cover art"
              >
                <Wand2 size={13} />
                <span>Match Cover</span>
              </button>
            )}
          </div>

          <div className="garden-popover-header garden-mood-header">
            <span>Lyric Font (8)</span>
          </div>
          <div className="garden-font-grid">
            {LYRIC_FONTS.map((f) => (
              <button
                key={f.id}
                type="button"
                className={`garden-flower-pill ${fontId === f.id ? 'is-active' : ''}`}
                onClick={() => onSelectFont(f.id)}
              >
                <span className="garden-flower-name" style={{ fontFamily: f.cssFamily }}>
                  {f.label}
                </span>
                <span className="garden-flower-tag">{f.tag}</span>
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
                mins === null
                  ? sleepMinutesLeft === null
                  : sleepMinutesLeft !== null &&
                    (mins === 15
                      ? sleepMinutesLeft <= 15
                      : mins === 30
                        ? sleepMinutesLeft > 15 && sleepMinutesLeft <= 30
                        : sleepMinutesLeft > 30);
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

      {openPanel === 'tools' && (
        <div className="garden-popover tools-popover" role="dialog" aria-label="Player tools">
          <div className="garden-popover-header">
            <span>Player &amp; Experience</span>
            <button
              type="button"
              className="garden-close-btn"
              onClick={() => setOpenPanel('none')}
            >
              Done
            </button>
          </div>

          <div className="tools-grid">
            <button
              type="button"
              className="tools-tile"
              onClick={() => {
                setOpenPanel('none');
                onOpenLyrics();
              }}
            >
              <FileText size={16} />
              <div>
                <span className="tools-tile-title">Full Lyrics</span>
                <span className="tools-tile-sub">Tap-to-seek (L)</span>
              </div>
            </button>

            <button
              type="button"
              className="tools-tile"
              onClick={() => {
                setOpenPanel('none');
                onOpenLibrary();
              }}
            >
              <Heart size={16} />
              <div>
                <span className="tools-tile-title">Library</span>
                <span className="tools-tile-sub">Favorites &amp; 24h</span>
              </div>
            </button>

            <button
              type="button"
              className={`tools-tile ${isRoomConnected ? 'is-connected' : ''}`}
              onClick={() => {
                setOpenPanel('none');
                onOpenConnected();
              }}
            >
              <Radio size={16} />
              <div>
                <span className="tools-tile-title">Connect Screens</span>
                <span className="tools-tile-sub">
                  {isRoomConnected ? 'Live synced' : 'QR code sync'}
                </span>
              </div>
            </button>

            <button
              type="button"
              className="tools-tile"
              onClick={() => {
                setOpenPanel('none');
                onOpenStudio();
              }}
            >
              <SlidersHorizontal size={16} />
              <div>
                <span className="tools-tile-title">Audio &amp; .lrc</span>
                <span className="tools-tile-sub">Upload / Tap-Along</span>
              </div>
            </button>

            <button
              type="button"
              className={`tools-tile ${autoPlayMode !== 'off' ? 'is-active' : ''}`}
              onClick={onCycleAutoPlay}
            >
              {autoPlayMode === 'shuffle' ? <Shuffle size={16} /> : <ListMusic size={16} />}
              <div>
                <span className="tools-tile-title">Auto-Play</span>
                <span className="tools-tile-sub">
                  {autoPlayMode === 'queue'
                    ? 'Queue'
                    : autoPlayMode === 'shuffle'
                      ? 'Shuffle'
                      : 'Off'}
                </span>
              </div>
            </button>

            <button
              type="button"
              className={`tools-tile ${mirrorMode ? 'is-active' : ''}`}
              onClick={() => {
                setOpenPanel('none');
                onToggleMirrorMode();
              }}
            >
              <Camera size={16} />
              <div>
                <span className="tools-tile-title">
                  {mirrorMode ? 'Show Flowers' : 'Mirror Mode'}
                </span>
                <span className="tools-tile-sub">Sing-along cam (M)</span>
              </div>
            </button>

            <button
              type="button"
              className={`tools-tile ${pureGarden ? 'is-active' : ''}`}
              onClick={onTogglePureGarden}
            >
              {pureGarden ? <EyeOff size={16} /> : <Eye size={16} />}
              <div>
                <span className="tools-tile-title">Pure Garden</span>
                <span className="tools-tile-sub">{pureGarden ? 'Lyrics hidden' : 'Show lyrics'}</span>
              </div>
            </button>

            <button
              type="button"
              className={`tools-tile ${isRecording ? 'is-recording' : ''}`}
              onClick={onToggleRecord}
            >
              {isRecording ? <Square size={15} fill="currentColor" /> : <Video size={16} />}
              <div>
                <span className="tools-tile-title">
                  {isRecording ? 'Stop Clip' : 'Record Clip'}
                </span>
                <span className="tools-tile-sub">
                  {isRecording ? `${Math.floor(recordingSec)}s / 20s` : '20s HD export'}
                </span>
              </div>
            </button>

            <button
              type="button"
              className={`tools-tile ${isPipOpen ? 'is-active' : ''}`}
              onClick={() => {
                setOpenPanel('none');
                onTogglePip();
              }}
            >
              <PictureInPicture2 size={16} />
              <div>
                <span className="tools-tile-title">
                  {isPipOpen ? 'Close Float' : 'Float Window'}
                </span>
                <span className="tools-tile-sub">Pin lyrics on top</span>
              </div>
            </button>

            <button
              type="button"
              className={`tools-tile ${reducedMotion ? 'is-active' : ''}`}
              onClick={onToggleReducedMotion}
            >
              <Sparkles size={16} />
              <div>
                <span className="tools-tile-title">Motion</span>
                <span className="tools-tile-sub">{reducedMotion ? 'Reduced' : 'Full cinema'}</span>
              </div>
            </button>
          </div>

          <div className="tools-sync-row">
            <span>Lyric Position</span>
            <div className="tools-pos-group">
              {(
                [
                  { id: 'lower', label: 'Lower' },
                  { id: 'center', label: 'Center' },
                  { id: 'notch', label: 'Top Notch' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`tools-pos-btn ${lyricPosition === opt.id ? 'is-active' : ''}`}
                  onClick={() => onSelectLyricPosition(opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="tools-sync-row">
            <span>Lyric Sync Offset</span>
            <div className="ctrl-sync-group">
              <button
                type="button"
                className="ctrl-sync-btn"
                onClick={() => onNudgeOffset(-0.5)}
                aria-label="Delay lyrics by 0.5 seconds"
              >
                -
              </button>
              <span className="ctrl-sync-val">
                {offsetSec === 0
                  ? '0.0s'
                  : offsetSec > 0
                    ? `+${offsetSec.toFixed(1)}s`
                    : `${offsetSec.toFixed(1)}s`}
              </span>
              <button
                type="button"
                className="ctrl-sync-btn"
                onClick={() => onNudgeOffset(0.5)}
                aria-label="Advance lyrics by 0.5 seconds"
              >
                +
              </button>
            </div>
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
          className={`ctrl-btn ${
            openPanel === 'sanctuary' || soundscape !== 'off' || breatheMode ? 'is-active' : ''
          }`}
          onClick={() => togglePanel('sanctuary')}
          aria-label="Ambient Sanctuary and Guided Breathing"
          title="Sanctuary (Rain, Breeze, Lo-Fi & Breathing)"
        >
          <Wind size={16} />
        </button>

        <button
          type="button"
          className={`ctrl-btn ${openPanel === 'garden' ? 'is-active' : ''}`}
          onClick={() => togglePanel('garden')}
          aria-label="Choose flower variety, mood theme, and sleep timer"
          title={`Garden & Mood (${activeThemeLabel})`}
        >
          <Flower2 size={16} style={{ color: activeSwatch }} />
        </button>

        <button
          type="button"
          className={`ctrl-btn ${openPanel === 'tools' ? 'is-active' : ''} ${
            isRecording ? 'is-recording' : isRoomConnected ? 'is-connected' : ''
          }`}
          onClick={() => togglePanel('tools')}
          aria-label="More tools and settings"
          title="More Tools (Lyrics, Sync, Connect, Record)"
        >
          <LayoutGrid size={15} />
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
