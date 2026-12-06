import * as SQLite from 'expo-sqlite';
import type { PendingCheckin, PendingStore } from '@family-checkin/core';

interface Row {
  client_id: string;
  circle_id: string;
  checked_at: string;
  mood: PendingCheckin['mood'];
  battery: number | null;
}

/** Durable queue of unsent check-ins: survives the app being killed or the phone restarting. */
export class SqlitePendingStore implements PendingStore {
  private readonly db = SQLite.openDatabaseSync('pending.db');

  constructor() {
    this.db.execSync(`create table if not exists pending_checkins (
      client_id text primary key, circle_id text not null, checked_at text not null,
      mood text, battery real)`);
  }

  async list(): Promise<PendingCheckin[]> {
    const rows = await this.db.getAllAsync<Row>(
      'select * from pending_checkins order by checked_at',
    );
    return rows.map((r) => ({
      clientId: r.client_id,
      circleId: r.circle_id,
      checkedAt: r.checked_at,
      mood: r.mood,
      battery: r.battery,
    }));
  }

  async put(item: PendingCheckin): Promise<void> {
    await this.db.runAsync(
      'insert or replace into pending_checkins values (?, ?, ?, ?, ?)',
      item.clientId,
      item.circleId,
      item.checkedAt,
      item.mood,
      item.battery,
    );
  }

  async remove(clientId: string): Promise<void> {
    await this.db.runAsync('delete from pending_checkins where client_id = ?', clientId);
  }
}
