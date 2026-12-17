import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Clock,
  Download,
  Heart,
  ImagePlus,
  ListMusic,
  Loader2,
  Music,
  Play,
  Plus,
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
  extractYouTubePlaylistId,
  extractYouTubeVideoId,
  searchSyncedLyrics,
} from '../utils/lyricsSearch';
import { useAuthBridge } from '../utils/authBridge';
import {
  type CustomPlaylist,
  DEFAULT_COLLECTIONS,
  exportLibraryJson,
  formatRelativeTime,
  getAllSavedSongsMap,
  importLibraryJson,
  type SavedSong,
} from '../utils/songLibrary';

const ytClientCache = new Map<string, YouTubeSearchResult[]>();
const YT_CLIENT_CACHE_MAX = 60;
let activeYtSearchController: AbortController | null = null;

export type StudioTab = 'youtube' | 'playlists' | 'library' | 'files' | 'tap';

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
  playlists: CustomPlaylist[];
  activePlaylistId: string | null;
  onCreatePlaylist: (name: string) => CustomPlaylist;
  onDeletePlaylist: (playlistId: string) => void;
  onToggleSongInPlaylist: (playlistId: string, song: SavedSong) => void;
  onMoveSongInPlaylist: (playlistId: string, videoId: string, dir: -1 | 1) => void;
  onPlayPlaylist: (playlistId: string) => void;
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
  playlists,
  activePlaylistId,
  onCreatePlaylist,
  onDeletePlaylist,
  onToggleSongInPlaylist,
  onMoveSongInPlaylist,
  onPlayPlaylist,
  onPlaySavedSong,
  onToggleSavedFavorite,
  onRemoveSavedSong,
  onSetSongCollection,
  onLibraryImported,
  onChangeOffset,
  onUpdateMeta,
  onUploadAudio,
  onSelectYouTube,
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

  // Library & Playlist state
  const [selectedCollection, setSelectedCollection] = useState<string>('All');
  const [backupStatus, setBackupStatus] = useState<string | null>(null);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(
    () => activePlaylistId ?? playlists[0]?.id ?? null
  );
  const [confirmDeletePlaylistId, setConfirmDeletePlaylistId] = useState<string | null>(null);
  const [ytPlaylistUrl, setYtPlaylistUrl] = useState('');
  const [ytPlaylistLoading, setYtPlaylistLoading] = useState(false);
  const [ytPlaylistMsg, setYtPlaylistMsg] = useState<string | null>(null);
  const [ytPlaylistIsError, setYtPlaylistIsError] = useState(false);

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
    }
  }, [isOpen, initialTab, meta, lrcText]);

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

  const handleImportYouTubePlaylist = async (rawInput: string) => {
    const parsed = extractYouTubePlaylistId(rawInput);
    if (!parsed) {
      setYtPlaylistIsError(true);
      setYtPlaylistMsg('Paste a YouTube playlist or Mix link (containing list=...).');
      return;
    }

    setYtPlaylistLoading(true);
    setYtPlaylistIsError(false);
    setYtPlaylistMsg('Loading YouTube playlist / Mix…');
    setYtSearchError(null);

    try {
      const token = await getToken();
      const params = new URLSearchParams({ list: parsed.playlistId });
      if (parsed.videoId) params.set('v', parsed.videoId);
      const resp = await fetch(`/api/youtube-playlist?${params.toString()}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const rawText = await resp.text();
      let data: {
        title?: string;
        items?: YouTubeSearchResult[];
        error?: string;
      } = {};
      try {
        data = JSON.parse(rawText) as {
          title?: string;
          items?: YouTubeSearchResult[];
          error?: string;
        };
      } catch {
        throw new Error(
          resp.ok
            ? 'Playlist service returned an invalid response.'
            : `Failed to load playlist (HTTP ${resp.status}).`
        );
      }

      if (!resp.ok || !data.items || data.items.length === 0) {
        throw new Error(data.error || 'No playable tracks found in that playlist.');
      }

      const items = data.items;
      const playlistTitle = (data.title || 'YouTube Mix').trim().slice(0, 60);
      const created = onCreatePlaylist(playlistTitle);
      setSelectedPlaylistId(created.id);

      const now = Date.now();
      for (const item of items) {
        const { artistGuess, titleGuess } = cleanTrackQuery(item.title, item.channel);
        const savedSong: SavedSong = {
          id: `yt:${item.videoId}`,
          sourceType: 'youtube',
          videoId: item.videoId,
          meta: {
            title: titleGuess || item.title,
            artist: artistGuess || item.channel,
            coverUrl: item.thumbnailUrl,
          },
          lrcText: '',
          offsetSec: 0,
          themeId: 'moonlit-blue',
          playedAt: now,
          isFavorite: false,
        };
        onToggleSongInPlaylist(created.id, savedSong);
      }

      setYtResults(items);
      setYtPlaylistUrl('');
      setYtPlaylistIsError(false);
      setYtPlaylistMsg(`Loaded "${playlistTitle}" (${items.length} tracks) & started playing.`);

      const [first, ...rest] = items;
      await handlePickYouTube(first, rest);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not import YouTube playlist.';
      setYtPlaylistIsError(true);
      setYtPlaylistMsg(msg);
      setYtSearchError(msg);
    } finally {
      setYtPlaylistLoading(false);
    }
  };

  const handleYouTubeSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = ytQuery.trim();
    if (!q) return;

    // Support direct YouTube Playlist or Mix URL
    if (extractYouTubePlaylistId(q)) {
      await handleImportYouTubePlaylist(q);
      return;
    }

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

    const cacheKey = q.toLowerCase();
    const cachedItems = ytClientCache.get(cacheKey);
    if (cachedItems) {
      setYtResults(cachedItems);
      setYtSearchError(
        cachedItems.length === 0
          ? 'No embeddable videos found. Try another search term.'
          : null
      );
      setYtSearching(false);
      return;
    }

    activeYtSearchController?.abort();
    const controller = new AbortController();
    activeYtSearchController = controller;

    setYtSearching(true);
    setYtSearchError(null);
    try {
      const token = await getToken();
      const resp = await fetch(`/api/youtube-search?q=${encodeURIComponent(q)}`, {
        signal: controller.signal,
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
      const items = data.items ?? [];
      if (ytClientCache.size >= YT_CLIENT_CACHE_MAX) {
        const oldestKey = ytClientCache.keys().next().value;
        if (oldestKey !== undefined) ytClientCache.delete(oldestKey);
      }
      ytClientCache.set(cacheKey, items);
      setYtResults(items);
      if (items.length === 0) {
        setYtSearchError('No embeddable videos found. Try another search term.');
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      setYtSearchError(err instanceof Error ? err.message : 'YouTube search failed');
    } finally {
      if (activeYtSearchController === controller) {
        setYtSearching(false);
      }
    }
  };

  const handlePickYouTube = async (
    item: YouTubeSearchResult,
    queueOverride?: YouTubeSearchResult[]
  ) => {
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
    const fallbacks =
      queueOverride && queueOverride.length > 0
        ? queueOverride
        : ytResults.filter((r) => r.videoId !== item.videoId).slice(0, 4);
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

    try {
      const parsed = parseLrc(chosenLrc, item.durationSec);
      setDraftTitle(chosenMeta.title);
      setDraftArtist(chosenMeta.artist);
      setDraftLrc(chosenLrc);
      onUpdateYouTubeLyrics(item.videoId, chosenMeta, chosenLrc, parsed.lines);
      if (chosenLrc) {
        onClose();
      }
    } finally {
      setLoadingVideoId(null);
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
    if (file.size > 512_000) return;
    const text = await file.text();
    setDraftLrc(text);
    const parsed = parseLrc(text, duration);
    if (parsed.meta.title) setDraftTitle(parsed.meta.title);
    if (parsed.meta.artist) setDraftArtist(parsed.meta.artist);
  };

  const handleCoverChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    // Reject SVG uploads and oversized images
    if (!file.type.startsWith('image/') || file.type === 'image/svg+xml' || file.size > 15 * 1024 * 1024) {
      return;
    }
    if (draftCover && draftCover.startsWith('blob:')) {
      URL.revokeObjectURL(draftCover);
    }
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
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'playlists'}
            className={`studio-tab ${tab === 'playlists' ? 'is-active' : ''}`}
            onClick={() => setTab('playlists')}
          >
            <ListMusic size={14} />
            <span>Playlists</span>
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
                  placeholder="Search song, or paste YouTube song / playlist / Mix URL..."
                  autoFocus
                />
              </div>
              <button
                type="submit"
                className="studio-btn-primary"
                disabled={ytSearching || ytPlaylistLoading || !ytQuery.trim()}
              >
                {ytSearching || ytPlaylistLoading ? (
                  <Loader2 size={15} className="spin" />
                ) : (
                  <Search size={15} />
                )}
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
        ) : tab === 'playlists' ? (
          <div className="studio-body">
            <form
              className="yt-search-form"
              onSubmit={(e) => {
                e.preventDefault();
                if (!newPlaylistName.trim()) return;
                const created = onCreatePlaylist(newPlaylistName.trim());
                setNewPlaylistName('');
                setSelectedPlaylistId(created.id);
              }}
            >
              <div className="yt-search-input-wrap">
                <ListMusic size={16} className="yt-search-icon" />
                <input
                  type="text"
                  value={newPlaylistName}
                  maxLength={40}
                  onChange={(e) => setNewPlaylistName(e.target.value)}
                  placeholder="Create a new playlist (e.g. Midnight Drive)…"
                  aria-label="New playlist name"
                />
              </div>
              <button
                type="submit"
                className="studio-btn-primary"
                disabled={!newPlaylistName.trim()}
              >
                <Plus size={15} />
                <span>Create</span>
              </button>
            </form>

            <form
              className="yt-search-form"
              onSubmit={(e) => {
                e.preventDefault();
                void handleImportYouTubePlaylist(ytPlaylistUrl);
              }}
            >
              <div className="yt-search-input-wrap">
                <ListMusic size={16} className="yt-search-icon" />
                <input
                  type="text"
                  value={ytPlaylistUrl}
                  onChange={(e) => setYtPlaylistUrl(e.target.value)}
                  placeholder="Paste YouTube Playlist or Mix URL (list=RD… / PL…)…"
                  aria-label="YouTube playlist or Mix URL"
                />
              </div>
              <button
                type="submit"
                className="studio-btn-primary"
                disabled={ytPlaylistLoading || !ytPlaylistUrl.trim()}
              >
                {ytPlaylistLoading ? (
                  <Loader2 size={15} className="spin" />
                ) : (
                  <Play size={14} fill="currentColor" />
                )}
                <span>Start Mix</span>
              </button>
            </form>

            {ytPlaylistMsg && (
              <div className={`yt-status-msg ${ytPlaylistIsError ? 'is-error' : ''}`}>
                {ytPlaylistMsg}
              </div>
            )}

            {playlists.length === 0 ? (
              <div className="lib-empty">
                Create your first playlist above, then add any songs from your Favorites or Recents.
              </div>
            ) : (
              (() => {
                const activePl =
                  playlists.find((p) => p.id === selectedPlaylistId) ?? playlists[0];
                const songMap = getAllSavedSongsMap();
                const plSongs = activePl.videoIds
                  .map((id) => songMap.get(id))
                  .filter((s): s is SavedSong => Boolean(s));

                const poolMap = new Map<string, SavedSong>();
                for (const s of favorites) poolMap.set(s.videoId, s);
                for (const s of recents24h) {
                  if (!poolMap.has(s.videoId)) poolMap.set(s.videoId, s);
                }
                const availablePool = [...poolMap.values()];

                return (
                  <>
                    <div className="lib-collections-bar">
                      {playlists.map((pl) => (
                        <button
                          key={pl.id}
                          type="button"
                          className={`yt-alt-chip ${
                            activePl.id === pl.id ? 'is-active' : ''
                          }`}
                          onClick={() => {
                            setSelectedPlaylistId(pl.id);
                            setConfirmDeletePlaylistId(null);
                          }}
                          title={pl.name}
                        >
                          <span className="pl-pill-name">{pl.name}</span>
                          <span className="yt-alt-badge">{pl.videoIds.length}</span>
                        </button>
                      ))}
                    </div>

                    <div className="pl-header-actions">
                      <button
                        type="button"
                        className="studio-btn-primary"
                        disabled={plSongs.length === 0}
                        onClick={() => {
                          onPlayPlaylist(activePl.id);
                          onClose();
                        }}
                      >
                        <Play size={14} fill="currentColor" />
                        <span>
                          {activePlaylistId === activePl.id ? 'Playing Playlist' : 'Play Playlist'}
                        </span>
                      </button>

                      {confirmDeletePlaylistId === activePl.id ? (
                        <div className="pl-delete-confirm" role="alert">
                          <span
                            className="pl-delete-name"
                            title={`Delete "${activePl.name}"?`}
                          >
                            Delete &ldquo;{activePl.name}&rdquo;?
                          </span>
                          <button
                            type="button"
                            className="studio-btn-ghost"
                            onClick={() => setConfirmDeletePlaylistId(null)}
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            className="pl-delete-btn is-confirm"
                            onClick={() => {
                              onDeletePlaylist(activePl.id);
                              setConfirmDeletePlaylistId(null);
                              const next = playlists.find((p) => p.id !== activePl.id);
                              setSelectedPlaylistId(next?.id ?? null);
                            }}
                          >
                            Yes, Delete
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="pl-delete-btn"
                          onClick={() => setConfirmDeletePlaylistId(activePl.id)}
                        >
                          <Trash2 size={14} />
                          <span>Delete Playlist</span>
                        </button>
                      )}
                    </div>

                    <div className="lib-section">
                      <div className="yt-section-label pl-section-title" title={activePl.name}>
                        Tracks in {activePl.name} ({plSongs.length})
                      </div>
                      {plSongs.length === 0 ? (
                        <div className="lib-empty">
                          No songs in this playlist yet—tap + Add below.
                        </div>
                      ) : (
                        <div className="yt-results-list">
                          {plSongs.map((song, idx) => (
                            <div key={`pl-${song.videoId}`} className="lib-row">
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
                                  <div className="yt-result-channel">{song.meta.artist}</div>
                                </div>
                              </button>
                              <button
                                type="button"
                                className="lib-icon-btn"
                                disabled={idx === 0}
                                onClick={() => onMoveSongInPlaylist(activePl.id, song.videoId, -1)}
                                title="Move up"
                                aria-label="Move up"
                              >
                                <ArrowUp size={13} />
                              </button>
                              <button
                                type="button"
                                className="lib-icon-btn"
                                disabled={idx === plSongs.length - 1}
                                onClick={() => onMoveSongInPlaylist(activePl.id, song.videoId, 1)}
                                title="Move down"
                                aria-label="Move down"
                              >
                                <ArrowDown size={13} />
                              </button>
                              <button
                                type="button"
                                className="lib-icon-btn"
                                onClick={() => onToggleSongInPlaylist(activePl.id, song)}
                                title="Remove from playlist"
                                aria-label="Remove from playlist"
                              >
                                <X size={14} />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {availablePool.length > 0 && (
                      <div className="lib-section">
                        <div className="yt-section-label">Add from Your Songs</div>
                        <div className="yt-results-list">
                          {availablePool.map((song) => {
                            const inPl = activePl.videoIds.includes(song.videoId);
                            return (
                              <div key={`pool-${song.videoId}`} className="lib-row">
                                <div className="lib-play-btn" style={{ cursor: 'default' }}>
                                  <div className="yt-thumb">
                                    {song.meta.coverUrl && (
                                      <img src={song.meta.coverUrl} alt="" loading="lazy" />
                                    )}
                                  </div>
                                  <div className="yt-result-info">
                                    <div className="yt-result-title">{song.meta.title}</div>
                                    <div className="yt-result-channel">{song.meta.artist}</div>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  className={`pl-add-pill ${inPl ? 'is-added' : ''}`}
                                  onClick={() => onToggleSongInPlaylist(activePl.id, song)}
                                >
                                  {inPl ? <Check size={12} /> : <Plus size={12} />}
                                  <span>{inPl ? 'Added' : 'Add'}</span>
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </>
                );
              })()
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
