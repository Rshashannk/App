import 'expo-sqlite/localStorage/install';
import { locale as localeSchema, type Locale } from '@family-checkin/contracts';
import { en } from './i18n/en';
import { hi } from './i18n/hi';
import { es } from './i18n/es';
import { te } from './i18n/te';
import type { Strings } from './i18n/types';
import { localeFromTag } from './i18n/locale';

export { localeFromTag };

/** One catalogue per app language. `Record<Locale, Strings>` makes a missing locale or key a type error. */
export const CATALOGS: Record<Locale, Strings> = { en, hi, es, te };
export const LOCALES: readonly Locale[] = ['en', 'hi', 'es', 'te'];

const STORAGE_KEY = 'app.language';

/**
 * The live catalogue. Screens import `t` and read it during render; `setLanguage` swaps its
 * contents and App re-renders the tree (keyed by language), so every screen updates at once.
 */
export const t: Strings = { ...en };
let current: Locale = 'en';

export function currentLanguage(): Locale {
  return current;
}

export function setLanguage(next: Locale): void {
  current = next;
  Object.assign(t, CATALOGS[next]);
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // Storage is a convenience; the server copy (profiles.locale) is the source for pushes.
  }
}

/** Saved choice first, then the phone's language. Called once at start-up. */
export function initLanguage(): Locale {
  let saved: string | null;
  try {
    saved = localStorage.getItem(STORAGE_KEY);
  } catch {
    saved = null;
  }
  const parsed = localeSchema.safeParse(saved);
  const lang = parsed.success
    ? parsed.data
    : localeFromTag(Intl.DateTimeFormat().resolvedOptions().locale);
  current = lang;
  Object.assign(t, CATALOGS[lang]);
  return lang;
}
