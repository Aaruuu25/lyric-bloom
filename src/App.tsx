import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Play, SkipForward, Volume1, Volume2, VolumeX, X } from 'lucide-react';
import { FlowerCanvas } from './components/FlowerCanvas';
import { MeteorCanvas } from './components/MeteorCanvas';
import { type LyricPosition, LyricStage } from './components/LyricStage';
import { NowPlayingCard } from './components/NowPlayingCard';
import { PlayerControls } from './components/PlayerControls';
import { TapBurstCanvas, type TapBurstFn } from './components/TapBurstCanvas';
import type { StudioTab } from './components/TrackStudioModal';

const AdminPage = lazy(() =>
  import('./components/AdminPage').then((m) => ({ default: m.AdminPage }))
);
const AuroraCanvas = lazy(() =>
  import('./components/AuroraCanvas').then((m) => ({ default: m.AuroraCanvas }))
);
const CoverflowSwitcher = lazy(() =>
  import('./components/CoverflowSwitcher').then((m) => ({ default: m.CoverflowSwitcher }))
);
const ConnectedModal = lazy(() =>
  import('./components/ConnectedModal').then((m) => ({ default: m.ConnectedModal }))
);
const EmberCanvas = lazy(() =>
  import('./components/EmberCanvas').then((m) => ({ default: m.EmberCanvas }))
);
const LanternCanvas = lazy(() =>
  import('./components/LanternCanvas').then((m) => ({ default: m.LanternCanvas }))
);
const LyricsDrawer = lazy(() =>
  import('./components/LyricsDrawer').then((m) => ({ default: m.LyricsDrawer }))
);
const MirrorStage = lazy(() =>
  import('./components/MirrorStage').then((m) => ({ default: m.MirrorStage }))
);
const OceanCanvas = lazy(() =>
  import('./components/OceanCanvas').then((m) => ({ default: m.OceanCanvas }))
);
const RainWindowCanvas = lazy(() =>
  import('./components/RainWindowCanvas').then((m) => ({ default: m.RainWindowCanvas }))
);
const VinylSlide = lazy(() =>
  import('./components/VinylSlide').then((m) => ({ default: m.VinylSlide }))
);
const TrackStudioModal = lazy(() =>
  import('./components/TrackStudioModal').then((m) => ({ default: m.TrackStudioModal }))
);
const RecommendationsPopup = lazy(() =>
  import('./components/RecommendationsPopup').then((m) => ({ default: m.RecommendationsPopup }))
);
import { useBassAnalyser } from './hooks/useBassAnalyser';
import { type TrackSnapshotPayload, useConnectedRoom } from './hooks/useConnectedRoom';
import { useIdleVisibility } from './hooks/useIdleVisibility';
import { type MediaSource, useMediaClock } from './hooks/useMediaClock';
import type { LyricLine, TrackMeta, YouTubeSearchResult } from './types/lyrics';
import {
  FLOWER_SPECIES,
  type FlowerSpeciesId,
  FLOWERS_SLIDE_INDEX,
  INTENSITY_SCALE,
  LYRIC_FONT_MAP,
  type LyricFontId,
  MOOD_THEMES,
  type MoodThemeId,
  STAGE_SLIDES,
  type VisualIntensity,
} from './types/theme';
import { type ClipRecorderHandle, startClipRecording } from './utils/clipRecorder';
import { parseLrc } from './utils/lrcParser';
import { autoTimePlainLyrics, searchSyncedLyrics } from './utils/lyricsSearch';
import { buildCustomMoodTheme, extractColorFromImage } from './utils/paletteExtractor';
import { openFloatingLyricPip, type PipController } from './utils/pipLyrics';
import { sanitizeHexColor, sanitizeImageUrl } from './utils/sanitize';
import {
  createPlaylist,
  type CustomPlaylist,
  deletePlaylist,
  getAllSavedSongsMap,
  getLibrary,
  getPlaylists,
  isSongFavorite,
  moveSongInPlaylist,
  recordYouTubePlay,
  removeFromLibrary,
  type SavedSong,
  toggleFavoriteSong,
  toggleSongInPlaylist,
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
  const [coverflowOpen, setCoverflowOpen] = useState(false);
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
  const [homeSlide, setHomeSlide] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('lyric-bloom:home-slide:v2'));
      if (Number.isInteger(saved) && saved >= 0 && saved < STAGE_SLIDES.length) return saved;
    } catch {
      // ignore storage errors
    }
    return FLOWERS_SLIDE_INDEX;
  });
  const [intensity, setIntensity] = useState<VisualIntensity>(() => {
    try {
      const saved = localStorage.getItem('lyric-bloom:visual-intensity:v1');
      if (saved === 'calm' || saved === 'normal' || saved === 'intense') return saved;
    } catch {
      // ignore storage errors
    }
    return 'normal';
  });
  const intensityScale = INTENSITY_SCALE[intensity];
  // Always open on the center Flowers screen on visit (never camera/first slide)
  const [activeSlide, setActiveSlide] = useState<number>(FLOWERS_SLIDE_INDEX);
  const [slidePos, setSlidePos] = useState<number>(FLOWERS_SLIDE_INDEX);
  const [slidePillLabel, setSlidePillLabel] = useState<string | null>(null);
  const slidePillTimerRef = useRef<number | null>(null);
  const mirrorMode = activeSlide === 0;
  const displayedDotSlide = activeSlide;
  const [mountMirrorSlide, setMountMirrorSlide] = useState(false);
  const [isDraggingSlide, setIsDraggingSlide] = useState(false);
  const activeSlideRef = useRef(activeSlide);
  activeSlideRef.current = activeSlide;
  const springRef = useRef({
    pos: FLOWERS_SLIDE_INDEX,
    vel: 0,
    target: FLOWERS_SLIDE_INDEX,
    rafId: 0,
    lastTs: 0,
    dragging: false,
  });
  const slideElsRef = useRef<(HTMLDivElement | null)[]>([]);
  const portalRimRef = useRef<HTMLDivElement | null>(null);
  const lastMountFloorRef = useRef<number>(FLOWERS_SLIDE_INDEX);
  const didDragSlideRef = useRef(false);
  const tapBurstRef = useRef<TapBurstFn | null>(null);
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
  const [playlists, setPlaylists] = useState<CustomPlaylist[]>(() => getPlaylists());
  const [activePlaylistId, setActivePlaylistId] = useState<string | null>(null);

  interface LastSessionSnapshot {
    playlistId?: string;
    playlistName?: string;
    song: SavedSong;
  }

  const [resumeTarget] = useState<LastSessionSnapshot | null>(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    if (params.get('v') || params.get('room')) return null;
    try {
      const raw = localStorage.getItem('lyric-bloom:last-session:v1');
      if (raw) {
        const parsed = JSON.parse(raw) as LastSessionSnapshot;
        if (parsed?.song?.videoId) return parsed;
      }
    } catch {
      // ignore
    }
    const lib = getLibrary();
    const fallbackSong = lib.recents24h[0] ?? lib.favorites[0] ?? null;
    return fallbackSong ? { song: fallbackSong } : null;
  });
  const [resumeIslandVisible, setResumeIslandVisible] = useState(false);
  const [resumeIslandClosing, setResumeIslandClosing] = useState(false);
  const resumeTimerRef = useRef<number | null>(null);
  const [introState, setIntroState] = useState<'playing' | 'exiting' | 'done'>(() => {
    if (typeof window !== 'undefined' && window.location.pathname.startsWith('/admin')) {
      return 'done';
    }
    return 'playing';
  });

  const refreshLibrary = useCallback(() => {
    setLibrary(getLibrary());
    setPlaylists(getPlaylists());
  }, []);

  const coverflowSongs = useMemo<SavedSong[]>(() => {
    const map = new Map<string, SavedSong>();
    for (const s of library.favorites) map.set(s.videoId, s);
    for (const s of library.recents24h) {
      if (!map.has(s.videoId)) map.set(s.videoId, s);
    }
    return [...map.values()];
  }, [library.favorites, library.recents24h]);

  const coverflowSongsRef = useRef<SavedSong[]>(coverflowSongs);
  coverflowSongsRef.current = coverflowSongs;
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

  const controlsVisible = useIdleVisibility(
    isPlaying,
    studioOpen || connectedOpen || lyricsOpen || coverflowOpen,
    3000
  );
  const { sampleBass } = useBassAnalyser(audioRef, mediaSource?.type ?? null, isPlaying);

  const activeVideoId = mediaSource?.type === 'youtube' ? mediaSource.videoId : null;
  const activeVideoIdRef = useRef<string | null>(activeVideoId);
  activeVideoIdRef.current = activeVideoId;
  const activeIsFavorite = isSongFavorite(activeVideoId);

  const nextSong = useMemo<SavedSong | null>(() => {
    if (autoPlayMode === 'off') return null;

    if (activePlaylistId) {
      const pl = playlists.find((p) => p.id === activePlaylistId);
      if (pl && pl.videoIds.length > 0) {
        const songMap = getAllSavedSongsMap();
        const plSongs = pl.videoIds
          .map((id) => songMap.get(id))
          .filter((s): s is SavedSong => Boolean(s));
        if (plSongs.length > 0) {
          if (autoPlayMode === 'shuffle') {
            const others = plSongs.filter((s) => s.videoId !== activeVideoId);
            if (others.length > 0) {
              const seed = (activeVideoId ?? 'pl')
                .split('')
                .reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
              return others[seed % others.length];
            }
          }
          const idx = plSongs.findIndex((s) => s.videoId === activeVideoId);
          if (idx >= 0 && plSongs.length > 1) {
            return plSongs[(idx + 1) % plSongs.length];
          }
          const firstOther = plSongs.find((s) => s.videoId !== activeVideoId);
          if (firstOther) return firstOther;
        }
      }
    }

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
  }, [autoPlayMode, activePlaylistId, playlists, library.favorites, library.recents24h, activeVideoId]);

  useEffect(() => {
    setUpNextDismissed(false);
  }, [activeVideoId]);

  const dismissResumeIsland = useCallback(() => {
    if (resumeTimerRef.current !== null) {
      window.clearTimeout(resumeTimerRef.current);
      resumeTimerRef.current = null;
    }
    setResumeIslandClosing(true);
    window.setTimeout(() => {
      setResumeIslandVisible(false);
      setResumeIslandClosing(false);
    }, 280);
  }, []);

  const scheduleResumeAutoHide = useCallback(
    (delayMs: number) => {
      if (resumeTimerRef.current !== null) {
        window.clearTimeout(resumeTimerRef.current);
      }
      resumeTimerRef.current = window.setTimeout(() => {
        dismissResumeIsland();
      }, delayMs);
    },
    [dismissResumeIsland]
  );

  useEffect(() => {
    if (introState === 'done') {
      const prefetch = () => {
        void import('./components/TrackStudioModal');
        void import('./components/VinylSlide');
        void import('./components/RainWindowCanvas');
        void import('./components/EmberCanvas');
        void import('./components/AuroraCanvas');
        void import('./components/OceanCanvas');
        void import('./components/LanternCanvas');
      };
      if (typeof window.requestIdleCallback === 'function') {
        const id = window.requestIdleCallback(prefetch, { timeout: 1500 });
        return () => window.cancelIdleCallback(id);
      }
      const tid = globalThis.setTimeout(prefetch, 400);
      return () => globalThis.clearTimeout(tid);
    }
    const exitDelay = reducedMotion ? 100 : 1150;
    const doneDelay = reducedMotion ? 260 : 1600;
    const tExit = window.setTimeout(() => setIntroState('exiting'), exitDelay);
    const tDone = window.setTimeout(() => setIntroState('done'), doneDelay);
    return () => {
      window.clearTimeout(tExit);
      window.clearTimeout(tDone);
    };
  }, [introState, reducedMotion]);

  useEffect(() => {
    if (!resumeTarget || isAdminRoute) return;
    const showTimer = window.setTimeout(() => {
      if (!mediaSource) {
        setResumeIslandVisible(true);
        scheduleResumeAutoHide(6500);
      }
    }, 1650);
    return () => {
      window.clearTimeout(showTimer);
      if (resumeTimerRef.current !== null) {
        window.clearTimeout(resumeTimerRef.current);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if ((mediaSource || studioOpen) && resumeIslandVisible) {
      dismissResumeIsland();
    }
  }, [mediaSource, studioOpen, resumeIslandVisible, dismissResumeIsland]);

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
          node.classList.contains('garden-popover') ||
          node.classList.contains('tools-popover') ||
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
      if (studioOpen || connectedOpen || lyricsOpen || coverflowOpen) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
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
  }, [isAdminRoute, studioOpen, connectedOpen, lyricsOpen, coverflowOpen, setVolume]);

  // Keep MirrorStage mounted while active or intentionally dragged toward Mirror, unmount after settling away
  useEffect(() => {
    if (mirrorMode || slidePos < 0.95) {
      setMountMirrorSlide(true);
      return;
    }
    if (isDraggingSlide) return;
    const timer = window.setTimeout(() => {
      if (springRef.current.pos >= 0.95 && activeSlideRef.current !== 0) {
        setMountMirrorSlide(false);
      }
    }, 320);
    return () => window.clearTimeout(timer);
  }, [mirrorMode, slidePos, isDraggingSlide]);

  const applySlideTransforms = useCallback(
    (pos: number) => {
      for (let index = 0; index < STAGE_SLIDES.length; index++) {
        const el = slideElsRef.current[index];
        if (!el) continue;
        const dist = index - pos;
        const absD = Math.abs(dist);
        if (absD >= 0.995) {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
          el.style.visibility = 'hidden';
          el.style.transform = `translate3d(${dist * 100}%, 0, 0)`;
          continue;
        }
        const isReceding =
          Math.abs(index - activeSlideRef.current) < absD && !springRef.current.dragging;
        const parallaxFactor = isReceding ? 68 : 100;
        const tx = dist * parallaxFactor;
        const scale = reducedMotion ? 1 : 1 - absD * 0.055;
        const opacity = Math.max(0, 1 - Math.pow(absD, 1.35));
        const zIndex = Math.round((1.2 - absD) * 10);
        el.style.visibility = 'visible';
        el.style.pointerEvents = '';
        el.style.transform = `translate3d(${tx.toFixed(3)}%, 0, 0) scale(${scale.toFixed(4)})`;
        el.style.opacity = opacity.toFixed(3);
        el.style.zIndex = String(zIndex);
      }

      const rim = portalRimRef.current;
      if (rim) {
        const seamFrac = Math.abs(pos - Math.round(pos));
        const seamGlow = reducedMotion ? 0 : Math.min(0.65, seamFrac * 1.4);
        rim.style.opacity = seamGlow > 0.01 ? seamGlow.toFixed(3) : '0';
      }
    },
    [reducedMotion]
  );

  const runSpringLoop = useCallback(() => {
    const sp = springRef.current;
    if (sp.rafId) window.cancelAnimationFrame(sp.rafId);
    sp.lastTs = performance.now();

    const step = (now: number) => {
      if (sp.dragging) {
        sp.rafId = 0;
        return;
      }
      const dt = Math.min(0.032, Math.max(0.001, (now - sp.lastTs) / 1000));
      sp.lastTs = now;

      // Overdamped spring (stiffness 240, damping 31) for crisp, silky 60/120fps glide
      const stiffness = 240;
      const damping = 31;
      const force = (sp.target - sp.pos) * stiffness;
      const acc = force - sp.vel * damping;
      const prevDiff = sp.target - sp.pos;
      sp.vel += acc * dt;
      sp.pos += sp.vel * dt;
      const nextDiff = sp.target - sp.pos;

      // Clamp any tiny numerical crossing past target
      if (prevDiff * nextDiff < 0 && Math.abs(nextDiff) < 0.05) {
        sp.pos = sp.target;
        sp.vel = 0;
      }

      if (Math.abs(sp.target - sp.pos) < 0.0008 && Math.abs(sp.vel) < 0.002) {
        sp.pos = sp.target;
        sp.vel = 0;
        sp.rafId = 0;
        applySlideTransforms(sp.target);
        lastMountFloorRef.current = sp.target;
        setSlidePos(sp.target);
        return;
      }

      applySlideTransforms(sp.pos);
      const nearest = Math.round(sp.pos);
      if (nearest !== lastMountFloorRef.current) {
        lastMountFloorRef.current = nearest;
        setSlidePos(nearest);
      }
      sp.rafId = window.requestAnimationFrame(step);
    };

    sp.rafId = window.requestAnimationFrame(step);
  }, [applySlideTransforms]);

  const transitionToSlide = useCallback(
    (nextSlide: number, initialVelSlidesPerSec = 0) => {
      const clamped = Math.max(0, Math.min(STAGE_SLIDES.length - 1, Math.round(nextSlide)));
      if (clamped === 0) setMountMirrorSlide(true);
      setActiveSlide(clamped);
      setSlidePos(clamped);
      lastMountFloorRef.current = clamped;
      const label = STAGE_SLIDES[clamped]?.label;
      if (label) {
        setSlidePillLabel(label);
        if (slidePillTimerRef.current !== null) window.clearTimeout(slidePillTimerRef.current);
        slidePillTimerRef.current = window.setTimeout(() => {
          setSlidePillLabel(null);
          slidePillTimerRef.current = null;
        }, 1400);
      }
      const sp = springRef.current;
      sp.target = clamped;
      sp.dragging = false;
      if (reducedMotion) {
        if (sp.rafId) window.cancelAnimationFrame(sp.rafId);
        sp.rafId = 0;
        sp.pos = clamped;
        sp.vel = 0;
        applySlideTransforms(clamped);
        return;
      }
      if (initialVelSlidesPerSec !== 0) {
        sp.vel = Math.max(-4.5, Math.min(4.5, initialVelSlidesPerSec));
      }
      runSpringLoop();
    },
    [reducedMotion, runSpringLoop, applySlideTransforms]
  );

  // Cleanup spring RAF on unmount
  useEffect(() => {
    return () => {
      if (springRef.current.rafId) {
        window.cancelAnimationFrame(springRef.current.rafId);
      }
    };
  }, []);

  // Horizontal swipe/drag with spring-momentum physics between Mirror (0), Flowers (1), and Meteors (2)
  useEffect(() => {
    const stageEl = stageRef.current;
    if (!stageEl || isAdminRoute) return;

    let swipe: {
      pointerId: number;
      startX: number;
      startY: number;
      startPos: number;
      lastX: number;
      lastTime: number;
      velSlidesPerSec: number;
      active: boolean;
      cancelled: boolean;
    } | null = null;

    const onPointerDown = (e: PointerEvent) => {
      if (studioOpen || connectedOpen || lyricsOpen || coverflowOpen) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      const target = e.target as HTMLElement | null;
      if (
        target?.closest(
          'button, a, input, textarea, select, [role="slider"], .stage-controls, .stage-top-left, .popover-panel, .up-next-pill, .center-error-pill, .center-start-actions, .stage-slide-dots, .mirror-error-card, .yt-rec-popup'
        )
      ) {
        return;
      }

      const sp = springRef.current;
      if (sp.rafId) {
        window.cancelAnimationFrame(sp.rafId);
        sp.rafId = 0;
      }

      const now = performance.now();
      swipe = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        startPos: sp.pos,
        lastX: e.clientX,
        lastTime: now,
        velSlidesPerSec: 0,
        active: false,
        cancelled: false,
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
        springRef.current.dragging = true;
        setIsDraggingSlide(true);
      }

      const vw = stageEl.clientWidth || window.innerWidth || 1;
      const rawPos = swipe.startPos - dx / vw;
      const maxSlide = STAGE_SLIDES.length - 1;
      // Gentle rubber-band resistance past edges 0 and maxSlide
      let clampedPos = rawPos;
      if (rawPos < 0) clampedPos = rawPos * 0.25;
      else if (rawPos > maxSlide) clampedPos = maxSlide + (rawPos - maxSlide) * 0.25;

      const now = performance.now();
      const dt = Math.max(8, now - swipe.lastTime) / 1000;
      const instVel = -(e.clientX - swipe.lastX) / vw / dt;
      swipe.velSlidesPerSec = swipe.velSlidesPerSec * 0.55 + instVel * 0.45;
      swipe.lastX = e.clientX;
      swipe.lastTime = now;

      if (clampedPos < 0.95) setMountMirrorSlide(true);
      springRef.current.pos = clampedPos;
      applySlideTransforms(clampedPos);
      const nearest = Math.round(clampedPos);
      if (nearest !== lastMountFloorRef.current) {
        lastMountFloorRef.current = nearest;
        setSlidePos(nearest);
      }
    };

    const finishSwipe = (e: PointerEvent) => {
      if (!swipe || e.pointerId !== swipe.pointerId) return;
      if (swipe.active) {
        const sp = springRef.current;
        sp.dragging = false;
        setIsDraggingSlide(false);

        // Project slightly ahead using flick velocity so quick swipes feel effortless
        const projected = sp.pos + swipe.velSlidesPerSec * 0.14;
        const nextSlide = Math.max(0, Math.min(STAGE_SLIDES.length - 1, Math.round(projected)));
        transitionToSlide(nextSlide, swipe.velSlidesPerSec);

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
    coverflowOpen,
    transitionToSlide,
    applySlideTransforms,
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
        stageRef.current?.querySelector(
          STAGE_SLIDES[activeSlideRef.current]?.id === 'flowers' ? '.flower-canvas' : '.meteor-canvas'
        ) as HTMLCanvasElement | null,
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
      seek(snap.position);
      if (snap.isPlaying) {
        play();
      } else {
        pause();
      }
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
    const sharedCustomColor = sanitizeHexColor(params.get('c'));
    const sharedFlower = params.get('f') as FlowerSpeciesId | null;
    const sharedOffset = parseFloat(params.get('o') ?? '');
    const sharedTitle = params.get('title') ?? '';
    const sharedArtist = params.get('artist') ?? '';

    if (sharedTheme === 'custom' && sharedCustomColor) {
      setCustomColor(sharedCustomColor);
      setThemeId('custom');
    } else if (sharedTheme && sharedTheme in MOOD_THEMES) {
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
      getSongs: () => coverflowSongsRef.current,
      onSelectSong: (song) => handlePlaySavedSongRef.current(song),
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
      navigator.mediaSession.setActionHandler('nexttrack', () => {
        if (nextSong) {
          handlePlaySavedSongRef.current(nextSong);
        }
      });
    } catch {
      // Browser does not support nexttrack MediaSession action
    }
    try {
      navigator.mediaSession.setActionHandler('enterpictureinpicture' as MediaSessionAction, () => {
        if (!pipRef.current) {
          handleTogglePip();
        }
      });
    } catch {
      // Browser does not support Auto-PiP MediaSession action
    }
  }, [meta.title, meta.artist, meta.coverUrl, play, pause, seek, handleTogglePip, nextSong]);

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
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      const isCoverflowCombo =
        ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'z') ||
        (e.altKey && e.key.toLowerCase() === 's');

      if (isCoverflowCombo) {
        e.preventDefault();
        e.stopPropagation();
        setCoverflowOpen((v) => !v);
        return;
      }

      if (studioOpen || connectedOpen || lyricsOpen || coverflowOpen) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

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
        transitionToSlide(activeSlideRef.current === 0 ? FLOWERS_SLIDE_INDEX : 0);
      } else if (e.key === '/') {
        e.preventDefault();
        openStudio('youtube');
      } else if (e.key === 's' || e.key === 'S') {
        e.preventDefault();
        setCoverflowOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [
    studioOpen,
    connectedOpen,
    lyricsOpen,
    coverflowOpen,
    lyricPosition,
    handleSelectLyricPosition,
    handleUserTogglePlay,
    handleUserSeek,
    currentTime,
    toggleFullscreen,
    transitionToSlide,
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
    setActivePlaylistId(null);
    setMediaSource({ type: 'youtube', videoId });
    setMeta(newMeta);
    setLrcText(newLrcText);
    setOffsetSec(0);
    setLines(parsedLines);
    const saved = recordYouTubePlay({
      videoId,
      meta: newMeta,
      lrcText: newLrcText,
      offsetSec: 0,
      themeId,
      flowerId,
    });
    const matched = saved.find((s) => s.videoId === videoId);
    if (matched) {
      try {
        localStorage.setItem('lyric-bloom:last-session:v1', JSON.stringify({ song: matched }));
      } catch {
        // ignore
      }
    }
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

  const handlePlaySavedSong = (song: SavedSong, fromPlaylistId?: string) => {
    if (!fromPlaylistId) {
      setActivePlaylistId(null);
    }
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
    try {
      const plName = fromPlaylistId
        ? playlists.find((p) => p.id === fromPlaylistId)?.name
        : undefined;
      localStorage.setItem(
        'lyric-bloom:last-session:v1',
        JSON.stringify(
          fromPlaylistId && plName
            ? { playlistId: fromPlaylistId, playlistName: plName, song }
            : { song }
        )
      );
    } catch {
      // ignore
    }
    refreshLibrary();
    window.setTimeout(() => room.broadcastTrackChange(), 50);
  };

  const handlePlaySavedSongRef = useRef(handlePlaySavedSong);
  handlePlaySavedSongRef.current = handlePlaySavedSong;

  const handleUserTogglePlayRef = useRef(handleUserTogglePlay);
  handleUserTogglePlayRef.current = handleUserTogglePlay;

  const handleUserSeekRef = useRef(handleUserSeek);
  handleUserSeekRef.current = handleUserSeek;

  // Expose lightweight playback snapshot for the Chrome/Edge extension overlay
  useEffect(() => {
    (window as unknown as { __lyricBloomState?: unknown }).__lyricBloomState = {
      isPlaying,
      currentTime,
      duration,
      activeVideoId,
      meta,
    };
  }, [isPlaying, currentTime, duration, activeVideoId, meta]);

  // Bridge listener for the optional Chrome/Edge Global Song Switcher extension
  useEffect(() => {
    const onExtMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || !e.data || typeof e.data !== 'object') return;
      const msg = e.data as { type?: string; videoId?: string; time?: number };
      if (msg.type === 'LYRIC_BLOOM_EXT_TOGGLE_COVERFLOW') {
        setCoverflowOpen((v) => !v);
      } else if (msg.type === 'LYRIC_BLOOM_EXT_PLAY' && typeof msg.videoId === 'string') {
        const song = coverflowSongsRef.current.find((s) => s.videoId === msg.videoId);
        if (song) handlePlaySavedSongRef.current(song);
      } else if (msg.type === 'LYRIC_BLOOM_EXT_TOGGLE_PLAY') {
        handleUserTogglePlayRef.current();
      } else if (msg.type === 'LYRIC_BLOOM_EXT_SEEK' && typeof msg.time === 'number') {
        handleUserSeekRef.current(msg.time);
      }
    };
    window.addEventListener('message', onExtMessage);
    return () => window.removeEventListener('message', onExtMessage);
  }, []);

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
    if (themeId === 'custom') url.searchParams.set('c', customColor);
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
          const getSpringSlideStyle = (index: number): React.CSSProperties => {
            const dist = index - slidePos;
            const absD = Math.abs(dist);
            if (absD >= 0.995) {
              return {
                opacity: 0,
                pointerEvents: 'none',
                visibility: 'hidden',
                transform: `translate3d(${dist * 100}%, 0, 0)`,
              };
            }
            // Depth parallax: receding side glides at 68% with subtle scale-back; incoming glides smoothly at 100%
            const isReceding = Math.abs(index - activeSlide) < absD && !isDraggingSlide;
            const parallaxFactor = isReceding ? 68 : 100;
            const tx = dist * parallaxFactor;
            const scale = reducedMotion ? 1 : 1 - absD * 0.055;
            const opacity = Math.max(0, 1 - Math.pow(absD, 1.35));
            const zIndex = Math.round((1.2 - absD) * 10);
            return {
              transform: `translate3d(${tx.toFixed(3)}%, 0, 0) scale(${scale.toFixed(4)})`,
              opacity: Number(opacity.toFixed(3)),
              zIndex,
            };
          };

          const seamFrac = Math.abs(slidePos - Math.round(slidePos));
          const seamGlowOpacity = reducedMotion ? 0 : Math.min(0.65, seamFrac * 1.4);

          return (
            <>
              <div
                ref={(el) => {
                  slideElsRef.current[0] = el;
                }}
                className="stage-slide"
                style={getSpringSlideStyle(0)}
              >
                {mountMirrorSlide && (
                  <Suspense fallback={null}>
                    <MirrorStage
                      theme={activeTheme}
                      onExitMirror={() => transitionToSlide(FLOWERS_SLIDE_INDEX)}
                    />
                  </Suspense>
                )}
              </div>
              <div
                ref={(el) => {
                  slideElsRef.current[1] = el;
                }}
                className="stage-slide"
                style={getSpringSlideStyle(1)}
              >
                {Math.abs(slidePos - 1) <= 1.25 && (
                  <Suspense fallback={null}>
                    <VinylSlide
                      isPlaying={isPlaying}
                      coverUrl={meta.coverUrl}
                      title={meta.title}
                      artist={meta.artist}
                      theme={activeTheme}
                      reducedMotion={reducedMotion}
                      intensityScale={intensityScale}
                    />
                  </Suspense>
                )}
              </div>
              <div
                ref={(el) => {
                  slideElsRef.current[2] = el;
                }}
                className="stage-slide"
                style={getSpringSlideStyle(2)}
              >
                {Math.abs(slidePos - 2) <= 1.25 && (
                  <Suspense fallback={null}>
                    <RainWindowCanvas
                      isPlaying={isPlaying}
                      theme={activeTheme}
                      reducedMotion={reducedMotion}
                      intensityScale={intensityScale}
                    />
                  </Suspense>
                )}
              </div>
              <div
                ref={(el) => {
                  slideElsRef.current[3] = el;
                }}
                className="stage-slide"
                style={getSpringSlideStyle(3)}
              >
                {Math.abs(slidePos - 3) <= 1.25 && (
                  <Suspense fallback={null}>
                    <EmberCanvas
                      isPlaying={isPlaying}
                      theme={activeTheme}
                      reducedMotion={reducedMotion}
                      sampleBass={() => sampleBass(currentTime)}
                      intensityScale={intensityScale}
                    />
                  </Suspense>
                )}
              </div>
              <div
                ref={(el) => {
                  slideElsRef.current[4] = el;
                }}
                className="stage-slide"
                style={getSpringSlideStyle(4)}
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
                ref={(el) => {
                  slideElsRef.current[5] = el;
                }}
                className="stage-slide"
                style={getSpringSlideStyle(5)}
              >
                {Math.abs(slidePos - 5) <= 1.25 && (
                  <MeteorCanvas
                    currentTime={currentTime}
                    isPlaying={isPlaying}
                    theme={activeTheme}
                    reducedMotion={reducedMotion}
                    sampleBass={sampleBass}
                  />
                )}
              </div>
              <div
                ref={(el) => {
                  slideElsRef.current[6] = el;
                }}
                className="stage-slide"
                style={getSpringSlideStyle(6)}
              >
                {Math.abs(slidePos - 6) <= 1.25 && (
                  <Suspense fallback={null}>
                    <AuroraCanvas
                      isPlaying={isPlaying}
                      theme={activeTheme}
                      reducedMotion={reducedMotion}
                      sampleBass={() => sampleBass(currentTime)}
                      intensityScale={intensityScale}
                    />
                  </Suspense>
                )}
              </div>
              <div
                ref={(el) => {
                  slideElsRef.current[7] = el;
                }}
                className="stage-slide"
                style={getSpringSlideStyle(7)}
              >
                {Math.abs(slidePos - 7) <= 1.25 && (
                  <Suspense fallback={null}>
                    <OceanCanvas
                      isPlaying={isPlaying}
                      theme={activeTheme}
                      reducedMotion={reducedMotion}
                      sampleBass={() => sampleBass(currentTime)}
                      intensityScale={intensityScale}
                    />
                  </Suspense>
                )}
              </div>
              <div
                ref={(el) => {
                  slideElsRef.current[8] = el;
                }}
                className="stage-slide"
                style={getSpringSlideStyle(8)}
              >
                {Math.abs(slidePos - 8) <= 1.25 && (
                  <Suspense fallback={null}>
                    <LanternCanvas
                      isPlaying={isPlaying}
                      theme={activeTheme}
                      reducedMotion={reducedMotion}
                      sampleBass={() => sampleBass(currentTime)}
                      intensityScale={intensityScale}
                    />
                  </Suspense>
                )}
              </div>
              <TapBurstCanvas
                theme={activeTheme}
                reducedMotion={reducedMotion}
                tapRef={tapBurstRef}
              />
              <div
                ref={portalRimRef}
                className="stage-portal-rim"
                aria-hidden="true"
                style={{
                  opacity: seamGlowOpacity,
                  background: `radial-gradient(ellipse 36% 78% at 50% 50%, ${activeTheme.auraRgba} 0%, ${activeTheme.swatch}28 45%, transparent 78%)`,
                }}
              />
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
          isPlaying={isPlaying}
          isPipOpen={isPipOpen}
          onToggleFavorite={handleToggleActiveFavorite}
          onTogglePip={handleTogglePip}
          onOpenCoverflow={() => setCoverflowOpen(true)}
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
          tapBurstRef.current?.(
            e.clientX,
            e.clientY,
            STAGE_SLIDES[activeSlide]?.id ?? 'flowers'
          );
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
            {activeSlide === FLOWERS_SLIDE_INDEX
              ? 'Tap the flower to search a song'
              : 'Tap anywhere to search a song'}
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

      {slidePillLabel && (
        <div className="slide-label-pill" role="status" aria-live="polite">
          {slidePillLabel}
        </div>
      )}

      {/* Bottom-left slide indicator dots */}
      <nav
        className={`stage-slide-dots ${controlsVisible ? 'is-visible' : 'is-idle'}`}
        aria-label="Stage view slides"
      >
        {STAGE_SLIDES.map((slide) => (
          <button
            key={slide.id}
            type="button"
            className={`stage-slide-dot ${displayedDotSlide === slide.index ? 'is-active' : ''}`}
            onClick={() => transitionToSlide(slide.index)}
            aria-label={`${slide.label} view`}
            aria-pressed={displayedDotSlide === slide.index}
            title={slide.label}
          />
        ))}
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
          activeSlide={activeSlide}
          homeSlide={homeSlide}
          intensity={intensity}
          sleepMinutesLeft={sleepMinutesLeft}
          isRecording={isRecording}
          recordingSec={recordingSec}
          isPipOpen={isPipOpen}
          onTogglePlay={handleUserTogglePlay}
          onSeek={handleUserSeek}
          onToggleFullscreen={toggleFullscreen}
          onToggleReducedMotion={() => setReducedMotion((v) => !v)}
          onTogglePureGarden={() => setPureGarden((v) => !v)}
          onToggleMirrorMode={() => transitionToSlide(activeSlide === 0 ? FLOWERS_SLIDE_INDEX : 0)}
          onSelectSlide={(idx) => transitionToSlide(idx)}
          onPinHomeSlide={(idx) => {
            setHomeSlide(idx);
            try {
              localStorage.setItem('lyric-bloom:home-slide:v2', String(idx));
            } catch {
              // ignore storage errors
            }
            transitionToSlide(idx);
            setToastMsg(`Pinned "${STAGE_SLIDES[idx]?.label ?? 'Slide'}" as home`);
            window.setTimeout(() => setToastMsg(null), 2000);
          }}
          onSelectIntensity={(next) => {
            setIntensity(next);
            try {
              localStorage.setItem('lyric-bloom:visual-intensity:v1', next);
            } catch {
              // ignore storage errors
            }
          }}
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

      {introState !== 'done' && (
        <div
          className={`intro-splash ${introState === 'exiting' ? 'is-exiting' : ''}`}
          onClick={() => setIntroState('exiting')}
          role="presentation"
        >
          <div className="intro-aura" aria-hidden="true" />
          <div className="intro-center">
            <div className="intro-emblem" aria-hidden="true">
              <svg viewBox="0 0 64 64" width="64" height="64">
                <defs>
                  <linearGradient id="introPetalMain" x1="0%" y1="100%" x2="0%" y2="0%">
                    <stop offset="0%" stopColor="#b85c79" />
                    <stop offset="100%" stopColor="#fbe0e6" />
                  </linearGradient>
                  <linearGradient id="introPetalSide" x1="0%" y1="100%" x2="0%" y2="0%">
                    <stop offset="0%" stopColor="#8c3756" />
                    <stop offset="100%" stopColor="#e8a4b4" />
                  </linearGradient>
                </defs>
                <g transform="translate(32 36)">
                  <path
                    className="intro-petal-left"
                    d="M0,12 C-8,2 -18,-10 -12,-20 C-4,-16 0,-6 0,12 Z"
                    fill="url(#introPetalSide)"
                  />
                  <path
                    className="intro-petal-right"
                    d="M0,12 C8,2 18,-10 12,-20 C4,-16 0,-6 0,12 Z"
                    fill="url(#introPetalSide)"
                  />
                  <path
                    className="intro-petal-center"
                    d="M0,14 C-10,2 -14,-14 0,-24 C14,-14 10,2 0,14 Z"
                    fill="url(#introPetalMain)"
                  />
                  <circle className="intro-core" cx="0" cy="-2" r="4.2" fill="#f9df9f" />
                </g>
              </svg>
            </div>
            <h1 className="intro-title">Petal &amp; Verse</h1>
            <div className="intro-divider" aria-hidden="true" />
            <p className="intro-sub">Music in living bloom</p>
          </div>
        </div>
      )}

      {resumeIslandVisible && resumeTarget && (
        <div
          className={`dynamic-island-resume ${resumeIslandClosing ? 'is-closing' : ''}`}
          role="region"
          aria-label="Resume last played"
          onMouseEnter={() => {
            if (resumeTimerRef.current !== null) {
              window.clearTimeout(resumeTimerRef.current);
              resumeTimerRef.current = null;
            }
          }}
          onMouseLeave={() => {
            if (!resumeIslandClosing) scheduleResumeAutoHide(2400);
          }}
        >
          <button
            type="button"
            className="dynamic-island-main"
            onClick={() => {
              if (resumeTarget.playlistId) {
                setActivePlaylistId(resumeTarget.playlistId);
                handlePlaySavedSong(resumeTarget.song, resumeTarget.playlistId);
              } else {
                handlePlaySavedSong(resumeTarget.song);
              }
              dismissResumeIsland();
            }}
          >
            <div className="dynamic-island-art">
              {sanitizeImageUrl(resumeTarget.song.meta.coverUrl) ? (
                <img
                  src={sanitizeImageUrl(resumeTarget.song.meta.coverUrl)!}
                  alt=""
                />
              ) : null}
            </div>
            <div className="dynamic-island-text">
              <span className="dynamic-island-kicker">
                {resumeTarget.playlistName
                  ? `Resume • ${resumeTarget.playlistName}`
                  : 'Resume Last Played'}
              </span>
              <span className="dynamic-island-title">{resumeTarget.song.meta.title}</span>
            </div>
            <span className="dynamic-island-play" aria-hidden="true">
              <Play size={13} fill="currentColor" />
            </span>
          </button>
          <button
            type="button"
            className="dynamic-island-close"
            onClick={dismissResumeIsland}
            aria-label="Dismiss"
          >
            <X size={13} />
          </button>
        </div>
      )}

      {toastMsg && (
        <div className="stage-toast" role="status">
          {toastMsg}
        </div>
      )}

      <Suspense fallback={null}>
        <RecommendationsPopup
          seedVideoId={activeVideoId ?? library.recents24h[0]?.videoId ?? null}
          suppressed={studioOpen || connectedOpen || lyricsOpen || coverflowOpen || introState !== 'done'}
          onSelectVideo={(item) => {
            const trackMeta: TrackMeta = {
              title: item.title,
              artist: item.channel,
              coverUrl: item.thumbnailUrl,
            };
            handleSelectYouTube(item.videoId, trackMeta, '', []);
            void searchSyncedLyrics(item.title, item.channel, item.durationSec).then((matches) => {
              const synced = matches.find((m) => Boolean(m.syncedLyrics));
              const raw = synced?.syncedLyrics ?? (matches[0]?.plainLyrics ? autoTimePlainLyrics(matches[0].plainLyrics, item.durationSec) : '');
              if (raw && activeVideoIdRef.current === item.videoId) {
                handleUpdateYouTubeLyrics(item.videoId, trackMeta, raw, parseLrc(raw).lines);
              }
            }).catch(() => {});
          }}
          onSelectPlaylist={(title, items) => {
            const [first, ...rest] = items;
            if (!first) return;
            const created = createPlaylist(title.trim().slice(0, 60) || 'YouTube Mix');
            const now = Date.now();
            for (const item of items) {
              toggleSongInPlaylist(created.id, {
                id: `yt:${item.videoId}`,
                sourceType: 'youtube',
                videoId: item.videoId,
                meta: {
                  title: item.title,
                  artist: item.channel,
                  coverUrl: item.thumbnailUrl,
                },
                lrcText: '',
                offsetSec: 0,
                themeId,
                playedAt: now,
                isFavorite: false,
              });
            }
            refreshLibrary();
            setActivePlaylistId(created.id);
            const firstMeta: TrackMeta = {
              title: first.title,
              artist: first.channel,
              coverUrl: first.thumbnailUrl,
            };
            handleSelectYouTube(first.videoId, firstMeta, '', [], rest);
            setToastMsg(`Playing "${created.name}" (${items.length} tracks)`);
          }}
        />
      </Suspense>

      {coverflowOpen && (
        <Suspense fallback={null}>
          <CoverflowSwitcher
            isOpen={coverflowOpen}
            songs={coverflowSongs}
            activeVideoId={activeVideoId}
            activeMeta={meta}
            isPlaying={isPlaying}
            currentTime={currentTime}
            duration={duration}
            onTogglePlay={handleUserTogglePlay}
            onSeek={handleUserSeek}
            onSelectSong={handlePlaySavedSong}
            onToggleFavorite={handleToggleSavedFavorite}
            onOpenSearch={() => openStudio('youtube')}
            onClose={() => setCoverflowOpen(false)}
          />
        </Suspense>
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
            playlists={playlists}
            activePlaylistId={activePlaylistId}
            onCreatePlaylist={(name) => {
              const created = createPlaylist(name);
              refreshLibrary();
              return created;
            }}
            onDeletePlaylist={(playlistId) => {
              deletePlaylist(playlistId);
              if (activePlaylistId === playlistId) setActivePlaylistId(null);
              refreshLibrary();
            }}
            onToggleSongInPlaylist={(playlistId, song) => {
              toggleSongInPlaylist(playlistId, song);
              refreshLibrary();
            }}
            onMoveSongInPlaylist={(playlistId, videoId, dir) => {
              moveSongInPlaylist(playlistId, videoId, dir);
              refreshLibrary();
            }}
            onPlayPlaylist={(playlistId) => {
              const pl = playlists.find((p) => p.id === playlistId);
              if (!pl || pl.videoIds.length === 0) return;
              const songMap = getAllSavedSongsMap();
              const first = pl.videoIds.map((id) => songMap.get(id)).find(Boolean);
              if (!first) return;
              setActivePlaylistId(playlistId);
              handlePlaySavedSong(first, playlistId);
              setToastMsg(`Playing playlist: ${pl.name}`);
              window.setTimeout(() => setToastMsg(null), 2400);
            }}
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
