import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// npm run dev   -> http://localhost:5173 with hot reload; /api calls go to the Python server on :8000
// npm run build -> writes the finished app into ../static, which `python server.py` serves
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': 'http://localhost:' + (process.env.API_PORT || 8000) },
  },
  build: {
    outDir: '../static',
    emptyOutDir: true,
  },
});
