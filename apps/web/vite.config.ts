import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const pkg = (p: string) => fileURLToPath(new URL(`../../packages/${p}`, import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@rafiq/core': pkg('core/src/index.ts'),
      '@rafiq/shared-types': pkg('shared-types/src/index.ts'),
      '@rafiq/design-tokens': pkg('design-tokens/src/index.ts'),
      '@rafiq/web-shared': pkg('web-shared/src/index.ts'),
      '@rafiq/quran-text/data': pkg('quran-text/data/quran-hafs.json'),
      '@rafiq/quran-text/pause-marks': pkg('quran-text/data/pause-marks.json'),
      '@rafiq/quran-text/content-meta': pkg('quran-text/data/content-meta.json'),
      '@rafiq/quran-text/tafsir-mukhtasar': pkg('quran-text/data/tafsir-mukhtasar.json'),
      '@rafiq/quran-text/tafsir-wajiz': pkg('quran-text/data/tafsir-wajiz.json'),
      '@rafiq/quran-text/mutashabihat': pkg('quran-text/sources/qul-mutashabihat.json'),
      '@rafiq/quran-text/similar': pkg('quran-text/sources/qul-similar-ayah.json'),
      '@rafiq/quran-text': pkg('quran-text/src/index.ts'),
    },
    // Shared packages live outside this app; resolve their bare imports from this app's node_modules.
    dedupe: ['react', 'react-dom', 'firebase'],
  },
  server: { fs: { allow: ['../..'] } },
  build: { sourcemap: false, target: 'es2022' },
});
