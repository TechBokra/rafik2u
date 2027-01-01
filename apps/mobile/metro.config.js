// Lets Metro resolve the shared monorepo packages without a root workspace,
// so the legacy root package.json and bun.lock stay untouched.
const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const root = path.resolve(__dirname, '../..');
const config = getDefaultConfig(__dirname);
const shared = {
  '@rafiq/core': path.join(root, 'packages/core/src/index.ts'),
  '@rafiq/shared-types': path.join(root, 'packages/shared-types/src/index.ts'),
  '@rafiq/design-tokens': path.join(root, 'packages/design-tokens/src/index.ts'),
  '@rafiq/quran-text': path.join(root, 'packages/quran-text/src/index.ts'),
  '@rafiq/quran-text/data': path.join(root, 'packages/quran-text/data/quran-hafs.json'),
  '@rafiq/quran-text/pause-marks': path.join(root, 'packages/quran-text/data/pause-marks.json'),
  '@rafiq/quran-text/content-meta': path.join(root, 'packages/quran-text/data/content-meta.json'),
  '@rafiq/quran-text/tafsir-mukhtasar': path.join(root, 'packages/quran-text/data/tafsir-mukhtasar.json'),
  '@rafiq/quran-text/tafsir-wajiz': path.join(root, 'packages/quran-text/data/tafsir-wajiz.json'),
  '@rafiq/quran-text/mutashabihat': path.join(root, 'packages/quran-text/sources/qul-mutashabihat.json'),
  '@rafiq/quran-text/similar': path.join(root, 'packages/quran-text/sources/qul-similar-ayah.json'),
};
config.watchFolders = [path.join(root, 'packages')];
const upstream = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (shared[moduleName]) return { type: 'sourceFile', filePath: shared[moduleName] };
  return upstream ? upstream(context, moduleName, platform) : context.resolveRequest(context, moduleName, platform);
};
config.resolver.nodeModulesPaths = [path.join(__dirname, 'node_modules')];
module.exports = config;
