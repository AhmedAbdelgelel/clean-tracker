import { Platform } from 'react-native';

export interface Tone {
  fg: string;
  bg: string;
  border: string;
}

export interface Palette {
  bg: string;
  surface: string;
  /** subtle fill: hover, segmented track, skeleton */
  surfaceAlt: string;
  border: string;
  borderStrong: string;
  ink: string;
  /** form labels (same as ink) */
  label: string;
  text2: string;
  muted: string;
  /** primary button background = ink */
  primary: string;
  onPrimary: string;
  primaryHover: string;
  hover: string;
  /** logo yellow, used only for the brand mark and the active-tab indicator */
  brand: string;
  focus: string;
  done: Tone;
  due: Tone;
  overdue: Tone;
  pending: Tone;
  danger: string;
}

// v3 "door hanger" palette: neutral warm greys + ink; no blue/teal/indigo, no gradients.
export const light: Palette = {
  bg: '#F6F6F4',
  surface: '#FFFFFF',
  surfaceAlt: '#F0EFEB',
  border: '#E4E2DD',
  borderStrong: '#D3D0C9',
  ink: '#16181B',
  label: '#16181B',
  text2: '#5B5E63',
  muted: '#6E7176',
  primary: '#16181B',
  onPrimary: '#FFFFFF',
  primaryHover: '#2B2E33',
  hover: '#F0EFEB',
  brand: '#F5C518',
  focus: 'rgba(22,24,27,0.35)',
  done: { fg: '#15803D', bg: '#EDF7F0', border: '#CFE6D6' },
  due: { fg: '#44474C', bg: '#F0EFEB', border: '#E4E2DD' },
  overdue: { fg: '#B42318', bg: '#FDF0EE', border: '#F3D2CD' },
  pending: { fg: '#A15C07', bg: '#FEF6E6', border: '#F5E2B8' },
  danger: '#B42318',
};

export const dark: Palette = {
  bg: '#0F1012',
  surface: '#17191C',
  surfaceAlt: '#1F2226',
  border: '#2A2D32',
  borderStrong: '#3A3E44',
  ink: '#F2F1EE',
  label: '#F2F1EE',
  text2: '#A9ABAF',
  muted: '#8C8F94',
  primary: '#F2F1EE',
  onPrimary: '#16181B',
  primaryHover: '#DCDBD7',
  hover: '#1F2226',
  brand: '#F5C518',
  focus: 'rgba(242,241,238,0.35)',
  done: { fg: '#6FCF8E', bg: '#15281C', border: '#24402D' },
  due: { fg: '#C9CACD', bg: '#23262A', border: '#33373C' },
  overdue: { fg: '#F28B82', bg: '#2E1A19', border: '#4A2A28' },
  pending: { fg: '#F2B65A', bg: '#2B2214', border: '#463620' },
  danger: '#F28B82',
};

let arabic = false;
/** Called by I18nProvider before children render, so `font.*` always matches the active language. */
export function setArabicFont(v: boolean): void {
  arabic = v;
}
const pick = (en: string, ar: string): string => (arabic ? ar : en);

/** Inter for Latin, IBM Plex Sans Arabic for Arabic. Read at render time. */
export const font = {
  get regular() {
    return pick('Inter_400Regular', 'IBMPlexSansArabic_400Regular');
  },
  get medium() {
    return pick('Inter_500Medium', 'IBMPlexSansArabic_500Medium');
  },
  get semibold() {
    return pick('Inter_600SemiBold', 'IBMPlexSansArabic_600SemiBold');
  },
  get bold() {
    return pick('Inter_700Bold', 'IBMPlexSansArabic_700Bold');
  },
  get extrabold() {
    return pick('Inter_800ExtraBold', 'IBMPlexSansArabic_700Bold');
  },
  mono: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }) as string,
};

export const radius = { card: 12, input: 10, pill: 999 } as const;

/** Mobile type scale (size / line height). */
export const type = {
  title: { fontSize: 22, lineHeight: 28, letterSpacing: -0.44 },
  section: { fontSize: 15, lineHeight: 20 },
  body: { fontSize: 14, lineHeight: 20 },
  meta: { fontSize: 12.5, lineHeight: 16 },
  label: { fontSize: 12.5, lineHeight: 16 },
  button: { fontSize: 14.5 },
  tab: { fontSize: 11 },
} as const;
