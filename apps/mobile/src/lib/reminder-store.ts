import * as SQLite from 'expo-sqlite';
import { reminderKind, reminderRule } from '@family-checkin/contracts';
import type { PendingDose, PendingDoseStore, ReminderLike } from '@family-checkin/core';
import { z } from 'zod';

const db = SQLite.openDatabaseSync('reminders.db');
db.execSync(`create table if not exists reminder_cache (
  circle_id text primary key, time_zone text not null, reminders text not null, saved_at text not null);
  create table if not exists pending_doses (
  client_id text primary key, reminder_id text not null, scheduled_for text not null)`);

const cached = z.array(
  z.object({
    id: z.string(),
    kind: reminderKind,
    title: z.string(),
    rule: reminderRule,
    paused: z.boolean(),
  }),
);

export interface CachedReminders {
  timeZone: string;
  reminders: ReminderLike[];
}

/**
 * The parent's reminder rules, kept on the phone so the rolling notification window can be
 * rebuilt offline. Only the parent's own phone holds this copy.
 */
export const reminderCache = {
  save(circleId: string, data: CachedReminders): void {
    db.runSync(
      'insert or replace into reminder_cache values (?, ?, ?, ?)',
      circleId,
      data.timeZone,
      JSON.stringify(data.reminders),
      new Date().toISOString(),
    );
  },
  load(circleId: string): CachedReminders | null {
    const row = db.getFirstSync<{ time_zone: string; reminders: string }>(
      'select time_zone, reminders from reminder_cache where circle_id = ?',
      circleId,
    );
    if (!row) return null;
    const parsed = cached.safeParse(JSON.parse(row.reminders));
    return parsed.success ? { timeZone: row.time_zone, reminders: parsed.data } : null;
  },
  clear(): void {
    db.runSync('delete from reminder_cache');
  },
};

/** Durable queue of unsent dose ticks. */
export class SqliteDoseStore implements PendingDoseStore {
  async list(): Promise<PendingDose[]> {
    const rows = await db.getAllAsync<{
      client_id: string;
      reminder_id: string;
      scheduled_for: string;
    }>('select * from pending_doses order by scheduled_for');
    return rows.map((r) => ({
      clientId: r.client_id,
      reminderId: r.reminder_id,
      scheduledFor: r.scheduled_for,
    }));
  }
  async put(item: PendingDose): Promise<void> {
    await db.runAsync(
      'insert or replace into pending_doses values (?, ?, ?)',
      item.clientId,
      item.reminderId,
      item.scheduledFor,
    );
  }
  async remove(clientId: string): Promise<void> {
    await db.runAsync('delete from pending_doses where client_id = ?', clientId);
  }
}
