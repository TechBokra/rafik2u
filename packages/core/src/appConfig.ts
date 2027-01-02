/** App settings managed from the web admin dashboard (0.7.2), stored at config/app (public read, admin write). */
export interface AppConfig {
  announcement: { active: boolean; text: string; tone: 'info' | 'warn' };
  features: { surpriseQuiz: boolean; inspire: boolean; liveText: boolean };
}
export const DEFAULT_APP_CONFIG: AppConfig = { announcement: { active: false, text: '', tone: 'info' }, features: { surpriseQuiz: true, inspire: true, liveText: true } };
export const APP_FEATURES_AR: Record<keyof AppConfig['features'], { title: string; sub: string }> = {
  surpriseQuiz: { title: 'السؤال المفاجئ', sub: 'إشعار وبطاقة يومية بثلاثة أسئلة من المحفوظ' },
  inspire: { title: 'آية وحكمة اليوم', sub: 'الإشعار اليومي وبطاقة الصفحة الرئيسية' },
  liveText: { title: 'التسميع بالكتابة (تجريبي)', sub: 'التعرّف على الصوت على الجهاز فقط' },
};
/** Read a stored document defensively: anything unexpected falls back to the defaults. */
export function parseAppConfig(d: unknown): AppConfig {
  const o = (d && typeof d === 'object' ? d : {}) as Record<string, unknown>;
  const a = (o.announcement && typeof o.announcement === 'object' ? o.announcement : {}) as Record<string, unknown>;
  const f = (o.features && typeof o.features === 'object' ? o.features : {}) as Record<string, unknown>;
  const b = (v: unknown, def: boolean) => typeof v === 'boolean' ? v : def;
  return {
    announcement: { active: b(a.active, false), text: typeof a.text === 'string' ? a.text.slice(0, 400) : '', tone: a.tone === 'warn' ? 'warn' : 'info' },
    features: { surpriseQuiz: b(f.surpriseQuiz, true), inspire: b(f.inspire, true), liveText: b(f.liveText, true) },
  };
}
export const APP_CONFIG_PATH = 'config/app';
