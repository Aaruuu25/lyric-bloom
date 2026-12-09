import { useEffect, useMemo, useRef, useState } from 'react';
import { Heart, Music2, Play } from 'lucide-react';
import type { SavedSong } from '../utils/songLibrary';
import { sanitizeImageUrl } from '../utils/sanitize';

interface CoverflowSwitcherProps {
  isOpen: boolean;
  songs: SavedSong[];
  activeVideoId: string | null;
  onSelectSong: (song: SavedSong) => void;
  onToggleFavorite: (song: SavedSong) => void;
  onOpenSearch: () => void;
  onClose: () => void;
}

export function CoverflowSwitcher({
  isOpen,
  songs,
  activeVideoId,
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

  useEffect(() => {
    if (isOpen) {
      setFocusIdx(initialIdx);
      wheelAccumRef.current = 0;
    }
  }, [isOpen, initialIdx]);

  useEffect(() => {
    if (!isOpen) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        e.preventDefault();
        setFocusIdx((i) => Math.min(Math.max(0, songs.length - 1), i + 1));
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        e.preventDefault();
        setFocusIdx((i) => Math.max(0, i - 1));
      } else if (e.key === 'Enter' && songs[focusIdx]) {
        e.preventDefault();
        onSelectSong(songs[focusIdx]);
        onClose();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, songs, focusIdx, onSelectSong, onClose]);

  if (!isOpen) return null;

  const focusedSong = songs[focusIdx] ?? null;

  const handleWheel = (e: React.WheelEvent) => {
    e.stopPropagation();
    const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    wheelAccumRef.current += delta;
    const threshold = 48;
    if (Math.abs(wheelAccumRef.current) >= threshold) {
      const dir = wheelAccumRef.current > 0 ? 1 : -1;
      wheelAccumRef.current = 0;
      setFocusIdx((i) => Math.max(0, Math.min(Math.max(0, songs.length - 1), i + dir)));
    }
  };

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
            <div className="coverflow-fan">
              {songs.map((song, idx) => {
                const offset = idx - focusIdx;
                const absOffset = Math.abs(offset);
                if (absOffset > 4) return null;

                const tx = offset * 112;
                const tz = -absOffset * 70;
                const rotY = offset === 0 ? 0 : offset < 0 ? 26 : -26;
                const scale = offset === 0 ? 1 : Math.max(0.62, 0.88 - absOffset * 0.1);
                const opacity = offset === 0 ? 1 : Math.max(0.32, 0.88 - absOffset * 0.18);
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
                    }}
                    onClick={() => {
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

            <div className="coverflow-hint">
              Scroll or use ← → keys • Enter or click center to play • Esc to close
            </div>
          </>
        )}
      </div>
    </div>
  );
}
