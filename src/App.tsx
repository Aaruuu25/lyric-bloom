import { useCallback, useEffect, useRef, useState } from 'react';
import { LyricStage } from './components/LyricStage';
import { NowPlayingCard } from './components/NowPlayingCard';
import { PlayerControls } from './components/PlayerControls';
import { TrackStudioModal } from './components/TrackStudioModal';
import { useAudioClock } from './hooks/useAudioClock';
import { useIdleVisibility } from './hooks/useIdleVisibility';
import type { LyricLine, TrackMeta } from './types/lyrics';
import { generateDemoTrack } from './utils/demoAudio';
import { parseLrc } from './utils/lrcParser';

export function App() {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const objectUrlsRef = useRef<string[]>([]);

  const [audioSrc, setAudioSrc] = useState<string | null>(null);
  const [lrcText, setLrcText] = useState('');
  const [lines, setLines] = useState<LyricLine[]>([]);
  const [meta, setMeta] = useState<TrackMeta>({
    title: 'Loading demo…',
    artist: 'Lumen & Moss',
    coverUrl: null,
  });
  const [isDemoReady, setIsDemoReady] = useState(false);
  const [studioOpen, setStudioOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );

  const { audioRef, isPlaying, currentTime, duration, play, pause, togglePlay, seek } =
    useAudioClock(audioSrc);

  const controlsVisible = useIdleVisibility(isPlaying, studioOpen, 3000);

  const registerObjectUrl = (url: string) => {
    objectUrlsRef.current.push(url);
  };

  const loadDemo = useCallback(async () => {
    const demo = await generateDemoTrack();
    registerObjectUrl(demo.audioUrl);
    setAudioSrc(demo.audioUrl);
    setLrcText(demo.lrcText);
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

  // Re-parse LRC once real audio duration is known so final line endTime is accurate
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

  // Global keyboard shortcuts when studio modal is closed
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
    setAudioSrc(url);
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

  return (
    <div
      ref={stageRef}
      className={`cinema-stage ${!controlsVisible ? 'is-idle' : ''} ${
        reducedMotion ? 'reduced-motion' : ''
      }`}
    >
      <audio ref={audioRef} preload="metadata" />

      {/* Atmospheric layers */}
      <div className="bg-midnight" aria-hidden="true" />
      <div className="bg-center-aura" aria-hidden="true" />
      <div className="bg-film-grain" aria-hidden="true" />
      <div className="bg-vignette" aria-hidden="true" />

      {/* Top-left Now Playing Card */}
      <header className="stage-top-left">
        <NowPlayingCard
          meta={meta}
          currentTime={currentTime}
          duration={duration}
          controlsVisible={controlsVisible}
          onEditClick={() => setStudioOpen(true)}
        />
      </header>

      {/* Centre stage (flowers will bloom here in Step 2) */}
      <main className="stage-center" onClick={() => !studioOpen && togglePlay()}>
        {!isPlaying && currentTime === 0 && isDemoReady && (
          <button
            type="button"
            className="center-start-hint"
            onClick={(e) => {
              e.stopPropagation();
              play();
            }}
          >
            <span className="center-start-dot" aria-hidden="true" />
            <span>Press to begin</span>
          </button>
        )}
      </main>

      {/* Lower-third typing lyrics */}
      <section className="stage-lower-third" aria-label="Lyrics">
        <LyricStage lines={lines} currentTime={currentTime} reducedMotion={reducedMotion} />
      </section>

      {/* Bottom controls (fade out after 3 idle seconds) */}
      <footer className="stage-controls">
        <PlayerControls
          visible={controlsVisible}
          isPlaying={isPlaying}
          currentTime={currentTime}
          duration={duration}
          isFullscreen={isFullscreen}
          reducedMotion={reducedMotion}
          hasAudio={Boolean(audioSrc)}
          onTogglePlay={togglePlay}
          onSeek={seek}
          onToggleFullscreen={toggleFullscreen}
          onToggleReducedMotion={() => setReducedMotion((v) => !v)}
          onOpenStudio={() => setStudioOpen(true)}
        />
      </footer>

      <TrackStudioModal
        isOpen={studioOpen}
        onClose={() => setStudioOpen(false)}
        meta={meta}
        lrcText={lrcText}
        currentTime={currentTime}
        duration={duration}
        isPlaying={isPlaying}
        hasAudio={Boolean(audioSrc)}
        onUpdateMeta={setMeta}
        onUploadAudio={handleUploadAudio}
        onApplyLrc={handleApplyLrc}
        onLoadDemo={loadDemo}
        onPlayFromStart={handlePlayFromStart}
        onPause={pause}
      />
    </div>
  );
}

export default App;
