import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { TrackMeta } from '../types/lyrics';
import type { FlowerSpeciesId, MoodThemeId } from '../types/theme';
import {
  isValidYouTubeId,
  sanitizeFlowerId,
  sanitizeImageUrl,
  sanitizeSupabaseUrl,
  sanitizeText,
  sanitizeThemeId,
} from '../utils/sanitize';

export type RoomRole = 'host' | 'guest' | null;
export type ConnectionStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'error';

export interface TrackSnapshotPayload {
  senderId: string;
  sourceType: 'youtube' | 'demo';
  videoId: string | null;
  meta: TrackMeta;
  lrcText: string;
  offsetSec: number;
  themeId: MoodThemeId;
  flowerId: FlowerSpeciesId;
  isPlaying: boolean;
  position: number;
  sentAt: number;
}

export interface TransportPayload {
  senderId: string;
  action: 'play' | 'pause' | 'seek';
  position: number;
  sentAt: number;
}

export interface HeartbeatPayload {
  senderId: string;
  isPlaying: boolean;
  position: number;
  sentAt: number;
}

export interface SupabaseCreds {
  url: string;
  anonKey: string;
}

const CREDS_STORAGE_KEY = 'lyric-bloom:supabase-creds:v1';
const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function getSavedSupabaseCreds(): SupabaseCreds {
  const envUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
  const envKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';
  if (envUrl && envKey) {
    return { url: envUrl, anonKey: envKey };
  }
  try {
    const raw = localStorage.getItem(CREDS_STORAGE_KEY);
    if (!raw) return { url: '', anonKey: '' };
    const parsed = JSON.parse(raw) as Partial<SupabaseCreds>;
    return {
      url: parsed.url?.trim() ?? '',
      anonKey: parsed.anonKey?.trim() ?? '',
    };
  } catch {
    return { url: '', anonKey: '' };
  }
}

export function saveSupabaseCreds(creds: SupabaseCreds): void {
  try {
    const safeUrl = sanitizeSupabaseUrl(creds.url);
    localStorage.setItem(
      CREDS_STORAGE_KEY,
      JSON.stringify({ url: safeUrl, anonKey: creds.anonKey.trim() })
    );
  } catch {
    // ignore
  }
}

export function generateRoomCode(): string {
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += ROOM_CHARS[Math.floor(Math.random() * ROOM_CHARS.length)];
  }
  return code;
}

interface UseConnectedRoomOptions {
  currentTime: number;
  isPlaying: boolean;
  getSnapshot: () => Omit<TrackSnapshotPayload, 'senderId' | 'sentAt'>;
  onApplySnapshot: (snap: TrackSnapshotPayload) => void;
  onRemoteTransport: (action: 'play' | 'pause' | 'seek', position: number) => void;
}

export function useConnectedRoom({
  currentTime,
  isPlaying,
  getSnapshot,
  onApplySnapshot,
  onRemoteTransport,
}: UseConnectedRoomOptions) {
  const senderIdRef = useRef(
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `dev-${Math.random().toString(36).slice(2, 10)}`
  );

  const clientRef = useRef<SupabaseClient | null>(null);
  const channelRef = useRef<RealtimeChannel | null>(null);

  const [creds, setCreds] = useState<SupabaseCreds>(() => getSavedSupabaseCreds());
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [role, setRole] = useState<RoomRole>(null);
  const [status, setStatus] = useState<ConnectionStatus>('idle');
  const [peerCount, setPeerCount] = useState(1);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const liveRef = useRef({ currentTime, isPlaying, role, getSnapshot, onApplySnapshot, onRemoteTransport });
  liveRef.current = { currentTime, isPlaying, role, getSnapshot, onApplySnapshot, onRemoteTransport };

  const isConfigured = Boolean(creds.url && creds.anonKey);

  const updateCreds = useCallback((next: SupabaseCreds) => {
    saveSupabaseCreds(next);
    setCreds({ url: next.url.trim(), anonKey: next.anonKey.trim() });
    clientRef.current = null;
  }, []);

  const leaveRoom = useCallback(async () => {
    if (channelRef.current && clientRef.current) {
      try {
        await clientRef.current.removeChannel(channelRef.current);
      } catch {
        // ignore
      }
    }
    channelRef.current = null;
    setRoomCode(null);
    setRole(null);
    setStatus('idle');
    setPeerCount(1);
    setErrorMsg(null);
  }, []);

  const connectToRoom = useCallback(
    async (code: string, targetRole: 'host' | 'guest') => {
      const normalized = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (normalized.length < 4) {
        setErrorMsg('Enter a valid 6-character room code.');
        return;
      }

      const activeCreds = getSavedSupabaseCreds();
      const safeSupabaseUrl = sanitizeSupabaseUrl(activeCreds.url);
      if (!safeSupabaseUrl || !activeCreds.anonKey) {
        setErrorMsg('Enter a valid https:// Supabase URL & Anon Key to connect screens.');
        setStatus('error');
        return;
      }

      await leaveRoom();
      setStatus('connecting');
      setErrorMsg(null);
      setRoomCode(normalized);
      setRole(targetRole);

      if (!clientRef.current) {
        clientRef.current = createClient(activeCreds.url, activeCreds.anonKey, {
          realtime: { params: { eventsPerSecond: 10 } },
        });
      }

      const client = clientRef.current;
      const channel = client.channel(`lyric-bloom:room:${normalized}`, {
        config: {
          broadcast: { self: false },
          presence: { key: senderIdRef.current },
        },
      });

      channel
        .on('presence', { event: 'sync' }, () => {
          const state = channel.presenceState();
          const count = Object.keys(state).length;
          setPeerCount(Math.max(1, count));
        })
        .on('broadcast', { event: 'sync_request' }, () => {
          if (liveRef.current.role !== 'host') return;
          const snap = liveRef.current.getSnapshot();
          channel.send({
            type: 'broadcast',
            event: 'track_snapshot',
            payload: {
              ...snap,
              senderId: senderIdRef.current,
              sentAt: Date.now(),
            } satisfies TrackSnapshotPayload,
          });
        })
        .on('broadcast', { event: 'track_snapshot' }, ({ payload }) => {
          const snap = payload as TrackSnapshotPayload;
          if (!snap || snap.senderId === senderIdRef.current) return;
          const latency = snap.isPlaying
            ? Math.min(1.5, Math.max(0, (Date.now() - snap.sentAt) / 1000))
            : 0;
          liveRef.current.onApplySnapshot({
            ...snap,
            videoId: isValidYouTubeId(snap.videoId) ? snap.videoId : null,
            meta: {
              title: sanitizeText(snap.meta?.title, 120, 'Shared Track'),
              artist: sanitizeText(snap.meta?.artist, 120, 'Unknown Artist'),
              coverUrl: sanitizeImageUrl(snap.meta?.coverUrl),
            },
            lrcText: typeof snap.lrcText === 'string' ? snap.lrcText.slice(0, 50_000) : '',
            offsetSec:
              typeof snap.offsetSec === 'number' && Number.isFinite(snap.offsetSec)
                ? Math.max(-30, Math.min(30, snap.offsetSec))
                : 0,
            themeId: sanitizeThemeId(snap.themeId),
            flowerId: sanitizeFlowerId(snap.flowerId),
            position:
              typeof snap.position === 'number' && Number.isFinite(snap.position)
                ? Math.max(0, snap.position + latency)
                : 0,
          });
        })
        .on('broadcast', { event: 'transport' }, ({ payload }) => {
          const msg = payload as TransportPayload;
          if (!msg || msg.senderId === senderIdRef.current) return;
          const latency =
            msg.action === 'play' ? Math.min(1.5, Math.max(0, (Date.now() - msg.sentAt) / 1000)) : 0;
          liveRef.current.onRemoteTransport(msg.action, msg.position + latency);
        })
        .on('broadcast', { event: 'heartbeat' }, ({ payload }) => {
          const hb = payload as HeartbeatPayload;
          if (!hb || hb.senderId === senderIdRef.current) return;
          const latency = hb.isPlaying ? Math.min(1.5, Math.max(0, (Date.now() - hb.sentAt) / 1000)) : 0;
          const expected = hb.position + latency;
          const drift = Math.abs(liveRef.current.currentTime - expected);

          if (hb.isPlaying && !liveRef.current.isPlaying) {
            liveRef.current.onRemoteTransport('play', expected);
          } else if (!hb.isPlaying && liveRef.current.isPlaying) {
            liveRef.current.onRemoteTransport('pause', expected);
          } else if (drift > 0.45) {
            liveRef.current.onRemoteTransport('seek', expected);
          }
        })
        .subscribe(async (subStatus) => {
          if (subStatus === 'SUBSCRIBED') {
            setStatus('connected');
            setErrorMsg(null);
            await channel.track({ id: senderIdRef.current, role: targetRole });
            if (targetRole === 'guest') {
              channel.send({
                type: 'broadcast',
                event: 'sync_request',
                payload: { senderId: senderIdRef.current },
              });
            }
          } else if (subStatus === 'CHANNEL_ERROR' || subStatus === 'TIMED_OUT') {
            setStatus('reconnecting');
          } else if (subStatus === 'CLOSED') {
            setStatus('reconnecting');
          }
        });

      channelRef.current = channel;
    },
    [leaveRoom]
  );

  const startHostSession = useCallback(async () => {
    const code = generateRoomCode();
    await connectToRoom(code, 'host');
    return code;
  }, [connectToRoom]);

  const broadcastTransport = useCallback(
    (action: 'play' | 'pause' | 'seek', position: number) => {
      if (!channelRef.current || status !== 'connected') return;
      channelRef.current.send({
        type: 'broadcast',
        event: 'transport',
        payload: {
          senderId: senderIdRef.current,
          action,
          position,
          sentAt: Date.now(),
        } satisfies TransportPayload,
      });
    },
    [status]
  );

  const broadcastTrackChange = useCallback(() => {
    if (!channelRef.current || status !== 'connected' || role !== 'host') return;
    const snap = liveRef.current.getSnapshot();
    channelRef.current.send({
      type: 'broadcast',
      event: 'track_snapshot',
      payload: {
        ...snap,
        senderId: senderIdRef.current,
        sentAt: Date.now(),
      } satisfies TrackSnapshotPayload,
    });
  }, [status, role]);

  // Host heartbeat every 2.5s while playing to keep devices tightly in sync
  useEffect(() => {
    if (status !== 'connected' || role !== 'host') return;
    const interval = window.setInterval(() => {
      if (!channelRef.current) return;
      channelRef.current.send({
        type: 'broadcast',
        event: 'heartbeat',
        payload: {
          senderId: senderIdRef.current,
          isPlaying: liveRef.current.isPlaying,
          position: liveRef.current.currentTime,
          sentAt: Date.now(),
        } satisfies HeartbeatPayload,
      });
    }, 2500);
    return () => window.clearInterval(interval);
  }, [status, role]);

  // Re-sync cleanly when network comes back online
  useEffect(() => {
    const onOnline = () => {
      if (channelRef.current && role === 'guest') {
        channelRef.current.send({
          type: 'broadcast',
          event: 'sync_request',
          payload: { senderId: senderIdRef.current },
        });
      }
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [role]);

  useEffect(() => {
    return () => {
      if (channelRef.current && clientRef.current) {
        clientRef.current.removeChannel(channelRef.current).catch(() => {});
      }
    };
  }, []);

  return {
    roomCode,
    role,
    status,
    peerCount,
    errorMsg,
    creds,
    isConfigured,
    updateCreds,
    startHostSession,
    joinRoom: (code: string) => connectToRoom(code, 'guest'),
    leaveRoom,
    broadcastTransport,
    broadcastTrackChange,
  };
}
