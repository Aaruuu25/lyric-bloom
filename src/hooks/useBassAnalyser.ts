import { useCallback, useEffect, useRef } from 'react';

/**
 * Provides real-time bass energy (0..1) from an HTMLAudioElement via Web Audio API,
 * or a smooth musical fallback pulse when streaming from cross-origin YouTube.
 */
export function useBassAnalyser(
  audioRef: React.RefObject<HTMLAudioElement | null>,
  sourceType: 'audio' | 'youtube' | 'spotify' | null,
  isPlaying: boolean
) {
  const ctxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const connectedAudioRef = useRef<HTMLAudioElement | null>(null);
  const dataRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const smoothedBassRef = useRef(0);

  const ensureConnected = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || sourceType !== 'audio') return;

    if (!ctxRef.current) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      ctxRef.current = new AudioCtx();
    }

    const ctx = ctxRef.current;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    if (!analyserRef.current) {
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.82;
      analyserRef.current = analyser;
      dataRef.current = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    }

    if (connectedAudioRef.current !== audio && analyserRef.current) {
      try {
        const source = ctx.createMediaElementSource(audio);
        source.connect(analyserRef.current);
        analyserRef.current.connect(ctx.destination);
        connectedAudioRef.current = audio;
      } catch {
        // Already connected or CORS-restricted; fallback pulse will handle it
      }
    }
  }, [audioRef, sourceType]);

  useEffect(() => {
    if (isPlaying && sourceType === 'audio') {
      ensureConnected();
    }
  }, [isPlaying, sourceType, ensureConnected]);

  const sampleBass = useCallback(
    (clockTime: number): number => {
      if (!isPlaying) {
        smoothedBassRef.current *= 0.9;
        return smoothedBassRef.current;
      }

      let raw = 0;
      if (sourceType === 'audio' && analyserRef.current && dataRef.current) {
        analyserRef.current.getByteFrequencyData(dataRef.current);
        // Average low-end bins (approx 30–180 Hz at 44.1kHz with fftSize 256)
        let sum = 0;
        const binCount = 6;
        for (let i = 0; i < binCount; i++) {
          sum += dataRef.current[i];
        }
        raw = sum / (binCount * 255);
      } else {
        // Gentle musical pulse synced to clockTime for YouTube streams
        const beat = Math.pow(Math.max(0, Math.sin(clockTime * Math.PI * 1.15)), 4);
        const swell = 0.25 + 0.15 * Math.sin(clockTime * 0.9);
        raw = beat * 0.55 + swell * 0.35;
      }

      smoothedBassRef.current = smoothedBassRef.current * 0.78 + raw * 0.22;
      return Math.min(1, Math.max(0, smoothedBassRef.current));
    },
    [isPlaying, sourceType]
  );

  return { sampleBass };
}
