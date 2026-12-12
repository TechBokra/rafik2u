import { toCssVariables } from '@rafiq/design-tokens';
import './styles.css';

export * from './firebase';
export * from './googleAuth';
export * from './session';
export * from './ui';
export * from './studentRepo';
export * from './accountDeletion';
export * from './quran';

/** Injects the shared design tokens as CSS variables once, and sets document RTL. */
export function installRafiqTheme(title: string) {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = 'ar';
  document.documentElement.dir = 'rtl';
  document.title = title;
  if (!document.getElementById('rafiq-tokens')) {
    const el = document.createElement('style');
    el.id = 'rafiq-tokens';
    el.textContent = toCssVariables();
    document.head.prepend(el);
  }
}
export * from './progressView';
