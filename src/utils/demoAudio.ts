import type { TrackMeta } from '../types/lyrics';

export const DEMO_LRC = `[ti:Nocturne in Bloom]
[ar:Lumen & Moss]
[00:00.00]
[00:04.00]<00:04.00>Midnight <00:04.70>settles <00:05.35>on <00:05.75>the <00:06.10>quiet <00:06.75>glass
[00:08.50]A single breath before the shadows pass
[00:13.00]<00:13.00>Beneath <00:13.65>the <00:14.00>silver <00:14.65>weight <00:15.20>of <00:15.55>sleeping <00:16.25>trees
[00:17.80]
[00:22.00]<00:22.00>Every <00:22.60>petal <00:23.25>waits <00:23.80>to <00:24.20>hear <00:24.75>your <00:25.25>name
[00:26.80]Unfolding slowly through the quiet rain
[00:31.20]Until the dark remembers how to glow
[00:35.20]
`;

function createDemoCoverSvg(): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240">
    <defs>
      <radialGradient id="bg" cx="50%" cy="45%" r="65%">
        <stop offset="0%" stop-color="#3a2342"/>
        <stop offset="55%" stop-color="#17142b"/>
        <stop offset="100%" stop-color="#090b16"/>
      </radialGradient>
      <radialGradient id="glow" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="#f2b5c4" stop-opacity="0.75"/>
        <stop offset="100%" stop-color="#f2b5c4" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="240" height="240" fill="url(#bg)"/>
    <circle cx="120" cy="112" r="70" fill="url(#glow)"/>
    <g transform="translate(120,115)" fill="none" stroke="#f6e7dc" stroke-opacity="0.75" stroke-width="1.4">
      <ellipse rx="18" ry="44" transform="rotate(0)"/>
      <ellipse rx="18" ry="44" transform="rotate(45)"/>
      <ellipse rx="18" ry="44" transform="rotate(90)"/>
      <ellipse rx="18" ry="44" transform="rotate(135)"/>
      <circle r="7" fill="#f7d9b8" fill-opacity="0.85" stroke="none"/>
    </g>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function audioBufferToWavBlob(buffer: AudioBuffer): Blob {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const length = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataSize = length * blockAlign;
  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const channels = Array.from({ length: numChannels }, (_, c) => buffer.getChannelData(c));
  let offset = 44;
  for (let i = 0; i < length; i++) {
    for (let c = 0; c < numChannels; c++) {
      const sample = Math.max(-1, Math.min(1, channels[c][i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

export async function generateDemoTrack(): Promise<{
  audioUrl: string;
  lrcText: string;
  meta: TrackMeta;
}> {
  const duration = 38;
  const sampleRate = 44100;
  const ctx = new OfflineAudioContext(2, duration * sampleRate, sampleRate);

  const master = ctx.createGain();
  master.gain.setValueAtTime(0.001, 0);
  master.gain.linearRampToValueAtTime(0.7, 1.8);
  master.gain.setValueAtTime(0.7, duration - 3.5);
  master.gain.linearRampToValueAtTime(0.0001, duration);
  master.connect(ctx.destination);

  // Warm low-pass filter for cinematic pad
  const padFilter = ctx.createBiquadFilter();
  padFilter.type = 'lowpass';
  padFilter.frequency.setValueAtTime(950, 0);
  padFilter.Q.setValueAtTime(0.7, 0);
  padFilter.connect(master);

  // Chord progression: Fmaj7 -> Dm9 -> Bbmaj7 -> Csus4 -> Fmaj7
  const chords = [
    { start: 0, dur: 8, notes: [174.61, 220.0, 261.63, 329.63], bass: 87.31 },
    { start: 8, dur: 8, notes: [146.83, 220.0, 261.63, 329.63], bass: 73.42 },
    { start: 16, dur: 6, notes: [116.54, 174.61, 220.0, 293.66], bass: 58.27 },
    { start: 22, dur: 8, notes: [130.81, 174.61, 196.0, 293.66], bass: 65.41 },
    { start: 30, dur: 8, notes: [174.61, 220.0, 261.63, 329.63], bass: 87.31 },
  ];

  for (const chord of chords) {
    // Soft pad voices
    for (const freq of chord.notes) {
      for (const detune of [-5, 5]) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, chord.start);
        osc.detune.setValueAtTime(detune, chord.start);

        g.gain.setValueAtTime(0.0001, chord.start);
        g.gain.linearRampToValueAtTime(0.048, chord.start + 1.4);
        g.gain.setValueAtTime(0.042, chord.start + chord.dur - 1.6);
        g.gain.linearRampToValueAtTime(0.0001, chord.start + chord.dur);

        osc.connect(g);
        g.connect(padFilter);
        osc.start(chord.start);
        osc.stop(chord.start + chord.dur + 0.05);
      }
    }

    // Gentle pulsing sub-bass every 2 seconds
    for (let t = chord.start; t < chord.start + chord.dur; t += 2) {
      const sub = ctx.createOscillator();
      const subGain = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(chord.bass, t);

      subGain.gain.setValueAtTime(0.0001, t);
      subGain.gain.linearRampToValueAtTime(0.18, t + 0.12);
      subGain.gain.exponentialRampToValueAtTime(0.001, t + 1.85);

      sub.connect(subGain);
      subGain.connect(master);
      sub.start(t);
      sub.stop(t + 1.9);
    }

    // Delicate bell arpeggio
    const arpPattern = [...chord.notes, chord.notes[2] * 2, chord.notes[1] * 2];
    const step = 1.0;
    for (let i = 0; i * step < chord.dur - 0.5; i++) {
      const t = chord.start + i * step + 0.25;
      const freq = arpPattern[i % arpPattern.length];
      const bell = ctx.createOscillator();
      const bellGain = ctx.createGain();
      bell.type = 'sine';
      bell.frequency.setValueAtTime(freq * 2, t);

      bellGain.gain.setValueAtTime(0.0001, t);
      bellGain.gain.linearRampToValueAtTime(0.04, t + 0.04);
      bellGain.gain.exponentialRampToValueAtTime(0.0005, t + 1.6);

      bell.connect(bellGain);
      bellGain.connect(master);
      bell.start(t);
      bell.stop(t + 1.7);
    }
  }

  const rendered = await ctx.startRendering();
  const wavBlob = audioBufferToWavBlob(rendered);
  const audioUrl = URL.createObjectURL(wavBlob);

  return {
    audioUrl,
    lrcText: DEMO_LRC,
    meta: {
      title: 'Nocturne in Bloom',
      artist: 'Lumen & Moss',
      coverUrl: createDemoCoverSvg(),
    },
  };
}
