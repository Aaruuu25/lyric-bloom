import { useCallback, useEffect, useRef, useState } from 'react';
import { getValidSpotifyToken, loadSpotifySdk, playSpotifyUri } from '../utils/spotifyClient';

export type MediaSource =
  | { type: 'audio'; src: string }
  | { type: 'youtube'; videoId: string }
  | { type: 'spotify'; uri: string; trackId: string }
  | null;

interface SpotifyPlayerInstance {
  connect: () => Promise<boolean>;
  disconnect: () => void;
  addListener: (event: string, cb: (payload: unknown) => void) => void;
  resume: () => Promise<void>;
  pause: () => Promise<void>;
  seek: (positionMs: number) => Promise<void>;
  setVolume: (volume: number) => Promise<void>;
}

interface YTPlayerInstance {
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  loadVideoById: (videoId: string) => void;
  cueVideoById: (videoId: string) => void;
  unMute?: () => void;
  setVolume?: (vol: number) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  destroy: () => void;
}

interface YTNamespace {
  Player: new (
    el: HTMLElement | string,
    opts: {
      width?: string | number;
      height?: string | number;
      videoId?: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: () => void;
        onStateChange?: (e: { data: number }) => void;
        onError?: (e: { data: number }) => void;
      };
    }
  ) => YTPlayerInstance;
  PlayerState: {
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
    BUFFERING: number;
    CUED: number;
  };
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<YTNamespace> | null = null;

function loadYouTubeApi(): Promise<YTNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise<YTNamespace>((resolve) => {
    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prevCallback?.();
      if (window.YT) resolve(window.YT);
    };

    const existing = document.querySelector('script[src*="youtube.com/iframe_api"]');
    if (!existing) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      document.head.appendChild(script);
    }
  });

  return ytApiPromise;
}

export interface MediaClockState {
  audioRef: React.RefObject<HTMLAudioElement | null>;
  ytContainerRef: React.RefObject<HTMLDivElement | null>;
  isPlaying: boolean;
  isBuffering: boolean;
  ytError: string | null;
  currentTime: number;
  duration: number;
  play: () => Promise<void>;
  pause: () => void;
  togglePlay: () => Promise<void>;
  seek: (time: number) => void;
  setVolume: (vol: number) => void;
}

export function useMediaClock(
  source: MediaSource,
  onEnded?: () => void,
  onSpotifyFallback?: (trackId: string) => void
): MediaClockState {
  const onEndedRef = useRef(onEnded);
  onEndedRef.current = onEnded;
  const onSpotifyFallbackRef = useRef(onSpotifyFallback);
  onSpotifyFallbackRef.current = onSpotifyFallback;
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ytContainerRef = useRef<HTMLDivElement | null>(null);
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
  const ytReadyRef = useRef(false);
  const pendingYtVideoRef = useRef<string | null>(null);
  const pendingSeekRef = useRef<number | null>(null);
  const wantPlayRef = useRef(false);
  const volumeRef = useRef(1);

  const spotifyPlayerRef = useRef<SpotifyPlayerInstance | null>(null);
  const spotifyDeviceIdRef = useRef<string | null>(null);
  const spotifyUriRef = useRef<string | null>(null);
  const spotifyClockRef = useRef({ posSec: 0, paused: true, updatedAt: 0 });
  const spotifyPrevPosRef = useRef(0);

  const rafRef = useRef<number | null>(null);
  const lastYtRawRef = useRef(0);
  const interpTimeRef = useRef(0);
  const lastPerfRef = useRef(0);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [ytError, setYtError] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const sourceType = source?.type ?? null;
  const audioSrc = source?.type === 'audio' ? source.src : null;
  const ytVideoId = source?.type === 'youtube' ? source.videoId : null;
  const spotifyUri = source?.type === 'spotify' ? source.uri : null;
  const spotifyTrackId = source?.type === 'spotify' ? source.trackId : null;

  // Handle source switching
  useEffect(() => {
    setCurrentTime(0);
    setDuration(0);
    setIsPlaying(false);
    setIsBuffering(false);
    setYtError(null);
    lastYtRawRef.current = 0;
    interpTimeRef.current = 0;

    const audio = audioRef.current;
    if (audio) {
      if (audioSrc) {
        ytPlayerRef.current?.pauseVideo?.();
        audio.src = audioSrc;
        audio.volume = volumeRef.current;
        audio.load();
      } else {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
      }
    }

    if (!ytVideoId) {
      wantPlayRef.current = false;
      pendingYtVideoRef.current = null;
      pendingSeekRef.current = null;
      ytPlayerRef.current?.pauseVideo?.();
    }

    if (!spotifyUri) {
      spotifyUriRef.current = null;
      spotifyPlayerRef.current?.pause?.().catch(() => {});
    }

    if (ytVideoId) {
      setIsBuffering(true);
      pendingYtVideoRef.current = ytVideoId;
      pendingSeekRef.current = null;
      wantPlayRef.current = true;
      if (ytReadyRef.current && ytPlayerRef.current) {
        ytPlayerRef.current.loadVideoById(ytVideoId);
        ytPlayerRef.current.unMute?.();
        ytPlayerRef.current.setVolume?.(Math.round(volumeRef.current * 100));
        ytPlayerRef.current.playVideo();
      }

      // Safety fallback if mobile browser blocks autoplay and leaves player cued/unstarted
      const timer = window.setTimeout(() => {
        setIsBuffering(false);
      }, 2800);
      return () => window.clearTimeout(timer);
    }

    if (spotifyUri && spotifyTrackId) {
      setIsBuffering(true);
      spotifyUriRef.current = spotifyUri;
      spotifyPrevPosRef.current = 0;
      spotifyClockRef.current = { posSec: 0, paused: true, updatedAt: performance.now() };
      let cancelled = false;

      const startPlayback = async (deviceId: string) => {
        const res = await playSpotifyUri(deviceId, spotifyUri);
        if (cancelled) return;
        if (!res.ok) {
          setIsBuffering(false);
          onSpotifyFallbackRef.current?.(spotifyTrackId);
        }
      };

      if (spotifyPlayerRef.current && spotifyDeviceIdRef.current) {
        startPlayback(spotifyDeviceIdRef.current);
      } else {
        loadSpotifySdk()
          .then(async () => {
            if (cancelled) return;
            const SpotifyNS = (
              window as unknown as {
                Spotify?: {
                  Player: new (opts: {
                    name: string;
                    getOAuthToken: (cb: (t: string) => void) => void;
                    volume?: number;
                  }) => SpotifyPlayerInstance;
                };
              }
            ).Spotify;
            if (!SpotifyNS) {
              setIsBuffering(false);
              onSpotifyFallbackRef.current?.(spotifyTrackId);
              return;
            }

            if (!spotifyPlayerRef.current) {
              const player = new SpotifyNS.Player({
                name: 'Lyric Bloom',
                getOAuthToken: (cb) => {
                  getValidSpotifyToken().then((t) => {
                    if (t) cb(t);
                  });
                },
                volume: volumeRef.current,
              });

              player.addListener('ready', (payload) => {
                const { device_id } = payload as { device_id: string };
                spotifyDeviceIdRef.current = device_id;
                if (!cancelled && spotifyUriRef.current) {
                  startPlayback(device_id);
                }
              });

              player.addListener('account_error', () => {
                setIsBuffering(false);
                if (spotifyTrackId) onSpotifyFallbackRef.current?.(spotifyTrackId);
              });

              player.addListener('initialization_error', () => {
                setIsBuffering(false);
                if (spotifyTrackId) onSpotifyFallbackRef.current?.(spotifyTrackId);
              });

              player.addListener('player_state_changed', (rawState) => {
                if (!rawState || !spotifyUriRef.current) return;
                const st = rawState as {
                  paused: boolean;
                  position: number;
                  duration: number;
                };
                const posSec = st.position / 1000;
                const durSec = st.duration / 1000;
                spotifyClockRef.current = {
                  posSec,
                  paused: st.paused,
                  updatedAt: performance.now(),
                };
                if (durSec > 0) setDuration(durSec);
                setCurrentTime(posSec);
                setIsPlaying(!st.paused);
                setIsBuffering(false);

                if (st.paused && posSec === 0 && spotifyPrevPosRef.current > 2) {
                  onEndedRef.current?.();
                }
                spotifyPrevPosRef.current = posSec;
              });

              spotifyPlayerRef.current = player;
              await player.connect();
            }
          })
          .catch(() => {
            if (!cancelled) {
              setIsBuffering(false);
              onSpotifyFallbackRef.current?.(spotifyTrackId);
            }
          });
      }

      return () => {
        cancelled = true;
      };
    }
  }, [sourceType, audioSrc, ytVideoId, spotifyUri, spotifyTrackId]);

  // Initialize YouTube player lazily when first YouTube source is used
  useEffect(() => {
    if (!ytVideoId) return;
    if (ytPlayerRef.current) return;

    let cancelled = false;
    loadYouTubeApi().then((YT) => {
      if (cancelled || !ytContainerRef.current || ytPlayerRef.current) return;

      const hostEl = document.createElement('div');
      ytContainerRef.current.innerHTML = '';
      ytContainerRef.current.appendChild(hostEl);

      ytPlayerRef.current = new YT.Player(hostEl, {
        width: 240,
        height: 135,
        videoId: pendingYtVideoRef.current ?? ytVideoId,
        playerVars: {
          autoplay: 1,
          controls: 0,
          disablekb: 1,
          fs: 0,
          modestbranding: 1,
          playsinline: 1,
          rel: 0,
          origin: window.location.origin,
        },
        events: {
          onReady: () => {
            ytReadyRef.current = true;
            const targetId = pendingYtVideoRef.current;
            if (targetId && targetId !== ytVideoId) {
              ytPlayerRef.current?.loadVideoById(targetId);
            }
            ytPlayerRef.current?.unMute?.();
            ytPlayerRef.current?.setVolume?.(Math.round(volumeRef.current * 100));
            if (pendingSeekRef.current !== null) {
              const targetSeek = pendingSeekRef.current;
              pendingSeekRef.current = null;
              ytPlayerRef.current?.seekTo(targetSeek, true);
              lastYtRawRef.current = targetSeek;
              interpTimeRef.current = targetSeek;
            }
            if (wantPlayRef.current) {
              ytPlayerRef.current?.playVideo();
            }
            const d = ytPlayerRef.current?.getDuration() ?? 0;
            if (d > 0) setDuration(d);
          },
          onStateChange: (e) => {
            const PS = YT.PlayerState;
            if (e.data === PS.PLAYING) {
              setIsPlaying(true);
              setIsBuffering(false);
              setYtError(null);
              const d = ytPlayerRef.current?.getDuration() ?? 0;
              if (d > 0) setDuration(d);
              if (pendingSeekRef.current !== null) {
                const targetSeek = pendingSeekRef.current;
                pendingSeekRef.current = null;
                ytPlayerRef.current?.seekTo(targetSeek, true);
                lastYtRawRef.current = targetSeek;
                interpTimeRef.current = targetSeek;
              } else {
                const t = ytPlayerRef.current?.getCurrentTime() ?? 0;
                lastYtRawRef.current = t;
                interpTimeRef.current = t;
              }
              lastPerfRef.current = performance.now();
            } else if (e.data === PS.PAUSED) {
              setIsPlaying(false);
              setIsBuffering(false);
              const t = ytPlayerRef.current?.getCurrentTime() ?? 0;
              interpTimeRef.current = t;
              setCurrentTime(t);
            } else if (e.data === PS.ENDED) {
              setIsPlaying(false);
              setIsBuffering(false);
              onEndedRef.current?.();
            } else if (e.data === PS.BUFFERING) {
              setIsBuffering(true);
            } else if (e.data === PS.CUED) {
              setIsBuffering(false);
              const d = ytPlayerRef.current?.getDuration() ?? 0;
              if (d > 0) setDuration(d);
            }
          },
          onError: (e) => {
            setIsPlaying(false);
            setIsBuffering(false);
            if (e.data === 101 || e.data === 150) {
              setYtError('This video restricts embedding. Try another search result.');
            } else {
              setYtError('Could not play this YouTube video. Try another result.');
            }
          },
        },
      });
    });

    return () => {
      cancelled = true;
    };
  }, [ytVideoId]);

  // Audio element events
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const syncAudio = () => {
      if (sourceType === 'audio') setCurrentTime(audio.currentTime);
    };
    const onLoadedMetadata = () => {
      if (sourceType === 'audio') {
        setDuration(Number.isFinite(audio.duration) ? audio.duration : 0);
        setCurrentTime(audio.currentTime);
      }
    };
    const onDurationChange = () => {
      if (sourceType === 'audio' && Number.isFinite(audio.duration)) {
        setDuration(audio.duration);
      }
    };
    const onPlay = () => {
      if (sourceType === 'audio') setIsPlaying(true);
    };
    const onPause = () => {
      if (sourceType === 'audio') {
        setIsPlaying(false);
        syncAudio();
      }
    };
    const onEndedHandler = () => {
      if (sourceType === 'audio') {
        setIsPlaying(false);
        syncAudio();
        onEndedRef.current?.();
      }
    };

    const onTimeUpdate = () => {
      if (audio.paused) syncAudio();
    };

    audio.addEventListener('loadedmetadata', onLoadedMetadata);
    audio.addEventListener('durationchange', onDurationChange);
    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('ended', onEndedHandler);
    audio.addEventListener('seeked', syncAudio);
    audio.addEventListener('timeupdate', onTimeUpdate);

    return () => {
      audio.removeEventListener('loadedmetadata', onLoadedMetadata);
      audio.removeEventListener('durationchange', onDurationChange);
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('ended', onEndedHandler);
      audio.removeEventListener('seeked', syncAudio);
      audio.removeEventListener('timeupdate', onTimeUpdate);
    };
  }, [sourceType]);

  // 60fps clock loop (direct for audio, smooth-interpolated for YouTube)
  useEffect(() => {
    if (!isPlaying) {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    lastPerfRef.current = performance.now();

    const tick = (now: number) => {
      if (sourceType === 'audio') {
        const audio = audioRef.current;
        if (audio) setCurrentTime(audio.currentTime);
      } else if (sourceType === 'youtube') {
        const player = ytPlayerRef.current;
        if (player && ytReadyRef.current) {
          const raw = player.getCurrentTime();
          const dt = (now - lastPerfRef.current) / 1000;
          lastPerfRef.current = now;

          if (Math.abs(raw - lastYtRawRef.current) > 0.001) {
            lastYtRawRef.current = raw;
            if (Math.abs(raw - interpTimeRef.current) > 0.12) {
              interpTimeRef.current = raw;
            } else {
              interpTimeRef.current = interpTimeRef.current * 0.55 + raw * 0.45;
            }
          } else if (!isBuffering) {
            // Never drift more than 0.20s ahead of YouTube's last reported timestamp
            const maxLead = lastYtRawRef.current + 0.2;
            if (interpTimeRef.current < maxLead) {
              interpTimeRef.current = Math.min(
                maxLead,
                interpTimeRef.current + Math.min(0.04, Math.max(0, dt))
              );
            }
          }

          setCurrentTime(interpTimeRef.current);
        }
      } else if (sourceType === 'spotify') {
        const sc = spotifyClockRef.current;
        if (!sc.paused) {
          const elapsed = Math.max(0, (now - sc.updatedAt) / 1000);
          setCurrentTime(sc.posSec + elapsed);
        }
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);

    // Keep clock updating when tab is backgrounded (e.g. while floating PiP lyrics are active)
    const bgInterval = window.setInterval(() => {
      if (document.hidden) {
        tick(performance.now());
      }
    }, 100);

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      window.clearInterval(bgInterval);
    };
  }, [isPlaying, isBuffering, sourceType]);

  const play = useCallback(async () => {
    if (sourceType === 'spotify') {
      await spotifyPlayerRef.current?.resume?.();
      return;
    }
    if (sourceType === 'youtube') {
      wantPlayRef.current = true;
      ytPlayerRef.current?.unMute?.();
      ytPlayerRef.current?.setVolume?.(Math.round(volumeRef.current * 100));
      ytPlayerRef.current?.playVideo();
      return;
    }
    const audio = audioRef.current;
    if (!audio || !audio.src) return;
    try {
      await audio.play();
    } catch {
      // Autoplay restriction handled by UI
    }
  }, [sourceType]);

  const pause = useCallback(() => {
    if (sourceType === 'spotify') {
      spotifyPlayerRef.current?.pause?.();
      return;
    }
    if (sourceType === 'youtube') {
      wantPlayRef.current = false;
      ytPlayerRef.current?.pauseVideo();
      return;
    }
    audioRef.current?.pause();
  }, [sourceType]);

  const togglePlay = useCallback(async () => {
    if (isPlaying) {
      pause();
    } else {
      await play();
    }
  }, [isPlaying, play, pause]);

  const seek = useCallback(
    (time: number) => {
      const maxTime = duration > 0 ? duration : time;
      const clamped = Math.max(0, Math.min(time, maxTime || time));

      if (sourceType === 'spotify') {
        spotifyPlayerRef.current?.seek?.(Math.round(clamped * 1000));
        spotifyClockRef.current = {
          posSec: clamped,
          paused: spotifyClockRef.current.paused,
          updatedAt: performance.now(),
        };
        setCurrentTime(clamped);
        return;
      }

      if (sourceType === 'youtube') {
        if (!ytReadyRef.current || !ytPlayerRef.current || isBuffering) {
          pendingSeekRef.current = clamped;
        } else {
          pendingSeekRef.current = null;
          ytPlayerRef.current.seekTo(clamped, true);
        }
        lastYtRawRef.current = clamped;
        interpTimeRef.current = clamped;
        setCurrentTime(clamped);
        return;
      }

      const audio = audioRef.current;
      if (!audio) return;
      audio.currentTime = clamped;
      setCurrentTime(clamped);
    },
    [duration, sourceType, isBuffering]
  );

  const setVolume = useCallback(
    (vol: number) => {
      const clamped = Math.max(0, Math.min(1, vol));
      volumeRef.current = clamped;
      if (audioRef.current) {
        audioRef.current.volume = clamped;
      }
      ytPlayerRef.current?.setVolume?.(Math.round(clamped * 100));
      spotifyPlayerRef.current?.setVolume?.(clamped);
    },
    []
  );

  return {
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
    setVolume,
  };
}
