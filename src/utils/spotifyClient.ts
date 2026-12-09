export interface SpotifyTrackItem {
  id: string;
  uri: string;
  name: string;
  artist: string;
  album: string;
  durationSec: number;
  durationText: string;
  coverUrl: string;
}

interface SpotifyTokens {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
}

const CLIENT_ID_KEY = 'lyric-bloom:spotify-client-id:v1';
const TOKENS_KEY = 'lyric-bloom:spotify-tokens:v1';
const VERIFIER_KEY = 'lyric-bloom:spotify-pkce-verifier';
const STATE_KEY = 'lyric-bloom:spotify-pkce-state';

const SCOPES = [
  'streaming',
  'user-read-email',
  'user-read-private',
  'user-library-read',
  'user-read-recently-played',
  'user-modify-playback-state',
  'user-read-playback-state',
].join(' ');

export function getSpotifyRedirectUri(): string {
  if (typeof window === 'undefined') return '';
  return window.location.origin;
}

export function getSpotifyClientId(): string {
  const envId = (import.meta.env.VITE_SPOTIFY_CLIENT_ID as string | undefined)?.trim() ?? '';
  if (envId) return envId;
  try {
    return localStorage.getItem(CLIENT_ID_KEY)?.trim() ?? '';
  } catch {
    return '';
  }
}

export function saveSpotifyClientId(clientId: string): void {
  try {
    const trimmed = clientId.trim();
    if (trimmed) {
      localStorage.setItem(CLIENT_ID_KEY, trimmed);
    } else {
      localStorage.removeItem(CLIENT_ID_KEY);
    }
  } catch {
    // ignore
  }
}

function readTokens(): SpotifyTokens | null {
  try {
    const raw = localStorage.getItem(TOKENS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SpotifyTokens>;
    if (!parsed.accessToken || !parsed.expiresAt) return null;
    return {
      accessToken: parsed.accessToken,
      refreshToken: parsed.refreshToken ?? '',
      expiresAt: parsed.expiresAt,
    };
  } catch {
    return null;
  }
}

function writeTokens(tokens: SpotifyTokens): void {
  try {
    localStorage.setItem(TOKENS_KEY, JSON.stringify(tokens));
  } catch {
    // ignore
  }
}

export function isSpotifyConnected(): boolean {
  const tokens = readTokens();
  return Boolean(tokens && (tokens.accessToken || tokens.refreshToken));
}

export function disconnectSpotify(): void {
  try {
    localStorage.removeItem(TOKENS_KEY);
  } catch {
    // ignore
  }
}

function base64UrlEncode(bytes: Uint8Array): string {
  let str = '';
  for (let i = 0; i < bytes.length; i++) {
    str += String.fromCharCode(bytes[i]);
  }
  return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function generateRandomString(len = 64): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';
  const arr = new Uint8Array(len);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => chars[b % chars.length]).join('');
}

async function sha256Base64Url(plain: string): Promise<string> {
  const data = new TextEncoder().encode(plain);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return base64UrlEncode(new Uint8Array(hash));
}

export async function startSpotifyLogin(clientIdInput?: string): Promise<void> {
  const clientId = (clientIdInput ?? getSpotifyClientId()).trim();
  if (!clientId) {
    throw new Error('Enter your Spotify Client ID first.');
  }
  saveSpotifyClientId(clientId);

  const verifier = generateRandomString(64);
  const state = generateRandomString(24);
  const challenge = await sha256Base64Url(verifier);

  sessionStorage.setItem(VERIFIER_KEY, verifier);
  sessionStorage.setItem(STATE_KEY, state);

  const params = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    scope: SCOPES,
    redirect_uri: getSpotifyRedirectUri(),
    state,
    code_challenge_method: 'S256',
    code_challenge: challenge,
  });

  window.location.assign(`https://accounts.spotify.com/authorize?${params.toString()}`);
}

export async function handleSpotifyCallbackIfPresent(): Promise<'connected' | 'error' | null> {
  if (typeof window === 'undefined') return null;
  const url = new URL(window.location.href);
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const err = url.searchParams.get('error');

  if (!code && !err) return null;

  const expectedState = sessionStorage.getItem(STATE_KEY);
  const verifier = sessionStorage.getItem(VERIFIER_KEY);
  sessionStorage.removeItem(STATE_KEY);
  sessionStorage.removeItem(VERIFIER_KEY);

  url.searchParams.delete('code');
  url.searchParams.delete('state');
  url.searchParams.delete('error');
  window.history.replaceState(null, '', url.pathname + url.search + url.hash);

  if (err || !code || !verifier || (expectedState && state !== expectedState)) {
    return 'error';
  }

  const clientId = getSpotifyClientId();
  if (!clientId) return 'error';

  try {
    const resp = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        grant_type: 'authorization_code',
        code,
        redirect_uri: getSpotifyRedirectUri(),
        code_verifier: verifier,
      }),
    });
    if (!resp.ok) return 'error';
    const data = (await resp.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
    };
    if (!data.access_token) return 'error';
    writeTokens({
      accessToken: data.access_token,
      refreshToken: data.refresh_token ?? '',
      expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000 - 60_000,
    });
    return 'connected';
  } catch {
    return 'error';
  }
}

export async function getValidSpotifyToken(): Promise<string | null> {
  const tokens = readTokens();
  if (!tokens) return null;
  if (Date.now() < tokens.expiresAt && tokens.accessToken) {
    return tokens.accessToken;
  }
  if (!tokens.refreshToken) return null;

  const clientId = getSpotifyClientId();
  if (!clientId) return null;

  try {
    const resp = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        grant_type: 'refresh_token',
        refresh_token: tokens.refreshToken,
      }),
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
    };
    if (!data.access_token) return null;
    writeTokens({
      accessToken: data.access_token,
      refreshToken: data.refresh_token || tokens.refreshToken,
      expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000 - 60_000,
    });
    return data.access_token;
  } catch {
    return null;
  }
}

function fmtDuration(ms: number): string {
  const sec = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

interface RawSpotifyTrack {
  id?: string;
  uri?: string;
  name?: string;
  duration_ms?: number;
  artists?: { name?: string }[];
  album?: {
    name?: string;
    images?: { url?: string }[];
  };
}

function mapTrack(t: RawSpotifyTrack): SpotifyTrackItem | null {
  if (!t || !t.id || !t.uri) return null;
  const durationMs = t.duration_ms ?? 0;
  const images = t.album?.images ?? [];
  return {
    id: t.id,
    uri: t.uri,
    name: t.name ?? 'Untitled',
    artist: (t.artists ?? []).map((a) => a.name).filter(Boolean).join(', ') || 'Unknown Artist',
    album: t.album?.name ?? '',
    durationSec: Math.round(durationMs / 1000),
    durationText: fmtDuration(durationMs),
    coverUrl: images[0]?.url ?? images[images.length - 1]?.url ?? '',
  };
}

async function spotifyApiGet<T>(path: string): Promise<T> {
  const token = await getValidSpotifyToken();
  if (!token) throw new Error('Spotify session expired — please reconnect.');
  const resp = await fetch(`https://api.spotify.com/v1${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (resp.status === 401) {
    disconnectSpotify();
    throw new Error('Spotify session expired — please reconnect.');
  }
  if (!resp.ok) {
    let detail = '';
    try {
      const errBody = (await resp.json()) as { error?: { message?: string } };
      detail = errBody?.error?.message ?? '';
    } catch {
      // ignore
    }
    if (resp.status === 403) {
      throw new Error(
        detail
          ? `Spotify 403: ${detail}. Add your Spotify email under User Management in developer.spotify.com/dashboard.`
          : 'Spotify 403: Add your Spotify email under Settings → User Management in developer.spotify.com/dashboard.'
      );
    }
    throw new Error(detail ? `Spotify ${resp.status}: ${detail}` : `Spotify returned HTTP ${resp.status}`);
  }
  return (await resp.json()) as T;
}

export async function searchSpotifyTracks(query: string): Promise<SpotifyTrackItem[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const data = await spotifyApiGet<{ tracks?: { items?: RawSpotifyTrack[] } }>(
    `/search?type=track&limit=12&q=${encodeURIComponent(trimmed)}`
  );
  return (data.tracks?.items ?? []).map(mapTrack).filter((x): x is SpotifyTrackItem => x !== null);
}

export async function getSpotifyLikedTracks(): Promise<SpotifyTrackItem[]> {
  const data = await spotifyApiGet<{ items?: { track?: RawSpotifyTrack }[] }>(
    '/me/tracks?limit=15'
  );
  return (data.items ?? [])
    .map((item) => (item.track ? mapTrack(item.track) : null))
    .filter((x): x is SpotifyTrackItem => x !== null);
}

export async function getSpotifyRecentTracks(): Promise<SpotifyTrackItem[]> {
  const data = await spotifyApiGet<{ items?: { track?: RawSpotifyTrack }[] }>(
    '/me/player/recently-played?limit=15'
  );
  const seen = new Set<string>();
  const out: SpotifyTrackItem[] = [];
  for (const item of data.items ?? []) {
    const mapped = item.track ? mapTrack(item.track) : null;
    if (mapped && !seen.has(mapped.id)) {
      seen.add(mapped.id);
      out.push(mapped);
    }
  }
  return out;
}

export async function playSpotifyUri(
  deviceId: string,
  uri: string
): Promise<{ ok: boolean; status: number }> {
  const token = await getValidSpotifyToken();
  if (!token) return { ok: false, status: 401 };
  const resp = await fetch(
    `https://api.spotify.com/v1/me/player/play?device_id=${encodeURIComponent(deviceId)}`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ uris: [uri] }),
    }
  );
  return { ok: resp.ok, status: resp.status };
}

let spotifySdkPromise: Promise<void> | null = null;

export function loadSpotifySdk(): Promise<void> {
  if (typeof window === 'undefined') return Promise.reject(new Error('No window'));
  if ((window as unknown as { Spotify?: unknown }).Spotify) {
    return Promise.resolve();
  }
  if (spotifySdkPromise) return spotifySdkPromise;

  spotifySdkPromise = new Promise((resolve) => {
    (window as unknown as { onSpotifyWebPlaybackSDKReady?: () => void }).onSpotifyWebPlaybackSDKReady =
      () => resolve();
    const script = document.createElement('script');
    script.src = 'https://sdk.scdn.co/spotify-player.js';
    script.async = true;
    document.head.appendChild(script);
  });

  return spotifySdkPromise;
}
