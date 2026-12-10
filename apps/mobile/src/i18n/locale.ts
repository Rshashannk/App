import { locale as localeSchema, type Locale } from '@family-checkin/contracts';

/** Maps a BCP 47 tag such as "hi-IN" or "es-419" to an app language, else English. */
export function localeFromTag(tag: string | undefined): Locale {
  const base = (tag ?? '').toLowerCase().split(/[-_]/)[0];
  const parsed = localeSchema.safeParse(base);
  return parsed.success ? parsed.data : 'en';
}
