import { describe, expect, it } from 'vitest';
import { en } from '../src/i18n/en';
import { hi } from '../src/i18n/hi';
import { es } from '../src/i18n/es';
import { te } from '../src/i18n/te';
import { localeFromTag } from '../src/i18n/locale';
import type { Strings } from '../src/i18n/types';
import { colors, contrast, tones, type Tone } from '../src/theme';

const catalogs: Record<string, Strings> = { hi, es, te };

/** Flattens a catalogue to path → value, calling functions with sample arguments. */
function flatten(obj: object, prefix = ''): Map<string, string> {
  const out = new Map<string, string>();
  for (const [key, value] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') out.set(path, value);
    else if (typeof value === 'function') {
      out.set(path, String(value('⟦A⟧', '⟦B⟧')));
      out.set(`${path}#arity`, String(value.length));
    } else if (Array.isArray(value)) value.forEach((v, i) => out.set(`${path}.${i}`, String(v)));
    else if (value && typeof value === 'object')
      flatten(value, path).forEach((v, k) => out.set(k, v));
  }
  return out;
}

const source = flatten(en);

describe.each(Object.entries(catalogs))('%s catalogue', (_lang, catalog) => {
  const flat = flatten(catalog);

  it('has exactly the English keys (a missing or extra key fails CI)', () => {
    expect([...flat.keys()].sort()).toEqual([...source.keys()].sort());
  });

  it('has no empty strings', () => {
    for (const [key, value] of flat) expect(value.trim(), key).not.toBe('');
  });

  it('keeps every placeholder (names, times, numbers)', () => {
    for (const [key, value] of source) {
      if (key.endsWith('#arity')) continue;
      for (const sample of ['⟦A⟧', '⟦B⟧']) {
        if (value.includes(sample)) expect(flat.get(key), key).toContain(sample);
      }
    }
  });

  it('is not just English copied over', () => {
    const same = [...flat].filter(
      ([k, v]) => !k.endsWith('#arity') && v === source.get(k) && /[a-z]{4}/i.test(v),
    );
    // Brand name and language names are the same in every language.
    const allowed = /^(welcomeTitle|voiceLanguages)/;
    expect(same.map(([k]) => k).filter((k) => !allowed.test(k))).toEqual([]);
  });
});

describe('language detection', () => {
  it.each([
    ['hi-IN', 'hi'],
    ['te-IN', 'te'],
    ['es-419', 'es'],
    ['es_US', 'es'],
    ['en-US', 'en'],
    ['fr-FR', 'en'],
    [undefined, 'en'],
  ] as const)('%s → %s', (tag, want) => {
    expect(localeFromTag(tag)).toBe(want);
  });
});

describe('colour contrast (WCAG AA, 4.5:1 for text)', () => {
  const textOn: [string, string, string][] = [];
  for (const [surfaceName, surface] of [
    ['canvas', colors.bg],
    ['card', colors.surface],
  ] as const) {
    for (const [name, fg] of [
      ['text', colors.text],
      ['muted', colors.muted],
      ['primary', colors.primary],
      ['ok', colors.ok],
      ['warn', colors.warn],
      ['error', colors.error],
    ] as const)
      textOn.push([`${name} on ${surfaceName}`, fg, surface]);
  }
  for (const tone of Object.keys(tones) as Tone[]) {
    textOn.push([`${tone} text on its soft panel`, tones[tone].fg, tones[tone].bg]);
    textOn.push([`body text on the ${tone} panel`, colors.text, tones[tone].bg]);
  }
  textOn.push(
    ['button label', colors.onPrimary, colors.primary],
    ['pressed button label', colors.onPrimary, colors.primaryPressed],
    ['big button label', colors.onPrimary, colors.ok],
    ['pressed big button label', colors.onPrimary, colors.okPressed],
    ['outlined button pressed', colors.primary, colors.primarySoft],
  );
  it.each(textOn)('%s', (_name, fg, bg) => {
    expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });
  it.each([
    ['input border on card', colors.border, colors.surface],
    ['input border on canvas', colors.border, colors.bg],
  ])('%s reaches 3:1 (non-text UI)', (_name, fg, bg) => {
    expect(contrast(fg, bg)).toBeGreaterThanOrEqual(3);
  });
});
