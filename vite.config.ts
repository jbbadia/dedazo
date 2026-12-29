import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  root: 'client',
  // GitHub Pages publica en /dedazo/; en el servidor propio, en la raíz.
  base: process.env.BASE_PATH || '/',
  plugins: [react()],
  build: { outDir: 'dist', emptyOutDir: true, assetsInlineLimit: 0 },
  server: {
    host: true,
    port: 5173,
    fs: { allow: ['..'] },
    proxy: { '/socket.io': { target: `http://localhost:${process.env.PORT || 3000}`, ws: true } },
  },
});
