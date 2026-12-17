import type { IncomingMessage, ServerResponse } from 'node:http';

export interface AuthContext {
  userId: string;
  sessionId?: string;
}

function getBearerToken(req: IncomingMessage): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

function sendJson(res: ServerResponse, statusCode: number, body: Record<string, unknown>) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

export async function verifyClerkRequest(req: IncomingMessage): Promise<AuthContext | null> {
  const secretKey = process.env.CLERK_SECRET_KEY;
  if (!secretKey) return null;

  const token = getBearerToken(req);
  if (!token) return null;

  try {
    const { verifyToken } = await import('@clerk/backend');
    const payload = await verifyToken(token, { secretKey });
    if (!payload.sub) return null;
    return {
      userId: payload.sub,
      sessionId: typeof payload.sid === 'string' ? payload.sid : undefined,
    };
  } catch {
    return null;
  }
}

/**
 * Protects general /api/* endpoints when CLERK_SECRET_KEY is configured.
 * Allows unauthenticated access only when Clerk is not yet configured on the deployment.
 */
export async function requireApiAuth(
  req: IncomingMessage,
  res: ServerResponse
): Promise<AuthContext | 'unconfigured' | null> {
  if (!process.env.CLERK_SECRET_KEY) {
    return 'unconfigured';
  }
  const auth = await verifyClerkRequest(req);
  if (!auth) {
    sendJson(res, 401, { error: 'Unauthorized — sign in required to access API.' });
    return null;
  }
  return auth;
}

/**
 * Fail-closed protection for /api/admin/* endpoints.
 * Requires CLERK_SECRET_KEY, a valid Clerk session token, and (if set) ADMIN_USER_IDS membership.
 */
export async function requireAdminAuth(
  req: IncomingMessage,
  res: ServerResponse
): Promise<AuthContext | null> {
  if (!process.env.CLERK_SECRET_KEY) {
    sendJson(res, 503, {
      error: 'Admin routes are locked until CLERK_SECRET_KEY is configured on the server.',
    });
    return null;
  }

  const auth = await verifyClerkRequest(req);
  if (!auth) {
    sendJson(res, 401, { error: 'Unauthorized — valid Clerk session required.' });
    return null;
  }

  const allowListRaw = process.env.ADMIN_USER_IDS?.trim();
  const allowed = allowListRaw
    ? allowListRaw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    : [];

  // Fail-closed: never allow arbitrary signed-in users when ADMIN_USER_IDS is unset
  if (allowed.length === 0) {
    sendJson(res, 503, {
      error: 'Admin routes are locked until ADMIN_USER_IDS is configured on the server.',
    });
    return null;
  }

  if (!allowed.includes(auth.userId)) {
    sendJson(res, 403, { error: 'Forbidden — user is not in ADMIN_USER_IDS.' });
    return null;
  }

  return auth;
}

export function requireGetMethod(req: IncomingMessage, res: ServerResponse): boolean {
  const method = (req.method ?? 'GET').toUpperCase();
  if (method === 'GET') return true;
  res.setHeader('Allow', 'GET');
  sendJson(res, 405, { error: 'Method not allowed.' });
  return false;
}

export function sanitizeHttpsUrl(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return fallback;
  try {
    const u = new URL(trimmed);
    if (u.protocol === 'https:') return u.toString();
  } catch {
    // invalid URL
  }
  return fallback;
}
