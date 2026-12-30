import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { weglotPlugin } from '@weglot/translate-react/vite';

export default defineConfig(({ mode }) => {
  const { WEGLOT_API_KEY } = loadEnv(mode, '.', '');

  return {
    base: './',
    plugins: [
      react(),
      ...(WEGLOT_API_KEY && mode !== 'test'
        ? [weglotPlugin({ apiKey: WEGLOT_API_KEY, sourceRoot: 'src' })]
        : []),
    ],
    build: {
      target: 'es2022',
      chunkSizeWarningLimit: 1800,
      // Inline the small legend portraits so the single-file standalone HTML keeps them.
      assetsInlineLimit: 100000,
    },
  };
});
