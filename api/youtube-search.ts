import type { IncomingMessage, ServerResponse } from 'node:http';
import { requireApiAuth } from './_auth';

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
        const rawThumb = thumbs?.[thumbs.length - 1]?.url ?? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
        const thumbnailUrl = rawThumb.startsWith('//') ? `https:${rawThumb}` : rawThumb;

        // Skip livestreams (no duration)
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

export async function searchYouTube(query: string): Promise<YouTubeItem[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const apiKey = process.env.YOUTUBE_API_KEY;
  if (apiKey) {
    const url = new URL('https://www.googleapis.com/youtube/v3/search');
    url.searchParams.set('part', 'snippet');
    url.searchParams.set('type', 'video');
    url.searchParams.set('videoEmbeddable', 'true');
    url.searchParams.set('maxResults', '10');
    url.searchParams.set('q', trimmed);
    url.searchParams.set('key', apiKey);

    const res = await fetch(url.toString());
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
      return (json.items ?? [])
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
    }
  }

  const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(trimmed)}&sp=EgIQAQ%253D%253D`;
  const resp = await fetch(searchUrl, {
    signal: AbortSignal.timeout(6500),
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
  const marker = 'var ytInitialData = ';
  const startIdx = html.indexOf(marker);
  if (startIdx === -1) {
    throw new Error('Could not parse YouTube search results');
  }

  const jsonStart = startIdx + marker.length;
  const endIdx = html.indexOf(';</script>', jsonStart);
  if (endIdx === -1) {
    throw new Error('Could not locate end of YouTube search data');
  }

  const rawJson = html.slice(jsonStart, endIdx);
  const parsed = JSON.parse(rawJson);
  return extractVideosFromYtInitialData(parsed);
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

  try {
    const items = await searchYouTube(q);
    res.statusCode = 200;
    res.setHeader('Cache-Control', 's-maxage=300, stale-while-revalidate=600');
    res.end(JSON.stringify({ items }));
  } catch {
    res.statusCode = 502;
    res.end(JSON.stringify({ error: 'YouTube search temporarily unavailable.', items: [] }));
  }
}
