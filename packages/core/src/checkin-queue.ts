import type { Mood } from '@family-checkin/contracts';
import { AppError } from './errors';

/** A check-in tapped on the parent's phone that the server has not confirmed yet. */
export interface PendingCheckin {
  clientId: string;
  circleId: string;
  checkedAt: string; // ISO 8601 with offset, the device time of the tap
  mood: Mood | null;
  battery: number | null;
}

/** Durable storage for pending check-ins (SQLite on the phone, memory in tests). */
export interface PendingStore {
  list(): Promise<PendingCheckin[]>;
  put(item: PendingCheckin): Promise<void>;
  remove(clientId: string): Promise<void>;
}

export type SendCheckin = (item: PendingCheckin) => Promise<string>;

export interface FlushResult {
  sent: { clientId: string; checkinId: string }[];
  /** Rejected by the server for good (for example the device was replaced). Not retried. */
  dropped: { clientId: string; error: AppError }[];
  /** Still queued because the network failed. */
  remaining: number;
}

/**
 * Offline-first queue. A tap is written to durable storage before any network call, then sent.
 * The server is idempotent on clientId, so sending the same item twice is always safe.
 */
export class CheckinQueue {
  private flushing: Promise<FlushResult> | null = null;

  constructor(
    private readonly store: PendingStore,
    private readonly send: SendCheckin,
    private readonly newId: () => string,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  async enqueue(input: {
    circleId: string;
    mood?: Mood | null;
    battery?: number | null;
  }): Promise<PendingCheckin> {
    const item: PendingCheckin = {
      clientId: this.newId(),
      circleId: input.circleId,
      checkedAt: this.clock().toISOString(),
      mood: input.mood ?? null,
      battery: input.battery ?? null,
    };
    await this.store.put(item);
    return item;
  }

  /** Sends every pending item in tap order. Concurrent calls share one run. */
  flush(): Promise<FlushResult> {
    this.flushing ??= this.run().finally(() => {
      this.flushing = null;
    });
    return this.flushing;
  }

  private async run(): Promise<FlushResult> {
    const result: FlushResult = { sent: [], dropped: [], remaining: 0 };
    const items = await this.store.list();
    for (const [index, item] of items.entries()) {
      try {
        const checkinId = await this.send(item);
        await this.store.remove(item.clientId);
        result.sent.push({ clientId: item.clientId, checkinId });
      } catch (e) {
        const error = e instanceof AppError ? e : new AppError('unknown', String(e));
        if (error.retryable) {
          result.remaining = items.length - index;
          return result;
        }
        await this.store.remove(item.clientId);
        result.dropped.push({ clientId: item.clientId, error });
      }
    }
    return result;
  }
}

/** In-memory store for tests and for platforms without SQLite. */
export class MemoryPendingStore implements PendingStore {
  private readonly items = new Map<string, PendingCheckin>();
  list(): Promise<PendingCheckin[]> {
    return Promise.resolve(
      [...this.items.values()].sort((a, b) => a.checkedAt.localeCompare(b.checkedAt)),
    );
  }
  put(item: PendingCheckin): Promise<void> {
    this.items.set(item.clientId, item);
    return Promise.resolve();
  }
  remove(clientId: string): Promise<void> {
    this.items.delete(clientId);
    return Promise.resolve();
  }
}
