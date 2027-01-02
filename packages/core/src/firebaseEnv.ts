import type { FirebaseMode } from '@rafiq/shared-types';

export interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId: string;
  storageBucket?: string;
  messagingSenderId?: string;
}

export interface ResolvedFirebaseEnv {
  mode: FirebaseMode;
  /** Present for 'emulator' and 'dev'. */
  config?: FirebaseWebConfig;
  emulatorHost?: string;
}

export const DEMO_PROJECT_ID = 'demo-rafiq';
const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '10.0.2.2']);

/**
 * Development projects must be named rafiq-dev*. Anything containing "prod" is rejected,
 * so a misconfigured build can never point the foundation apps at production.
 */
export function isAllowedDevProjectId(projectId: string): boolean {
  return /^rafiq-dev[a-z0-9-]*$/.test(projectId) && !projectId.includes('prod');
}

/**
 * Resolve which Firebase backend an app may talk to, from build-time env vars.
 * Fails closed: unknown or unsafe input falls back to 'demo' (no network).
 */
export function resolveFirebaseEnv(env: Record<string, string | undefined>): ResolvedFirebaseEnv & { warning?: string } {
  const mode = (env.RAFIQ_FIREBASE_MODE ?? 'demo') as FirebaseMode;
  if (mode === 'emulator') {
    const host = env.RAFIQ_EMULATOR_HOST ?? '127.0.0.1';
    if (!LOCAL_HOSTS.has(host)) return { mode: 'demo', warning: 'Emulator host must be local; using demo mode.' };
    return {
      mode,
      emulatorHost: host,
      config: { apiKey: 'demo-key', authDomain: `${DEMO_PROJECT_ID}.firebaseapp.com`, projectId: DEMO_PROJECT_ID, appId: 'demo-app' },
    };
  }
  if (mode === 'dev') {
    const config: FirebaseWebConfig = {
      apiKey: env.RAFIQ_FIREBASE_API_KEY ?? '',
      authDomain: env.RAFIQ_FIREBASE_AUTH_DOMAIN ?? '',
      projectId: env.RAFIQ_FIREBASE_PROJECT_ID ?? '',
      appId: env.RAFIQ_FIREBASE_APP_ID ?? '',
      storageBucket: env.RAFIQ_FIREBASE_STORAGE_BUCKET,
      messagingSenderId: env.RAFIQ_FIREBASE_MESSAGING_SENDER_ID,
    };
    if (!config.apiKey || !config.authDomain || !config.appId) {
      return { mode: 'demo', warning: 'Incomplete dev Firebase config; using demo mode.' };
    }
    if (!isAllowedDevProjectId(config.projectId)) {
      return { mode: 'demo', warning: `Project "${config.projectId}" is not an allowed development project; using demo mode.` };
    }
    return { mode, config };
  }
  return { mode: 'demo' };
}

export const MODE_LABELS_AR: Record<FirebaseMode, string> = {
  demo: 'وضع العرض — بيانات تجريبية محلية، بلا اتصال بخادم',
  emulator: 'محاكي Firebase محلي — بيانات وهمية',
  dev: 'مشروع Firebase للتطوير — بيانات اختبار فقط',
};
