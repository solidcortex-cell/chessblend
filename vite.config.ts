import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1800,
    // Inline the small legend portraits so the single-file standalone HTML keeps them.
    assetsInlineLimit: 100000,
  },
});
