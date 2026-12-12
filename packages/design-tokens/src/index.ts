/**
 * @rafiq/design-tokens — one visual identity for mobile, web and admin.
 * Values originate from apps/mobile/src/theme.ts (foundation PR #2).
 */

export const colors = {
  bg: '#FAF7EE',
  paper: '#FFFFFF',
  ink: '#173B30',
  muted: '#596B61',
  green: '#164638',
  greenSoft: '#E4ECE6',
  gold: '#E9D5A7',
  goldDeep: '#9A7B34',
  line: '#DCE3D8',
  danger: '#A12B2B',
  dangerSoft: '#F7E3E3',
  warn: '#8A5A00',
  warnSoft: '#FFF2D6',
  onGreen: '#F1F2E9',
} as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, xxxl: 32 } as const;
export const radius = { sm: 8, md: 12, lg: 16, xl: 20, pill: 999 } as const;

export const typography = {
  /** Web: loaded from Google Fonts; mobile falls back to the system Arabic font. */
  family: "'IBM Plex Sans Arabic', 'Noto Naskh Arabic', system-ui, sans-serif",
  /** Web: bundled @font-face 'Rafiq Quran'; Android: embedded 'AmiriQuran-Regular'. */
  quranFamily: "'Rafiq Quran', 'Amiri Quran', serif",
  quranFamilyAndroid: 'AmiriQuran-Regular',
  size: { caption: 13, body: 15, title: 18, h2: 22, h1: 28, display: 32 },
  weight: { regular: '400', semibold: '600', bold: '700' },
} as const;

export const direction = 'rtl' as const;
export const locale = 'ar' as const;

export type ColorToken = keyof typeof colors;

/** CSS custom properties for the web portals (injected into :root). */
export function toCssVariables(): string {
  const lines: string[] = [];
  for (const [k, v] of Object.entries(colors)) lines.push(`--rafiq-${k}: ${v};`);
  for (const [k, v] of Object.entries(spacing)) lines.push(`--rafiq-space-${k}: ${v}px;`);
  for (const [k, v] of Object.entries(radius)) lines.push(`--rafiq-radius-${k}: ${v}px;`);
  lines.push(`--rafiq-font: ${typography.family};`);
  lines.push(`--rafiq-font-quran: ${typography.quranFamily};`);
  return `:root{${lines.join('')}}`;
}
