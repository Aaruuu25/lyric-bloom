import { useCallback, useEffect, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { FlowerCanvas } from './components/FlowerCanvas';
import { LyricStage } from './components/LyricStage';
import { NowPlayingCard } from './components/NowPlayingCard';
import { PlayerControls } from './components/PlayerControls';
import { type StudioTab, TrackStudioModal } from './components/TrackStudioModal';
import { useBassAnalyser } from './hooks/useBassAnalyser';
import { useIdleVisibility } from './hooks/useIdleVisibility';
import { type MediaSource, useMediaClock } from './hooks/useMediaClock';
import type { LyricLine, TrackMeta } from './types/lyrics';
import { MOOD_THEME_LIST, MOOD_THEMES, type MoodThemeId } from './types/theme';
import { generateDemoTrack } from './utils/demoAudio';
import { parseLrc } from './utils/lrcParser';

export function App() {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const objectUrlsRef = useRef<string[]>([]);

  const [mediaSource, setMediaSource] = useState<MediaSource>(null);
  const [lrcText, setLrcText] = useState('');
  const [lines, setLines] = useState<LyricLine[]>([]);
  const [offsetSec, setOffsetSec] = useState(0);
  const [meta, setMeta] = useState<TrackMeta>({
    title: 'Loading demo…',
    artist: 'Lumen & Moss',
    coverUrl: null,
  });
  const [isDemoReady, setIsDemoReady] = useState(false);
  const [studioOpen, setStudioOpen] = useState(false);
  const [studioTab, setStudioTab] = useState<StudioTab>('youtube');
  const [themeId, setThemeId] = useState<MoodThemeId>('rose-dusk');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );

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
    togglePlay,
    seek,
  } = useMediaClock(mediaSource);

  const controlsVisible = useIdleVisibility(isPlaying, studioOpen, 3000);
  const { sampleBass } = useBassAnalyser(audioRef, mediaSource?.type ?? null, isPlaying);

  const cycleTheme = useCallback(() => {
    setThemeId((prev) => {
      const idx = MOOD_THEME_LIST.findIndex((t) => t.id === prev);
      return MOOD_THEME_LIST[(idx + 1) % MOOD_THEME_LIST.length].id;
    });
  }, []);

  const registerObjectUrl = (url: string) => {
    objectUrlsRef.current.push(url);
  };

  const loadDemo = useCallback(async () => {
    const demo = await generateDemoTrack();
    registerObjectUrl(demo.audioUrl);
    setMediaSource({ type: 'audio', src: demo.audioUrl });
    setLrcText(demo.lrcText);
    setOffsetSec(0);
    const parsed = parseLrc(demo.lrcText, 38);
    setLines(parsed.lines);
    setMeta(demo.meta);
    setIsDemoReady(true);
  }, []);

  useEffect(() => {
    loadDemo();
    return () => {
      for (const url of objectUrlsRef.current) {
        URL.revokeObjectURL(url);
      }
    };
  }, [loadDemo]);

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

  const toggleFullscreen = useCallback(async () => {
    if (!document.fullscreenElement) {
      await stageRef.current?.requestFullscreen?.();
    } else {
      await document.exitFullscreen?.();
    }
  }, []);

  useEffect(() => {
    if (studioOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        seek(currentTime - 5);
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        seek(currentTime + 5);
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        toggleFullscreen();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [studioOpen, togglePlay, seek, currentTime, toggleFullscreen]);

  const handleUploadAudio = (file: File) => {
    const url = URL.createObjectURL(file);
    registerObjectUrl(url);
    setMediaSource({ type: 'audio', src: url });
  };

  const handleSelectYouTube = (
    videoId: string,
    newMeta: TrackMeta,
    newLrcText: string,
    parsedLines: LyricLine[]
  ) => {
    setMediaSource({ type: 'youtube', videoId });
    setMeta(newMeta);
    setLrcText(newLrcText);
    setLines(parsedLines);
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

  return (
    <div
      ref={stageRef}
      className={`cinema-stage ${!controlsVisible ? 'is-idle' : ''} ${
        reducedMotion ? 'reduced-motion' : ''
      }`}
    >
      <audio ref={audioRef} preload="metadata" />
      <div ref={ytContainerRef} className="yt-hidden-host" aria-hidden="true" />

      {/* Atmospheric layers */}
      <div className="bg-midnight" aria-hidden="true" />
      {meta.coverUrl && (
        <div
          className="bg-cover-wash"
          style={{ backgroundImage: `url("${meta.coverUrl}")` }}
          aria-hidden="true"
        />
      )}
      <div className="bg-center-aura" aria-hidden="true" />
      <FlowerCanvas
        currentTime={currentTime}
        duration={duration}
        theme={MOOD_THEMES[themeId]}
        reducedMotion={reducedMotion}
        sampleBass={sampleBass}
      />
      <div className="bg-film-grain" aria-hidden="true" />
      <div className="bg-vignette" aria-hidden="true" />

      {/* Top-left Now Playing Card */}
      <header className="stage-top-left">
        <NowPlayingCard
          meta={meta}
          currentTime={currentTime}
          duration={duration}
          controlsVisible={controlsVisible}
          onEditClick={() => openStudio('files')}
        />
      </header>

      {/* Centre stage */}
      <main className="stage-center" onClick={() => !studioOpen && togglePlay()}>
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

        {!ytError && !isBuffering && !isPlaying && currentTime === 0 && isDemoReady && (
          <div className="center-start-actions" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="center-start-hint"
              onClick={() => play()}
            >
              <span className="center-start-dot" aria-hidden="true" />
              <span>Press to begin</span>
            </button>
            <button
              type="button"
              className="center-search-hint"
              onClick={() => openStudio('youtube')}
            >
              <Search size={14} />
              <span>Search any song on YouTube</span>
            </button>
          </div>
        )}
      </main>

      {/* Lower-third cinematic lyrics */}
      <section className="stage-lower-third" aria-label="Lyrics">
        <LyricStage
          lines={lines}
          currentTime={currentTime}
          offsetSec={offsetSec}
          isPlaying={isPlaying}
          reducedMotion={reducedMotion}
        />
      </section>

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
          offsetSec={offsetSec}
          onTogglePlay={togglePlay}
          onSeek={seek}
          onToggleFullscreen={toggleFullscreen}
          onToggleReducedMotion={() => setReducedMotion((v) => !v)}
          onCycleTheme={cycleTheme}
          onNudgeOffset={(delta) =>
            setOffsetSec((prev) => Number((prev + delta).toFixed(2)))
          }
          onOpenSearch={() => openStudio('youtube')}
          onOpenStudio={() => openStudio('files')}
        />
      </footer>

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
        onChangeOffset={setOffsetSec}
        onUpdateMeta={setMeta}
        onUploadAudio={handleUploadAudio}
        onSelectYouTube={handleSelectYouTube}
        onApplyLrc={handleApplyLrc}
        onLoadDemo={loadDemo}
        onPlayFromStart={handlePlayFromStart}
        onPause={pause}
      />
    </div>
  );
}

export default App;
