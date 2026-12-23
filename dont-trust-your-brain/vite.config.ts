import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { sitePages } from './site/plugin';

// Vite configuration.
// Phaser is only imported by the lazily-loaded Game page, so Vite splits it
// into its own chunk that is fetched when the player first starts a round.
export default defineConfig({
  plugins: [react(), sitePages()],
  base: './',
  // In development the frontend calls /api on its own origin and Vite forwards it to the
  // backend, so the refresh-token cookie works without any CORS setup.
  server: {
    proxy: { '/api': { target: process.env.VITE_API_PROXY ?? 'http://localhost:3001', changeOrigin: false } },
  },
  preview: {
    proxy: { '/api': { target: process.env.VITE_API_PROXY ?? 'http://localhost:3001', changeOrigin: false } },
  },
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 1600,
  },
});
