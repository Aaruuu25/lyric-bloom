import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { searchYouTube } from './api/youtube-search';
import youtubePlaylistHandler from './api/youtube-playlist';
import youtubeRecommendationsHandler from './api/youtube-recommendations';
import { requireApiAuth } from './api/_auth';
import adminStatusHandler from './api/admin/status';

function youtubeDevApiPlugin(): Plugin {
  return {
    name: 'youtube-dev-api',
    configureServer(server) {
      server.middlewares.use('/api/admin/status', async (req, res) => {
        await adminStatusHandler(req, res);
      });
      server.middlewares.use('/api/youtube-playlist', async (req, res) => {
        await youtubePlaylistHandler(req, res);
      });
      server.middlewares.use('/api/youtube-recommendations', async (req, res) => {
        await youtubeRecommendationsHandler(req, res);
      });
      server.middlewares.use('/api/youtube-search', async (req, res) => {
        const auth = await requireApiAuth(req, res);
        if (!auth) return;
        const url = new URL(req.url ?? '/', 'http://localhost');
        const q = url.searchParams.get('q') ?? '';
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        if (!q.trim()) {
          res.statusCode = 400;
          res.end(JSON.stringify({ error: 'Missing query parameter q' }));
          return;
        }
        try {
          const items = await searchYouTube(q);
          res.statusCode = 200;
          res.end(JSON.stringify({ items }));
        } catch (err) {
          res.statusCode = 502;
          res.end(
            JSON.stringify({
              error: err instanceof Error ? err.message : 'YouTube search failed',
              items: [],
            })
          );
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), youtubeDevApiPlugin()],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'react-vendor': ['react', 'react-dom'],
          'clerk-vendor': ['@clerk/clerk-react'],
          'supabase-vendor': ['@supabase/supabase-js'],
        },
      },
    },
  },
});
