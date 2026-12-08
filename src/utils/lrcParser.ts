import type { LyricLine, ParsedLrc, TrackMeta, WordToken } from '../types/lyrics';

const LINE_TAG_RE = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
const META_TAG_RE = /^\[(ti|ar|al|offset):([^\]]*)\]$/i;
const WORD_TAG_RE = /<(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?>/g;

function parseTimeParts(minStr: string, secStr: string, fracStr?: string): number {
  const minutes = parseInt(minStr, 10) || 0;
  const seconds = parseInt(secStr, 10) || 0;
  let frac = 0;
  if (fracStr) {
    // 2 digits = centiseconds (10ms), 3 digits = milliseconds (1ms), 1 digit = tenths
    if (fracStr.length === 1) frac = parseInt(fracStr, 10) / 10;
    else if (fracStr.length === 2) frac = parseInt(fracStr, 10) / 100;
    else frac = parseInt(fracStr.slice(0, 3), 10) / 1000;
  }
  return minutes * 60 + seconds + frac;
}

function parseWordTokens(rawBody: string, lineStart: number, offsetSec: number): {
  cleanText: string;
  words?: WordToken[];
} {
  const matches = [...rawBody.matchAll(WORD_TAG_RE)];
  if (matches.length === 0) {
    return { cleanText: rawBody.trim() };
  }

  const tokens: WordToken[] = [];
  let cleanText = '';

  for (let i = 0; i < matches.length; i++) {
    const m = matches[i];
    const startTime = Math.max(0, parseTimeParts(m[1], m[2], m[3]) + offsetSec);
    const segStart = (m.index ?? 0) + m[0].length;
    const segEnd = i + 1 < matches.length ? (matches[i + 1].index ?? rawBody.length) : rawBody.length;
    const slice = rawBody.slice(segStart, segEnd);

    if (slice.length === 0) continue;

    cleanText += slice;
    tokens.push({
      text: slice,
      startTime,
      endTime: startTime + 0.35, // refined once next word / line end is known
    });
  }

  // Refine each word's endTime to meet the next word's startTime
  for (let i = 0; i < tokens.length - 1; i++) {
    tokens[i].endTime = Math.max(tokens[i].startTime + 0.06, tokens[i + 1].startTime);
  }

  // If there was leading text before the first <tag>, prepend it
  const firstIdx = matches[0].index ?? 0;
  if (firstIdx > 0) {
    const prefix = rawBody.slice(0, firstIdx);
    cleanText = prefix + cleanText;
    if (tokens.length > 0) {
      tokens.unshift({
        text: prefix,
        startTime: lineStart,
        endTime: Math.max(lineStart + 0.06, tokens[0].startTime),
      });
    }
  }

  return {
    cleanText: cleanText.trim(),
    words: tokens.length > 0 ? tokens : undefined,
  };
}

export function parseLrc(lrcContent: string, totalDuration = 0): ParsedLrc {
  const rawLines = lrcContent.split(/\r?\n/);
  const meta: Partial<TrackMeta> = {};
  let offsetSec = 0;

  interface RawEntry {
    startTime: number;
    body: string;
  }

  const entries: RawEntry[] = [];

  for (const raw of rawLines) {
    const trimmed = raw.trim();
    if (!trimmed) continue;

    const metaMatch = trimmed.match(META_TAG_RE);
    if (metaMatch) {
      const key = metaMatch[1].toLowerCase();
      const val = metaMatch[2].trim();
      if (key === 'ti' && val) meta.title = val;
      else if (key === 'ar' && val) meta.artist = val;
      else if (key === 'offset' && val) {
        const ms = parseInt(val, 10);
        if (!Number.isNaN(ms)) offsetSec = ms / 1000;
      }
      continue;
    }

    const timeMatches = [...trimmed.matchAll(LINE_TAG_RE)];
    if (timeMatches.length === 0) continue;

    // Everything after the last [mm:ss.xx] tag is the lyric body
    const lastMatch = timeMatches[timeMatches.length - 1];
    const body = trimmed.slice((lastMatch.index ?? 0) + lastMatch[0].length);

    for (const tm of timeMatches) {
      const startTime = Math.max(0, parseTimeParts(tm[1], tm[2], tm[3]) + offsetSec);
      entries.push({ startTime, body });
    }
  }

  entries.sort((a, b) => a.startTime - b.startTime);

  const lines: LyricLine[] = entries.map((entry, idx) => {
    const nextStart =
      idx + 1 < entries.length
        ? entries[idx + 1].startTime
        : totalDuration > entry.startTime
          ? totalDuration
          : entry.startTime + 6;

    const { cleanText, words } = parseWordTokens(entry.body, entry.startTime, offsetSec);
    const isInstrumental =
      cleanText.length === 0 ||
      /^(\[|\()?(instrumental|interlude|music|break|♪+)(\]|\))?$/i.test(cleanText);

    // Cap display duration so long instrumental gaps hide the text naturally
    const naturalMax = Math.max(3.6, cleanText.length * 0.1 + 1.8);
    const endTime = isInstrumental
      ? nextStart
      : Math.min(nextStart, entry.startTime + naturalMax);

    if (words && words.length > 0) {
      const lastWord = words[words.length - 1];
      const maxWordEnd = Math.max(lastWord.startTime + 0.25, endTime - 0.35);
      lastWord.endTime = Math.min(endTime, maxWordEnd);
    }

    return {
      id: `line-${idx}-${entry.startTime.toFixed(2)}`,
      startTime: entry.startTime,
      endTime: Math.max(entry.startTime + 0.4, endTime),
      text: isInstrumental ? '' : cleanText,
      words: isInstrumental ? undefined : words,
      isInstrumental,
    };
  });

  return { lines, meta };
}

export function formatLrcTime(seconds: number): string {
  const clamped = Math.max(0, seconds);
  const mins = Math.floor(clamped / 60);
  const secs = Math.floor(clamped % 60);
  const centis = Math.floor((clamped - Math.floor(clamped)) * 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(centis).padStart(2, '0')}`;
}

export function exportLrc(lines: LyricLine[], meta?: Partial<TrackMeta>): string {
  const out: string[] = [];
  if (meta?.title) out.push(`[ti:${meta.title}]`);
  if (meta?.artist) out.push(`[ar:${meta.artist}]`);
  for (const line of lines) {
    out.push(`[${formatLrcTime(line.startTime)}]${line.text}`);
  }
  return out.join('\n');
}
