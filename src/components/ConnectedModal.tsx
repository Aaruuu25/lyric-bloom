import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Link2, Radio, Settings2, Users, X } from 'lucide-react';
import type { ConnectionStatus, RoomRole, SupabaseCreds } from '../hooks/useConnectedRoom';

interface ConnectedModalProps {
  isOpen: boolean;
  onClose: () => void;
  roomCode: string | null;
  role: RoomRole;
  status: ConnectionStatus;
  peerCount: number;
  errorMsg: string | null;
  creds: SupabaseCreds;
  isConfigured: boolean;
  onSaveCreds: (creds: SupabaseCreds) => void;
  onStartHost: () => Promise<string>;
  onJoinRoom: (code: string) => Promise<void>;
  onLeaveRoom: () => Promise<void>;
}

export function ConnectedModal({
  isOpen,
  onClose,
  roomCode,
  role,
  status,
  peerCount,
  errorMsg,
  creds,
  isConfigured,
  onSaveCreds,
  onStartHost,
  onJoinRoom,
  onLeaveRoom,
}: ConnectedModalProps) {
  const [joinCode, setJoinCode] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [showConfig, setShowConfig] = useState(!isConfigured);
  const [draftUrl, setDraftUrl] = useState(creds.url);
  const [draftKey, setDraftKey] = useState(creds.anonKey);

  useEffect(() => {
    if (!isOpen) return;
    setDraftUrl(creds.url);
    setDraftKey(creds.anonKey);
    if (!isConfigured) setShowConfig(true);
  }, [isOpen, creds, isConfigured]);

  const inviteUrl = roomCode
    ? `${window.location.origin}${window.location.pathname}?room=${roomCode}`
    : '';

  useEffect(() => {
    if (!inviteUrl) {
      setQrDataUrl(null);
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(inviteUrl, {
      width: 190,
      margin: 1,
      color: {
        dark: '#f7f0e6',
        light: '#00000000',
      },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [inviteUrl]);

  if (!isOpen) return null;

  const handleCopyInvite = async () => {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleSaveConfig = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveCreds({ url: draftUrl, anonKey: draftKey });
    setShowConfig(false);
  };

  return (
    <div
      className="studio-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Connected Screens"
    >
      <div className="studio-modal connected-modal" onClick={(e) => e.stopPropagation()}>
        <div className="studio-header">
          <div>
            <h2>Connected Screens</h2>
            <p>Sync play, pause, seek &amp; position across devices with Supabase Realtime.</p>
          </div>
          <button type="button" className="studio-close" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="studio-body">
          {errorMsg && <div className="yt-status-msg is-error">{errorMsg}</div>}

          {roomCode ? (
            <div className="conn-active-card">
              <div className="conn-status-row">
                <span className={`conn-badge is-${status}`}>
                  <span className="conn-badge-dot" />
                  {status === 'connected'
                    ? 'Live Synced'
                    : status === 'reconnecting'
                      ? 'Reconnecting…'
                      : 'Connecting…'}
                </span>
                <span className="conn-peers">
                  <Users size={13} />
                  {peerCount} {peerCount === 1 ? 'device' : 'devices'} •{' '}
                  {role === 'host' ? 'Host' : 'Joined'}
                </span>
              </div>

              <div className="conn-code-block">
                <span className="conn-code-label">Session Code</span>
                <div className="conn-code-value">{roomCode}</div>
              </div>

              {qrDataUrl && (
                <div className="conn-qr-wrap">
                  <img src={qrDataUrl} alt={`QR code for room ${roomCode}`} />
                  <span>Scan on another device to join</span>
                </div>
              )}

              <div className="conn-actions-row">
                <button type="button" className="studio-btn-ghost" onClick={handleCopyInvite}>
                  {copied ? <Check size={14} /> : <Copy size={14} />}
                  <span>{copied ? 'Link Copied' : 'Copy Invite Link'}</span>
                </button>
                <button
                  type="button"
                  className="studio-btn-primary"
                  onClick={() => onLeaveRoom()}
                >
                  <span>{role === 'host' ? 'End Session' : 'Leave Session'}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="conn-setup-grid">
              <div className="conn-card">
                <div className="conn-card-title">
                  <Radio size={16} />
                  <span>Host This Screen</span>
                </div>
                <p>Get a 6-character code &amp; QR code for other devices to follow your playback.</p>
                <button
                  type="button"
                  className="studio-btn-primary"
                  disabled={!isConfigured}
                  onClick={() => onStartHost()}
                >
                  Start Session
                </button>
              </div>

              <form
                className="conn-card"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (joinCode.trim()) onJoinRoom(joinCode);
                }}
              >
                <div className="conn-card-title">
                  <Link2 size={16} />
                  <span>Join a Session</span>
                </div>
                <p>Enter the 6-character code from the host screen.</p>
                <div className="conn-join-row">
                  <input
                    type="text"
                    maxLength={8}
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    placeholder="e.g. K7M9P2"
                    aria-label="Room code"
                  />
                  <button
                    type="submit"
                    className="studio-btn-primary"
                    disabled={!isConfigured || joinCode.trim().length < 4}
                  >
                    Join
                  </button>
                </div>
              </form>
            </div>
          )}

          <div className="conn-config-wrap">
            <button
              type="button"
              className="conn-config-toggle"
              onClick={() => setShowConfig((v) => !v)}
            >
              <Settings2 size={13} />
              <span>
                {isConfigured ? 'Supabase Realtime Configured' : 'Configure Supabase Realtime'}
              </span>
            </button>

            {showConfig && (
              <form className="conn-config-form" onSubmit={handleSaveConfig}>
                <label className="studio-field">
                  <span>Supabase Project URL</span>
                  <input
                    type="url"
                    value={draftUrl}
                    onChange={(e) => setDraftUrl(e.target.value)}
                    placeholder="https://xxxx.supabase.co"
                    required
                  />
                </label>
                <label className="studio-field">
                  <span>Supabase Anon Public Key</span>
                  <input
                    type="text"
                    value={draftKey}
                    onChange={(e) => setDraftKey(e.target.value)}
                    placeholder="eyJhbGciOi..."
                    required
                  />
                </label>
                <div className="conn-config-footer">
                  <span className="studio-count">Saved locally (or set VITE_SUPABASE_* env vars)</span>
                  <button type="submit" className="studio-btn-primary">
                    Save Keys
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
