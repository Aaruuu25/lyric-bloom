import type { IncomingMessage, ServerResponse } from 'node:http';
import { requireApiAuth, requireGetMethod, sanitizeHttpsUrl } from './_auth.js';

export interface YouTubePlaylistItem {
  videoId: string;
  title: string;
  channel: string;
  durationSec: number;
  durationText: string;
  thumbnailUrl: string;
}

export interface YouTubePlaylistResult {
  playlistId: string;
  title: string;
  author: string;
  items: YouTubePlaylistItem[];
}

const PLAYLIST_TIMEOUT_MS = 4500;
const PLAYLIST_CACHE_TTL_MS = 10 * 60_000;
const PLAYLIST_CACHE_MAX_ENTRIES = 100;
const MAX_PLAYLIST_ITEMS = 40;
const playlistCache = new Map<string, { data: YouTubePlaylistResult; expiresAt: number }>();

const PRIVATE_ONLY_IDS = new Set(['WL', 'LL', 'LM', 'HV']);

function parseDurationText(text: string): number {
  const parts = text
    .trim()
    .split(':')
    .map((p) => parseInt(p, 10));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

function readText(node: unknown): string {
  if (!node || typeof node !== 'object') return '';
  const obj = node as Record<string, unknown>;
  if (typeof obj.simpleText === 'string') return obj.simpleText;
  if (Array.isArray(obj.runs)) {
    return obj.runs
      .map((r) => (r && typeof r === 'object' && typeof (r as { text?: unknown }).text === 'string' ? (r as { text: string }).text : ''))
      .join('');
  }
  return '';
}

function extractBalancedJson(html: string, startBraceIdx: number): string | null {
  if (startBraceIdx < 0 || html[startBraceIdx] !== '{') return null;
  let depth = 0;
  let inString = false;
  let escape = false;

  for (let i = startBraceIdx; i < html.length; i++) {
    const ch = html[i];
    if (inString) {
      if (escape) escape = false;
      else if (ch === '\\') escape = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return html.slice(startBraceIdx, i + 1);
    }
  }
  return null;
}

function extractPlaylistFromData(data: unknown, fallbackId: string): YouTubePlaylistResult {
  const items: YouTubePlaylistItem[] = [];
  const seen = new Set<string>();
  let title = '';
  let author = 'YouTube';

  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object' || items.length >= MAX_PLAYLIST_ITEMS) return;
    if (Array.isArray(node)) {
      for (const el of node) walk(el);
      return;
    }
    const obj = node as Record<string, unknown>;

    if (!title && obj.playlistHeaderRenderer && typeof obj.playlistHeaderRenderer === 'object') {
      const hdr = obj.playlistHeaderRenderer as Record<string, unknown>;
      title = readText(hdr.title).trim();
      const owner = readText(hdr.ownerText).trim();
      if (owner) author = owner;
    }

    if (!title && obj.playlist && typeof obj.playlist === 'object') {
      const pl = obj.playlist as Record<string, unknown>;
      const t = typeof pl.title === 'string' ? pl.title.trim() : readText(pl.titleText).trim();
      if (t) title = t;
      const o = readText(pl.ownerName).trim();
      if (o) author = o;
    }

    const renderer = (obj.playlistVideoRenderer ?? obj.playlistPanelVideoRenderer) as
      | Record<string, unknown>
      | undefined;
    if (renderer && typeof renderer === 'object') {
      const videoId = renderer.videoId;
      if (typeof videoId === 'string' && /^[A-Za-z0-9_-]{11}$/.test(videoId) && !seen.has(videoId)) {
        const vidTitle = readText(renderer.title).trim();
        const channel =
          readText(renderer.shortBylineText).trim() ||
          readText(renderer.longBylineText).trim() ||
          'YouTube';
        const durationText = readText(renderer.lengthText).trim();
        const thumbs = (renderer.thumbnail as { thumbnails?: { url?: string }[] } | undefined)?.thumbnails;
        const fallbackThumb = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
        const rawThumb =
          thumbs && thumbs.length > 0 && typeof thumbs[thumbs.length - 1].url === 'string'
            ? thumbs[thumbs.length - 1].url!
            : fallbackThumb;
        const thumbUrl = sanitizeHttpsUrl(rawThumb, fallbackThumb);

        if (vidTitle && vidTitle !== '[Deleted video]' && vidTitle !== '[Private video]') {
          seen.add(videoId);
          items.push({
            videoId,
            title: vidTitle,
            channel,
            durationSec: durationText ? parseDurationText(durationText) : 0,
            durationText,
            thumbnailUrl: thumbUrl,
          });
        }
      }
      return;
    }

    for (const key of Object.keys(obj)) {
      walk(obj[key]);
    }
  };

  walk(data);

  return {
    playlistId: fallbackId,
    title: title || 'YouTube Playlist',
    author,
    items,
  };
}

function normalizePlaylistInput(rawList: string, rawVideo?: string): {
  playlistId: string;
  videoId?: string;
} | null {
  const trimmed = rawList.trim();
  if (!trimmed) return null;

  let playlistId = '';
  let videoId = rawVideo && /^[A-Za-z0-9_-]{11}$/.test(rawVideo.trim()) ? rawVideo.trim() : undefined;

  if (/^[A-Za-z0-9_-]{2,128}$/.test(trimmed)) {
    playlistId = trimmed;
  } else {
    try {
      const u = new URL(trimmed);
      if (u.hostname.includes('youtube.com') || u.hostname.includes('youtu.be')) {
        const l = u.searchParams.get('list');
        if (l && /^[A-Za-z0-9_-]{2,128}$/.test(l)) playlistId = l;
        const v = u.searchParams.get('v');
        if (!videoId && v && /^[A-Za-z0-9_-]{11}$/.test(v)) videoId = v;
      }
    } catch {
      return null;
    }
  }

  if (!playlistId) return null;
  return { playlistId, videoId };
}

async function fetchViaInnertubeNext(
  playlistId: string,
  videoId?: string
): Promise<YouTubePlaylistResult> {
  const body: Record<string, unknown> = {
    context: {
      client: {
        clientName: 'WEB',
        clientVersion: '2.20241201.00.00',
        hl: 'en',
        gl: 'US',
      },
    },
    playlistId,
  };
  if (videoId) body.videoId = videoId;

  const resp = await fetch('https://www.youtube.com/youtubei/v1/next?prettyPrint=false', {
    method: 'POST',
    signal: AbortSignal.timeout(PLAYLIST_TIMEOUT_MS),
    headers: {
      'Content-Type': 'application/json',
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    },
    body: JSON.stringify(body),
  });
  if (!resp.ok) throw new Error(`Innertube next returned HTTP ${resp.status}`);
  const json = await resp.json();
  return extractPlaylistFromData(json, playlistId);
}

async function fetchViaInnertubeBrowse(playlistId: string): Promise<YouTubePlaylistResult> {
  const resp = await fetch('https://www.youtube.com/youtubei/v1/browse?prettyPrint=false', {
    method: 'POST',
    signal: AbortSignal.timeout(PLAYLIST_TIMEOUT_MS),
    headers: {
      'Content-Type': 'application/json',
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    },
    body: JSON.stringify({
      context: {
        client: {
          clientName: 'WEB',
          clientVersion: '2.20241201.00.00',
          hl: 'en',
          gl: 'US',
        },
      },
      browseId: playlistId.startsWith('VL') ? playlistId : `VL${playlistId}`,
    }),
  });
  if (!resp.ok) throw new Error(`Innertube browse returned HTTP ${resp.status}`);
  const json = await resp.json();
  return extractPlaylistFromData(json, playlistId);
}

async function fetchViaHtml(playlistId: string): Promise<YouTubePlaylistResult> {
  const url = `https://www.youtube.com/playlist?list=${encodeURIComponent(playlistId)}`;
  const resp = await fetch(url, {
    signal: AbortSignal.timeout(PLAYLIST_TIMEOUT_MS),
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      'Accept-Language': 'en-US,en;q=0.9',
    },
  });
  if (!resp.ok) throw new Error(`Playlist page returned HTTP ${resp.status}`);
  const html = await resp.text();
  const markers = ['var ytInitialData = ', 'window["ytInitialData"] = '];
  for (const marker of markers) {
    const idx = html.indexOf(marker);
    if (idx === -1) continue;
    const braceIdx = html.indexOf('{', idx + marker.length);
    const rawJson = extractBalancedJson(html, braceIdx);
    if (rawJson) {
      return extractPlaylistFromData(JSON.parse(rawJson), playlistId);
    }
  }
  throw new Error('Could not parse YouTube playlist');
}

async function requireNonEmpty(
  promise: Promise<YouTubePlaylistResult>
): Promise<YouTubePlaylistResult> {
  const data = await promise;
  if (data.items.length === 0) throw new Error('Empty playlist');
  return data;
}

function setCached(key: string, data: YouTubePlaylistResult): void {
  if (playlistCache.size >= PLAYLIST_CACHE_MAX_ENTRIES) {
    const oldest = playlistCache.keys().next().value;
    if (oldest !== undefined) playlistCache.delete(oldest);
  }
  playlistCache.set(key, { data, expiresAt: Date.now() + PLAYLIST_CACHE_TTL_MS });
}

export async function fetchYouTubePlaylist(
  playlistId: string,
  videoId?: string
): Promise<YouTubePlaylistResult> {
  const cacheKey = `${playlistId}:${videoId ?? ''}`;
  const cached = playlistCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const isMix = playlistId.startsWith('RD');
  const candidates = isMix
    ? [
        requireNonEmpty(fetchViaInnertubeNext(playlistId, videoId)),
        requireNonEmpty(fetchViaInnertubeBrowse(playlistId)),
      ]
    : [
        requireNonEmpty(fetchViaInnertubeBrowse(playlistId)),
        requireNonEmpty(fetchViaHtml(playlistId)),
      ];

  const data = await Promise.any(candidates);
  setCached(cacheKey, data);
  return data;
}

const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQ = 30;
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(req: IncomingMessage): boolean {
  const fwd = req.headers['x-forwarded-for'];
  const ip =
    (typeof fwd === 'string' ? fwd.split(',')[0].trim() : req.socket?.remoteAddress) || 'unknown';
  const now = Date.now();
  const bucket = rateBuckets.get(ip);
  if (!bucket || now >= bucket.resetAt) {
    if (rateBuckets.size > 500) rateBuckets.clear();
    rateBuckets.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return true;
  }
  if (bucket.count >= RATE_MAX_REQ) return false;
  bucket.count += 1;
  return true;
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  try {
    if (!requireGetMethod(req, res)) return;
    const auth = await requireApiAuth(req, res);
    if (!auth) return;

    if (!checkRateLimit(req)) {
      res.statusCode = 429;
      res.end(JSON.stringify({ error: 'Too many requests. Please slow down.' }));
      return;
    }

    const url = new URL(req.url ?? '/', 'http://localhost');
    const rawList = url.searchParams.get('list') ?? '';
    const rawVideo = url.searchParams.get('v') ?? undefined;
    const parsed = normalizePlaylistInput(rawList, rawVideo);

    if (!parsed) {
      res.statusCode = 400;
      res.end(
        JSON.stringify({
          error: 'Please paste a valid YouTube playlist or Mix link.',
        })
      );
      return;
    }

    if (PRIVATE_ONLY_IDS.has(parsed.playlistId.toUpperCase())) {
      res.statusCode = 400;
      res.end(
        JSON.stringify({
          error:
            'Private account lists (Liked Music / Watch Later) require Google login. Paste a public/unlisted playlist or a YouTube Mix link instead.',
        })
      );
      return;
    }

    const data = await fetchYouTubePlaylist(parsed.playlistId, parsed.videoId);
    res.statusCode = 200;
    res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');
    res.end(JSON.stringify(data));
  } catch {
    if (!res.writableEnded) {
      res.statusCode = 404;
      res.end(
        JSON.stringify({
          error:
            'Could not load that YouTube playlist or Mix. Make sure it is public or unlisted (private personal mixes need to be copied as a shareable playlist).',
        })
      );
    }
  }
}
