// Design tokens. The rules behind them are in design-system/family-check-in/MASTER.md.
// Every text colour is at least 4.5:1 on each surface it is used on (WCAG AA), and every
// control boundary or meaningful icon at least 3:1; test/i18n.test.ts checks both in CI.
export const colors = {
  /** The screen canvas: a soft blue-grey so white cards stand out without heavy shadows. */
  bg: '#F3F6FA',
  surface: '#FFFFFF',
  text: '#172033',
  muted: '#4A5468',
  primary: '#1F5FBF',
  primaryPressed: '#174A96',
  primarySoft: '#E4EDFB',
  onPrimary: '#FFFFFF',
  ok: '#1B7A3A',
  okPressed: '#14602D',
  okSoft: '#E2F3E7',
  warn: '#8A4B00',
  warnSoft: '#FFF1D9',
  error: '#B3261E',
  errorSoft: '#FBE8E6',
  /** Input and outlined-button borders (non-text, 3:1). */
  border: '#7D8799',
  /** Card edges and dividers: decorative only, never the only cue. */
  hairline: '#DCE2EA',
};

/** Normal screens, and the larger set used on every parent screen (PRD: usable without help). */
export const sizes = {
  normal: {
    body: 18,
    line: 26,
    small: 16,
    label: 16,
    button: 18,
    input: 20,
    title: 28,
    target: 56,
  },
  large: { body: 22, line: 32, small: 19, label: 20, button: 22, input: 24, title: 32, target: 64 },
};

/** 4 dp rhythm. */
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 };
export const radius = { sm: 10, md: 16, lg: 24, pill: 999 };
export const iconSize = { sm: 20, md: 24, lg: 32, xl: 56 };

/** Atkinson Hyperlegible: designed for low-vision readers. Latin scripts only. */
export const fonts = {
  regular: 'AtkinsonHyperlegible_400Regular',
  bold: 'AtkinsonHyperlegible_700Bold',
};

export type Tone = 'ok' | 'warn' | 'error' | 'info';
export const tones: Record<Tone, { fg: string; bg: string }> = {
  ok: { fg: colors.ok, bg: colors.okSoft },
  warn: { fg: colors.warn, bg: colors.warnSoft },
  error: { fg: colors.error, bg: colors.errorSoft },
  info: { fg: colors.primary, bg: colors.primarySoft },
};

/** WCAG relative luminance contrast ratio of two #RRGGBB colours. */
export function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r = 0, g = 0, bl = 0] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
}
