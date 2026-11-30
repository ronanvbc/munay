import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    // The API (and its event stream) runs as a separate Node process in development.
    proxy: { '/api': { target: 'http://127.0.0.1:5174', changeOrigin: false } },
  },
});
