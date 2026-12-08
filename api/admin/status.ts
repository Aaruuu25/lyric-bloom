import type { IncomingMessage, ServerResponse } from 'node:http';
import { requireAdminAuth } from '../_auth.js';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const auth = await requireAdminAuth(req, res);
  if (!auth) return;

  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(
    JSON.stringify({
      ok: true,
      userId: auth.userId,
      sessionId: auth.sessionId ?? null,
      env: {
        clerkConfigured: Boolean(process.env.CLERK_SECRET_KEY),
        adminAllowlistActive: Boolean(process.env.ADMIN_USER_IDS?.trim()),
        youtubeApiKeyConfigured: Boolean(process.env.YOUTUBE_API_KEY),
      },
      timestamp: new Date().toISOString(),
    })
  );
}
