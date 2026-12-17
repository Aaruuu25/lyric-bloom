import type { LyricMatch } from '../types/lyrics';
import { formatLrcTime } from './lrcParser';

const NOISE_PARENS_RE =
  /\(([^)]*(official|video|audio|lyric|visual|hd|4k|8k|live|remaster|from\s|feat\.|ft\.|slowed|reverb|lofi|lo-fi|mashup|remix|cover|acoustic|version|explicit|clean|kbps)[^)]*)\)/gi;
const NOISE_BRACKETS_RE =
  /\[([^\]]*(official|video|audio|lyric|visual|hd|4k|8k|live|remaster|from\s|feat\.|ft\.|slowed|reverb|lofi|lo-fi|mashup|remix|cover|acoustic|version|explicit|clean|kbps)[^\]]*)\]/gi;
const NOISE_WORDS_RE =
  /\b(official\s*music\s*video|official\s*video|official\s*audio|lyric\s*video|lyrical\s*video|full\s*video\s*song|full\s*video|video\s*song|full\s*song|with\s*lyrics|slowed\s*[\+&]\s*reverb|8d\s*audio|4k\s*uhd|hd\s*video)\b/gi;

const JUNK_CHANNELS_RE =
  /\b(t-series|sony\s*music|zee\s*music|tips\s*official|yrf|saregama|speed\s*records|7clouds|trap\s*nation|chill\s*nation|cloudkid|lyric\s*city|syrebralvibes|vibe\s*music|unique\s*vibes|vevo|topic)\b/i;

export function cleanTrackQuery(rawTitle: string, rawChannel = ''): {
  query: string;
  artistGuess: string;
  titleGuess: string;
  fallbackQueries: string[];
} {
  let cleaned = rawTitle
    .replace(NOISE_PARENS_RE, ' ')
    .replace(NOISE_BRACKETS_RE, ' ')
    .replace(NOISE_WORDS_RE, ' ');

  // Drop pipe-delimited suffixes like "Tum Hi Ho | Aashiqui 2 | Aditya Roy Kapur"
  if (cleaned.includes('|')) {
    cleaned = cleaned.split('|')[0];
  }
  if (cleaned.includes('//')) {
    cleaned = cleaned.split('//')[0];
  }

  cleaned = cleaned.replace(/\s+/g, ' ').trim();

  let artistGuess = '';
  let titleGuess = cleaned;

  // Handle "Artist - Song Title" or "Artist: Song Title"
  const dashMatch = cleaned.match(/^(.+?)\s+[-–—:]\s+(.+)$/);
  if (dashMatch) {
    artistGuess = dashMatch[1].replace(/\s+(feat\.|ft\.|x|&|,).*$/i, '').trim();
    titleGuess = dashMatch[2].replace(/\s+(feat\.|ft\.).*$/i, '').trim();
  } else {
    titleGuess = cleaned.replace(/\s+(feat\.|ft\.).*$/i, '').trim();
    const channelCleaned = rawChannel
      .replace(/\s*-\s*Topic$/i, '')
      .replace(/VEVO$/i, '')
      .trim();
    if (channelCleaned && !JUNK_CHANNELS_RE.test(channelCleaned)) {
      artistGuess = channelCleaned;
    }
  }

  const primary = artistGuess ? `${artistGuess} ${titleGuess}` : titleGuess;
  const fallbackQueries: string[] = [];
  const pushUnique = (q: string) => {
    const norm = q.trim();
    if (norm && !fallbackQueries.includes(norm)) {
      fallbackQueries.push(norm);
    }
  };

  pushUnique(primary);
  pushUnique(titleGuess);

  // Shortened title fallback for long titles
  const titleWords = titleGuess.split(/\s+/).filter(Boolean);
  if (titleWords.length > 4) {
    pushUnique(titleWords.slice(0, 4).join(' '));
  }

  return {
    query: primary,
    artistGuess,
    titleGuess,
    fallbackQueries,
  };
}

async function fetchLyricsOvh(artist: string, title: string): Promise<LyricMatch | null> {
  if (!artist.trim() || !title.trim()) return null;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 3500);
  try {
    const url = `https://api.lyrics.ovh/v1/${encodeURIComponent(artist)}/${encodeURIComponent(title)}`;
    const resp = await fetch(url, { signal: controller.signal });
    if (!resp.ok) return null;
    const data = (await resp.json()) as { lyrics?: string };
    const text = data.lyrics?.trim();
    if (!text) return null;

    return {
      id: Date.now(),
      trackName: title,
      artistName: artist,
      albumName: '',
      duration: 0,
      syncedLyrics: null,
      plainLyrics: text,
    };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

const lyricsSearchCache = new Map<string, LyricMatch[]>();
const LYRICS_CACHE_MAX = 50;

export async function searchSyncedLyrics(
  rawTitle: string,
  rawChannel = '',
  durationSec = 0
): Promise<LyricMatch[]> {
  const cacheKey = `${rawTitle.trim().toLowerCase()}|${rawChannel.trim().toLowerCase()}|${Math.round(durationSec)}`;
  const cached = lyricsSearchCache.get(cacheKey);
  if (cached) return cached;

  const { artistGuess, titleGuess, fallbackQueries } = cleanTrackQuery(rawTitle, rawChannel);

  const seenIds = new Set<number>();
  const collected: LyricMatch[] = [];

  const results = await Promise.allSettled(
    fallbackQueries.map(async (q) => {
      const url = `https://lrclib.net/api/search?q=${encodeURIComponent(q)}`;
      const resp = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(4000),
      });
      if (!resp.ok) return [] as LyricMatch[];
      return (await resp.json()) as LyricMatch[];
    })
  );

  for (const res of results) {
    if (res.status !== 'fulfilled') continue;
    for (const row of res.value) {
      if (seenIds.has(row.id)) continue;
      if (!row.syncedLyrics && !row.plainLyrics) continue;
      seenIds.add(row.id);
      collected.push(row);
    }
  }

  // Secondary fallback: lyrics.ovh if LRCLIB found nothing at all
  if (collected.length === 0 && artistGuess && titleGuess) {
    const ovh = await fetchLyricsOvh(artistGuess, titleGuess);
    if (ovh) collected.push(ovh);
  }

  const sorted = collected.sort((a, b) => {
    const aSynced = a.syncedLyrics ? 1 : 0;
    const bSynced = b.syncedLyrics ? 1 : 0;
    if (aSynced !== bSynced) return bSynced - aSynced;

    if (durationSec > 0 && a.duration > 0 && b.duration > 0) {
      const aDiff = Math.abs(a.duration - durationSec);
      const bDiff = Math.abs(b.duration - durationSec);
      if (Math.abs(aDiff - bDiff) > 4) return aDiff - bDiff;
    }

    const aArtist =
      artistGuess && a.artistName.toLowerCase().includes(artistGuess.toLowerCase()) ? 1 : 0;
    const bArtist =
      artistGuess && b.artistName.toLowerCase().includes(artistGuess.toLowerCase()) ? 1 : 0;
    return bArtist - aArtist;
  });

  if (sorted.length > 0) {
    if (lyricsSearchCache.size >= LYRICS_CACHE_MAX) {
      const oldest = lyricsSearchCache.keys().next().value;
      if (oldest !== undefined) lyricsSearchCache.delete(oldest);
    }
    lyricsSearchCache.set(cacheKey, sorted);
  }
  return sorted;
}

/**
 * Distributes plain unsynced lyrics across a song's duration into valid .lrc format
 * so songs without LRCLIB timestamps still animate cleanly on the Golden Ribbon.
 */
export function autoTimePlainLyrics(plainLyrics: string, durationSec: number): string {
  const lines = plainLyrics
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !/^\[[^\]]+\]$/.test(l));

  if (lines.length === 0) return '';

  const totalDur = durationSec > 20 ? durationSec : Math.max(90, lines.length * 4.2);
  const intro = Math.min(9, totalDur * 0.08);
  const outro = Math.min(8, totalDur * 0.06);
  const activeSpan = Math.max(15, totalDur - intro - outro);

  const weights = lines.map((l) => Math.max(8, l.length));
  const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;

  let cursor = intro;
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    out.push(`[${formatLrcTime(cursor)}]${lines[i]}`);
    cursor += (weights[i] / totalWeight) * activeSpan;
  }

  return out.join('\n');
}

export function extractYouTubeVideoId(input: string): string | null {
  const trimmed = input.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  try {
    const u = new URL(trimmed);
    if (u.hostname.includes('youtu.be')) {
      const id = u.pathname.replace(/^\//, '').slice(0, 11);
      return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (u.hostname.includes('youtube.com')) {
      const v = u.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
      const parts = u.pathname.split('/').filter(Boolean);
      const idx = parts.findIndex((p) => p === 'embed' || p === 'shorts' || p === 'v');
      if (idx !== -1 && parts[idx + 1] && /^[a-zA-Z0-9_-]{11}$/.test(parts[idx + 1])) {
        return parts[idx + 1];
      }
    }
  } catch {
    // not a URL
  }
  return null;
}

export function extractYouTubePlaylistId(
  input: string
): { playlistId: string; videoId?: string } | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (/^(PL|RD|OLAK5uy_|UU|FL)[a-zA-Z0-9_-]{8,120}$/.test(trimmed)) {
    return { playlistId: trimmed };
  }

  try {
    const u = new URL(trimmed);
    if (u.hostname.includes('youtube.com') || u.hostname.includes('youtu.be')) {
      const list = u.searchParams.get('list');
      if (list && /^[a-zA-Z0-9_-]{2,128}$/.test(list)) {
        const v = u.searchParams.get('v');
        const videoId = v && /^[a-zA-Z0-9_-]{11}$/.test(v) ? v : undefined;
        return { playlistId: list, videoId };
      }
    }
  } catch {
    // not a URL
  }
  return null;
}
