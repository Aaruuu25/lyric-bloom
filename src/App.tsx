import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SkipForward, Volume1, Volume2, VolumeX, X } from 'lucide-react';
import { FlowerCanvas } from './components/FlowerCanvas';
import { MeteorCanvas } from './components/MeteorCanvas';
import { type LyricPosition, LyricStage } from './components/LyricStage';
import { NowPlayingCard } from './components/NowPlayingCard';
import { PlayerControls } from './components/PlayerControls';
import type { StudioTab } from './components/TrackStudioModal';

const AdminPage = lazy(() =>
  import('./components/AdminPage').then((m) => ({ default: m.AdminPage }))
);
const ConnectedModal = lazy(() =>
  import('./components/ConnectedModal').then((m) => ({ default: m.ConnectedModal }))
);
const LyricsDrawer = lazy(() =>
  import('./components/LyricsDrawer').then((m) => ({ default: m.LyricsDrawer }))
);
const MirrorStage = lazy(() =>
  import('./components/MirrorStage').then((m) => ({ default: m.MirrorStage }))
);
const TrackStudioModal = lazy(() =>
  import('./components/TrackStudioModal').then((m) => ({ default: m.TrackStudioModal }))
);
import { useBassAnalyser } from './hooks/useBassAnalyser';
import { type TrackSnapshotPayload, useConnectedRoom } from './hooks/useConnectedRoom';
import { useIdleVisibility } from './hooks/useIdleVisibility';
import { type MediaSource, useMediaClock } from './hooks/useMediaClock';
import type { LyricLine, TrackMeta, YouTubeSearchResult } from './types/lyrics';
import {
  FLOWER_SPECIES,
  type FlowerSpeciesId,
  LYRIC_FONT_MAP,
  type LyricFontId,
  MOOD_THEMES,
  type MoodThemeId,
} from './types/theme';
import { type ClipRecorderHandle, startClipRecording } from './utils/clipRecorder';
import { parseLrc } from './utils/lrcParser';
import { autoTimePlainLyrics, searchSyncedLyrics } from './utils/lyricsSearch';
import { buildCustomMoodTheme, extractColorFromImage } from './utils/paletteExtractor';
import { openFloatingLyricPip, type PipController } from './utils/pipLyrics';
import { sanitizeHexColor, sanitizeImageUrl } from './utils/sanitize';
import {
  getLibrary,
  isSongFavorite,
  recordYouTubePlay,
  removeFromLibrary,
  type SavedSong,
  toggleFavoriteSong,
  updateSavedSongSettings,
} from './utils/songLibrary';

export function App() {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const objectUrlsRef = useRef<string[]>([]);
  const ytFallbackQueueRef = useRef<YouTubeSearchResult[]>([]);
  const recorderRef = useRef<ClipRecorderHandle | null>(null);
  const burstRef = useRef<((x: number, y: number) => void) | null>(null);
  const pipRef = useRef<PipController | null>(null);

  const [mediaSource, setMediaSource] = useState<MediaSource>(null);
  const [lrcText, setLrcText] = useState('');
  const [lines, setLines] = useState<LyricLine[]>([]);
  const [offsetSec, setOffsetSec] = useState(0);
  const [meta, setMeta] = useState<TrackMeta>({
    title: 'Petal & Verse',
    artist: 'Tap the flower to choose a song',
    coverUrl: null,
  });
  const [isAdminRoute, setIsAdminRoute] = useState(() =>
    typeof window !== 'undefined' && window.location.pathname.startsWith('/admin')
  );
  const [studioOpen, setStudioOpen] = useState(false);
  const [connectedOpen, setConnectedOpen] = useState(false);
  const [lyricsOpen, setLyricsOpen] = useState(false);
  const [studioTab, setStudioTab] = useState<StudioTab>('youtube');
  const [themeId, setThemeId] = useState<MoodThemeId>('rose-dusk');
  const [customColor, setCustomColor] = useState('#e8a4b4');
  const [flowerId, setFlowerId] = useState<FlowerSpeciesId>('rose-up');
  const [fontId, setFontId] = useState<LyricFontId>('cormorant');
  const [lyricPosition, setLyricPosition] = useState<LyricPosition>(() => {
    try {
      const saved = localStorage.getItem('lyric-bloom:lyric-pos');
      if (saved === 'lower' || saved === 'center' || saved === 'notch') return saved;
    } catch {
      // ignore
    }
    return 'lower';
  });
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [pureGarden, setPureGarden] = useState(false);
  const [activeSlide, setActiveSlide] = useState<0 | 1 | 2>(1);
  const [targetSlide, setTargetSlide] = useState<0 | 1 | 2 | null>(null);
  const [revealOriginX, setRevealOriginX] = useState<0 | 100>(100);
  const [revealProgress, setRevealProgress] = useState(0);
  const mirrorMode = activeSlide === 0 || targetSlide === 0;
  const displayedDotSlide = targetSlide !== null ? targetSlide : activeSlide;
  const [mountMirrorSlide, setMountMirrorSlide] = useState(false);
  const [isDraggingSlide, setIsDraggingSlide] = useState(false);
  const activeSlideRef = useRef(activeSlide);
  activeSlideRef.current = activeSlide;
  const portalTimerRef = useRef<number | null>(null);
  const didDragSlideRef = useRef(false);
  const [sleepEndAt, setSleepEndAt] = useState<number | null>(null);
  const [sleepMinutesLeft, setSleepMinutesLeft] = useState<number | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const [isPipOpen, setIsPipOpen] = useState(false);
  const [autoPlayMode, setAutoPlayMode] = useState<'off' | 'queue' | 'shuffle'>('queue');
  const [upNextDismissed, setUpNextDismissed] = useState(false);
  const [volume, setVolumeState] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('lyric-bloom:volume');
      if (saved !== null) {
        const parsed = Number(saved);
        if (Number.isFinite(parsed)) return Math.max(0, Math.min(1, parsed));
      }
    } catch {
      // ignore
    }
    return 1;
  });
  const [volumeHudVisible, setVolumeHudVisible] = useState(false);
  const volumeRef = useRef(volume);
  volumeRef.current = volume;
  const volumeHudTimerRef = useRef<number | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [library, setLibrary] = useState<{ favorites: SavedSong[]; recents24h: SavedSong[] }>(() =>
    getLibrary()
  );

  const refreshLibrary = useCallback(() => {
    setLibrary(getLibrary());
  }, []);
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );

  const onTrackEndedRef = useRef<() => void>(() => {});

  const {
    audioRef,
    ytContainerRef,
    isPlaying,
    isBuffering,
    ytError,
    currentTime,
    duration,
    play,
    pause,
    seek,
    setVolume,
  } = useMediaClock(mediaSource, () => onTrackEndedRef.current());

  const controlsVisible = useIdleVisibility(isPlaying, studioOpen || connectedOpen || lyricsOpen, 3000);
  const { sampleBass } = useBassAnalyser(audioRef, mediaSource?.type ?? null, isPlaying);

  const activeVideoId = mediaSource?.type === 'youtube' ? mediaSource.videoId : null;
  const activeVideoIdRef = useRef<string | null>(activeVideoId);
  activeVideoIdRef.current = activeVideoId;
  const activeIsFavorite = isSongFavorite(activeVideoId);

  const nextSong = useMemo<SavedSong | null>(() => {
    if (autoPlayMode === 'off') return null;
    const poolMap = new Map<string, SavedSong>();
    for (const s of library.favorites) poolMap.set(s.videoId, s);
    for (const s of library.recents24h) {
      if (!poolMap.has(s.videoId)) poolMap.set(s.videoId, s);
    }
    const candidates = [...poolMap.values()].filter((s) => s.videoId !== activeVideoId);
    if (candidates.length === 0) return null;
    if (autoPlayMode === 'shuffle') {
      const seed = (activeVideoId ?? 'demo')
        .split('')
        .reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
      return candidates[seed % candidates.length];
    }
    return candidates[0];
  }, [autoPlayMode, library.favorites, library.recents24h, activeVideoId]);

  useEffect(() => {
    setUpNextDismissed(false);
  }, [activeVideoId]);

  // Sleep timer with 10-second gentle volume fade-out
  useEffect(() => {
    if (!sleepEndAt) {
      setSleepMinutesLeft(null);
      setVolume(volumeRef.current);
      return;
    }

    const tickSleep = () => {
      const remainingMs = sleepEndAt - Date.now();
      if (remainingMs <= 0) {
        pause();
        setVolume(volumeRef.current);
        setSleepEndAt(null);
        setSleepMinutesLeft(null);
        setToastMsg('Sleep timer ended');
        window.setTimeout(() => setToastMsg(null), 3000);
        return;
      }

      setSleepMinutesLeft(Math.max(1, Math.ceil(remainingMs / 60000)));
      if (remainingMs <= 10000) {
        setVolume(volumeRef.current * (remainingMs / 10000));
      } else {
        setVolume(volumeRef.current);
      }
    };

    tickSleep();
    const id = window.setInterval(tickSleep, 500);
    return () => window.clearInterval(id);
  }, [sleepEndAt, pause, setVolume]);

  // Scroll up/down on stage to adjust playback volume
  useEffect(() => {
    const stageEl = stageRef.current;
    if (!stageEl || isAdminRoute) return;

    const isScrollableTarget = (target: EventTarget | null): boolean => {
      let node = target as HTMLElement | null;
      while (node && node !== stageEl) {
        const tag = node.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
        if (
          node.classList.contains('popover-panel') ||
          node.classList.contains('studio-modal') ||
          node.classList.contains('lyrics-drawer') ||
          node.classList.contains('connected-modal')
        ) {
          return true;
        }
        const style = window.getComputedStyle(node);
        if (
          (style.overflowY === 'auto' || style.overflowY === 'scroll') &&
          node.scrollHeight > node.clientHeight + 2
        ) {
          return true;
        }
        node = node.parentElement;
      }
      return false;
    };

    const handleWheel = (e: WheelEvent) => {
      if (studioOpen || connectedOpen || lyricsOpen) return;
      if (isScrollableTarget(e.target)) return;
      if (Math.abs(e.deltaY) < 0.5) return;

      e.preventDefault();
      const delta = Math.max(-0.1, Math.min(0.1, -e.deltaY * 0.0005));
      const next = Math.max(0, Math.min(1, Number((volumeRef.current + delta).toFixed(3))));
      volumeRef.current = next;
      setVolumeState(next);
      setVolume(next);
      try {
        localStorage.setItem('lyric-bloom:volume', String(next));
      } catch {
        // ignore
      }

      setVolumeHudVisible(true);
      if (volumeHudTimerRef.current !== null) {
        window.clearTimeout(volumeHudTimerRef.current);
      }
      volumeHudTimerRef.current = window.setTimeout(() => {
        setVolumeHudVisible(false);
        volumeHudTimerRef.current = null;
      }, 1400);
    };

    stageEl.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      stageEl.removeEventListener('wheel', handleWheel);
      if (volumeHudTimerRef.current !== null) {
        window.clearTimeout(volumeHudTimerRef.current);
      }
    };
  }, [isAdminRoute, studioOpen, connectedOpen, lyricsOpen, setVolume]);

  // Keep MirrorStage mounted while active or during portal transition, unmount after closing
  useEffect(() => {
    if (mirrorMode) {
      setMountMirrorSlide(true);
      return;
    }
    if (isDraggingSlide || targetSlide !== null) return;
    const timer = window.setTimeout(() => {
      setMountMirrorSlide(false);
    }, 450);
    return () => window.clearTimeout(timer);
  }, [mirrorMode, isDraggingSlide, targetSlide]);

  const transitionToSlide = useCallback(
    (nextSlide: 0 | 1 | 2, fromProgress = 0) => {
      if (portalTimerRef.current !== null) {
        window.clearTimeout(portalTimerRef.current);
        portalTimerRef.current = null;
      }
      const current = activeSlideRef.current;
      if (nextSlide === current && fromProgress === 0) {
        setTargetSlide(null);
        setRevealProgress(0);
        return;
      }
      if (reducedMotion) {
        setTargetSlide(null);
        setRevealProgress(0);
        setActiveSlide(nextSlide);
        return;
      }
      if (nextSlide === 0) setMountMirrorSlide(true);
      setRevealOriginX(nextSlide > current ? 100 : 0);
      setTargetSlide(nextSlide);
      setRevealProgress(fromProgress);
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          setRevealProgress(1);
        });
      });
      portalTimerRef.current = window.setTimeout(() => {
        setActiveSlide(nextSlide);
        setTargetSlide(null);
        setRevealProgress(0);
        portalTimerRef.current = null;
      }, 620);
    },
    [reducedMotion]
  );

  const cancelPortalTransition = useCallback(() => {
    if (portalTimerRef.current !== null) {
      window.clearTimeout(portalTimerRef.current);
      portalTimerRef.current = null;
    }
    setRevealProgress(0);
    portalTimerRef.current = window.setTimeout(() => {
      setTargetSlide(null);
      portalTimerRef.current = null;
    }, 480);
  }, []);

  // Horizontal swipe/drag to open Luminous Portal between Mirror (0), Flowers (1), and Meteors (2)
  useEffect(() => {
    const stageEl = stageRef.current;
    if (!stageEl || isAdminRoute) return;

    let swipe: {
      pointerId: number;
      startX: number;
      startY: number;
      startAt: number;
      active: boolean;
      cancelled: boolean;
      progress: number;
      nextSlide: 0 | 1 | 2 | null;
      dx: number;
    } | null = null;

    const onPointerDown = (e: PointerEvent) => {
      if (studioOpen || connectedOpen || lyricsOpen) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      const target = e.target as HTMLElement | null;
      if (
        target?.closest(
          'button, a, input, textarea, select, [role="slider"], .stage-controls, .stage-top-left, .popover-panel, .up-next-pill, .center-error-pill, .center-start-actions, .stage-slide-dots, .mirror-error-card'
        )
      ) {
        return;
      }

      if (portalTimerRef.current !== null) {
        window.clearTimeout(portalTimerRef.current);
        portalTimerRef.current = null;
      }

      swipe = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        startAt: performance.now(),
        active: false,
        cancelled: false,
        progress: 0,
        nextSlide: null,
        dx: 0,
      };
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!swipe || e.pointerId !== swipe.pointerId || swipe.cancelled) return;
      const dx = e.clientX - swipe.startX;
      const dy = e.clientY - swipe.startY;

      if (!swipe.active) {
        if (Math.hypot(dx, dy) < 8) return;
        if (Math.abs(dy) > Math.abs(dx) * 1.15) {
          swipe.cancelled = true;
          return;
        }
        swipe.active = true;
        didDragSlideRef.current = true;
        setIsDraggingSlide(true);
      }

      const vw = stageEl.clientWidth || window.innerWidth || 1;
      const slide = activeSlideRef.current;
      let nextSlide: 0 | 1 | 2 | null = null;
      let progress = 0;

      if (dx < 0 && slide < 2) {
        nextSlide = (slide + 1) as 0 | 1 | 2;
        progress = Math.min(1, Math.abs(dx) / (vw * 0.72));
        setRevealOriginX(100);
      } else if (dx > 0 && slide > 0) {
        nextSlide = (slide - 1) as 0 | 1 | 2;
        progress = Math.min(1, dx / (vw * 0.72));
        setRevealOriginX(0);
        if (nextSlide === 0) setMountMirrorSlide(true);
      }

      swipe.dx = dx;
      swipe.nextSlide = nextSlide;
      swipe.progress = progress;
      setTargetSlide(nextSlide);
      setRevealProgress(progress);
    };

    const finishSwipe = (e: PointerEvent) => {
      if (!swipe || e.pointerId !== swipe.pointerId) return;
      if (swipe.active) {
        const elapsed = Math.max(16, performance.now() - swipe.startAt);
        const velocity = swipe.dx / elapsed;
        const { nextSlide, progress } = swipe;
        setIsDraggingSlide(false);

        if (nextSlide !== null && (progress > 0.24 || Math.abs(velocity) > 0.42)) {
          transitionToSlide(nextSlide, progress);
        } else if (nextSlide !== null) {
          cancelPortalTransition();
        } else {
          setTargetSlide(null);
          setRevealProgress(0);
        }

        window.setTimeout(() => {
          didDragSlideRef.current = false;
        }, 60);
      }
      swipe = null;
    };

    stageEl.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', finishSwipe);
    window.addEventListener('pointercancel', finishSwipe);
    return () => {
      stageEl.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', finishSwipe);
      window.removeEventListener('pointercancel', finishSwipe);
    };
  }, [
    isAdminRoute,
    studioOpen,
    connectedOpen,
    lyricsOpen,
    transitionToSlide,
    cancelPortalTransition,
  ]);

  const handleSetSleepTimer = useCallback((minutes: number | null) => {
    if (minutes === null) {
      setSleepEndAt(null);
      setToastMsg('Sleep timer off');
    } else {
      setSleepEndAt(Date.now() + minutes * 60000);
      setToastMsg(`Sleep timer set for ${minutes} min`);
    }
    window.setTimeout(() => setToastMsg(null), 2400);
  }, []);

  const liveClipStateRef = useRef({
    lines,
    currentTime,
    offsetSec,
    meta,
    fontFamily: LYRIC_FONT_MAP[fontId].cssFamily,
    pureGarden,
    reducedMotion,
  });
  liveClipStateRef.current = {
    lines,
    currentTime,
    offsetSec,
    meta,
    fontFamily: LYRIC_FONT_MAP[fontId].cssFamily,
    pureGarden,
    reducedMotion,
  };

  const handleToggleRecord = useCallback(() => {
    if (isRecording && recorderRef.current) {
      recorderRef.current.stop();
      recorderRef.current = null;
      return;
    }

    setIsRecording(true);
    setRecordingSec(0);
    setToastMsg('Recording 20s clip…');
    window.setTimeout(() => setToastMsg(null), 2000);

    recorderRef.current = startClipRecording({
      getFlowerCanvas: () =>
        stageRef.current?.querySelector('.flower-canvas') as HTMLCanvasElement | null,
      getAudioElement: () => audioRef.current,
      getState: () => liveClipStateRef.current,
      maxSeconds: 20,
      onTick: (sec) => setRecordingSec(sec),
      onFinish: (blob, ext, err) => {
        setIsRecording(false);
        setRecordingSec(0);
        recorderRef.current = null;
        if (err || !blob) {
          setToastMsg(err || 'Recording failed');
          window.setTimeout(() => setToastMsg(null), 3500);
          return;
        }
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${(liveClipStateRef.current.meta.title || 'petal-and-verse')
          .replace(/[^a-z0-9-_ ]/gi, '_')
          .trim()}.${ext}`;
        a.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 5000);
        setToastMsg(`Clip downloaded (.${ext})`);
        window.setTimeout(() => setToastMsg(null), 3000);
      },
    });
  }, [isRecording, audioRef]);

  // Auto-fallback to next playable YouTube search result if an owner restricts embedding
  useEffect(() => {
    if (!ytError || ytFallbackQueueRef.current.length === 0) return;
    const next = ytFallbackQueueRef.current.shift();
    if (!next) return;
    setToastMsg('Stream restricted — switching to alternate version…');
    const t = window.setTimeout(() => setToastMsg(null), 2600);
    setMediaSource({ type: 'youtube', videoId: next.videoId });
    setMeta((prev) => ({
      ...prev,
      coverUrl: next.thumbnailUrl || prev.coverUrl,
    }));
    return () => window.clearTimeout(t);
  }, [ytError]);

  const room = useConnectedRoom({
    currentTime,
    isPlaying,
    getSnapshot: () => ({
      sourceType: mediaSource?.type === 'youtube' ? 'youtube' : 'demo',
      videoId: activeVideoId,
      meta,
      lrcText,
      offsetSec,
      themeId,
      flowerId,
      isPlaying,
      position: currentTime,
    }),
    onApplySnapshot: (snap: TrackSnapshotPayload) => {
      setThemeId(snap.themeId);
      setFlowerId(snap.flowerId);
      setOffsetSec(snap.offsetSec);
      if (snap.sourceType === 'youtube' && snap.videoId) {
        setMediaSource({ type: 'youtube', videoId: snap.videoId });
        setMeta(snap.meta);
        setLrcText(snap.lrcText);
        setLines(parseLrc(snap.lrcText).lines);
      }
      window.setTimeout(() => {
        seek(snap.position);
        if (snap.isPlaying) {
          play();
        } else {
          pause();
        }
      }, 250);
    },
    onRemoteTransport: (action, position) => {
      if (action === 'play') {
        if (Math.abs(currentTime - position) > 0.45) {
          seek(position);
        }
        play();
      } else if (action === 'pause') {
        if (Math.abs(currentTime - position) > 0.45) {
          seek(position);
        }
        pause();
      } else if (action === 'seek') {
        seek(position);
      }
    },
  });

  const handleUserPlay = useCallback(async () => {
    await play();
    room.broadcastTransport('play', currentTime);
  }, [play, room, currentTime]);

  const handleUserPause = useCallback(() => {
    pause();
    room.broadcastTransport('pause', currentTime);
  }, [pause, room, currentTime]);

  const handleUserTogglePlay = useCallback(async () => {
    if (isPlaying) {
      handleUserPause();
    } else {
      await handleUserPlay();
    }
  }, [isPlaying, handleUserPause, handleUserPlay]);

  const handleUserSeek = useCallback(
    (time: number) => {
      seek(time);
      room.broadcastTransport('seek', time);
    },
    [seek, room]
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const joinRoomCode = params.get('room');
    if (joinRoomCode) {
      if (room.isConfigured) {
        room.joinRoom(joinRoomCode);
      } else {
        setConnectedOpen(true);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSelectTheme = useCallback(
    (nextId: MoodThemeId) => {
      setThemeId(nextId);
      if (activeVideoId) {
        updateSavedSongSettings(activeVideoId, { themeId: nextId });
        refreshLibrary();
      }
    },
    [activeVideoId, refreshLibrary]
  );

  const handleSelectCustomColor = useCallback(
    (hex: string) => {
      const safe = sanitizeHexColor(hex) ?? '#e8a4b4';
      setCustomColor(safe);
      setThemeId('custom');
      if (activeVideoId) {
        updateSavedSongSettings(activeVideoId, { themeId: 'custom', customColor: safe });
        refreshLibrary();
      }
    },
    [activeVideoId, refreshLibrary]
  );

  const handleAutoPaletteFromCover = useCallback(async () => {
    const safeCover = sanitizeImageUrl(meta.coverUrl);
    if (!safeCover) return;
    const hex = await extractColorFromImage(safeCover);
    if (!hex) {
      setToastMsg('Could not read cover colors — try Custom Color');
      window.setTimeout(() => setToastMsg(null), 2600);
      return;
    }
    handleSelectCustomColor(hex);
    setToastMsg('Matched flower palette to cover art');
    window.setTimeout(() => setToastMsg(null), 2200);
  }, [meta.coverUrl, handleSelectCustomColor]);

  const handleSelectFlower = useCallback(
    (nextFlower: FlowerSpeciesId) => {
      setFlowerId(nextFlower);
      if (activeVideoId) {
        updateSavedSongSettings(activeVideoId, { flowerId: nextFlower });
        refreshLibrary();
      }
    },
    [activeVideoId, refreshLibrary]
  );

  const handleSelectFont = useCallback(
    (nextFont: LyricFontId) => {
      setFontId(nextFont);
      if (activeVideoId) {
        updateSavedSongSettings(activeVideoId, { fontId: nextFont });
        refreshLibrary();
      }
    },
    [activeVideoId, refreshLibrary]
  );

  const handleSelectLyricPosition = useCallback((pos: LyricPosition) => {
    setLyricPosition(pos);
    try {
      localStorage.setItem('lyric-bloom:lyric-pos', pos);
    } catch {
      // ignore
    }
  }, []);

  const registerObjectUrl = (url: string) => {
    objectUrlsRef.current.push(url);
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const sharedVideo = params.get('v');
    const sharedTheme = params.get('t') as MoodThemeId | null;
    const sharedFlower = params.get('f') as FlowerSpeciesId | null;
    const sharedOffset = parseFloat(params.get('o') ?? '');
    const sharedTitle = params.get('title') ?? '';
    const sharedArtist = params.get('artist') ?? '';

    if (sharedTheme && sharedTheme in MOOD_THEMES) {
      setThemeId(sharedTheme);
    }
    if (sharedFlower && FLOWER_SPECIES.some((s) => s.id === sharedFlower)) {
      setFlowerId(sharedFlower);
    }
    if (!Number.isNaN(sharedOffset)) {
      setOffsetSec(sharedOffset);
    }

    if (sharedVideo && /^[a-zA-Z0-9_-]{11}$/.test(sharedVideo)) {
      const thumb = `https://i.ytimg.com/vi/${sharedVideo}/hqdefault.jpg`;
      setMediaSource({ type: 'youtube', videoId: sharedVideo });
      setMeta({
        title: sharedTitle || 'Shared Track',
        artist: sharedArtist || 'YouTube',
        coverUrl: thumb,
      });

      if (sharedTitle) {
        searchSyncedLyrics(sharedTitle, sharedArtist, 0).then((matches) => {
          const synced = matches.find((m) => Boolean(m.syncedLyrics));
          const lrc = synced?.syncedLyrics
            ? synced.syncedLyrics
            : matches[0]?.plainLyrics
              ? autoTimePlainLyrics(matches[0].plainLyrics, 0)
              : '';
          if (lrc) {
            setLrcText(lrc);
            setLines(parseLrc(lrc).lines);
          }
        });
      }
    }

    return () => {
      for (const url of objectUrlsRef.current) {
        URL.revokeObjectURL(url);
      }
    };
  }, []);

  useEffect(() => {
    if (duration > 0 && lrcText) {
      setLines(parseLrc(lrcText, duration).lines);
    }
  }, [duration, lrcText]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const livePipStateRef = useRef({
    lines,
    currentTime,
    offsetSec,
    isPlaying,
    meta,
    fontFamily: LYRIC_FONT_MAP[fontId].cssFamily,
  });
  livePipStateRef.current = {
    lines,
    currentTime,
    offsetSec,
    isPlaying,
    meta,
    fontFamily: LYRIC_FONT_MAP[fontId].cssFamily,
  };

  const handleTogglePip = useCallback(async () => {
    if (pipRef.current) {
      pipRef.current.close();
      pipRef.current = null;
      setIsPipOpen(false);
      return;
    }

    const ctrl = await openFloatingLyricPip({
      getState: () => livePipStateRef.current,
      onTogglePlay: () => {
        if (livePipStateRef.current.isPlaying) {
          pause();
        } else {
          play();
        }
      },
      onClose: () => {
        pipRef.current = null;
        setIsPipOpen(false);
      },
    });

    if (ctrl) {
      pipRef.current = ctrl;
      setIsPipOpen(true);
      try {
        if (!localStorage.getItem('lyric-bloom:pip-tip-shown')) {
          localStorage.setItem('lyric-bloom:pip-tip-shown', '1');
          setToastMsg('Tip: Drag the floating bar to the top once — your browser remembers its spot');
          window.setTimeout(() => setToastMsg(null), 4200);
        }
      } catch {
        // ignore
      }
    } else {
      setToastMsg('Floating PiP window is not supported in this browser');
      window.setTimeout(() => setToastMsg(null), 2800);
    }
  }, [pause, play]);

  // Lock-screen & notification MediaSession metadata + Auto-PiP on tab switch
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: meta.title || 'Untitled Track',
      artist: meta.artist || 'Unknown Artist',
      artwork: meta.coverUrl ? [{ src: meta.coverUrl }] : [],
    });
    navigator.mediaSession.setActionHandler('play', () => {
      play();
    });
    navigator.mediaSession.setActionHandler('pause', () => {
      pause();
    });
    navigator.mediaSession.setActionHandler('seekto', (details) => {
      if (typeof details.seekTime === 'number') {
        seek(details.seekTime);
      }
    });
    try {
      navigator.mediaSession.setActionHandler('enterpictureinpicture' as MediaSessionAction, () => {
        if (!pipRef.current) {
          handleTogglePip();
        }
      });
    } catch {
      // Browser does not support Auto-PiP MediaSession action
    }
  }, [meta.title, meta.artist, meta.coverUrl, play, pause, seek, handleTogglePip]);

  const toggleFullscreen = useCallback(async () => {
    if (!document.fullscreenElement) {
      await stageRef.current?.requestFullscreen?.();
    } else {
      await document.exitFullscreen?.();
    }
  }, []);

  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (lyricsOpen) setLyricsOpen(false);
      else if (connectedOpen) setConnectedOpen(false);
      else if (studioOpen) setStudioOpen(false);
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [lyricsOpen, connectedOpen, studioOpen]);

  useEffect(() => {
    if (studioOpen || connectedOpen || lyricsOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.code === 'Space') {
        e.preventDefault();
        handleUserTogglePlay();
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        handleUserSeek(currentTime - 5);
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        handleUserSeek(currentTime + 5);
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.key === 'l' || e.key === 'L') {
        e.preventDefault();
        setLyricsOpen((v) => !v);
      } else if (e.key === 'g' || e.key === 'G') {
        e.preventDefault();
        setPureGarden((v) => !v);
      } else if (e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        const nextPos: LyricPosition = lyricPosition === 'notch' ? 'lower' : 'notch';
        handleSelectLyricPosition(nextPos);
        setToastMsg(nextPos === 'notch' ? 'Top Notch lyrics on' : 'Lower Golden Ribbon on');
        window.setTimeout(() => setToastMsg(null), 2000);
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        transitionToSlide(activeSlideRef.current === 0 ? 1 : 0);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    studioOpen,
    connectedOpen,
    lyricsOpen,
    lyricPosition,
    handleSelectLyricPosition,
    handleUserTogglePlay,
    handleUserSeek,
    currentTime,
    toggleFullscreen,
  ]);

  const handleUploadAudio = (file: File) => {
    const url = URL.createObjectURL(file);
    registerObjectUrl(url);
    setMediaSource({ type: 'audio', src: url });
  };

  const handleSelectYouTube = (
    videoId: string,
    newMeta: TrackMeta,
    newLrcText: string,
    parsedLines: LyricLine[],
    fallbackQueue: YouTubeSearchResult[] = []
  ) => {
    ytFallbackQueueRef.current = fallbackQueue;
    setMediaSource({ type: 'youtube', videoId });
    setMeta(newMeta);
    setLrcText(newLrcText);
    setLines(parsedLines);
    recordYouTubePlay({
      videoId,
      meta: newMeta,
      lrcText: newLrcText,
      offsetSec: 0,
      themeId,
      flowerId,
    });
    refreshLibrary();
    window.setTimeout(() => room.broadcastTrackChange(), 50);
  };

  const handleUpdateYouTubeLyrics = (
    videoId: string,
    updatedMeta: TrackMeta,
    newLrcText: string,
    parsedLines: LyricLine[]
  ) => {
    if (activeVideoIdRef.current !== videoId) return;
    setMeta(updatedMeta);
    setLrcText(newLrcText);
    setLines(parsedLines);
    updateSavedSongSettings(videoId, {
      meta: updatedMeta,
      lrcText: newLrcText,
    });
    refreshLibrary();
    window.setTimeout(() => room.broadcastTrackChange(), 50);
  };

  const handlePlaySavedSong = (song: SavedSong) => {
    setMediaSource({ type: 'youtube', videoId: song.videoId });
    setMeta(song.meta);
    setLrcText(song.lrcText);
    setOffsetSec(song.offsetSec);
    setThemeId(song.themeId);
    if (song.customColor) setCustomColor(song.customColor);
    if (song.flowerId) setFlowerId(song.flowerId);
    if (song.fontId) setFontId(song.fontId);
    setLines(parseLrc(song.lrcText).lines);
    recordYouTubePlay({
      videoId: song.videoId,
      meta: song.meta,
      lrcText: song.lrcText,
      offsetSec: song.offsetSec,
      themeId: song.themeId,
      flowerId: song.flowerId ?? flowerId,
    });
    refreshLibrary();
    window.setTimeout(() => room.broadcastTrackChange(), 50);
  };

  onTrackEndedRef.current = () => {
    if (autoPlayMode !== 'off' && nextSong && !upNextDismissed) {
      handlePlaySavedSong(nextSong);
    }
  };

  const cycleAutoPlay = useCallback(() => {
    setAutoPlayMode((prev) =>
      prev === 'queue' ? 'shuffle' : prev === 'shuffle' ? 'off' : 'queue'
    );
  }, []);

  const handleToggleActiveFavorite = () => {
    if (!activeVideoId) return;
    toggleFavoriteSong({
      videoId: activeVideoId,
      meta,
      lrcText,
      offsetSec,
      themeId,
      flowerId,
    });
    refreshLibrary();
  };

  const handleShareActive = async () => {
    if (!activeVideoId) return;
    const url = new URL(window.location.href);
    url.search = '';
    url.searchParams.set('v', activeVideoId);
    url.searchParams.set('t', themeId);
    url.searchParams.set('f', flowerId);
    if (offsetSec !== 0) url.searchParams.set('o', String(offsetSec));
    if (meta.title) url.searchParams.set('title', meta.title);
    if (meta.artist) url.searchParams.set('artist', meta.artist);

    try {
      await navigator.clipboard.writeText(url.toString());
      setToastMsg('Share link copied to clipboard');
      window.setTimeout(() => setToastMsg(null), 2600);
    } catch {
      window.history.replaceState(null, '', url.toString());
      setToastMsg('Share URL updated in address bar');
      window.setTimeout(() => setToastMsg(null), 2600);
    }
  };

  const handleToggleSavedFavorite = (song: SavedSong) => {
    toggleFavoriteSong({
      videoId: song.videoId,
      meta: song.meta,
      lrcText: song.lrcText,
      offsetSec: song.offsetSec,
      themeId: song.themeId,
      flowerId: song.flowerId,
    });
    refreshLibrary();
  };

  const handleRemoveSavedSong = (id: string) => {
    removeFromLibrary(id);
    refreshLibrary();
  };

  const handleChangeOffset = (nextOffset: number) => {
    setOffsetSec(nextOffset);
    if (activeVideoId) {
      updateSavedSongSettings(activeVideoId, { offsetSec: nextOffset });
      refreshLibrary();
    }
  };

  const handleApplyLrc = (
    newLrcText: string,
    parsedLines: LyricLine[],
    parsedMeta: Partial<TrackMeta>
  ) => {
    setLrcText(newLrcText);
    setLines(parsedLines);
    if (parsedMeta.title || parsedMeta.artist) {
      setMeta((prev) => ({
        ...prev,
        title: parsedMeta.title ?? prev.title,
        artist: parsedMeta.artist ?? prev.artist,
      }));
    }
    if (activeVideoId) {
      updateSavedSongSettings(activeVideoId, { lrcText: newLrcText });
      refreshLibrary();
      window.setTimeout(() => room.broadcastTrackChange(), 50);
    }
    seek(0);
    play();
  };

  const handlePlayFromStart = async () => {
    seek(0);
    await play();
  };

  const openStudio = (tab: StudioTab) => {
    setStudioTab(tab);
    setStudioOpen(true);
  };

  const closeAdminRoute = useCallback(() => {
    window.history.pushState(null, '', '/');
    setIsAdminRoute(false);
  }, []);

  useEffect(() => {
    const onPop = () => {
      setIsAdminRoute(window.location.pathname.startsWith('/admin'));
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const activeTheme = useMemo(
    () => (themeId === 'custom' ? buildCustomMoodTheme(customColor) : MOOD_THEMES[themeId]),
    [themeId, customColor]
  );

  if (isAdminRoute) {
    return (
      <Suspense fallback={null}>
        <AdminPage onBack={closeAdminRoute} />
      </Suspense>
    );
  }

  return (
    <div
      ref={stageRef}
      style={{ ['--font-lyric' as string]: LYRIC_FONT_MAP[fontId].cssFamily } as React.CSSProperties}
      className={`cinema-stage ${!controlsVisible ? 'is-idle' : ''} ${
        reducedMotion ? 'reduced-motion' : ''
      }`}
    >
      <audio ref={audioRef} preload="metadata" />
      <div ref={ytContainerRef} className="yt-hidden-host" aria-hidden="true" />

      {/* Atmospheric layers */}
      <div className="bg-midnight" aria-hidden="true" />
      {(() => {
        const safeCover = sanitizeImageUrl(meta.coverUrl);
        return safeCover ? (
          <div
            className="bg-cover-wash"
            style={{ backgroundImage: `url("${safeCover}")` }}
            aria-hidden="true"
          />
        ) : null;
      })()}
      <div className="bg-center-aura" aria-hidden="true" />
      <div className="stage-slides-viewport">
        {(() => {
          const getPortalSlideStyle = (index: 0 | 1 | 2): React.CSSProperties => {
            if (targetSlide === null) {
              if (index === activeSlide) {
                return {
                  zIndex: 5,
                  opacity: 1,
                  clipPath: 'circle(150% at 50% 50%)',
                  transform: 'scale(1)',
                };
              }
              return {
                zIndex: 1,
                opacity: 0,
                pointerEvents: 'none',
                clipPath: 'circle(0% at 50% 50%)',
                transform: 'scale(1)',
              };
            }

            if (index === targetSlide) {
              const r = (revealProgress * 145).toFixed(2);
              const s = reducedMotion ? 1 : 1.05 - revealProgress * 0.05;
              return {
                zIndex: 8,
                opacity: Math.min(1, 0.35 + revealProgress * 0.65),
                clipPath: `circle(${r}% at ${revealOriginX}% 50%)`,
                transform: `scale(${s.toFixed(4)})`,
              };
            }

            if (index === activeSlide) {
              const s = reducedMotion ? 1 : 1 - revealProgress * 0.045;
              return {
                zIndex: 4,
                opacity: Math.max(0.25, 1 - revealProgress * 0.6),
                clipPath: 'circle(150% at 50% 50%)',
                transform: `scale(${s.toFixed(4)})`,
              };
            }

            return {
              zIndex: 1,
              opacity: 0,
              pointerEvents: 'none',
              clipPath: 'circle(0% at 50% 50%)',
              transform: 'scale(1)',
            };
          };

          const rimRadius = revealProgress * 145;

          return (
            <>
              <div
                className={`stage-slide ${isDraggingSlide ? 'is-dragging' : ''}`}
                style={getPortalSlideStyle(0)}
              >
                {mountMirrorSlide && (
                  <Suspense fallback={null}>
                    <MirrorStage theme={activeTheme} onExitMirror={() => transitionToSlide(1)} />
                  </Suspense>
                )}
              </div>
              <div
                className={`stage-slide ${isDraggingSlide ? 'is-dragging' : ''}`}
                style={getPortalSlideStyle(1)}
              >
                <FlowerCanvas
                  currentTime={currentTime}
                  duration={duration}
                  isPlaying={isPlaying}
                  hasMedia={Boolean(mediaSource)}
                  theme={activeTheme}
                  flowerId={flowerId}
                  reducedMotion={reducedMotion}
                  sampleBass={sampleBass}
                  burstRef={burstRef}
                />
              </div>
              <div
                className={`stage-slide ${isDraggingSlide ? 'is-dragging' : ''}`}
                style={getPortalSlideStyle(2)}
              >
                <MeteorCanvas
                  currentTime={currentTime}
                  isPlaying={isPlaying}
                  theme={activeTheme}
                  reducedMotion={reducedMotion}
                  sampleBass={sampleBass}
                />
              </div>
              {!reducedMotion && targetSlide !== null && (
                <div
                  className={`stage-portal-rim ${isDraggingSlide ? 'is-dragging' : ''}`}
                  aria-hidden="true"
                  style={{
                    opacity: Math.sin(Math.min(1, revealProgress) * Math.PI) * 0.9,
                    background: `radial-gradient(circle at ${revealOriginX}% 50%, transparent ${Math.max(
                      0,
                      rimRadius - 7
                    ).toFixed(1)}%, ${activeTheme.auraRgba} ${rimRadius.toFixed(1)}%, ${activeTheme.swatch}66 ${(
                      rimRadius + 1.5
                    ).toFixed(1)}%, transparent ${(rimRadius + 10).toFixed(1)}%)`,
                  }}
                />
              )}
            </>
          );
        })()}
      </div>
      <div className="bg-film-grain" aria-hidden="true" />
      <div className="bg-vignette" aria-hidden="true" />

      {/* Top-left Now Playing Card */}
      <header className={`stage-top-left ${controlsVisible ? 'is-visible' : 'is-hidden'}`}>
        <NowPlayingCard
          meta={meta}
          currentTime={currentTime}
          duration={duration}
          controlsVisible={controlsVisible}
          canFavorite={Boolean(activeVideoId)}
          isFavorite={activeIsFavorite}
          isPipOpen={isPipOpen}
          onToggleFavorite={handleToggleActiveFavorite}
          onTogglePip={handleTogglePip}
          onShareClick={handleShareActive}
          onEditClick={() => openStudio('files')}
        />
      </header>

      {/* Centre stage: clicking the bloomed flower when no song is loaded opens Search */}
      <main
        className={`stage-center ${!mediaSource ? 'is-clickable-bloom' : ''}`}
        onClick={(e) => {
          if (didDragSlideRef.current) {
            didDragSlideRef.current = false;
            return;
          }
          if (studioOpen || connectedOpen || lyricsOpen) return;
          burstRef.current?.(e.clientX, e.clientY);
          if (!mediaSource) {
            openStudio('youtube');
          } else {
            handleUserTogglePlay();
          }
        }}
      >
        {ytError && (
          <div className="center-error-pill" onClick={(e) => e.stopPropagation()}>
            <span>{ytError}</span>
            <button type="button" onClick={() => openStudio('youtube')}>
              Pick another
            </button>
          </div>
        )}

        {!ytError && isBuffering && (
          <div className="center-buffering-pill">Loading stream…</div>
        )}

        {!mediaSource && (
          <div className="center-bloom-prompt">
            Tap the flower to search a song
          </div>
        )}

        {mediaSource && !ytError && !isBuffering && !isPlaying && currentTime === 0 && (
          <div className="center-start-actions" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="center-start-hint"
              onClick={() => handleUserPlay()}
            >
              <span className="center-start-dot" aria-hidden="true" />
              <span>Press to begin</span>
            </button>
          </div>
        )}
      </main>

      {/* Cinematic lyrics (Lower / Center / Top Notch — hidden in Pure Garden mode) */}
      {!pureGarden && (
        <section
          className={
            lyricPosition === 'notch'
              ? 'stage-notch-lyrics'
              : lyricPosition === 'center'
                ? 'stage-center-lyrics'
                : 'stage-lower-third'
          }
          aria-label="Lyrics"
        >
          <LyricStage
            lines={lines}
            currentTime={currentTime}
            offsetSec={offsetSec}
            isPlaying={isPlaying}
            reducedMotion={reducedMotion}
            position={lyricPosition}
            coverUrl={sanitizeImageUrl(meta.coverUrl)}
          />
        </section>
      )}

      {/* Bottom-left slide indicator dots (Mirror / Flowers Home / Meteor Shower) */}
      <nav
        className={`stage-slide-dots ${controlsVisible ? 'is-visible' : 'is-idle'}`}
        aria-label="Stage view slides"
      >
        <button
          type="button"
          className={`stage-slide-dot ${displayedDotSlide === 0 ? 'is-active' : ''}`}
          onClick={() => transitionToSlide(0)}
          aria-label="Sing-Along Mirror view"
          aria-pressed={displayedDotSlide === 0}
          title="Sing-Along Mirror"
        />
        <button
          type="button"
          className={`stage-slide-dot ${displayedDotSlide === 1 ? 'is-active' : ''}`}
          onClick={() => transitionToSlide(1)}
          aria-label="Flower view"
          aria-pressed={displayedDotSlide === 1}
          title="Flowers"
        />
        <button
          type="button"
          className={`stage-slide-dot ${displayedDotSlide === 2 ? 'is-active' : ''}`}
          onClick={() => transitionToSlide(2)}
          aria-label="Meteor shower view"
          aria-pressed={displayedDotSlide === 2}
          title="Meteor Shower"
        />
      </nav>

      {/* Bottom controls */}
      <footer className="stage-controls">
        <PlayerControls
          visible={controlsVisible}
          isPlaying={isPlaying}
          currentTime={currentTime}
          duration={duration}
          isFullscreen={isFullscreen}
          reducedMotion={reducedMotion}
          hasMedia={Boolean(mediaSource)}
          themeId={themeId}
          customColor={customColor}
          hasCoverArt={Boolean(sanitizeImageUrl(meta.coverUrl))}
          flowerId={flowerId}
          fontId={fontId}
          lyricPosition={lyricPosition}
          offsetSec={offsetSec}
          isRoomConnected={room.status === 'connected'}
          autoPlayMode={autoPlayMode}
          pureGarden={pureGarden}
          mirrorMode={mirrorMode}
          sleepMinutesLeft={sleepMinutesLeft}
          isRecording={isRecording}
          recordingSec={recordingSec}
          isPipOpen={isPipOpen}
          onTogglePlay={handleUserTogglePlay}
          onSeek={handleUserSeek}
          onToggleFullscreen={toggleFullscreen}
          onToggleReducedMotion={() => setReducedMotion((v) => !v)}
          onTogglePureGarden={() => setPureGarden((v) => !v)}
          onToggleMirrorMode={() => transitionToSlide(activeSlide === 0 ? 1 : 0)}
          onToggleRecord={handleToggleRecord}
          onTogglePip={handleTogglePip}
          onSetSleepTimer={handleSetSleepTimer}
          onCycleAutoPlay={cycleAutoPlay}
          onSelectTheme={handleSelectTheme}
          onSelectCustomColor={handleSelectCustomColor}
          onAutoPaletteFromCover={handleAutoPaletteFromCover}
          onSelectFlower={handleSelectFlower}
          onSelectFont={handleSelectFont}
          onSelectLyricPosition={handleSelectLyricPosition}
          onNudgeOffset={(delta) =>
            handleChangeOffset(Number((offsetSec + delta).toFixed(2)))
          }
          onOpenConnected={() => setConnectedOpen(true)}
          onOpenLyrics={() => setLyricsOpen(true)}
          onOpenLibrary={() => openStudio('library')}
          onOpenSearch={() => openStudio('youtube')}
          onOpenStudio={() => openStudio('files')}
        />
      </footer>

      {duration > 10 &&
        duration - currentTime <= 8 &&
        duration - currentTime > 0.2 &&
        autoPlayMode !== 'off' &&
        nextSong &&
        !upNextDismissed &&
        isPlaying && (
          <div className="up-next-pill" role="status">
            <div className="up-next-info">
              <span className="up-next-label">
                Up Next • {Math.ceil(duration - currentTime)}s
              </span>
              <span className="up-next-title">{nextSong.meta.title}</span>
            </div>
            <button
              type="button"
              className="up-next-btn"
              onClick={() => handlePlaySavedSong(nextSong)}
              title="Play next song now"
              aria-label="Play next song now"
            >
              <SkipForward size={14} />
            </button>
            <button
              type="button"
              className="up-next-btn"
              onClick={() => setUpNextDismissed(true)}
              title="Cancel auto-play for this track"
              aria-label="Cancel auto-play"
            >
              <X size={14} />
            </button>
          </div>
        )}

      {volumeHudVisible && (
        <div className="volume-hud" role="status" aria-live="polite">
          <span className="volume-hud-icon" aria-hidden="true">
            {volume === 0 ? (
              <VolumeX size={16} />
            ) : volume < 0.5 ? (
              <Volume1 size={16} />
            ) : (
              <Volume2 size={16} />
            )}
          </span>
          <div className="volume-hud-track" aria-hidden="true">
            <div
              className="volume-hud-fill"
              style={{ width: `${Math.round(volume * 100)}%` }}
            />
          </div>
          <span className="volume-hud-pct">{Math.round(volume * 100)}%</span>
        </div>
      )}

      {toastMsg && (
        <div className="stage-toast" role="status">
          {toastMsg}
        </div>
      )}

      {lyricsOpen && (
        <Suspense fallback={null}>
          <LyricsDrawer
            isOpen={lyricsOpen}
            onClose={() => setLyricsOpen(false)}
            lines={lines}
            currentTime={currentTime}
            offsetSec={offsetSec}
            trackTitle={meta.title}
            onSeekToLine={(time) => handleUserSeek(time)}
            onNudgeOffset={(delta) =>
              handleChangeOffset(Number((offsetSec + delta).toFixed(2)))
            }
            onOpenEditor={() => openStudio('files')}
          />
        </Suspense>
      )}

      {connectedOpen && (
        <Suspense fallback={null}>
          <ConnectedModal
            isOpen={connectedOpen}
            onClose={() => setConnectedOpen(false)}
            roomCode={room.roomCode}
            role={room.role}
            status={room.status}
            peerCount={room.peerCount}
            errorMsg={room.errorMsg}
            creds={room.creds}
            isConfigured={room.isConfigured}
            onSaveCreds={room.updateCreds}
            onStartHost={room.startHostSession}
            onJoinRoom={room.joinRoom}
            onLeaveRoom={room.leaveRoom}
          />
        </Suspense>
      )}

      {studioOpen && (
        <Suspense fallback={null}>
          <TrackStudioModal
            isOpen={studioOpen}
            initialTab={studioTab}
            onClose={() => setStudioOpen(false)}
            meta={meta}
            lrcText={lrcText}
            offsetSec={offsetSec}
            currentTime={currentTime}
            duration={duration}
            isPlaying={isPlaying}
            hasMedia={Boolean(mediaSource)}
            favorites={library.favorites}
            recents24h={library.recents24h}
            onPlaySavedSong={handlePlaySavedSong}
            onToggleSavedFavorite={handleToggleSavedFavorite}
            onRemoveSavedSong={handleRemoveSavedSong}
            onSetSongCollection={(videoId, collection) => {
              updateSavedSongSettings(videoId, { collection });
              refreshLibrary();
            }}
            onLibraryImported={refreshLibrary}
            onChangeOffset={handleChangeOffset}
            onUpdateMeta={setMeta}
            onUploadAudio={handleUploadAudio}
            onSelectYouTube={handleSelectYouTube}
            onUpdateYouTubeLyrics={handleUpdateYouTubeLyrics}
            onApplyLrc={handleApplyLrc}
            onPlayFromStart={handlePlayFromStart}
            onPause={pause}
          />
        </Suspense>
      )}
    </div>
  );
}

export default App;
