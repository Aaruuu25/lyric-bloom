import type { LyricMatch } from '../types/lyrics';

const NOISE_PATTERNS = [
  /\((official\s*(music\s*)?video|official\s*audio|lyric\s*video|lyrics|audio|visualizer|hd|4k|live|remastered[^)]*)\)/gi,
  /\[(official\s*(music\s*)?video|official\s*audio|lyric\s*video|lyrics|audio|visualizer|hd|4k|live|remastered[^\]]*)\]/gi,
  /\b(official\s*music\s*video|official\s*video|official\s*audio|lyric\s*video|with\s*lyrics)\b/gi,
  /\s+[-|]\s+(topic|vevo)$/gi,
];

export function cleanTrackQuery(rawTitle: string, rawChannel = ''): {
  query: string;
  artistGuess: string;
  titleGuess: string;
} {
  let cleaned = rawTitle;
  for (const re of NOISE_PATTERNS) {
    cleaned = cleaned.replace(re, ' ');
  }
  cleaned = cleaned.replace(/\s+/g, ' ').trim();

  // Handle "Artist - Song Title" format
  const dashMatch = cleaned.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  if (dashMatch) {
    const artistGuess = dashMatch[1].trim();
    const titleGuess = dashMatch[2].replace(/\s+(feat\.|ft\.).*$/i, '').trim();
    return {
      query: `${artistGuess} ${titleGuess}`,
      artistGuess,
      titleGuess,
    };
  }

  const cleanChannel = rawChannel
    .replace(/\s*-\s*Topic$/i, '')
    .replace(/VEVO$/i, '')
    .trim();

  return {
    query: cleanChannel ? `${cleaned} ${cleanChannel}` : cleaned,
    artistGuess: cleanChannel,
    titleGuess: cleaned,
  };
}

export async function searchSyncedLyrics(
  rawTitle: string,
  rawChannel = '',
  durationSec = 0
): Promise<LyricMatch[]> {
  const { query, artistGuess, titleGuess } = cleanTrackQuery(rawTitle, rawChannel);

  const queriesToTry = [query];
  if (titleGuess && titleGuess !== query) {
    queriesToTry.push(titleGuess);
  }

  const seenIds = new Set<number>();
  const collected: LyricMatch[] = [];

  for (const q of queriesToTry) {
    if (!q.trim()) continue;
    const url = `https://lrclib.net/api/search?q=${encodeURIComponent(q)}`;
    const resp = await fetch(url, {
      headers: {
        Accept: 'application/json',
      },
    });
    if (!resp.ok) continue;

    const rows = (await resp.json()) as LyricMatch[];
    for (const row of rows) {
      if (seenIds.has(row.id)) continue;
      if (!row.syncedLyrics && !row.plainLyrics) continue;
      seenIds.add(row.id);
      collected.push(row);
    }

    if (collected.some((r) => Boolean(r.syncedLyrics))) {
      break;
    }
  }

  // Rank: syncedLyrics first, then closest duration match, then artist match
  return collected.sort((a, b) => {
    const aSynced = a.syncedLyrics ? 1 : 0;
    const bSynced = b.syncedLyrics ? 1 : 0;
    if (aSynced !== bSynced) return bSynced - aSynced;

    if (durationSec > 0) {
      const aDiff = Math.abs((a.duration || 0) - durationSec);
      const bDiff = Math.abs((b.duration || 0) - durationSec);
      if (Math.abs(aDiff - bDiff) > 4) return aDiff - bDiff;
    }

    const aArtist = artistGuess && a.artistName.toLowerCase().includes(artistGuess.toLowerCase()) ? 1 : 0;
    const bArtist = artistGuess && b.artistName.toLowerCase().includes(artistGuess.toLowerCase()) ? 1 : 0;
    return bArtist - aArtist;
  });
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
