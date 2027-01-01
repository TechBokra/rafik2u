import path from 'node:path';
import { defineConfig } from 'vitest/config';

const root = path.resolve(__dirname, '../..');
const stub = path.resolve(__dirname, 'test/stubs/native.tsx');
// Unit tests for screen logic. Native modules are replaced by stubs; shared packages resolve to source like Metro does.
export default defineConfig({
  resolve: {
    alias: {
      '@rafiq/core': path.join(root, 'packages/core/src/index.ts'),
      '@rafiq/quran-text/data': path.join(root, 'packages/quran-text/data/quran-hafs.json'),
      '@rafiq/quran-text/pause-marks': path.join(root, 'packages/quran-text/data/pause-marks.json'),
      '@rafiq/quran-text/content-meta': path.join(root, 'packages/quran-text/data/content-meta.json'),
      '@rafiq/quran-text/tafsir-mukhtasar': path.join(root, 'packages/quran-text/data/tafsir-mukhtasar.json'),
      '@rafiq/quran-text/tafsir-wajiz': path.join(root, 'packages/quran-text/data/tafsir-wajiz.json'),
      '@rafiq/quran-text/mutashabihat': path.join(root, 'packages/quran-text/sources/qul-mutashabihat.json'),
      '@rafiq/quran-text/similar': path.join(root, 'packages/quran-text/sources/qul-similar-ayah.json'),
      '@rafiq/quran-text': path.join(root, 'packages/quran-text/src/index.ts'),
      'react-native': stub,
      '@react-native-firebase/firestore': stub,
      'expo-audio': stub,
      'expo-notifications': stub,
      'expo-speech-recognition': stub,
    },
  },
  test: { include: ['test/**/*.test.tsx'], environment: 'node' },
});
