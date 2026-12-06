import { RECEIPT_BATCH, type ExpoClient } from './expo.ts';

export interface ReceiptResult {
  ticketId: string;
  status: 'ok' | 'error' | 'pending';
  error?: string | null;
}

export interface ReceiptDeps {
  due(limit: number): Promise<string[]>;
  complete(results: ReceiptResult[]): Promise<void>;
  expo: ExpoClient;
}

/** Fetches receipts for tickets older than 15 minutes; DeviceNotRegistered kills the token. */
export async function checkReceiptsOnce(
  deps: ReceiptDeps,
): Promise<{ checked: number; dead: number }> {
  const ids = await deps.due(RECEIPT_BATCH);
  if (ids.length === 0) return { checked: 0, dead: 0 };
  const receipts = await deps.expo.receipts(ids);
  const results: ReceiptResult[] = ids.map((ticketId) => {
    const r = receipts[ticketId];
    if (!r) return { ticketId, status: 'pending' }; // not ready yet: ask again next run
    if (r.status === 'ok') return { ticketId, status: 'ok' };
    return { ticketId, status: 'error', error: r.details?.error ?? r.message ?? 'unknown' };
  });
  await deps.complete(results);
  return {
    checked: results.filter((r) => r.status !== 'pending').length,
    dead: results.filter((r) => r.error === 'DeviceNotRegistered').length,
  };
}
