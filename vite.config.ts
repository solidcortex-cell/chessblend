import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Two builds share this file.
 * - The website (default): one small file per screen, fonts and photos kept
 *   separate so the browser can cache them.
 * - "--mode standalone": everything in one script and one stylesheet, which
 *   scripts/make-standalone.mjs turns into a single HTML file.
 */
export default defineConfig(({ mode }) => {
  const standalone = mode === 'standalone';
  return {
    base: './',
    plugins: [react()],
    publicDir: standalone ? false : 'public',
    build: {
      target: 'es2022',
      outDir: standalone ? 'dist-standalone' : 'dist',
      chunkSizeWarningLimit: 2500,
      cssCodeSplit: !standalone,
      ...(standalone ? { assetsInlineLimit: 10_000_000, rolldownOptions: { output: { codeSplitting: false } } } : {}),
    },
  };
});
