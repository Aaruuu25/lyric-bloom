import { useEffect, useMemo, useRef, useState } from 'react';
import { Heart, Music2, Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import type { TrackMeta } from '../types/lyrics';
import type { SavedSong } from '../utils/songLibrary';
import { sanitizeImageUrl } from '../utils/sanitize';

interface CoverflowSwitcherProps {
  isOpen: boolean;
  songs: SavedSong[];
  activeVideoId: string | null;
  activeMeta: TrackMeta;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  onTogglePlay: () => void;
  onSeek: (time: number) => void;
  onSelectSong: (song: SavedSong) => void;
  onToggleFavorite: (song: SavedSong) => void;
  onOpenSearch: () => void;
  onClose: () => void;
}

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export function CoverflowSwitcher({
  isOpen,
  songs,
  activeVideoId,
  activeMeta,
  isPlaying,
  currentTime,
  duration,
  onTogglePlay,
  onSeek,
  onSelectSong,
  onToggleFavorite,
  onOpenSearch,
  onClose,
}: CoverflowSwitcherProps) {
  const initialIdx = useMemo(() => {
    if (!activeVideoId) return 0;
    const found = songs.findIndex((s) => s.videoId === activeVideoId);
    return found >= 0 ? found : 0;
  }, [songs, activeVideoId]);

  const [focusIdx, setFocusIdx] = useState(initialIdx);
  const wheelAccumRef = useRef(0);
  const swipeStartRef = useRef<{ x: number; y: number; active: boolean } | null>(null);
  const swipedRef = useRef(false);

  useEffect(() => {
    if (isOpen) {
      setFocusIdx(initialIdx);
      wheelAccumRef.current = 0;
    }
  }, [isOpen, initialIdx]);

  useEffect(() => {
    if (!isOpen) return;

    const onKeyDown = (e: KeyboardEvent) => {
      const isRange = (e.target as HTMLElement)?.tagName === 'INPUT';
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (!isRange && (e.key === 'ArrowRight' || e.key === 'ArrowDown')) {
        e.preventDefault();
        setFocusIdx((i) => Math.min(Math.max(0, songs.length - 1), i + 1));
      } else if (!isRange && (e.key === 'ArrowLeft' || e.key === 'ArrowUp')) {
        e.preventDefault();
        setFocusIdx((i) => Math.max(0, i - 1));
      } else if (e.key === 'Enter' && songs[focusIdx]) {
        e.preventDefault();
        onSelectSong(songs[focusIdx]);
        onClose();
      } else if (e.code === 'Space') {
        e.preventDefault();
        onTogglePlay();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, songs, focusIdx, onSelectSong, onTogglePlay, onClose]);

  if (!isOpen) return null;

  const focusedSong = songs[focusIdx] ?? null;
  const activeIndex = activeVideoId ? songs.findIndex((s) => s.videoId === activeVideoId) : -1;

  const stepTrack = (dir: -1 | 1) => {
    if (songs.length === 0) return;
    const base = activeIndex >= 0 ? activeIndex : focusIdx;
    const next = (base + dir + songs.length) % songs.length;
    setFocusIdx(next);
    onSelectSong(songs[next]);
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.stopPropagation();
    const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    wheelAccumRef.current += delta;
    const threshold = 32;
    if (Math.abs(wheelAccumRef.current) >= threshold) {
      const dir = wheelAccumRef.current > 0 ? 1 : -1;
      wheelAccumRef.current = 0;
      setFocusIdx((i) => Math.max(0, Math.min(Math.max(0, songs.length - 1), i + dir)));
    }
  };

  const safeActiveCover = sanitizeImageUrl(activeMeta.coverUrl);

  return (
    <div
      className="coverflow-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Quick Song Switcher"
      onClick={onClose}
      onWheel={handleWheel}
    >
      <div className="coverflow-stage" onClick={(e) => e.stopPropagation()}>
        {songs.length === 0 ? (
          <div className="coverflow-empty">
            <Music2 size={28} />
            <p>No saved or recent songs yet.</p>
            <button
              type="button"
              className="studio-btn-primary"
              onClick={() => {
                onClose();
                onOpenSearch();
              }}
            >
              Search a Song
            </button>
          </div>
        ) : (
          <>
            <div
              className="coverflow-fan"
              onPointerDown={(e) => {
                if (e.pointerType === 'mouse' && e.button !== 0) return;
                swipeStartRef.current = { x: e.clientX, y: e.clientY, active: false };
                swipedRef.current = false;
              }}
              onPointerMove={(e) => {
                const s = swipeStartRef.current;
                if (!s) return;
                const dx = e.clientX - s.x;
                const dy = e.clientY - s.y;
                if (!s.active && Math.hypot(dx, dy) > 10) {
                  if (Math.abs(dx) > Math.abs(dy)) {
                    s.active = true;
                  } else {
                    swipeStartRef.current = null;
                    return;
                  }
                }
                if (s.active && Math.abs(dx) >= 48) {
                  const dir = dx < 0 ? 1 : -1;
                  setFocusIdx((i) => Math.max(0, Math.min(Math.max(0, songs.length - 1), i + dir)));
                  s.x = e.clientX;
                  swipedRef.current = true;
                }
              }}
              onPointerUp={() => {
                swipeStartRef.current = null;
                if (swipedRef.current) {
                  window.setTimeout(() => {
                    swipedRef.current = false;
                  }, 60);
                }
              }}
              onPointerCancel={() => {
                swipeStartRef.current = null;
                swipedRef.current = false;
              }}
            >
              {songs.map((song, idx) => {
                const offset = idx - focusIdx;
                const absOffset = Math.abs(offset);
                if (absOffset > 5) return null;

                const spread = typeof window !== 'undefined' && window.innerWidth < 520 ? 84 : 112;
                const tx = offset * spread;
                const tz = -absOffset * 70;
                const rotY = offset === 0 ? 0 : offset < 0 ? 26 : -26;
                const scale = offset === 0 ? 1 : Math.max(0.58, 0.88 - absOffset * 0.1);
                const opacity = absOffset > 4 ? 0 : offset === 0 ? 1 : Math.max(0.32, 0.88 - absOffset * 0.18);
                const safeCover = sanitizeImageUrl(song.meta.coverUrl);
                const isActive = song.videoId === activeVideoId;

                return (
                  <button
                    key={song.videoId}
                    type="button"
                    className={`coverflow-card ${offset === 0 ? 'is-center' : ''} ${
                      isActive ? 'is-playing' : ''
                    }`}
                    style={{
                      transform: `translate3d(${tx}px, 0, ${tz}px) rotateY(${rotY}deg) scale(${scale})`,
                      zIndex: 20 - absOffset,
                      opacity,
                      pointerEvents: absOffset <= 4 ? 'auto' : 'none',
                    }}
                    onClick={() => {
                      if (swipedRef.current) return;
                      if (offset === 0) {
                        onSelectSong(song);
                        onClose();
                      } else {
                        setFocusIdx(idx);
                      }
                    }}
                  >
                    {safeCover ? (
                      <img src={safeCover} alt={song.meta.title} className="coverflow-art" />
                    ) : (
                      <div className="coverflow-art coverflow-art-fallback">
                        <Music2 size={32} />
                      </div>
                    )}
                    {offset === 0 && (
                      <span className="coverflow-play-badge" aria-hidden="true">
                        <Play size={16} fill="currentColor" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {focusedSong && (
              <div className="coverflow-meta-bar">
                <div className="coverflow-meta-text">
                  <div className="coverflow-title">{focusedSong.meta.title}</div>
                  <div className="coverflow-artist">{focusedSong.meta.artist}</div>
                </div>
                <button
                  type="button"
                  className={`coverflow-heart ${focusedSong.isFavorite ? 'is-fav' : ''}`}
                  onClick={() => onToggleFavorite(focusedSong)}
                  aria-label="Toggle favorite"
                >
                  <Heart
                    size={18}
                    fill={focusedSong.isFavorite ? 'currentColor' : 'none'}
                  />
                </button>
              </div>
            )}

            {/* macOS Liquid Glass Player + Seek Dock */}
            <div className="coverflow-player-dock">
              <div className="coverflow-dock-controls">
                <button
                  type="button"
                  className="coverflow-dock-btn"
                  onClick={() => stepTrack(-1)}
                  aria-label="Previous song"
                  title="Previous song"
                >
                  <SkipBack size={16} fill="currentColor" />
                </button>
                <button
                  type="button"
                  className="coverflow-dock-btn is-main"
                  onClick={onTogglePlay}
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                  title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
                >
                  {isPlaying ? (
                    <Pause size={17} fill="currentColor" />
                  ) : (
                    <Play size={17} fill="currentColor" />
                  )}
                </button>
                <button
                  type="button"
                  className="coverflow-dock-btn"
                  onClick={() => stepTrack(1)}
                  aria-label="Next song"
                  title="Next song"
                >
                  <SkipForward size={16} fill="currentColor" />
                </button>
              </div>

              <div className="coverflow-dock-now">
                {safeActiveCover ? (
                  <img src={safeActiveCover} alt="" className="coverflow-dock-thumb" />
                ) : (
                  <div className="coverflow-dock-thumb coverflow-dock-thumb-fallback">
                    <Music2 size={14} />
                  </div>
                )}
                <div className="coverflow-dock-track-meta">
                  <span className="coverflow-dock-title">
                    {activeMeta.title || 'Petal & Verse'}
                  </span>
                  <span className="coverflow-dock-artist">
                    {activeMeta.artist || 'Ready'}
                  </span>
                </div>
              </div>

              <div className="coverflow-dock-seek">
                <span className="coverflow-dock-time">{formatTime(currentTime)}</span>
                <input
                  type="range"
                  className="coverflow-seek-slider"
                  min={0}
                  max={duration > 0 ? duration : 100}
                  step={0.5}
                  value={duration > 0 ? Math.min(currentTime, duration) : 0}
                  disabled={duration <= 0}
                  onChange={(e) => onSeek(Number(e.target.value))}
                  aria-label="Seek playback"
                />
                <span className="coverflow-dock-time">{formatTime(duration)}</span>
              </div>
            </div>

            <div className="coverflow-hint">
              Swipe, scroll, or ← → • Tap center to play • Esc to close
            </div>
          </>
        )}
      </div>
    </div>
  );
}
