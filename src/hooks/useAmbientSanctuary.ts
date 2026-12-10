import { useCallback, useEffect, useRef, useState } from 'react';

export type SoundscapeId = 'off' | 'rain' | 'breeze' | 'vinyl' | 'celestial';

export interface SoundscapeOption {
  id: Exclude<SoundscapeId, 'off'>;
  label: string;
  tag: string;
}

export const SOUNDSCAPES: SoundscapeOption[] = [
  { id: 'rain', label: 'Soft Rain', tag: 'On glass' },
  { id: 'breeze', label: 'Night Breeze', tag: 'Warm wind' },
  { id: 'vinyl', label: 'Warm Lo-Fi', tag: 'Cozy crackle' },
  { id: 'celestial', label: '432Hz Pad', tag: 'Deep calm' },
];

function createPinkNoiseBuffer(ctx: AudioContext, seconds = 4): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.969 * b2 + white * 0.153852;
    b3 = 0.8665 * b3 + white * 0.3104856;
    b4 = 0.55 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.016898;
    data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.05;
    b6 = white * 0.115926;
  }
  return buffer;
}

function createVinylCrackleBuffer(ctx: AudioContext, seconds = 5): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    const base = (Math.random() * 2 - 1) * 0.012;
    const pop = Math.random() < 0.00045 ? (Math.random() * 2 - 1) * 0.35 : 0;
    data[i] = base + pop;
  }
  return buffer;
}

export function useAmbientSanctuary() {
  const [soundscape, setSoundscape] = useState<SoundscapeId>('off');
  const [ambientVolume, setAmbientVolume] = useState(0.35);
  const [breatheMode, setBreatheMode] = useState(false);

  const ctxRef = useRef<AudioContext | null>(null);
  const masterGainRef = useRef<GainNode | null>(null);
  const stopActiveRef = useRef<(() => void) | null>(null);

  const stopCurrentGraph = useCallback(() => {
    if (stopActiveRef.current) {
      stopActiveRef.current();
      stopActiveRef.current = null;
    }
  }, []);

  useEffect(() => {
    stopCurrentGraph();
    if (soundscape === 'off') return;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!ctxRef.current) {
      ctxRef.current = new AudioCtx();
    }
    const ctx = ctxRef.current;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    if (!masterGainRef.current) {
      const g = ctx.createGain();
      g.gain.value = 0;
      g.connect(ctx.destination);
      masterGainRef.current = g;
    }
    const master = masterGainRef.current;
    const now = ctx.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setTargetAtTime(ambientVolume * 0.65, now, 0.35);

    const stoppers: (() => void)[] = [];

    if (soundscape === 'rain') {
      const src = ctx.createBufferSource();
      src.buffer = createPinkNoiseBuffer(ctx, 5);
      src.loop = true;

      const lpf = ctx.createBiquadFilter();
      lpf.type = 'lowpass';
      lpf.frequency.value = 950;
      lpf.Q.value = 0.7;

      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.14;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 260;
      lfo.connect(lfoGain);
      lfoGain.connect(lpf.frequency);

      src.connect(lpf);
      lpf.connect(master);
      src.start();
      lfo.start();
      stoppers.push(() => {
        try {
          src.stop();
          lfo.stop();
          src.disconnect();
          lpf.disconnect();
        } catch {
          // ignore
        }
      });
    } else if (soundscape === 'breeze') {
      const src = ctx.createBufferSource();
      src.buffer = createPinkNoiseBuffer(ctx, 6);
      src.loop = true;

      const bpf = ctx.createBiquadFilter();
      bpf.type = 'bandpass';
      bpf.frequency.value = 280;
      bpf.Q.value = 1.4;

      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.08;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 130;
      lfo.connect(lfoGain);
      lfoGain.connect(bpf.frequency);

      const boost = ctx.createGain();
      boost.gain.value = 1.6;

      src.connect(bpf);
      bpf.connect(boost);
      boost.connect(master);
      src.start();
      lfo.start();
      stoppers.push(() => {
        try {
          src.stop();
          lfo.stop();
          src.disconnect();
          bpf.disconnect();
        } catch {
          // ignore
        }
      });
    } else if (soundscape === 'vinyl') {
      const warm = ctx.createBufferSource();
      warm.buffer = createPinkNoiseBuffer(ctx, 4);
      warm.loop = true;
      const lpf = ctx.createBiquadFilter();
      lpf.type = 'lowpass';
      lpf.frequency.value = 340;
      const warmGain = ctx.createGain();
      warmGain.gain.value = 0.45;
      warm.connect(lpf);
      lpf.connect(warmGain);
      warmGain.connect(master);

      const crackle = ctx.createBufferSource();
      crackle.buffer = createVinylCrackleBuffer(ctx, 5);
      crackle.loop = true;
      const hpf = ctx.createBiquadFilter();
      hpf.type = 'highpass';
      hpf.frequency.value = 1600;
      const crackleGain = ctx.createGain();
      crackleGain.gain.value = 0.28;
      crackle.connect(hpf);
      hpf.connect(crackleGain);
      crackleGain.connect(master);

      warm.start();
      crackle.start();
      stoppers.push(() => {
        try {
          warm.stop();
          crackle.stop();
          warm.disconnect();
          crackle.disconnect();
        } catch {
          // ignore
        }
      });
    } else if (soundscape === 'celestial') {
      const freqs = [216, 324, 432];
      const padLpf = ctx.createBiquadFilter();
      padLpf.type = 'lowpass';
      padLpf.frequency.value = 720;
      padLpf.connect(master);

      freqs.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        osc.type = idx === 1 ? 'triangle' : 'sine';
        osc.frequency.value = f;
        osc.detune.value = (idx - 1) * 5;
        const g = ctx.createGain();
        g.gain.value = idx === 0 ? 0.14 : 0.08;
        osc.connect(g);
        g.connect(padLpf);
        osc.start();
        stoppers.push(() => {
          try {
            osc.stop();
            osc.disconnect();
          } catch {
            // ignore
          }
        });
      });
    }

    stopActiveRef.current = () => {
      stoppers.forEach((fn) => fn());
    };

    return () => {
      stopCurrentGraph();
    };
  }, [soundscape, stopCurrentGraph]);

  useEffect(() => {
    const ctx = ctxRef.current;
    const master = masterGainRef.current;
    if (!ctx || !master) return;
    const now = ctx.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setTargetAtTime(soundscape === 'off' ? 0 : ambientVolume * 0.65, now, 0.12);
  }, [ambientVolume, soundscape]);

  useEffect(() => {
    return () => {
      stopCurrentGraph();
      ctxRef.current?.close().catch(() => {});
    };
  }, [stopCurrentGraph]);

  return {
    soundscape,
    setSoundscape,
    ambientVolume,
    setAmbientVolume,
    breatheMode,
    setBreatheMode,
  };
}
