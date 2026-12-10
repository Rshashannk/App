import { ExpoHttpError, SEND_BATCH, type ExpoClient, type ExpoMessage } from './expo.ts';
import { notificationText, SILENT, toLocale, URGENT } from './messages.ts';

export interface ClaimedRow {
  id: string;
  recipient_user_id: string;
  event_type: string;
  payload: Record<string, unknown>;
  tokens: string[];
  /** The recipient's app language (profiles.locale); 'en' when missing. */
  locale?: string;
}

export interface OutboxResult {
  id: string;
  tickets?: { token: string; ticketId: string }[];
  error?: string | null;
  retryable?: boolean;
  deadTokens?: string[];
}

export interface DispatchDeps {
  claim(limit: number): Promise<ClaimedRow[]>;
  complete(results: OutboxResult[]): Promise<void>;
  expo: ExpoClient;
}

export interface DispatchSummary {
  claimed: number;
  sent: number;
  failed: number;
}

/** Turns one claimed outbox row into one Expo message per live token. */
export function toMessages(row: ClaimedRow): ExpoMessage[] {
  if (SILENT.has(row.event_type)) {
    return row.tokens.map((to) => ({
      to,
      data: row.payload,
      priority: 'high',
      _contentAvailable: true,
      ttl: 86_400,
    }));
  }
  const parentName =
    typeof row.payload.parentName === 'string' ? row.payload.parentName : undefined;
  const { title, body } = notificationText(row.event_type, parentName, toLocale(row.locale));
  const urgent = URGENT.has(row.event_type);
  return row.tokens.map((to) => ({
    to,
    title,
    body,
    data: row.payload,
    priority: urgent ? 'high' : 'default',
    channelId: urgent ? 'alerts' : 'default',
    sound: 'default',
    ttl: urgent ? 3600 : 86_400,
  }));
}

/**
 * One dispatch pass: claim due rows, send them in batches of 100, record every outcome.
 * Delivery is at least once: a row is only marked after Expo answered for it, and a crash
 * mid-pass leaves it claimable again after 5 minutes (outbox_claim).
 */
export async function dispatchOnce(deps: DispatchDeps, limit = 100): Promise<DispatchSummary> {
  const rows = await deps.claim(limit);
  const results = new Map<string, OutboxResult>();
  const pending: { row: ClaimedRow; message: ExpoMessage }[] = [];

  for (const row of rows) {
    if (row.tokens.length === 0) {
      results.set(row.id, { id: row.id, error: 'no_token', retryable: false });
      continue;
    }
    results.set(row.id, { id: row.id, tickets: [], deadTokens: [] });
    for (const message of toMessages(row)) pending.push({ row, message });
  }

  const retryErrors = new Map<string, string>();
  for (let i = 0; i < pending.length; i += SEND_BATCH) {
    const batch = pending.slice(i, i + SEND_BATCH);
    try {
      const tickets = await deps.expo.send(batch.map((b) => b.message));
      tickets.forEach((ticket, j) => {
        const item = batch[j];
        if (!item) return;
        const result = results.get(item.row.id);
        if (!result) return;
        if (ticket.status === 'ok') {
          result.tickets?.push({ token: item.message.to, ticketId: ticket.id });
        } else if (ticket.details?.error === 'DeviceNotRegistered') {
          result.deadTokens?.push(item.message.to);
        } else {
          retryErrors.set(item.row.id, ticket.details?.error ?? ticket.message ?? 'expo_error');
        }
      });
    } catch (e) {
      const reason = e instanceof ExpoHttpError ? `expo_http_${e.status}` : 'expo_unreachable';
      for (const item of batch) retryErrors.set(item.row.id, reason);
    }
  }

  let sent = 0;
  let failed = 0;
  for (const result of results.values()) {
    if (result.tickets && result.tickets.length > 0) {
      sent += 1;
      continue;
    }
    failed += 1;
    if (result.error === 'no_token') continue;
    const reason = retryErrors.get(result.id);
    if (reason) {
      result.error = reason;
      result.retryable = true;
    } else {
      // Every token was rejected as not registered: nothing left to retry.
      result.error = 'all_tokens_dead';
      result.retryable = false;
    }
  }

  if (results.size > 0) await deps.complete([...results.values()]);
  return { claimed: rows.length, sent, failed };
}
