import type { TrackMeta } from '../types/lyrics';
import type { FlowerSpeciesId, LyricFontId, MoodThemeId } from '../types/theme';
import {
  isValidYouTubeId,
  sanitizeFlowerId,
  sanitizeFontId,
  sanitizeImageUrl,
  sanitizeText,
  sanitizeThemeId,
} from './sanitize';

export interface SavedSong {
  id: string; // e.g. `yt:${videoId}`
  sourceType: 'youtube';
  videoId: string;
  meta: TrackMeta;
  lrcText: string;
  offsetSec: number;
  themeId: MoodThemeId;
  customColor?: string;
  flowerId?: FlowerSpeciesId;
  fontId?: LyricFontId;
  collection?: string;
  playedAt: number;
  isFavorite: boolean;
}

export const DEFAULT_COLLECTIONS = ['Midnight', 'Rainy Drive', 'Chill'] as const;

const STORAGE_KEY = 'lyric-bloom:library:v1';
const PLAYLISTS_KEY = 'lyric-bloom:playlists:v1';
const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

export interface CustomPlaylist {
  id: string;
  name: string;
  videoIds: string[];
  createdAt: number;
}

function readRawPlaylists(): CustomPlaylist[] {
  try {
    const raw = localStorage.getItem(PLAYLISTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (p): p is CustomPlaylist =>
        Boolean(p && typeof p.id === 'string' && typeof p.name === 'string' && Array.isArray(p.videoIds))
    );
  } catch {
    return [];
  }
}

function writeRawPlaylists(playlists: CustomPlaylist[]): void {
  try {
    localStorage.setItem(PLAYLISTS_KEY, JSON.stringify(playlists));
  } catch {
    // ignore
  }
}

function readRawLibrary(): SavedSong[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeRawLibrary(items: SavedSong[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

function pruneExpired(items: SavedSong[], now = Date.now()): SavedSong[] {
  const pinnedIds = new Set(readRawPlaylists().flatMap((p) => p.videoIds));
  return items.filter((item) => {
    if (item.isFavorite || pinnedIds.has(item.videoId)) return true;
    return now - item.playedAt <= TWENTY_FOUR_HOURS_MS;
  });
}

export function getLibrary(): {
  favorites: SavedSong[];
  recents24h: SavedSong[];
} {
  const now = Date.now();
  const valid = pruneExpired(readRawLibrary(), now);
  writeRawLibrary(valid);

  const sorted = [...valid].sort((a, b) => b.playedAt - a.playedAt);
  return {
    favorites: sorted.filter((s) => s.isFavorite),
    recents24h: sorted.filter((s) => now - s.playedAt <= TWENTY_FOUR_HOURS_MS),
  };
}

export function recordYouTubePlay(entry: {
  videoId: string;
  meta: TrackMeta;
  lrcText: string;
  offsetSec: number;
  themeId: MoodThemeId;
  customColor?: string;
  flowerId?: FlowerSpeciesId;
}): SavedSong[] {
  const now = Date.now();
  const id = `yt:${entry.videoId}`;
  const items = pruneExpired(readRawLibrary(), now);
  const existing = items.find((i) => i.id === id);

  const updated: SavedSong = {
    id,
    sourceType: 'youtube',
    videoId: entry.videoId,
    meta: entry.meta,
    lrcText: entry.lrcText,
    offsetSec: entry.offsetSec,
    themeId: entry.themeId,
    flowerId: entry.flowerId ?? existing?.flowerId,
    collection: existing?.collection,
    playedAt: now,
    isFavorite: existing?.isFavorite ?? false,
  };

  const next = [updated, ...items.filter((i) => i.id !== id)].slice(0, 40);
  writeRawLibrary(next);
  return next;
}

export function updateSavedSongSettings(
  videoId: string,
  patch: Partial<
    Pick<
      SavedSong,
      'offsetSec' | 'themeId' | 'customColor' | 'flowerId' | 'fontId' | 'collection' | 'lrcText' | 'meta'
    >
  >
): void {
  const id = `yt:${videoId}`;
  const items = readRawLibrary();
  const idx = items.findIndex((i) => i.id === id);
  if (idx === -1) return;
  items[idx] = { ...items[idx], ...patch };
  writeRawLibrary(items);
}

export function toggleFavoriteSong(entry: {
  videoId: string;
  meta: TrackMeta;
  lrcText: string;
  offsetSec: number;
  themeId: MoodThemeId;
  customColor?: string;
  flowerId?: FlowerSpeciesId;
}): boolean {
  const now = Date.now();
  const id = `yt:${entry.videoId}`;
  const items = pruneExpired(readRawLibrary(), now);
  const existing = items.find((i) => i.id === id);

  if (existing) {
    existing.isFavorite = !existing.isFavorite;
    if (entry.flowerId) existing.flowerId = entry.flowerId;
    writeRawLibrary(items);
    return existing.isFavorite;
  }

  const created: SavedSong = {
    id,
    sourceType: 'youtube',
    videoId: entry.videoId,
    meta: entry.meta,
    lrcText: entry.lrcText,
    offsetSec: entry.offsetSec,
    themeId: entry.themeId,
    flowerId: entry.flowerId,
    playedAt: now,
    isFavorite: true,
  };
  writeRawLibrary([created, ...items].slice(0, 40));
  return true;
}

export function isSongFavorite(videoId: string | null): boolean {
  if (!videoId) return false;
  const items = readRawLibrary();
  return Boolean(items.find((i) => i.id === `yt:${videoId}`)?.isFavorite);
}

export function removeFromLibrary(id: string): void {
  const items = readRawLibrary().filter((i) => i.id !== id);
  writeRawLibrary(items);
}

export function exportLibraryJson(): string {
  const items = pruneExpired(readRawLibrary());
  return JSON.stringify({ version: 1, exportedAt: Date.now(), songs: items }, null, 2);
}

export function importLibraryJson(rawJson: string): { added: number; total: number } {
  if (typeof rawJson !== 'string' || rawJson.length > 512_000) {
    throw new Error('Library backup exceeds 512 KB limit.');
  }
  const parsed = JSON.parse(rawJson) as { songs?: unknown } | unknown[];
  const incomingList = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && Array.isArray((parsed as { songs?: unknown }).songs)
      ? ((parsed as { songs: unknown[] }).songs)
      : [];

  const existing = readRawLibrary();
  const byId = new Map<string, SavedSong>(existing.map((s) => [s.id, s]));
  let added = 0;

  for (const item of incomingList) {
    if (!item || typeof item !== 'object') continue;
    const s = item as Partial<SavedSong>;
    if (!isValidYouTubeId(s.videoId) || !s.meta?.title) continue;
    const id = `yt:${s.videoId}`;
    if (!byId.has(id)) added++;
    byId.set(id, {
      id,
      sourceType: 'youtube',
      videoId: s.videoId,
      meta: {
        title: sanitizeText(s.meta.title, 120, 'Untitled Track'),
        artist: sanitizeText(s.meta.artist, 120, 'Unknown Artist'),
        coverUrl: sanitizeImageUrl(s.meta.coverUrl),
      },
      lrcText: typeof s.lrcText === 'string' ? s.lrcText.slice(0, 50_000) : '',
      offsetSec:
        typeof s.offsetSec === 'number' && Number.isFinite(s.offsetSec)
          ? Math.max(-30, Math.min(30, s.offsetSec))
          : 0,
      themeId: sanitizeThemeId(s.themeId),
      flowerId: s.flowerId ? sanitizeFlowerId(s.flowerId) : undefined,
      fontId: s.fontId ? sanitizeFontId(s.fontId) : undefined,
      collection: s.collection ? sanitizeText(s.collection, 32) || undefined : undefined,
      playedAt: typeof s.playedAt === 'number' && Number.isFinite(s.playedAt) ? s.playedAt : Date.now(),
      isFavorite: Boolean(s.isFavorite),
    });
  }

  const merged = [...byId.values()].slice(0, 60);
  writeRawLibrary(merged);
  return { added, total: merged.length };
}

export function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'Just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export function getPlaylists(): CustomPlaylist[] {
  return readRawPlaylists();
}

export function createPlaylist(name: string): CustomPlaylist {
  const clean = sanitizeText(name, 48, 'My Playlist');
  const playlists = readRawPlaylists();
  const created: CustomPlaylist = {
    id: `pl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: clean,
    videoIds: [],
    createdAt: Date.now(),
  };
  writeRawPlaylists([created, ...playlists]);
  return created;
}

export function deletePlaylist(playlistId: string): void {
  writeRawPlaylists(readRawPlaylists().filter((p) => p.id !== playlistId));
}

export function toggleSongInPlaylist(playlistId: string, song: SavedSong): boolean {
  const playlists = readRawPlaylists();
  const target = playlists.find((p) => p.id === playlistId);
  if (!target) return false;

  const exists = target.videoIds.includes(song.videoId);
  if (exists) {
    target.videoIds = target.videoIds.filter((id) => id !== song.videoId);
    writeRawPlaylists(playlists);
    return false;
  }

  target.videoIds = [...target.videoIds, song.videoId];
  writeRawPlaylists(playlists);

  // Ensure song exists in library storage so it persists permanently for the playlist
  const items = readRawLibrary();
  if (!items.some((i) => i.videoId === song.videoId)) {
    writeRawLibrary([song, ...items].slice(0, 120));
  }
  return true;
}

export function moveSongInPlaylist(playlistId: string, videoId: string, dir: -1 | 1): void {
  const playlists = readRawPlaylists();
  const target = playlists.find((p) => p.id === playlistId);
  if (!target) return;
  const idx = target.videoIds.indexOf(videoId);
  const nextIdx = idx + dir;
  if (idx === -1 || nextIdx < 0 || nextIdx >= target.videoIds.length) return;
  const arr = [...target.videoIds];
  [arr[idx], arr[nextIdx]] = [arr[nextIdx], arr[idx]];
  target.videoIds = arr;
  writeRawPlaylists(playlists);
}

export function getAllSavedSongsMap(): Map<string, SavedSong> {
  const items = pruneExpired(readRawLibrary());
  return new Map(items.map((s) => [s.videoId, s]));
}
