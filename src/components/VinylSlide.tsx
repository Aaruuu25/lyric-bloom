import { Disc3 } from 'lucide-react';
import type { MoodTheme } from '../types/theme';
import { sanitizeImageUrl } from '../utils/sanitize';

interface VinylSlideProps {
  isPlaying: boolean;
  coverUrl: string | null;
  title: string;
  artist: string;
  theme: MoodTheme;
  reducedMotion: boolean;
  intensityScale?: number;
}

export function VinylSlide({
  isPlaying,
  coverUrl,
  title,
  artist,
  theme,
  reducedMotion,
  intensityScale = 1,
}: VinylSlideProps) {
  const safeCover = sanitizeImageUrl(coverUrl);
  const glowOpacity = Math.min(0.65, 0.24 * intensityScale);

  return (
    <div className="vinyl-slide" aria-hidden="true">
      <div
        className="vinyl-aura"
        style={{
          background: `radial-gradient(circle, ${theme.swatch}40 0%, ${theme.auraRgba} 45%, transparent 72%)`,
          opacity: isPlaying ? glowOpacity : glowOpacity * 0.55,
        }}
      />

      <div className="vinyl-turntable">
        <div
          className={`vinyl-disc ${isPlaying && !reducedMotion ? 'is-spinning' : ''}`}
          style={{
            animationPlayState: isPlaying && !reducedMotion ? 'running' : 'paused',
            boxShadow: `0 24px 70px rgba(0,0,0,0.72), 0 0 42px ${theme.swatch}2e`,
          }}
        >
          <div className="vinyl-grooves" />
          <div className="vinyl-sheen" />

          <div className="vinyl-label">
            {safeCover ? (
              <img src={safeCover} alt={`${title} by ${artist}`} />
            ) : (
              <div className="vinyl-label-fallback">
                <Disc3 size={30} strokeWidth={1.4} />
              </div>
            )}
            <span className="vinyl-spindle" />
          </div>
        </div>

        <div className={`vinyl-tonearm ${isPlaying ? 'is-playing' : ''}`}>
          <div className="vinyl-tonearm-base" />
          <div className="vinyl-tonearm-arm">
            <div className="vinyl-tonearm-head" />
          </div>
        </div>
      </div>
    </div>
  );
}
