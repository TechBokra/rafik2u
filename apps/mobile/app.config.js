const fs = require('node:fs');
const path = require('node:path');

module.exports = () => {
  const mode = process.env.EXPO_PUBLIC_RAFIQ_FIREBASE_MODE || 'preview';
  if (!['preview', 'emulator'].includes(mode)) throw new Error('Foundation supports preview or emulator mode only.');
  const emulator = mode === 'emulator';
  const pkg = 'com.techbokra.rafiq.dev';
  const googleFile = './google-services.json';
  if (emulator) {
    const full = path.join(__dirname, googleFile);
    if (!fs.existsSync(full)) throw new Error('Copy google-services.emulator.example.json to google-services.json.');
    const config = JSON.parse(fs.readFileSync(full, 'utf8'));
    if (config.project_info?.project_id !== 'demo-rafiq') throw new Error('Only demo-rafiq emulator configuration is supported.');
    if (!config.client?.some(c => c.client_info?.android_client_info?.package_name === pkg)) {
      throw new Error('Firebase Android registration must match ' + pkg);
    }
  }
  return {
    name: 'رفيق DEV',
    slug: 'rafiq-dev',
    version: '0.1.0',
    orientation: 'portrait',
    userInterfaceStyle: 'light',
    android: { package: pkg, ...(emulator ? { googleServicesFile: googleFile } : {}) },
    ios: { bundleIdentifier: pkg },
    plugins: [
      'expo-dev-client',
      ['expo-audio', { microphonePermission: 'يسمح رفيق بالتسجيل عند طلبك لاختبار التسميع.', enableBackgroundRecording: false, enableBackgroundPlayback: false }],
      ['expo-localization', { supportedLocales: { android: ['ar'], ios: ['ar'] } }],
      ...(emulator ? ['@react-native-firebase/app', '@react-native-firebase/auth', './plugins/withKotlinMetadataCompat'] : [])
    ],
    extra: { supportsRTL: true, forcesRTL: true }
  };
};
