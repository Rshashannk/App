import type { Locale } from '@family-checkin/contracts';
import { currentLanguage } from '../strings';

export function deviceTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** The language this person picked (or their phone's language): en, hi, es or te. */
export function appLocale(): Locale {
  return currentLanguage();
}

export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString(currentLanguage(), {
    hour: 'numeric',
    minute: '2-digit',
  });
}
