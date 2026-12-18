import { defineConfig } from 'vite';

// Served from https://<user>.github.io/marina-guardian/ on GitHub Pages.
export default defineConfig({
  base: '/marina-guardian/',
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 2200,
  },
});
