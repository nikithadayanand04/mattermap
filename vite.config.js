import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// In development, /api is proxied to the FastAPI server (backend/). Without it the site runs in-browser.
export default defineConfig({
  plugins: [react()],
  base: './',
  server: { proxy: { '/api': { target: process.env.MATTERMAP_API || 'http://127.0.0.1:8000', changeOrigin: true } } },
});
