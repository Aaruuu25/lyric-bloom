import type { IncomingMessage, ServerResponse } from 'node:http';
import { requireApiAuth, requireGetMethod, sanitizeHttpsUrl } from './_auth.js';

interface YouTubeItem {
  videoId: string;
  title: string;
  channel: string;
  durationSec: number;
  durationText: string;
  thumbnailUrl: string;
}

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

function extractBalancedJson(html: string, startBraceIdx: number): string | null {
  if (startBraceIdx < 0 || html[startBraceIdx] !== '{') return null;
  let depth = 0;
  let inString = false;
  let escape = false;

  for (let i = startBraceIdx; i < html.length; i++) {
    const ch = html[i];
    if (inString) {
      if (escape) {
        escape = false;
      } else if (ch === '\\') {
        escape = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) {
        return html.slice(startBraceIdx, i + 1);
      }
    }
  }
  return null;
}

function extractVideosFromYtInitialData(data: unknown): YouTubeItem[] {
  const results: YouTubeItem[] = [];
  const seen = new Set<string>();

  function walk(node: unknown) {
    if (!node || typeof node !== 'object' || results.length >= 12) return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }

    const obj = node as Record<string, unknown>;
    if (obj.videoRenderer && typeof obj.videoRenderer === 'object') {
      const vr = obj.videoRenderer as Record<string, unknown>;
      const videoId = typeof vr.videoId === 'string' ? vr.videoId : '';
      if (videoId && !seen.has(videoId)) {
        const titleRuns = (vr.title as { runs?: { text?: string }[] } | undefined)?.runs;
        const title = titleRuns?.map((r) => r.text ?? '').join('') ?? 'Untitled';

        const ownerRuns = (vr.ownerText as { runs?: { text?: string }[] } | undefined)?.runs;
        const channel = ownerRuns?.map((r) => r.text ?? '').join('') ?? 'YouTube';

        const lengthObj = vr.lengthText as { simpleText?: string } | undefined;
        const durationText = lengthObj?.simpleText ?? '';
        const durationSec = durationText ? parseDurationText(durationText) : 0;

        const thumbs = (vr.thumbnail as { thumbnails?: { url?: string }[] } | undefined)?.thumbnails;
        const fallbackThumb = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
        const rawThumb = thumbs?.[thumbs.length - 1]?.url ?? fallbackThumb;
        const normalizedThumb = rawThumb.startsWith('//') ? `https:${rawThumb}` : rawThumb;
        const thumbnailUrl = sanitizeHttpsUrl(normalizedThumb, fallbackThumb);

        if (durationSec > 0) {
          seen.add(videoId);
          results.push({
            videoId,
            title,
            channel,
            durationSec,
            durationText,
            thumbnailUrl,
          });
        }
      }
      return;
    }

    for (const val of Object.values(obj)) {
      if (val && typeof val === 'object') walk(val);
    }
  }

  walk(data);
  return results;
}

const SEARCH_TIMEOUT_MS = 4000;
const SEARCH_CACHE_TTL_MS = 10 * 60_000;
const SEARCH_CACHE_MAX_ENTRIES = 200;
const searchCache = new Map<string, { items: YouTubeItem[]; expiresAt: number }>();

async function searchViaInnertube(query: string): Promise<YouTubeItem[]> {
  const resp = await fetch('https://www.youtube.com/youtubei/v1/search?prettyPrint=false', {
    method: 'POST',
    signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS),
    headers: {
      'Content-Type': 'application/json',
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    },
    body: JSON.stringify({
      context: {
        client: {
          clientName: 'WEB',
          clientVersion: '2.20241126.01.00',
          hl: 'en',
          gl: 'US',
        },
      },
      query,
      params: 'EgIQAQ%3D%3D',
    }),
  });

  if (!resp.ok) {
    throw new Error(`Innertube returned HTTP ${resp.status}`);
  }
  const json = await resp.json();
  return extractVideosFromYtInitialData(json);
}

async function searchViaHtml(query: string): Promise<YouTubeItem[]> {
  const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&sp=EgIQAQ%253D%253D`;
  const resp = await fetch(searchUrl, {
    signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS),
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      'Accept-Language': 'en-US,en;q=0.9',
    },
  });

  if (!resp.ok) {
    throw new Error(`YouTube search returned HTTP ${resp.status}`);
  }

  const html = await resp.text();
  const markers = ['var ytInitialData = ', 'window["ytInitialData"] = '];
  for (const marker of markers) {
    const idx = html.indexOf(marker);
    if (idx === -1) continue;
    const braceIdx = html.indexOf('{', idx + marker.length);
    const rawJson = extractBalancedJson(html, braceIdx);
    if (rawJson) {
      const parsed = JSON.parse(rawJson);
      return extractVideosFromYtInitialData(parsed);
    }
  }

  throw new Error('Could not parse YouTube search results');
}

async function requireNonEmpty(promise: Promise<YouTubeItem[]>): Promise<YouTubeItem[]> {
  const items = await promise;
  if (items.length === 0) {
    throw new Error('No YouTube results');
  }
  return items;
}

function setCachedSearch(cacheKey: string, items: YouTubeItem[]): void {
  if (searchCache.size >= SEARCH_CACHE_MAX_ENTRIES) {
    const oldestKey = searchCache.keys().next().value;
    if (oldestKey !== undefined) searchCache.delete(oldestKey);
  }
  searchCache.set(cacheKey, { items, expiresAt: Date.now() + SEARCH_CACHE_TTL_MS });
}

export async function searchYouTube(query: string): Promise<YouTubeItem[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const cacheKey = trimmed.toLowerCase();
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.items;
  }

  const apiKey = process.env.YOUTUBE_API_KEY;
  if (apiKey) {
    const url = new URL('https://www.googleapis.com/youtube/v3/search');
    url.searchParams.set('part', 'snippet');
    url.searchParams.set('type', 'video');
    url.searchParams.set('videoEmbeddable', 'true');
    url.searchParams.set('maxResults', '10');
    url.searchParams.set('q', trimmed);
    url.searchParams.set('key', apiKey);

    const res = await fetch(url.toString(), { signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS) });
    if (res.ok) {
      const json = (await res.json()) as {
        items?: {
          id?: { videoId?: string };
          snippet?: {
            title?: string;
            channelTitle?: string;
            thumbnails?: { high?: { url?: string }; medium?: { url?: string } };
          };
        }[];
      };
      const apiItems = (json.items ?? [])
        .filter((i) => i.id?.videoId)
        .map((i) => ({
          videoId: i.id!.videoId!,
          title: i.snippet?.title ?? 'Untitled',
          channel: i.snippet?.channelTitle ?? 'YouTube',
          durationSec: 0,
          durationText: '',
          thumbnailUrl:
            i.snippet?.thumbnails?.high?.url ??
            i.snippet?.thumbnails?.medium?.url ??
            `https://i.ytimg.com/vi/${i.id!.videoId!}/hqdefault.jpg`,
        }));
      if (apiItems.length > 0) {
        setCachedSearch(cacheKey, apiItems);
      }
      return apiItems;
    }
  }

  // Race Innertube and HTML extraction in parallel; first non-empty result wins
  const items = await Promise.any([
    requireNonEmpty(searchViaInnertube(trimmed)),
    requireNonEmpty(searchViaHtml(trimmed)),
  ]).catch(() => [] as YouTubeItem[]);

  if (items.length > 0) {
    setCachedSearch(cacheKey, items);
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
      res.end(JSON.stringify({ error: 'Too many requests. Please slow down.', items: [] }));
      return;
    }

    const url = new URL(req.url ?? '/', 'http://localhost');
    const q = (url.searchParams.get('q') ?? '').trim();

    if (!q || q.length > 160) {
      res.statusCode = 400;
      res.end(JSON.stringify({ error: 'Query must be between 1 and 160 characters.', items: [] }));
      return;
    }

    const items = await searchYouTube(q);
    res.statusCode = 200;
    res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');
    res.end(JSON.stringify({ items }));
  } catch {
    if (!res.writableEnded) {
      res.statusCode = 502;
      res.end(JSON.stringify({ error: 'YouTube search temporarily unavailable.', items: [] }));
    }
  }
}
