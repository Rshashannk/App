// Colours and type sizes. Every text colour is at least 4.5:1 on its background (WCAG AA),
// checked by test/theme.test.ts in CI.
export const colors = {
  bg: '#FFFFFF',
  text: '#1B1B1F',
  muted: '#4A4A55',
  primary: '#1F5FBF',
  ok: '#1E7D3C',
  error: '#B3261E',
  onPrimary: '#FFFFFF',
  border: '#8A8A96',
};

/** Normal screens, and the larger set used on every parent screen (PRD: usable without help). */
export const sizes = {
  normal: { body: 18, line: 26, label: 16, button: 18, input: 20, target: 52 },
  large: { body: 22, line: 32, label: 20, button: 22, input: 24, target: 64 },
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
