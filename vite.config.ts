import { defineConfig } from 'vite';

// Ścieżki względne: build działa też w podkatalogu (np. GitHub Pages).
export default defineConfig({ base: './', build: { chunkSizeWarningLimit: 900 } });
