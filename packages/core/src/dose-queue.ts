import { AppError } from './errors';

/** A dose ticked on the parent's phone that the server has not confirmed yet. */
export interface PendingDose {
  clientId: string;
  reminderId: string;
  scheduledFor: string; // ISO instant of the occurrence
}

export interface PendingDoseStore {
  list(): Promise<PendingDose[]>;
  put(item: PendingDose): Promise<void>;
  remove(clientId: string): Promise<void>;
}

export interface DoseFlushResult {
  sent: string[];
  dropped: { clientId: string; error: AppError }[];
  remaining: number;
}

/**
 * Offline-first dose ticks, like CheckinQueue: saved before any network call, sent in order,
 * retried on network failure. record_dose is idempotent on clientId, so resending is safe.
 */
export class DoseQueue {
  private flushing: Promise<DoseFlushResult> | null = null;

  constructor(
    private readonly store: PendingDoseStore,
    private readonly send: (item: PendingDose) => Promise<string>,
    private readonly newId: () => string,
  ) {}

  async enqueue(reminderId: string, scheduledFor: Date): Promise<PendingDose> {
    const item = { clientId: this.newId(), reminderId, scheduledFor: scheduledFor.toISOString() };
    await this.store.put(item);
    return item;
  }

  /** Ticks waiting to be sent, so the parent's list can show them as done right away. */
  pending(): Promise<PendingDose[]> {
    return this.store.list();
  }

  flush(): Promise<DoseFlushResult> {
    this.flushing ??= this.run().finally(() => {
      this.flushing = null;
    });
    return this.flushing;
  }

  private async run(): Promise<DoseFlushResult> {
    const result: DoseFlushResult = { sent: [], dropped: [], remaining: 0 };
    const items = await this.store.list();
    for (const [index, item] of items.entries()) {
      try {
        await this.send(item);
        await this.store.remove(item.clientId);
        result.sent.push(item.clientId);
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

export class MemoryDoseStore implements PendingDoseStore {
  private readonly items = new Map<string, PendingDose>();
  list(): Promise<PendingDose[]> {
    return Promise.resolve([...this.items.values()]);
  }
  put(item: PendingDose): Promise<void> {
    this.items.set(item.clientId, item);
    return Promise.resolve();
  }
  remove(clientId: string): Promise<void> {
    this.items.delete(clientId);
    return Promise.resolve();
  }
}
