import { SignIn, UserButton } from '@clerk/clerk-react';
import { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, Lock, ShieldCheck, XCircle } from 'lucide-react';
import { useAuthBridge } from '../utils/authBridge';

interface AdminStatusResponse {
  ok: boolean;
  userId: string;
  sessionId: string | null;
  env: {
    clerkConfigured: boolean;
    adminAllowlistActive: boolean;
    youtubeApiKeyConfigured: boolean;
  };
  timestamp: string;
  error?: string;
}

export function AdminPage({ onBack }: { onBack: () => void }) {
  const { clerkEnabled, isSignedIn, userId, getToken } = useAuthBridge();
  const [status, setStatus] = useState<AdminStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!clerkEnabled || !isSignedIn) return;
    let cancelled = false;
    setLoading(true);
    setError(null);

    getToken()
      .then((token) =>
        fetch('/api/admin/status', {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        })
      )
      .then(async (resp) => {
        const data = (await resp.json()) as AdminStatusResponse;
        if (cancelled) return;
        if (!resp.ok) {
          setError(data.error || `HTTP ${resp.status}`);
          setStatus(null);
        } else {
          setStatus(data);
        }
      })
      .catch(() => {
        if (!cancelled) setError('Could not reach /api/admin/status');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [clerkEnabled, isSignedIn, getToken]);

  return (
    <div className="admin-shell">
      <div className="bg-midnight" aria-hidden="true" />
      <div className="bg-vignette" aria-hidden="true" />

      <div className="admin-card">
        <div className="admin-top-row">
          <button type="button" className="studio-btn-ghost" onClick={onBack}>
            <ArrowLeft size={15} />
            <span>Back to Player</span>
          </button>
          {clerkEnabled && isSignedIn && <UserButton />}
        </div>

        <div className="admin-title-row">
          <ShieldCheck size={24} className="admin-shield" />
          <div>
            <h1>Admin &amp; API Protection</h1>
            <p>Protected by Clerk authentication &amp; server-side JWT verification.</p>
          </div>
        </div>

        {!clerkEnabled ? (
          <div className="admin-setup-box">
            <div className="admin-setup-head">
              <Lock size={16} />
              <span>Clerk Keys Required</span>
            </div>
            <p>
              To activate full Clerk sign-in and protect <code>/admin</code> and{' '}
              <code>/api/*</code>, add these environment variables in Vercel (or install Clerk
              from the Vercel Marketplace with <code>vercel integration add clerk</code>):
            </p>
            <ul>
              <li>
                <code>VITE_CLERK_PUBLISHABLE_KEY</code>
              </li>
              <li>
                <code>CLERK_SECRET_KEY</code>
              </li>
              <li>
                <code>ADMIN_USER_IDS</code> *(optional comma-separated Clerk user IDs)*
              </li>
            </ul>
          </div>
        ) : !isSignedIn ? (
          <div className="admin-signin-wrap">
            <SignIn routing="hash" />
          </div>
        ) : (
          <div className="admin-status-grid">
            {loading && <div className="yt-status-msg">Verifying admin session…</div>}
            {error && (
              <div className="yt-status-msg is-error">
                <XCircle size={15} style={{ verticalAlign: '-2px', marginRight: 6 }} />
                {error}
              </div>
            )}
            {status && (
              <>
                <div className="admin-ok-banner">
                  <CheckCircle2 size={16} />
                  <span>Authenticated Admin Session Verified</span>
                </div>

                <div className="admin-kv">
                  <span>Clerk User ID</span>
                  <code>{status.userId || userId}</code>
                </div>
                <div className="admin-kv">
                  <span>Server Clerk Secret</span>
                  <code>{status.env.clerkConfigured ? 'Configured' : 'Missing'}</code>
                </div>
                <div className="admin-kv">
                  <span>Admin Allowlist (ADMIN_USER_IDS)</span>
                  <code>{status.env.adminAllowlistActive ? 'Enforced' : 'Any signed-in user'}</code>
                </div>
                <div className="admin-kv">
                  <span>YouTube Data API Key</span>
                  <code>{status.env.youtubeApiKeyConfigured ? 'Configured' : 'Public fallback'}</code>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
