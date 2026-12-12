import { Disc3, Heart, Pencil, PictureInPicture2, Share2 } from 'lucide-react';
import type { TrackMeta } from '../types/lyrics';

interface NowPlayingCardProps {
  meta: TrackMeta;
  currentTime: number;
  duration: number;
  controlsVisible: boolean;
  canFavorite: boolean;
  isFavorite: boolean;
  isPlaying?: boolean;
  isPipOpen: boolean;
  onToggleFavorite: () => void;
  onTogglePip: () => void;
  onOpenCoverflow: () => void;
  onShareClick: () => void;
  onEditClick: () => void;
}

export function NowPlayingCard({
  meta,
  currentTime,
  duration,
  controlsVisible,
  canFavorite,
  isFavorite,
  isPlaying = false,
  isPipOpen,
  onToggleFavorite,
  onTogglePip,
  onOpenCoverflow,
  onShareClick,
  onEditClick,
}: NowPlayingCardProps) {
  const progress = duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0;

  return (
    <div className="now-playing-card" role="region" aria-label="Now playing">
      <button
        type="button"
        className="now-playing-cover"
        onClick={onOpenCoverflow}
        title="Quick Song Switcher (Ctrl+Shift+Z or Alt+S)"
        aria-label="Open 3D Song Switcher"
        style={{ padding: 0, border: 'none', cursor: 'pointer' }}
      >
        {meta.coverUrl ? (
          <img src={meta.coverUrl} alt={`${meta.title} cover`} />
        ) : (
          <div className="now-playing-cover-fallback">
            <Disc3 size={20} strokeWidth={1.5} />
          </div>
        )}
      </button>

      <div className="now-playing-info">
        <div className="now-playing-title-row">
          <div className="now-playing-title" title={meta.title}>
            {meta.title || 'Untitled Track'}
          </div>
          {isPlaying && (
            <span className="now-playing-eq" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          )}
        </div>
        <div className="now-playing-artist" title={meta.artist}>
          {meta.artist || 'Unknown Artist'}
        </div>
      </div>

      {canFavorite && (
        <>
          <button
            type="button"
            className={`now-playing-edit ${isFavorite ? 'is-favorited' : controlsVisible ? 'is-visible' : 'is-subtle'}`}
            onClick={onToggleFavorite}
            title={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
            aria-label={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
          >
            <Heart size={13} fill={isFavorite ? 'currentColor' : 'none'} />
          </button>
          <button
            type="button"
            className={`now-playing-edit ${controlsVisible ? 'is-visible' : 'is-subtle'}`}
            onClick={onShareClick}
            title="Copy shareable link with flower & theme"
            aria-label="Share song link"
          >
            <Share2 size={13} />
          </button>
        </>
      )}

      <button
        type="button"
        className={`now-playing-edit ${
          isPipOpen ? 'is-active' : controlsVisible ? 'is-visible' : 'is-subtle'
        }`}
        onClick={onTogglePip}
        title={isPipOpen ? 'Close floating PiP screen' : 'Float lyrics on top of screen (PiP)'}
        aria-label={isPipOpen ? 'Close floating PiP screen' : 'Float lyrics on top of screen'}
      >
        <PictureInPicture2 size={13} />
      </button>

      <button
        type="button"
        className={`now-playing-edit ${controlsVisible ? 'is-visible' : 'is-subtle'}`}
        onClick={onEditClick}
        title="Edit track & lyrics"
        aria-label="Edit track and lyrics"
      >
        <Pencil size={13} />
      </button>

      <div className="now-playing-progress-track" aria-hidden="true">
        <div
          className="now-playing-progress-fill"
          style={{ transform: `scaleX(${progress})` }}
        />
      </div>
    </div>
  );
}
