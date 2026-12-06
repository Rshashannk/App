import { describe, expect, it } from 'vitest';
import { AppError, CheckinQueue, MemoryPendingStore, type PendingCheckin } from '../../src';

function setup(send: (item: PendingCheckin) => Promise<string>) {
  let n = 0;
  let t = Date.parse('2026-12-08T04:30:00Z');
  const store = new MemoryPendingStore();
  const queue = new CheckinQueue(
    store,
    send,
    () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
    () => new Date((t += 1000)),
  );
  return { store, queue };
}

describe('CheckinQueue', () => {
  it('stores the tap before sending, with device time and a fresh client id', async () => {
    const { store, queue } = setup(() => Promise.resolve('c1'));
    const item = await queue.enqueue({ circleId: 'circle', mood: 'good', battery: 0.5 });
    expect(await store.list()).toEqual([item]);
    expect(item).toEqual({
      clientId: '00000000-0000-4000-8000-000000000001',
      circleId: 'circle',
      checkedAt: '2026-12-08T04:30:01.000Z',
      mood: 'good',
      battery: 0.5,
    });
  });

  it('removes items the server confirmed', async () => {
    const { store, queue } = setup((i) => Promise.resolve(`id-${i.clientId.slice(-1)}`));
    await queue.enqueue({ circleId: 'circle' });
    const result = await queue.flush();
    expect(result).toEqual({
      sent: [{ clientId: '00000000-0000-4000-8000-000000000001', checkinId: 'id-1' }],
      dropped: [],
      remaining: 0,
    });
    expect(await store.list()).toEqual([]);
  });

  it('keeps everything from the first network failure on, in order', async () => {
    let calls = 0;
    const { store, queue } = setup(() => {
      calls += 1;
      return calls === 1 ? Promise.resolve('ok') : Promise.reject(new AppError('network'));
    });
    await queue.enqueue({ circleId: 'a' });
    await queue.enqueue({ circleId: 'b' });
    await queue.enqueue({ circleId: 'c' });
    const result = await queue.flush();
    expect(result.sent).toHaveLength(1);
    expect(result.remaining).toBe(2);
    expect((await store.list()).map((i) => i.circleId)).toEqual(['b', 'c']);
    expect(calls).toBe(2);
  });

  it('retries the same client id after a network failure (server dedupes on it)', async () => {
    const seen: string[] = [];
    let fail = true;
    const { queue } = setup((i) => {
      seen.push(i.clientId);
      if (fail) {
        fail = false;
        return Promise.reject(new AppError('network'));
      }
      return Promise.resolve('ok');
    });
    await queue.enqueue({ circleId: 'a' });
    await queue.flush();
    await queue.flush();
    expect(seen).toEqual([seen[0], seen[0]]);
  });

  it('drops items the server rejects for good, and continues', async () => {
    const { store, queue } = setup((i) =>
      i.circleId === 'old' ? Promise.reject(new AppError('not_allowed')) : Promise.resolve('ok'),
    );
    await queue.enqueue({ circleId: 'old' });
    await queue.enqueue({ circleId: 'new' });
    const result = await queue.flush();
    expect(result.dropped.map((d) => d.error.kind)).toEqual(['not_allowed']);
    expect(result.sent).toHaveLength(1);
    expect(await store.list()).toEqual([]);
  });

  it('treats a non-AppError throw as permanent (unknown), not as a retry loop', async () => {
    const { queue } = setup(() => Promise.reject(new Error('boom')));
    await queue.enqueue({ circleId: 'a' });
    const result = await queue.flush();
    expect(result.dropped[0]?.error.kind).toBe('unknown');
  });

  it('shares one run between concurrent flushes, so nothing is sent twice at once', async () => {
    let calls = 0;
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => (release = r));
    const { queue } = setup(async () => {
      calls += 1;
      await gate;
      return 'ok';
    });
    await queue.enqueue({ circleId: 'a' });
    const first = queue.flush();
    const second = queue.flush();
    release();
    expect(await first).toBe(await second);
    expect(calls).toBe(1);
  });
});
