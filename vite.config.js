import { defineConfig } from 'vite';
export default defineConfig({
  base: './',
  server: { host: true, port: 5173, open: true },
  preview: { host: true, port: 5173, open: true },
  build: { chunkSizeWarningLimit: 2000 },
});
