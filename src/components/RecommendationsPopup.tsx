import { useEffect, useRef, useState } from 'react';
import { ListMusic, Loader2, Play, Sparkles, X } from 'lucide-react';
import { useAuthBridge } from '../utils/authBridge';
import type { YouTubeSearchResult } from '../types/lyrics';
import { sanitizeImageUrl } from '../utils/sanitize';

export interface YouTubeRecommendation {
  kind: 'video' | 'playlist';
  id: string;
  videoId?: string;
  playlistId?: string;
  title: string;
  channel: string;
  durationText?: string;
  thumbnailUrl: string;
}

interface RecommendationsPopupProps {
  seedVideoId: string | null;
  suppressed?: boolean;
  onSelectVideo: (item: YouTubeSearchResult) => void;
  onSelectPlaylist: (title: string, items: YouTubeSearchResult[]) => void;
}

const DISPLAY_DURATION_MS = 10_000;

export function RecommendationsPopup({
  seedVideoId,
  suppressed = false,
  onSelectVideo,
  onSelectPlaylist,
}: RecommendationsPopupProps) {
  const { getToken } = useAuthBridge();
  const [items, setItems] = useState<YouTubeRecommendation[]>([]);
  const [visible, setVisible] = useState(false);
  const [closing, setClosing] = useState(false);
  const [paused, setPaused] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const lastFetchedSeedRef = useRef<string | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const fadeTimerRef = useRef<number | null>(null);
  const remainingRef = useRef<number>(DISPLAY_DURATION_MS);
  const startedAtRef = useRef<number>(0);

  const clearTimers = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (fadeTimerRef.current !== null) {
      window.clearTimeout(fadeTimerRef.current);
      fadeTimerRef.current = null;
    }
  };

  const dismiss = () => {
    clearTimers();
    setClosing(true);
    fadeTimerRef.current = window.setTimeout(() => {
      fadeTimerRef.current = null;
      setVisible(false);
      setClosing(false);
    }, 280);
  };

  useEffect(() => () => clearTimers(), []);

  useEffect(() => {
    if (!seedVideoId || suppressed || lastFetchedSeedRef.current === seedVideoId) return;
    lastFetchedSeedRef.current = seedVideoId;

    let cancelled = false;
    const run = async () => {
      try {
        const token = await getToken();
        const resp = await fetch(
          `/api/youtube-recommendations?v=${encodeURIComponent(seedVideoId)}`,
          { headers: token ? { Authorization: `Bearer ${token}` } : {} }
        );
        if (!resp.ok || cancelled) return;
        const data = (await resp.json()) as { items?: YouTubeRecommendation[] };
        if (cancelled || !data.items || data.items.length === 0) return;

        clearTimers();
        setItems(data.items.slice(0, 6));
        remainingRef.current = DISPLAY_DURATION_MS;
        setClosing(false);
        setPaused(false);
        setVisible(true);
      } catch {
        // Silent fail — popup is non-critical
      }
    };
    void run();

    return () => {
      cancelled = true;
    };
  }, [seedVideoId, suppressed, getToken]);

  useEffect(() => {
    if (!visible || closing || paused) return;

    startedAtRef.current = Date.now();
    closeTimerRef.current = window.setTimeout(() => {
      dismiss();
    }, remainingRef.current);

    return () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      remainingRef.current = Math.max(0, remainingRef.current - (Date.now() - startedAtRef.current));
    };
  }, [visible, closing, paused]);

  if (!visible || suppressed || items.length === 0) return null;

  const handleClickItem = async (rec: YouTubeRecommendation) => {
    if (busyId) return;
    if (rec.kind === 'video' && rec.videoId) {
      dismiss();
      onSelectVideo({
        videoId: rec.videoId,
        title: rec.title,
        channel: rec.channel,
        durationSec: 0,
        durationText: rec.durationText ?? '',
        thumbnailUrl: rec.thumbnailUrl,
      });
      return;
    }

    if (rec.kind === 'playlist' && rec.playlistId) {
      setBusyId(rec.id);
      setPaused(true);
      try {
        const token = await getToken();
        const params = new URLSearchParams({ list: rec.playlistId });
        if (rec.videoId) params.set('v', rec.videoId);
        const resp = await fetch(`/api/youtube-playlist?${params.toString()}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (!resp.ok) {
          setBusyId(null);
          setPaused(false);
          return;
        }
        const data = (await resp.json()) as {
          title?: string;
          items?: YouTubeSearchResult[];
        };
        if (data.items && data.items.length > 0) {
          dismiss();
          onSelectPlaylist(data.title || rec.title, data.items);
        } else {
          setBusyId(null);
          setPaused(false);
        }
      } catch {
        setBusyId(null);
        setPaused(false);
      }
    }
  };

  return (
    <aside
      className={`yt-rec-popup ${closing ? 'is-closing' : ''} ${paused ? 'is-paused' : ''}`}
      role="complementary"
      aria-label="YouTube recommendations"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => {
        if (!busyId) setPaused(false);
      }}
      onTouchStart={() => setPaused(true)}
    >
      <div className="yt-rec-header">
        <span className="yt-rec-kicker">
          <Sparkles size={12} />
          Suggested for you
        </span>
        <button
          type="button"
          className="yt-rec-close"
          onClick={dismiss}
          aria-label="Dismiss suggestions"
        >
          <X size={13} />
        </button>
      </div>

      <div className="yt-rec-list">
        {items.map((rec) => {
          const safeThumb = sanitizeImageUrl(rec.thumbnailUrl);
          const isPlaylist = rec.kind === 'playlist';
          const isBusy = busyId === rec.id;
          return (
            <button
              key={rec.id}
              type="button"
              className="yt-rec-item"
              disabled={busyId !== null}
              onClick={() => void handleClickItem(rec)}
            >
              <div className="yt-rec-thumb">
                {safeThumb ? (
                  <img src={safeThumb} alt="" loading="lazy" />
                ) : (
                  <span className="yt-rec-thumb-fallback">
                    {isPlaylist ? <ListMusic size={14} /> : <Play size={14} />}
                  </span>
                )}
                {isPlaylist && (
                  <span className="yt-rec-badge">{rec.durationText || 'Mix'}</span>
                )}
              </div>
              <div className="yt-rec-info">
                <div className="yt-rec-title">{rec.title}</div>
                <div className="yt-rec-channel">{rec.channel}</div>
              </div>
              <span className="yt-rec-action" aria-hidden="true">
                {isBusy ? (
                  <Loader2 size={13} className="spin" />
                ) : isPlaylist ? (
                  <ListMusic size={13} />
                ) : (
                  <Play size={12} fill="currentColor" />
                )}
              </span>
            </button>
          );
        })}
      </div>

      <div className="yt-rec-progress" aria-hidden="true">
        <div
          key={seedVideoId ?? 'rec'}
          className="yt-rec-progress-bar"
          style={{
            animationDuration: `${DISPLAY_DURATION_MS}ms`,
            animationPlayState: paused || closing ? 'paused' : 'running',
          }}
        />
      </div>
    </aside>
  );
}
