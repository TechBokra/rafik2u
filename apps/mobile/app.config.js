const fs = require('node:fs');
const path = require('node:path');

module.exports = () => {
  const mode = process.env.EXPO_PUBLIC_RAFIQ_FIREBASE_MODE || 'preview';
  if (!['preview', 'emulator', 'dev'].includes(mode)) throw new Error('Supported modes: preview, emulator, dev.');
  const connected = mode !== 'preview';
  const googleTest = process.env.EXPO_PUBLIC_RAFIQ_GOOGLE_TEST === '1';
  if (googleTest && mode !== 'dev') throw new Error('Google test variant requires dev Firebase.');
  const pkg = googleTest ? 'com.techbokra.rafiq.dev.google' : 'com.techbokra.rafiq.dev';
  const googleFile = './google-services.json';
  if (connected) {
    const full = path.join(__dirname, googleFile);
    if (!fs.existsSync(full)) throw new Error('google-services.json is required for ' + mode + ' mode.');
    const config = JSON.parse(fs.readFileSync(full, 'utf8'));
    const projectId = config.project_info?.project_id || '';
    if (mode === 'emulator' && projectId !== 'demo-rafiq') throw new Error('Emulator mode requires the demo-rafiq configuration.');
    // Dev builds may only target a development project; anything production-like is refused.
    if (mode === 'dev' && (!/^rafiq-dev[a-z0-9-]*$/.test(projectId) || projectId.includes('prod'))) {
      throw new Error('Dev mode requires a rafiq-dev* Firebase project, got "' + projectId + '".');
    }
    if (!config.client?.some(c => c.client_info?.android_client_info?.package_name === pkg)) {
      throw new Error('Firebase Android registration must match ' + pkg);
    }
  }
  return {
    name: googleTest ? 'رفيق - اختبار Google' : 'رفيق',
    slug: googleTest ? 'rafiq-dev-google' : 'rafiq-dev',
    // versionName from package.json; versionCode is a monotonically increasing CI build number.
    version: require('./package.json').version,
    orientation: 'portrait',
    userInterfaceStyle: 'light',
    // Brand assets are rendered from packages/design-tokens/brand (render.py); original artwork.
    icon: './assets/icon.png',
    android: {
      package: pkg, versionCode: Number(process.env.RAFIQ_VERSION_CODE || 1),
      adaptiveIcon: { foregroundImage: './assets/adaptive-icon.png', backgroundColor: '#164638' },
      ...(connected ? { googleServicesFile: googleFile } : {}),
    },
    ios: { bundleIdentifier: pkg },
    plugins: [
      // Development tool: never in a store (production) build.
      ...(process.env.EXPO_PUBLIC_RAFIQ_RELEASE === 'production' ? [] : ['expo-dev-client']),
      ['expo-audio', { microphonePermission: 'يستخدم رفيق الميكروفون لتسجيل تلاوتك عند ضغطك زر التسجيل فقط. التسجيلات تبقى على جهازك ولا تُرفع.', enableBackgroundRecording: false, enableBackgroundPlayback: true }],
      // 0.7.1 experimental live text while reciting (Omar): on-device recognition only; audio is never sent anywhere.
      ['expo-speech-recognition', { microphonePermission: 'يستخدم رفيق الميكروفون لتسجيل تلاوتك أو لعرضها مكتوبة عند ضغطك الزر فقط. الصوت يبقى على جهازك.', speechRecognitionPermission: 'يتعرّف رفيق على تلاوتك على جهازك فقط لعرضها مكتوبة.', androidSpeechServicePackages: ['com.google.android.as', 'com.google.android.googlequicksearchbox'] }],
      // 0.6 local reminders only (no push / FCM).
      ['expo-notifications', { color: '#164638' }],
      ['expo-splash-screen', { image: './assets/splash.png', imageWidth: 220, backgroundColor: '#164638', resizeMode: 'contain' }],
      ['expo-localization', { supportedLocales: { android: ['ar'], ios: ['ar'] } }],
      // Amiri Quran (SIL OFL 1.1) embedded natively; family name on Android = file name.
      ['expo-font', { fonts: ['../../packages/quran-text/fonts/AmiriQuran-Regular.ttf'] }],
      ...(connected ? ['@react-native-firebase/app', '@react-native-firebase/auth', './plugins/withKotlinMetadataCompat'] : []),
      ...(googleTest ? ['@react-native-google-signin/google-signin'] : [])
    ],
    extra: { supportsRTL: true, forcesRTL: true, rafiqMode: mode }
  };
};
