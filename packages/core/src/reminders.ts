import type { DoseStatus, ReminderKind, ReminderRule } from '@family-checkin/contracts';
import { localDate } from './local-date';

/**
 * Reminder scheduling, pure and deterministic. The parent's phone turns reminder rules into
 * local notifications for a rolling window; the family feed turns them into today's doses.
 *
 * occurrences() must match app_private.reminder_occurrences() in SQL, because the server only
 * accepts a dose tick for an instant the rule really produces. Daylight saving follows Postgres
 * AT TIME ZONE: a wall time inside a spring-forward gap uses the offset from before the change,
 * and an ambiguous fall-back wall time resolves to the later instant.
 */

export interface ReminderLike {
  id: string;
  kind: ReminderKind;
  title: string;
  rule: ReminderRule;
  paused: boolean;
}

const MINUTE = 60_000;
const DAY = 86_400_000;

/** Offset of `timeZone` from UTC at `instant`, in minutes (east positive). */
export function offsetMinutes(instant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(instant);
  const n = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((p) => p.type === type)?.value ?? 0);
  const asUtc = Date.UTC(n('year'), n('month') - 1, n('day'), n('hour'), n('minute'), n('second'));
  return Math.round((asUtc - Math.floor(instant.getTime() / 1000) * 1000) / MINUTE);
}

/** The instant of a wall-clock date and time ("YYYY-MM-DD", "HH:MM") in `timeZone`. */
export function wallTimeToInstant(date: string, time: string, timeZone: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  const guess = Date.UTC(y ?? 0, (m ?? 1) - 1, d ?? 1, hh ?? 0, mm ?? 0);
  const before = offsetMinutes(new Date(guess - DAY), timeZone);
  const after = offsetMinutes(new Date(guess + DAY), timeZone);
  const valid = [...new Set([before, after])]
    .map((off) => guess - off * MINUTE)
    .filter((t) => wallTime(new Date(t), timeZone) === `${date} ${time}`);
  if (valid.length > 0) return new Date(Math.max(...valid)); // overlap: the later instant
  return new Date(guess - before * MINUTE); // gap: the offset from before the change
}

function wallTime(instant: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(instant);
  const g = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((p) => p.type === type)?.value ?? '';
  return `${g('year')}-${g('month')}-${g('day')} ${g('hour')}:${g('minute')}`;
}

function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);
}

/** ISO weekday of a calendar date: 1 = Monday ... 7 = Sunday. */
export function isoWeekday(date: string): number {
  const d = new Date(`${date}T00:00:00Z`).getUTCDay();
  return d === 0 ? 7 : d;
}

/** Does the rule fire on this local calendar date? */
export function firesOn(rule: ReminderRule, date: string): boolean {
  if (date < rule.startDate) return false;
  if (rule.endDate !== null && date > rule.endDate) return false;
  switch (rule.repeat.type) {
    case 'daily':
      return true;
    case 'weekdays':
      return rule.repeat.days.includes(isoWeekday(date));
    case 'interval':
      return daysBetween(rule.startDate, date) % rule.repeat.everyDays === 0;
    case 'once':
      return date === rule.startDate;
  }
}

/** Every instant the rule fires in [from, to), in order. */
export function occurrences(rule: ReminderRule, timeZone: string, from: Date, to: Date): Date[] {
  const out: Date[] = [];
  const last = addDays(localDate(to, timeZone), 1);
  for (let date = addDays(localDate(from, timeZone), -1); date <= last; date = addDays(date, 1)) {
    if (!firesOn(rule, date)) continue;
    for (const time of rule.times) {
      const at = wallTimeToInstant(date, time, timeZone);
      if (at >= from && at < to) out.push(at);
    }
  }
  return out.sort((a, b) => a.getTime() - b.getTime());
}

export interface ScheduledSlot {
  at: Date;
  /** Reminders firing in this minute, merged into one notification. */
  reminders: { id: string; kind: ReminderKind; title: string }[];
}

/** iOS keeps at most 64 pending local notifications per app. */
export const MAX_LOCAL_NOTIFICATIONS = 64;

/**
 * The local notifications the parent's phone should have pending: every active reminder in
 * the next `windowHours`, one notification per minute (same-minute rules merged), soonest
 * first, capped at 64.
 */
export function buildLocalSchedule(
  reminders: readonly ReminderLike[],
  timeZone: string,
  now: Date,
  options: { windowHours?: number; cap?: number } = {},
): ScheduledSlot[] {
  const windowHours = options.windowHours ?? 48;
  const cap = Math.min(options.cap ?? MAX_LOCAL_NOTIFICATIONS, MAX_LOCAL_NOTIFICATIONS);
  const end = new Date(now.getTime() + windowHours * 3_600_000);
  const slots = new Map<number, ScheduledSlot>();
  for (const r of reminders) {
    if (r.paused) continue;
    for (const at of occurrences(r.rule, timeZone, new Date(now.getTime() + 1), end)) {
      const key = Math.floor(at.getTime() / MINUTE) * MINUTE;
      const slot = slots.get(key) ?? { at: new Date(key), reminders: [] };
      slot.reminders.push({ id: r.id, kind: r.kind, title: r.title });
      slots.set(key, slot);
    }
  }
  return [...slots.values()].sort((a, b) => a.at.getTime() - b.at.getTime()).slice(0, cap);
}

/** Text of one merged local notification. Local only: it never leaves the phone. */
export function slotText(slot: ScheduledSlot): { title: string; body: string } {
  const titles = slot.reminders.map((r) => r.title);
  if (titles.length === 1) return { title: titles[0] ?? '', body: '' };
  return { title: `${titles.length} reminders`, body: titles.join(', ') };
}

/** Kinds the parent ticks as done; the others are plain reminders. */
export const TICKABLE_KINDS: readonly ReminderKind[] = [
  'medicine',
  'blood_pressure',
  'sugar',
  'eye_drops',
];

/** Minutes after its time that an unticked medicine dose counts as missed (server engine). */
export const MISSED_AFTER_MINUTES = 120;

export type DoseState = 'taken' | 'missed' | 'pending' | 'upcoming';

export interface DoseEventLike {
  reminderId: string;
  scheduledFor: string; // ISO instant
  status: DoseStatus;
}

export interface DayDose {
  reminderId: string;
  kind: ReminderKind;
  title: string;
  at: Date;
  state: DoseState;
}

/**
 * Today's tickable doses for the feed and the parent's list. taken/missed come from the server;
 * "pending" is due and not ticked yet; "upcoming" is later today.
 */
export function dosesForDay(
  reminders: readonly ReminderLike[],
  events: readonly DoseEventLike[],
  timeZone: string,
  now: Date,
): DayDose[] {
  const today = localDate(now, timeZone);
  const start = wallTimeToInstant(today, '00:00', timeZone);
  const end = wallTimeToInstant(addDays(today, 1), '00:00', timeZone);
  const byKey = new Map(
    events.map((e) => [`${e.reminderId}|${new Date(e.scheduledFor).getTime()}`, e.status]),
  );
  const out: DayDose[] = [];
  for (const r of reminders) {
    if (r.paused || !TICKABLE_KINDS.includes(r.kind)) continue;
    for (const at of occurrences(r.rule, timeZone, start, end)) {
      const recorded = byKey.get(`${r.id}|${at.getTime()}`);
      const state: DoseState =
        recorded === 'taken'
          ? 'taken'
          : recorded === 'missed'
            ? 'missed'
            : at <= now
              ? 'pending'
              : 'upcoming';
      out.push({ reminderId: r.id, kind: r.kind, title: r.title, at, state });
    }
  }
  return out.sort((a, b) => a.at.getTime() - b.at.getTime());
}
