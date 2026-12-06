import type { Locale } from '@family-checkin/contracts';

export function deviceTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** Slice 1 is English only; slice 4 maps the device language to en, hi, es or te. */
export function appLocale(): Locale {
  return 'en';
}

export function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}
