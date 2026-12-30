import { defineConfig, loadEnv, type PluginOption } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Two builds share this file.
 * - The website (default): one small file per screen, fonts and photos kept
 *   separate so the browser can cache them.
 * - "--mode standalone": everything in one script and one stylesheet, which
 *   scripts/make-standalone.mjs turns into a single HTML file.
 *
 * With a WEGLOT_API_KEY in the environment, the website also gets the languages
 * of that Weglot project. The one-file version does not: its translations are
 * separate files, which a page opened from disk cannot load.
 */
async function weglot(mode: string): Promise<PluginOption[]> {
  const { WEGLOT_API_KEY } = loadEnv(mode, '.', '');
  if (!WEGLOT_API_KEY || mode === 'standalone' || mode === 'test') return [];
  const { weglotPlugin } = await import('@weglot/translate-react/vite');
  return [weglotPlugin({ apiKey: WEGLOT_API_KEY, sourceRoot: 'src' })];
}

export default defineConfig(async ({ mode }) => {
  const standalone = mode === 'standalone';
  return {
    base: './',
    plugins: [react(), ...(await weglot(mode))],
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
