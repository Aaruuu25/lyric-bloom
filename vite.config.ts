import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import youtubeSearchHandler from './api/youtube-search';
import youtubePlaylistHandler from './api/youtube-playlist';
import youtubeRecommendationsHandler from './api/youtube-recommendations';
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
        await youtubeSearchHandler(req, res);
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
