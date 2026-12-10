/**
 * Time display across two homes (issue #9): the parent's clock first, the viewer's alongside when
 * it differs. Pure functions on top of Intl, so they behave the same in tests and on phones.
 */

export function formatClock(at: Date, timeZone: string, locale = 'en'): string {
  return new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit', timeZone }).format(
    at,
  );
}

function offsetAt(at: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(at);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'));
  return Math.round((asUtc - Math.floor(at.getTime() / 60_000) * 60_000) / 60_000);
}

export interface DualTime {
  /** The time on the parent's clock. */
  parent: string;
  /** The viewer's clock, or null when both clocks show the same time. */
  viewer: string | null;
}

export function dualTime(
  at: Date,
  parentZone: string,
  viewerZone: string,
  locale = 'en',
): DualTime {
  const parent = formatClock(at, parentZone, locale);
  const same = offsetAt(at, parentZone) === offsetAt(at, viewerZone);
  return { parent, viewer: same ? null : formatClock(at, viewerZone, locale) };
}

export type Age =
  | { unit: 'now' }
  | { unit: 'minutes'; n: number }
  | { unit: 'hours'; n: number }
  | { unit: 'days'; n: number };

/** How long ago, in the largest whole unit: under a minute is "now". */
export function ageOf(at: Date, now: Date): Age {
  const minutes = Math.max(0, Math.floor((now.getTime() - at.getTime()) / 60_000));
  if (minutes < 1) return { unit: 'now' };
  if (minutes < 60) return { unit: 'minutes', n: minutes };
  if (minutes < 48 * 60) return { unit: 'hours', n: Math.floor(minutes / 60) };
  return { unit: 'days', n: Math.floor(minutes / 1440) };
}

/** A phone silent this long is worth a gentle note to the family. */
export const STALE_AFTER_HOURS = 24;
export const LOW_BATTERY = 0.2;

export interface DeviceHealth {
  stale: boolean;
  lowBattery: boolean;
}

export function deviceHealth(lastSeenAt: Date, battery: number | null, now: Date): DeviceHealth {
  return {
    stale: now.getTime() - lastSeenAt.getTime() > STALE_AFTER_HOURS * 3_600_000,
    lowBattery: battery !== null && battery < LOW_BATTERY,
  };
}
