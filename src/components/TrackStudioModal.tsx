import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Download,
  Heart,
  ImagePlus,
  Loader2,
  Music,
  Play,
  RotateCcw,
  Search,
  Trash2,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import type { LyricLine, LyricMatch, TrackMeta, YouTubeSearchResult } from '../types/lyrics';
import { exportLrc, formatLrcTime, parseLrc } from '../utils/lrcParser';
import {
  autoTimePlainLyrics,
  cleanTrackQuery,
  extractYouTubeVideoId,
  searchSyncedLyrics,
} from '../utils/lyricsSearch';
import { useAuthBridge } from '../utils/authBridge';
import {
  DEFAULT_COLLECTIONS,
  exportLibraryJson,
  formatRelativeTime,
  importLibraryJson,
  type SavedSong,
} from '../utils/songLibrary';
import {
  disconnectSpotify,
  getSpotifyClientId,
  getSpotifyLikedTracks,
  getSpotifyRecentTracks,
  getSpotifyRedirectUri,
  isSpotifyConnected,
  searchSpotifyTracks,
  type SpotifyTrackItem,
  startSpotifyLogin,
} from '../utils/spotifyClient';

export type StudioTab = 'youtube' | 'spotify' | 'library' | 'files' | 'tap';

interface TrackStudioModalProps {
  isOpen: boolean;
  initialTab?: StudioTab;
  onClose: () => void;
  meta: TrackMeta;
  lrcText: string;
  offsetSec: number;
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  hasMedia: boolean;
  favorites: SavedSong[];
  recents24h: SavedSong[];
  onPlaySavedSong: (song: SavedSong) => void;
  onToggleSavedFavorite: (song: SavedSong) => void;
  onRemoveSavedSong: (id: string) => void;
  onSetSongCollection: (videoId: string, collection: string | undefined) => void;
  onLibraryImported: () => void;
  onChangeOffset: (offset: number) => void;
  onUpdateMeta: (meta: TrackMeta) => void;
  onUploadAudio: (file: File) => void;
  onSelectYouTube: (
    videoId: string,
    meta: TrackMeta,
    lrcText: string,
    lines: LyricLine[],
    fallbackQueue?: YouTubeSearchResult[]
  ) => void;
  onSelectSpotify: (
    track: SpotifyTrackItem,
    lrcText: string,
    lines: LyricLine[]
  ) => void;
  onUpdateYouTubeLyrics: (
    videoId: string,
    meta: TrackMeta,
    lrcText: string,
    lines: LyricLine[]
  ) => void;
  onApplyLrc: (lrcText: string, lines: LyricLine[], parsedMeta: Partial<TrackMeta>) => void;
  onPlayFromStart: () => Promise<void>;
  onPause: () => void;
}

interface TappedEntry {
  text: string;
  startTime: number;
  isInstrumental?: boolean;
}

export function TrackStudioModal({
  isOpen,
  initialTab = 'youtube',
  onClose,
  meta,
  lrcText,
  offsetSec,
  currentTime,
  duration,
  isPlaying,
  hasMedia,
  favorites,
  recents24h,
  onPlaySavedSong,
  onToggleSavedFavorite,
  onRemoveSavedSong,
  onSetSongCollection,
  onLibraryImported,
  onChangeOffset,
  onUpdateMeta,
  onUploadAudio,
  onSelectYouTube,
  onSelectSpotify,
  onUpdateYouTubeLyrics,
  onApplyLrc,
  onPlayFromStart,
  onPause,
}: TrackStudioModalProps) {
  const [tab, setTab] = useState<StudioTab>(initialTab);
  const { getToken } = useAuthBridge();
  const [draftTitle, setDraftTitle] = useState(meta.title);
  const [draftArtist, setDraftArtist] = useState(meta.artist);
  const [draftCover, setDraftCover] = useState<string | null>(meta.coverUrl);
  const [draftLrc, setDraftLrc] = useState(lrcText);

  // YouTube search state
  const [ytQuery, setYtQuery] = useState('');
  const [ytResults, setYtResults] = useState<YouTubeSearchResult[]>([]);
  const [ytSearching, setYtSearching] = useState(false);
  const [ytSearchError, setYtSearchError] = useState<string | null>(null);
  const [loadingVideoId, setLoadingVideoId] = useState<string | null>(null);
  const [lyricMatches, setLyricMatches] = useState<LyricMatch[]>([]);
  const [lyricStatus, setLyricStatus] = useState<string | null>(null);

  // Library filter state
  const [selectedCollection, setSelectedCollection] = useState<string>('All');
  const [backupStatus, setBackupStatus] = useState<string | null>(null);

  // Spotify state
  const [spotifyClientIdInput, setSpotifyClientIdInput] = useState(() => getSpotifyClientId());
  const [spotifyConnected, setSpotifyConnected] = useState(() => isSpotifyConnected());
  const [spotifyCopiedUri, setSpotifyCopiedUri] = useState(false);
  const [spotifyQuery, setSpotifyQuery] = useState('');
  const [spotifyFeed, setSpotifyFeed] = useState<'search' | 'liked' | 'recent'>('liked');
  const [spotifyResults, setSpotifyResults] = useState<SpotifyTrackItem[]>([]);
  const [spotifyLoading, setSpotifyLoading] = useState(false);
  const [spotifyError, setSpotifyError] = useState<string | null>(null);
  const [loadingSpotifyId, setLoadingSpotifyId] = useState<string | null>(null);

  // Tap-along state
  const [plainLyrics, setPlainLyrics] = useState(
    'Midnight settles on the quiet glass\nA single breath before the shadows pass\nBeneath the silver weight of sleeping trees\nEvery petal waits to hear your name'
  );
  const [isTapping, setIsTapping] = useState(false);
  const [tapIndex, setTapIndex] = useState(0);
  const [tapped, setTapped] = useState<TappedEntry[]>([]);

  useEffect(() => {
    if (isOpen) {
      setTab(initialTab);
      setDraftTitle(meta.title);
      setDraftArtist(meta.artist);
      setDraftCover(meta.coverUrl);
      setDraftLrc(lrcText);
      setSpotifyConnected(isSpotifyConnected());
    }
  }, [isOpen, initialTab, meta, lrcText]);

  const loadSpotifyFeed = async (feed: 'liked' | 'recent') => {
    setSpotifyFeed(feed);
    setSpotifyLoading(true);
    setSpotifyError(null);
    try {
      const items =
        feed === 'liked' ? await getSpotifyLikedTracks() : await getSpotifyRecentTracks();
      setSpotifyResults(items);
    } catch (err) {
      setSpotifyError(err instanceof Error ? err.message : 'Could not load Spotify tracks.');
      setSpotifyConnected(isSpotifyConnected());
    } finally {
      setSpotifyLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && tab === 'spotify' && spotifyConnected && spotifyResults.length === 0 && spotifyFeed !== 'search') {
      loadSpotifyFeed(spotifyFeed);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, tab, spotifyConnected]);

  const handleSpotifySearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!spotifyQuery.trim()) return;
    setSpotifyFeed('search');
    setSpotifyLoading(true);
    setSpotifyError(null);
    try {
      const items = await searchSpotifyTracks(spotifyQuery);
      setSpotifyResults(items);
      if (items.length === 0) setSpotifyError('No matching tracks found on Spotify.');
    } catch (err) {
      setSpotifyError(err instanceof Error ? err.message : 'Spotify search failed.');
      setSpotifyConnected(isSpotifyConnected());
    } finally {
      setSpotifyLoading(false);
    }
  };

  const handlePickSpotifyTrack = async (track: SpotifyTrackItem) => {
    setLoadingSpotifyId(track.id);
    try {
      const matches = await searchSyncedLyrics(track.name, track.artist, track.durationSec);
      const synced = matches.find((m) => Boolean(m.syncedLyrics));
      const bestLrc = synced?.syncedLyrics
        ? synced.syncedLyrics
        : matches[0]?.plainLyrics
          ? autoTimePlainLyrics(matches[0].plainLyrics, track.durationSec)
          : '';
      const parsed = bestLrc ? parseLrc(bestLrc, track.durationSec).lines : [];
      onSelectSpotify(track, bestLrc, parsed);
      onClose();
    } catch {
      onSelectSpotify(track, '', []);
      onClose();
    } finally {
      setLoadingSpotifyId(null);
    }
  };

  const plainLines = useMemo(
    () =>
      plainLyrics
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.length > 0),
    [plainLyrics]
  );

  const handleTapLine = () => {
    if (!isTapping || tapIndex >= plainLines.length) return;
    const entry: TappedEntry = {
      text: plainLines[tapIndex],
      startTime: currentTime,
    };
    setTapped((prev) => [...prev, entry]);
    setTapIndex((i) => i + 1);
  };

  const handleTapInstrumental = () => {
    if (!isTapping) return;
    setTapped((prev) => [
      ...prev,
      { text: '', startTime: currentTime, isInstrumental: true },
    ]);
  };

  const handleUndoTap = () => {
    if (tapped.length === 0) return;
    const last = tapped[tapped.length - 1];
    setTapped((prev) => prev.slice(0, -1));
    if (!last.isInstrumental) {
      setTapIndex((i) => Math.max(0, i - 1));
    }
  };

  useEffect(() => {
    if (!isOpen || tab !== 'tap' || !isTapping) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'Enter') {
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag === 'TEXTAREA' || tag === 'INPUT') return;
        e.preventDefault();
        handleTapLine();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (!isOpen) return null;

  const handleYouTubeSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = ytQuery.trim();
    if (!q) return;

    // Support direct YouTube URL or 11-char ID
    const directId = extractYouTubeVideoId(q);
    if (directId) {
      await handlePickYouTube({
        videoId: directId,
        title: draftTitle || 'YouTube Track',
        channel: draftArtist || 'YouTube',
        durationSec: 0,
        durationText: '',
        thumbnailUrl: `https://i.ytimg.com/vi/${directId}/hqdefault.jpg`,
      });
      return;
    }

    setYtSearching(true);
    setYtSearchError(null);
    try {
      const token = await getToken();
      const resp = await fetch(`/api/youtube-search?q=${encodeURIComponent(q)}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const rawText = await resp.text();
      let data: { items?: YouTubeSearchResult[]; error?: string } = {};
      try {
        data = JSON.parse(rawText) as { items?: YouTubeSearchResult[]; error?: string };
      } catch {
        throw new Error(
          resp.ok
            ? 'Search service returned an invalid response.'
            : `Search failed (HTTP ${resp.status}). Please try again.`
        );
      }
      if (!resp.ok) {
        throw new Error(data.error || 'Search failed');
      }
      setYtResults(data.items ?? []);
      if ((data.items ?? []).length === 0) {
        setYtSearchError('No embeddable videos found. Try another search term.');
      }
    } catch (err) {
      setYtSearchError(err instanceof Error ? err.message : 'YouTube search failed');
    } finally {
      setYtSearching(false);
    }
  };

  const handlePickYouTube = async (item: YouTubeSearchResult) => {
    setLoadingVideoId(item.videoId);
    setLyricStatus('Loading stream & searching lyrics…');
    setLyricMatches([]);

    const { artistGuess, titleGuess } = cleanTrackQuery(item.title, item.channel);
    let chosenMeta: TrackMeta = {
      title: titleGuess || item.title,
      artist: artistGuess || item.channel,
      coverUrl: item.thumbnailUrl,
    };

    // Start YouTube playback immediately inside the user tap gesture (critical for mobile)
    setDraftTitle(chosenMeta.title);
    setDraftArtist(chosenMeta.artist);
    setDraftCover(chosenMeta.coverUrl);
    setDraftLrc('');
    onChangeOffset(0);
    const fallbacks = ytResults.filter((r) => r.videoId !== item.videoId).slice(0, 4);
    onSelectYouTube(item.videoId, chosenMeta, '', [], fallbacks);

    let chosenLrc = '';
    try {
      const matches = await searchSyncedLyrics(item.title, item.channel, item.durationSec);
      setLyricMatches(matches);

      const synced = matches.find((m) => Boolean(m.syncedLyrics));
      if (synced && synced.syncedLyrics) {
        chosenLrc = synced.syncedLyrics;
        chosenMeta = {
          title: synced.trackName || chosenMeta.title,
          artist: synced.artistName || chosenMeta.artist,
          coverUrl: item.thumbnailUrl,
        };
        setLyricStatus(`Synced lyrics found (${synced.artistName} — ${synced.trackName})`);
      } else if (matches[0]?.plainLyrics) {
        const plainMatch = matches[0];
        setPlainLyrics(plainMatch.plainLyrics!);
        chosenLrc = autoTimePlainLyrics(plainMatch.plainLyrics!, item.durationSec);
        chosenMeta = {
          title: plainMatch.trackName || chosenMeta.title,
          artist: plainMatch.artistName || chosenMeta.artist,
          coverUrl: item.thumbnailUrl,
        };
        setLyricStatus(
          `Auto-timed plain lyrics (${plainMatch.artistName} — ${plainMatch.trackName}). Use Sync -/+ or Tap-Along to fine-tune.`
        );
      } else {
        setLyricStatus('No lyrics found automatically — paste lyrics or use Tap-Along.');
      }
    } catch {
      setLyricStatus('Could not fetch lyrics automatically — you can paste or tap lyrics.');
    }

    const parsed = parseLrc(chosenLrc, item.durationSec);
    setDraftTitle(chosenMeta.title);
    setDraftArtist(chosenMeta.artist);
    setDraftLrc(chosenLrc);
    onUpdateYouTubeLyrics(item.videoId, chosenMeta, chosenLrc, parsed.lines);
    setLoadingVideoId(null);
    if (chosenLrc) {
      onClose();
    }
  };

  const handleUseLyricMatch = (match: LyricMatch) => {
    if (match.syncedLyrics) {
      const parsed = parseLrc(match.syncedLyrics, duration);
      setDraftLrc(match.syncedLyrics);
      onApplyLrc(match.syncedLyrics, parsed.lines, {
        title: match.trackName,
        artist: match.artistName,
      });
      onClose();
    } else if (match.plainLyrics) {
      const autoLrc = autoTimePlainLyrics(match.plainLyrics, duration);
      const parsed = parseLrc(autoLrc, duration);
      setPlainLyrics(match.plainLyrics);
      setDraftLrc(autoLrc);
      onApplyLrc(autoLrc, parsed.lines, {
        title: match.trackName,
        artist: match.artistName,
      });
      onClose();
    }
  };

  const handleAudioChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    onUploadAudio(file);
    const cleanName = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ');
    if (!draftTitle || draftTitle === 'Nocturne in Bloom') {
      setDraftTitle(cleanName);
    }
  };

  const handleLrcFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setDraftLrc(text);
    const parsed = parseLrc(text, duration);
    if (parsed.meta.title) setDraftTitle(parsed.meta.title);
    if (parsed.meta.artist) setDraftArtist(parsed.meta.artist);
  };

  const handleCoverChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    setDraftCover(url);
  };

  const handleSaveFiles = () => {
    onUpdateMeta({
      title: draftTitle.trim() || 'Untitled Track',
      artist: draftArtist.trim() || 'Unknown Artist',
      coverUrl: draftCover,
    });
    const parsed = parseLrc(draftLrc, duration);
    onApplyLrc(draftLrc, parsed.lines, parsed.meta);
    onClose();
  };

  const handleStartTapAlong = async () => {
    if (plainLines.length === 0 || !hasMedia) return;
    setTapped([]);
    setTapIndex(0);
    setIsTapping(true);
    await onPlayFromStart();
  };

  const handleFinishTapAlong = (andClose: boolean) => {
    setIsTapping(false);
    onPause();
    const lrcLines = tapped.map(
      (t) => `[${formatLrcTime(t.startTime)}]${t.isInstrumental ? '' : t.text}`
    );
    const generatedLrc = lrcLines.join('\n');
    setDraftLrc(generatedLrc);

    const parsed = parseLrc(generatedLrc, duration);
    onUpdateMeta({
      title: draftTitle.trim() || 'Untitled Track',
      artist: draftArtist.trim() || 'Unknown Artist',
      coverUrl: draftCover,
    });
    onApplyLrc(generatedLrc, parsed.lines, {});
    if (andClose) {
      onClose();
    } else {
      setTab('files');
    }
  };

  const handleDownloadLrc = () => {
    const linesToExport: LyricLine[] = tapped.map((t, idx) => ({
      id: `tap-${idx}`,
      startTime: t.startTime,
      endTime: t.startTime + 3,
      text: t.text,
      isInstrumental: t.isInstrumental,
    }));
    const content = exportLrc(linesToExport, { title: draftTitle, artist: draftArtist });
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(draftTitle || 'lyrics').replace(/[^a-z0-9-_ ]/gi, '_')}.lrc`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="studio-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Song Search and Lyrics Studio"
    >
      <div className="studio-modal" onClick={(e) => e.stopPropagation()}>
        <div className="studio-header">
          <div>
            <h2>Song &amp; Lyrics Studio</h2>
            <p>Search any song on YouTube with auto-synced lyrics, or upload your own files.</p>
          </div>
          <button type="button" className="studio-close" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="studio-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'youtube'}
            className={`studio-tab ${tab === 'youtube' ? 'is-active' : ''}`}
            onClick={() => setTab('youtube')}
          >
            <Search size={14} />
            <span>YouTube</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'spotify'}
            className={`studio-tab studio-tab-spotify ${tab === 'spotify' ? 'is-active' : ''}`}
            onClick={() => setTab('spotify')}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12 1.5C6.2 1.5 1.5 6.2 1.5 12S6.2 22.5 12 22.5 22.5 17.8 22.5 12 17.8 1.5 12 1.5zm4.8 15.1c-.2.3-.6.4-.9.2-2.5-1.5-5.6-1.9-9.3-1-.4.1-.7-.2-.8-.5-.1-.4.2-.7.5-.8 4.1-.9 7.5-.5 10.3 1.2.3.2.4.6.2.9zm1.3-2.9c-.2.4-.7.5-1.1.3-2.9-1.8-7.2-2.3-10.6-1.2-.4.1-.9-.1-1-.5-.1-.4.1-.9.5-1 3.9-1.2 8.7-.6 12 1.4.4.2.5.7.2 1zm.1-3c-3.4-2-9.1-2.2-12.4-1.2-.5.2-1.1-.1-1.2-.7-.2-.5.1-1.1.7-1.2 3.8-1.1 10-.9 14 1.4.5.3.6.9.4 1.4-.3.5-.9.6-1.5.3z" />
            </svg>
            <span>Spotify</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'library'}
            className={`studio-tab ${tab === 'library' ? 'is-active' : ''}`}
            onClick={() => setTab('library')}
          >
            <Heart size={14} />
            <span>Library</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'files'}
            className={`studio-tab ${tab === 'files' ? 'is-active' : ''}`}
            onClick={() => setTab('files')}
          >
            Audio &amp; .lrc
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'tap'}
            className={`studio-tab ${tab === 'tap' ? 'is-active' : ''}`}
            onClick={() => setTab('tap')}
          >
            Tap-Along
          </button>
        </div>

        {tab === 'youtube' ? (
          <div className="studio-body">
            <form className="yt-search-form" onSubmit={handleYouTubeSearch}>
              <div className="yt-search-input-wrap">
                <Search size={16} className="yt-search-icon" />
                <input
                  type="text"
                  value={ytQuery}
                  onChange={(e) => setYtQuery(e.target.value)}
                  placeholder="Search song & artist (e.g. Midnight City M83) or paste YouTube URL..."
                  autoFocus
                />
              </div>
              <button
                type="submit"
                className="studio-btn-primary"
                disabled={ytSearching || !ytQuery.trim()}
              >
                {ytSearching ? <Loader2 size={15} className="spin" /> : <Search size={15} />}
                <span>Search</span>
              </button>
            </form>

            {ytSearchError && <div className="yt-status-msg is-error">{ytSearchError}</div>}
            {lyricStatus && <div className="yt-status-msg">{lyricStatus}</div>}

            {lyricMatches.length > 0 && (
              <div className="yt-lyric-alts">
                <div className="yt-section-label">Available Lyric Matches</div>
                <div className="yt-alt-list">
                  {lyricMatches.slice(0, 4).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      className="yt-alt-chip"
                      onClick={() => handleUseLyricMatch(m)}
                    >
                      <span>
                        {m.artistName} — {m.trackName}
                      </span>
                      <span className="yt-alt-badge">
                        {m.syncedLyrics ? 'Synced' : 'Plain'}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="yt-results-list">
              {ytResults.map((item) => {
                const isBusy = loadingVideoId === item.videoId;
                return (
                  <button
                    key={item.videoId}
                    type="button"
                    className="yt-result-card"
                    disabled={loadingVideoId !== null}
                    onClick={() => handlePickYouTube(item)}
                  >
                    <div className="yt-thumb">
                      <img src={item.thumbnailUrl} alt="" loading="lazy" />
                      {item.durationText && (
                        <span className="yt-duration">{item.durationText}</span>
                      )}
                    </div>
                    <div className="yt-result-info">
                      <div className="yt-result-title">{item.title}</div>
                      <div className="yt-result-channel">{item.channel}</div>
                    </div>
                    <div className="yt-result-action">
                      {isBusy ? (
                        <Loader2 size={16} className="spin" />
                      ) : (
                        <Play size={16} fill="currentColor" />
                      )}
                    </div>
                  </button>
                );
              })}

              {!ytSearching && ytResults.length === 0 && !ytSearchError && (
                <div className="yt-empty-hint">
                  Search any song above. We&apos;ll stream the audio from YouTube and automatically
                  fetch timed lyrics to animate on screen.
                </div>
              )}
            </div>

            <div className="studio-offset-bar">
              <span>Lyric Sync Offset</span>
              <div className="studio-offset-controls">
                <button
                  type="button"
                  className="studio-btn-ghost"
                  onClick={() => onChangeOffset(Number((offsetSec - 0.5).toFixed(2)))}
                >
                  -0.5s
                </button>
                <span className="studio-offset-val">
                  {offsetSec > 0 ? `+${offsetSec.toFixed(1)}s` : `${offsetSec.toFixed(1)}s`}
                </span>
                <button
                  type="button"
                  className="studio-btn-ghost"
                  onClick={() => onChangeOffset(Number((offsetSec + 0.5).toFixed(2)))}
                >
                  +0.5s
                </button>
              </div>
            </div>
          </div>
        ) : tab === 'spotify' ? (
          <div className="studio-body">
            {!spotifyConnected ? (
              <div className="spotify-hero-card">
                <div className="spotify-hero-head">
                  <div className="spotify-badge-icon" aria-hidden="true">
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M12 1.5C6.2 1.5 1.5 6.2 1.5 12S6.2 22.5 12 22.5 22.5 17.8 22.5 12 17.8 1.5 12 1.5zm4.8 15.1c-.2.3-.6.4-.9.2-2.5-1.5-5.6-1.9-9.3-1-.4.1-.7-.2-.8-.5-.1-.4.2-.7.5-.8 4.1-.9 7.5-.5 10.3 1.2.3.2.4.6.2.9zm1.3-2.9c-.2.4-.7.5-1.1.3-2.9-1.8-7.2-2.3-10.6-1.2-.4.1-.9-.1-1-.5-.1-.4.1-.9.5-1 3.9-1.2 8.7-.6 12 1.4.4.2.5.7.2 1zm.1-3c-3.4-2-9.1-2.2-12.4-1.2-.5.2-1.1-.1-1.2-.7-.2-.5.1-1.1.7-1.2 3.8-1.1 10-.9 14 1.4.5.3.6.9.4 1.4-.3.5-.9.6-1.5.3z" />
                    </svg>
                  </div>
                  <div>
                    <h3 className="spotify-hero-title">Listen with Spotify</h3>
                    <p className="spotify-hero-sub">
                      Stream your Liked Songs, Recently Played &amp; catalog with blooming lyrics.
                    </p>
                  </div>
                </div>

                <div className="spotify-input-group">
                  <label htmlFor="spotify-client-id">Spotify Client ID</label>
                  <div className="spotify-connect-row">
                    <input
                      id="spotify-client-id"
                      type="text"
                      value={spotifyClientIdInput}
                      onChange={(e) => setSpotifyClientIdInput(e.target.value)}
                      placeholder="Paste Client ID from Spotify Developer Dashboard…"
                    />
                    <button
                      type="button"
                      className="spotify-connect-btn"
                      onClick={() => {
                        setSpotifyError(null);
                        startSpotifyLogin(spotifyClientIdInput).catch((err) => {
                          setSpotifyError(
                            err instanceof Error ? err.message : 'Could not start Spotify login.'
                          );
                        });
                      }}
                    >
                      Connect
                    </button>
                  </div>
                </div>

                {spotifyError && <p className="yt-error">{spotifyError}</p>}

                <div className="spotify-uri-bar">
                  <span className="spotify-uri-label">Redirect URI</span>
                  <span className="spotify-uri-val" title={getSpotifyRedirectUri()}>
                    {getSpotifyRedirectUri()}
                  </span>
                  <button
                    type="button"
                    className="spotify-uri-copy"
                    onClick={() => {
                      navigator.clipboard?.writeText(getSpotifyRedirectUri()).catch(() => {});
                      setSpotifyCopiedUri(true);
                      window.setTimeout(() => setSpotifyCopiedUri(false), 1800);
                    }}
                  >
                    {spotifyCopiedUri ? <Check size={12} /> : null}
                    <span>{spotifyCopiedUri ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>

                <p className="spotify-footnote">
                  Premium plays natively via Spotify Web Playback SDK; Free accounts auto-play synced audio.
                </p>
              </div>
            ) : (
              <>
                <form className="yt-search-form" onSubmit={handleSpotifySearch}>
                  <div className="yt-search-input-wrap spotify-search-wrap">
                    <Search size={16} className="yt-search-icon" />
                    <input
                      type="text"
                      value={spotifyQuery}
                      onChange={(e) => setSpotifyQuery(e.target.value)}
                      placeholder="Search any song or artist on Spotify…"
                      aria-label="Search Spotify"
                    />
                  </div>
                  <button
                    type="submit"
                    className="spotify-connect-btn"
                    disabled={spotifyLoading || !spotifyQuery.trim()}
                  >
                    {spotifyLoading ? <Loader2 size={15} className="spin" /> : 'Search'}
                  </button>
                </form>

                <div className="spotify-status-bar">
                  <div className="spotify-status-pill">
                    <span className="spotify-dot" aria-hidden="true" />
                    <span>Spotify</span>
                  </div>
                  <div className="spotify-feed-pills">
                    <button
                      type="button"
                      className={`spotify-pill ${spotifyFeed === 'liked' ? 'is-active' : ''}`}
                      onClick={() => loadSpotifyFeed('liked')}
                    >
                      Liked Songs
                    </button>
                    <button
                      type="button"
                      className={`spotify-pill ${spotifyFeed === 'recent' ? 'is-active' : ''}`}
                      onClick={() => loadSpotifyFeed('recent')}
                    >
                      Recently Played
                    </button>
                  </div>
                  <button
                    type="button"
                    className="spotify-disconnect-btn"
                    onClick={() => {
                      disconnectSpotify();
                      setSpotifyConnected(false);
                      setSpotifyResults([]);
                    }}
                  >
                    Disconnect
                  </button>
                </div>

                {spotifyError && <p className="yt-error">{spotifyError}</p>}

                <div className="yt-results">
                  {spotifyResults.map((track) => {
                    const isLoading = loadingSpotifyId === track.id;
                    return (
                      <button
                        key={track.id}
                        type="button"
                        className="yt-card spotify-track-card"
                        onClick={() => handlePickSpotifyTrack(track)}
                        disabled={Boolean(loadingSpotifyId)}
                      >
                        <div className="spotify-thumb-wrap">
                          {track.coverUrl ? (
                            <img src={track.coverUrl} alt="" loading="lazy" />
                          ) : (
                            <Music size={18} />
                          )}
                        </div>
                        <div className="yt-card-info">
                          <div className="yt-card-title">{track.name}</div>
                          <div className="yt-card-channel">
                            {track.artist}
                            {track.album ? ` • ${track.album}` : ''}
                          </div>
                        </div>
                        <span className="spotify-track-dur">{track.durationText}</span>
                        <div className="yt-card-action spotify-play-action">
                          {isLoading ? <Loader2 size={16} className="spin" /> : <Play size={16} />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        ) : tab === 'library' ? (
          <div className="studio-body">
            {(() => {
              const allCollections = Array.from(
                new Set([
                  ...DEFAULT_COLLECTIONS,
                  ...favorites.map((f) => f.collection).filter((c): c is string => Boolean(c)),
                ])
              );
              const filteredFavorites =
                selectedCollection === 'All'
                  ? favorites
                  : favorites.filter((f) => f.collection === selectedCollection);

              const handleExportBackup = () => {
                const json = exportLibraryJson();
                const blob = new Blob([json], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `petal-and-verse-library-${new Date().toISOString().slice(0, 10)}.json`;
                a.click();
                URL.revokeObjectURL(url);
                setBackupStatus('Library backup downloaded.');
              };

              const handleImportBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
                const file = e.target.files?.[0];
                if (!file) return;
                try {
                  const text = await file.text();
                  const res = importLibraryJson(text);
                  onLibraryImported();
                  setBackupStatus(`Imported ${res.added} new songs (${res.total} total).`);
                } catch {
                  setBackupStatus('Invalid library backup file.');
                }
              };

              return (
                <>
                  <div className="lib-collections-bar">
                    {['All', ...allCollections].map((col) => (
                      <button
                        key={col}
                        type="button"
                        className={`yt-alt-chip ${selectedCollection === col ? 'is-active' : ''}`}
                        onClick={() => setSelectedCollection(col)}
                      >
                        {col}
                      </button>
                    ))}
                  </div>

                  <div className="lib-section">
                    <div className="yt-section-label">
                      <Heart size={12} /> Favorites ({filteredFavorites.length})
                    </div>
                    {filteredFavorites.length === 0 ? (
                      <div className="lib-empty">
                        {selectedCollection === 'All'
                          ? 'Tap the heart icon on any playing song to keep it in your favorites.'
                          : `No favorites in "${selectedCollection}" yet.`}
                      </div>
                    ) : (
                      <div className="yt-results-list">
                        {filteredFavorites.map((song) => (
                          <div key={`fav-${song.id}`} className="lib-row">
                            <button
                              type="button"
                              className="lib-play-btn"
                              onClick={() => {
                                onPlaySavedSong(song);
                                onClose();
                              }}
                            >
                              <div className="yt-thumb">
                                {song.meta.coverUrl && (
                                  <img src={song.meta.coverUrl} alt="" loading="lazy" />
                                )}
                              </div>
                              <div className="yt-result-info">
                                <div className="yt-result-title">{song.meta.title}</div>
                                <div className="yt-result-channel">
                                  {song.meta.artist}
                                  {song.offsetSec !== 0
                                    ? ` • Sync ${song.offsetSec > 0 ? '+' : ''}${song.offsetSec.toFixed(1)}s`
                                    : ''}
                                </div>
                              </div>
                            </button>
                            <select
                              className="lib-col-select"
                              aria-label="Assign mood playlist"
                              value={song.collection ?? ''}
                              onChange={(e) =>
                                onSetSongCollection(
                                  song.videoId,
                                  e.target.value || undefined
                                )
                              }
                            >
                              <option value="">No playlist</option>
                              {allCollections.map((c) => (
                                <option key={c} value={c}>
                                  {c}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              className="lib-icon-btn is-favorited"
                              onClick={() => onToggleSavedFavorite(song)}
                              title="Remove from favorites"
                              aria-label="Remove from favorites"
                            >
                              <Heart size={15} fill="currentColor" />
                            </button>
                            <button
                              type="button"
                              className="lib-icon-btn"
                              onClick={() => onRemoveSavedSong(song.id)}
                              title="Remove"
                              aria-label="Remove"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="lib-section">
                    <div className="yt-section-label">
                      <Clock size={12} /> Played in Last 24 Hours ({recents24h.length})
                    </div>
                    {recents24h.length === 0 ? (
                      <div className="lib-empty">
                        Songs you play from YouTube appear here for 24 hours.
                      </div>
                    ) : (
                      <div className="yt-results-list">
                        {recents24h.map((song) => (
                          <div key={`rec-${song.id}`} className="lib-row">
                            <button
                              type="button"
                              className="lib-play-btn"
                              onClick={() => {
                                onPlaySavedSong(song);
                                onClose();
                              }}
                            >
                              <div className="yt-thumb">
                                {song.meta.coverUrl && (
                                  <img src={song.meta.coverUrl} alt="" loading="lazy" />
                                )}
                              </div>
                              <div className="yt-result-info">
                                <div className="yt-result-title">{song.meta.title}</div>
                                <div className="yt-result-channel">
                                  {song.meta.artist} • {formatRelativeTime(song.playedAt)}
                                </div>
                              </div>
                            </button>
                            <button
                              type="button"
                              className={`lib-icon-btn ${song.isFavorite ? 'is-favorited' : ''}`}
                              onClick={() => onToggleSavedFavorite(song)}
                              title={song.isFavorite ? 'Remove from favorites' : 'Add to favorites'}
                              aria-label={
                                song.isFavorite ? 'Remove from favorites' : 'Add to favorites'
                              }
                            >
                              <Heart size={15} fill={song.isFavorite ? 'currentColor' : 'none'} />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="lib-backup-row">
                    <div className="lib-backup-actions">
                      <button
                        type="button"
                        className="studio-btn-ghost"
                        onClick={handleExportBackup}
                      >
                        <Download size={14} />
                        <span>Export JSON</span>
                      </button>
                      <label className="studio-btn-ghost lib-import-label">
                        <Upload size={14} />
                        <span>Import JSON</span>
                        <input
                          type="file"
                          accept=".json,application/json"
                          onChange={handleImportBackup}
                        />
                      </label>
                    </div>
                    {backupStatus && <span className="studio-count">{backupStatus}</span>}
                  </div>
                </>
              );
            })()}
          </div>
        ) : tab === 'files' ? (
          <div className="studio-body">
            <div className="studio-upload-row">
              <label className="studio-file-btn">
                <Music size={16} />
                <span>Upload Audio (MP3 / M4A)</span>
                <input
                  type="file"
                  accept="audio/*,.mp3,.m4a,.wav,.ogg,.aac,.flac"
                  onChange={handleAudioChange}
                />
              </label>

              <label className="studio-file-btn">
                <Upload size={16} />
                <span>Upload .lrc File</span>
                <input type="file" accept=".lrc,.txt" onChange={handleLrcFileChange} />
              </label>
            </div>

            <div className="studio-meta-grid">
              <div className="studio-cover-picker">
                <label className="studio-cover-preview" title="Upload cover art">
                  {draftCover ? (
                    <img src={draftCover} alt="Cover preview" />
                  ) : (
                    <ImagePlus size={22} />
                  )}
                  <input type="file" accept="image/*" onChange={handleCoverChange} />
                </label>
                {draftCover && (
                  <button
                    type="button"
                    className="studio-link-btn"
                    onClick={() => setDraftCover(null)}
                  >
                    Remove cover
                  </button>
                )}
              </div>

              <div className="studio-fields">
                <label className="studio-field">
                  <span>Title</span>
                  <input
                    type="text"
                    value={draftTitle}
                    onChange={(e) => setDraftTitle(e.target.value)}
                    placeholder="Song title"
                  />
                </label>
                <label className="studio-field">
                  <span>Artist</span>
                  <input
                    type="text"
                    value={draftArtist}
                    onChange={(e) => setDraftArtist(e.target.value)}
                    placeholder="Artist name"
                  />
                </label>
              </div>
            </div>

            <label className="studio-field">
              <span>Timed Lyrics (.lrc)</span>
              <textarea
                rows={6}
                value={draftLrc}
                onChange={(e) => setDraftLrc(e.target.value)}
                placeholder="[00:04.00]Paste .lrc timestamps here, or use Tap-Along..."
                spellCheck={false}
              />
            </label>

            <div className="studio-footer">
              <div className="studio-footer-right">
                <button type="button" className="studio-btn-ghost" onClick={onClose}>
                  Cancel
                </button>
                <button type="button" className="studio-btn-primary" onClick={handleSaveFiles}>
                  <Check size={15} />
                  <span>Apply &amp; Play</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="studio-body">
            {!isTapping ? (
              <>
                <label className="studio-field">
                  <span>Paste Plain Lyrics (one line per phrase)</span>
                  <textarea
                    rows={8}
                    value={plainLyrics}
                    onChange={(e) => setPlainLyrics(e.target.value)}
                    placeholder="Paste your song lyrics here, one line per line..."
                  />
                </label>
                <p className="studio-hint">
                  Press <strong>Start Tap-Along</strong> to play the current track from the start.
                  Tap the button (or press <kbd>Space</kbd>) right as each line begins.
                </p>
                <div className="studio-footer">
                  <span className="studio-count">{plainLines.length} lines ready</span>
                  <button
                    type="button"
                    className="studio-btn-primary"
                    disabled={plainLines.length === 0 || !hasMedia}
                    onClick={handleStartTapAlong}
                  >
                    <Play size={15} />
                    <span>Start Tap-Along</span>
                  </button>
                </div>
              </>
            ) : (
              <div className="tap-stage">
                <div className="tap-status-row">
                  <span>
                    Line {Math.min(tapIndex + 1, plainLines.length)} of {plainLines.length}
                  </span>
                  <span className="tap-clock">
                    {formatLrcTime(currentTime)} {isPlaying ? '• Playing' : '• Paused'}
                  </span>
                </div>

                <div className="tap-cue-card">
                  <div className="tap-cue-label">
                    {tapIndex < plainLines.length ? 'Tap when this line begins:' : 'All lines timed!'}
                  </div>
                  <div className="tap-cue-current">
                    {tapIndex < plainLines.length
                      ? plainLines[tapIndex]
                      : 'Ready to apply your timestamps.'}
                  </div>
                  {tapIndex + 1 < plainLines.length && (
                    <div className="tap-cue-next">Next: {plainLines[tapIndex + 1]}</div>
                  )}
                </div>

                <div className="tap-actions">
                  {tapIndex < plainLines.length && (
                    <button type="button" className="tap-big-btn" onClick={handleTapLine}>
                      Tap Line (Space)
                    </button>
                  )}

                  <div className="tap-secondary-row">
                    <button
                      type="button"
                      className="studio-btn-ghost"
                      onClick={handleTapInstrumental}
                    >
                      + Instrumental Break
                    </button>
                    <button
                      type="button"
                      className="studio-btn-ghost"
                      disabled={tapped.length === 0}
                      onClick={handleUndoTap}
                    >
                      <Undo2 size={14} />
                      <span>Undo</span>
                    </button>
                    <button
                      type="button"
                      className="studio-btn-ghost"
                      onClick={handleStartTapAlong}
                    >
                      <RotateCcw size={14} />
                      <span>Restart</span>
                    </button>
                  </div>
                </div>

                <div className="studio-footer">
                  <button
                    type="button"
                    className="studio-btn-ghost"
                    disabled={tapped.length === 0}
                    onClick={handleDownloadLrc}
                  >
                    <Download size={15} />
                    <span>Download .lrc</span>
                  </button>
                  <button
                    type="button"
                    className="studio-btn-primary"
                    disabled={tapped.length === 0}
                    onClick={() => handleFinishTapAlong(true)}
                  >
                    <Check size={15} />
                    <span>Apply Timestamps</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
