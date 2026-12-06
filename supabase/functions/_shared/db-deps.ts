import type { SupabaseClient } from '@supabase/supabase-js';
import type { ClaimedRow, OutboxResult } from './dispatch.ts';
import type { ReceiptResult } from './receipts.ts';

export function outboxDeps(db: SupabaseClient) {
  return {
    async claim(limit: number): Promise<ClaimedRow[]> {
      const { data, error } = await db.rpc('outbox_claim', { p_limit: limit });
      if (error) throw new Error(`outbox_claim: ${error.message}`);
      return (data ?? []) as ClaimedRow[];
    },
    async complete(results: OutboxResult[]): Promise<void> {
      const { error } = await db.rpc('outbox_complete', { p_results: results });
      if (error) throw new Error(`outbox_complete: ${error.message}`);
    },
  };
}

export function receiptDeps(db: SupabaseClient) {
  return {
    async due(limit: number): Promise<string[]> {
      const { data, error } = await db.rpc('receipts_due', { p_limit: limit });
      if (error) throw new Error(`receipts_due: ${error.message}`);
      return ((data ?? []) as { ticket_id: string }[]).map((r) => r.ticket_id);
    },
    async complete(results: ReceiptResult[]): Promise<void> {
      const { error } = await db.rpc('receipts_complete', { p_receipts: results });
      if (error) throw new Error(`receipts_complete: ${error.message}`);
    },
  };
}
