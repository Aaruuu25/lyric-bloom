import type { IncomingMessage, ServerResponse } from 'node:http';
import { requireApiAuth, requireGetMethod, sanitizeHttpsUrl } from './_auth.js';

export interface RecommendationItem {
  kind: 'video' | 'playlist';
  id: string;
  videoId?: string;
  playlistId?: string;
  title: string;
  channel: string;
  durationText?: string;
  thumbnailUrl: string;
}

const REC_TIMEOUT_MS = 4500;
const REC_CACHE_TTL_MS = 10 * 60_000;
const REC_CACHE_MAX_ENTRIES = 100;
const MAX_RECOMMENDATIONS = 8;
const recCache = new Map<string, { items: RecommendationItem[]; expiresAt: number }>();

function readText(node: unknown): string {
  if (!node || typeof node !== 'object') return '';
  const obj = node as Record<string, unknown>;
  if (typeof obj.simpleText === 'string') return obj.simpleText;
  if (Array.isArray(obj.runs)) {
    return obj.runs
      .map((r) =>
        r && typeof r === 'object' && typeof (r as { text?: unknown }).text === 'string'
          ? (r as { text: string }).text
          : ''
      )
      .join('');
  }
  return '';
}

function readThumbnail(node: unknown, fallbackVideoId?: string): string {
  const fallback = fallbackVideoId ? `https://i.ytimg.com/vi/${fallbackVideoId}/hqdefault.jpg` : '';
  const thumbs = (node as { thumbnails?: { url?: string }[] } | undefined)?.thumbnails;
  if (Array.isArray(thumbs) && thumbs.length > 0) {
    const last = thumbs[thumbs.length - 1];
    if (typeof last?.url === 'string' && last.url) {
      return sanitizeHttpsUrl(last.url, fallback);
    }
  }
  return fallback;
}

function extractRecommendations(data: unknown, excludeVideoId?: string): RecommendationItem[] {
  const playlists: RecommendationItem[] = [];
  const videos: RecommendationItem[] = [];
  const seen = new Set<string>();

  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    if (playlists.length + videos.length >= MAX_RECOMMENDATIONS * 2) return;
    if (Array.isArray(node)) {
      for (const el of node) walk(el);
      return;
    }
    const obj = node as Record<string, unknown>;

    const radio = (obj.compactRadioRenderer ?? obj.compactPlaylistRenderer) as
      | Record<string, unknown>
      | undefined;
    if (radio && typeof radio === 'object') {
      const playlistId = typeof radio.playlistId === 'string' ? radio.playlistId : '';
      const navVideoId = (
        radio.navigationEndpoint as { watchEndpoint?: { videoId?: string } } | undefined
      )?.watchEndpoint?.videoId;
      if (playlistId && !seen.has(`pl:${playlistId}`)) {
        const title = readText(radio.title).trim();
        const channel =
          readText(radio.shortBylineText).trim() ||
          readText(radio.longBylineText).trim() ||
          (playlistId.startsWith('RD') ? 'YouTube Mix' : 'YouTube Playlist');
        const thumb = readThumbnail(radio.thumbnail, navVideoId);
        if (title && thumb) {
          seen.add(`pl:${playlistId}`);
          playlists.push({
            kind: 'playlist',
            id: `pl:${playlistId}`,
            playlistId,
            videoId:
              typeof navVideoId === 'string' && /^[A-Za-z0-9_-]{11}$/.test(navVideoId)
                ? navVideoId
                : undefined,
            title,
            channel,
            durationText: playlistId.startsWith('RD') ? 'Mix' : 'Playlist',
            thumbnailUrl: thumb,
          });
        }
      }
      return;
    }

    const vid = (obj.compactVideoRenderer ?? obj.playlistPanelVideoRenderer) as
      | Record<string, unknown>
      | undefined;
    if (vid && typeof vid === 'object') {
      const videoId = typeof vid.videoId === 'string' ? vid.videoId : '';
      if (
        /^[A-Za-z0-9_-]{11}$/.test(videoId) &&
        videoId !== excludeVideoId &&
        !seen.has(`v:${videoId}`)
      ) {
        const title = readText(vid.title).trim();
        const channel =
          readText(vid.shortBylineText).trim() ||
          readText(vid.longBylineText).trim() ||
          'YouTube';
        const durationText = readText(vid.lengthText).trim();
        const thumb = readThumbnail(vid.thumbnail, videoId);
        if (title) {
          seen.add(`v:${videoId}`);
          videos.push({
            kind: 'video',
            id: `v:${videoId}`,
            videoId,
            title,
            channel,
            durationText,
            thumbnailUrl: thumb,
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

  // Interleave playlists near the top so both videos and YouTube mixes appear immediately
  const combined: RecommendationItem[] = [];
  const topPlaylists = playlists.slice(0, 3);
  const topVideos = videos.slice(0, MAX_RECOMMENDATIONS - topPlaylists.length);
  if (topPlaylists[0]) combined.push(topPlaylists[0]);
  combined.push(...topVideos.slice(0, 2));
  if (topPlaylists[1]) combined.push(topPlaylists[1]);
  combined.push(...topVideos.slice(2, 4));
  if (topPlaylists[2]) combined.push(topPlaylists[2]);
  combined.push(...topVideos.slice(4));
  return combined.slice(0, MAX_RECOMMENDATIONS);
}

function setCached(key: string, items: RecommendationItem[]): void {
  if (recCache.size >= REC_CACHE_MAX_ENTRIES) {
    const oldest = recCache.keys().next().value;
    if (oldest !== undefined) recCache.delete(oldest);
  }
  recCache.set(key, { items, expiresAt: Date.now() + REC_CACHE_TTL_MS });
}

export async function fetchYouTubeRecommendations(
  videoId: string
): Promise<RecommendationItem[]> {
  const cached = recCache.get(videoId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.items;
  }

  const resp = await fetch('https://www.youtube.com/youtubei/v1/next?prettyPrint=false', {
    method: 'POST',
    signal: AbortSignal.timeout(REC_TIMEOUT_MS),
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
      videoId,
    }),
  });

  if (!resp.ok) {
    throw new Error(`Innertube next returned HTTP ${resp.status}`);
  }
  const json = await resp.json();
  const items = extractRecommendations(json, videoId);
  if (items.length > 0) {
    setCached(videoId, items);
  }
  return items;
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
      res.end(JSON.stringify({ error: 'Too many requests.', items: [] }));
      return;
    }

    const url = new URL(req.url ?? '/', 'http://localhost');
    const v = (url.searchParams.get('v') ?? '').trim();

    if (!/^[A-Za-z0-9_-]{11}$/.test(v)) {
      res.statusCode = 400;
      res.end(JSON.stringify({ error: 'Valid 11-char videoId required.', items: [] }));
      return;
    }

    const items = await fetchYouTubeRecommendations(v);
    res.statusCode = 200;
    res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');
    res.end(JSON.stringify({ items }));
  } catch {
    if (!res.writableEnded) {
      res.statusCode = 502;
      res.end(JSON.stringify({ error: 'Recommendations unavailable.', items: [] }));
    }
  }
}
