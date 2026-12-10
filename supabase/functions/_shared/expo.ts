// Minimal Expo push API client (https://docs.expo.dev/push-notifications/sending-notifications/).
// The base URL is configurable so tests run against a local fake.

export interface VisibleMessage {
  to: string;
  title: string;
  body: string;
  data: Record<string, unknown>;
  priority: 'high' | 'default';
  channelId: 'alerts' | 'default';
  sound: 'default';
  ttl: number;
}

/** Data-only push: wakes the app without showing anything (reminder re-sync). */
export interface SilentMessage {
  to: string;
  data: Record<string, unknown>;
  priority: 'high';
  _contentAvailable: true;
  ttl: number;
}

export type ExpoMessage = VisibleMessage | SilentMessage;

export function isVisible(m: ExpoMessage | undefined): m is VisibleMessage {
  return m !== undefined && 'title' in m;
}

export type ExpoTicket =
  | { status: 'ok'; id: string }
  | { status: 'error'; message?: string; details?: { error?: string } };

export type ExpoReceipt =
  { status: 'ok' } | { status: 'error'; message?: string; details?: { error?: string } };

export class ExpoHttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export interface ExpoClient {
  send(messages: ExpoMessage[]): Promise<ExpoTicket[]>;
  receipts(ids: string[]): Promise<Record<string, ExpoReceipt>>;
}

export const SEND_BATCH = 100; // Expo accepts at most 100 messages per request
export const RECEIPT_BATCH = 1000; // and at most 1000 receipt ids

export function createExpoClient(opts: {
  baseUrl?: string;
  accessToken?: string;
  fetch?: typeof fetch;
  timeoutMs?: number;
}): ExpoClient {
  const base = opts.baseUrl ?? 'https://exp.host/--/api/v2/push';
  const doFetch = opts.fetch ?? fetch;

  async function post<T>(path: string, body: unknown): Promise<T> {
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      accept: 'application/json',
    };
    if (opts.accessToken) headers.authorization = `Bearer ${opts.accessToken}`;
    const res = await doFetch(`${base}${path}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(opts.timeoutMs ?? 15_000),
    });
    if (!res.ok) throw new ExpoHttpError(res.status, `expo ${path} returned ${res.status}`);
    const json = (await res.json()) as { data?: T };
    if (json.data === undefined)
      throw new ExpoHttpError(res.status, `expo ${path} returned no data`);
    return json.data;
  }

  return {
    async send(messages) {
      const tickets = await post<ExpoTicket[]>('/send', messages);
      if (tickets.length !== messages.length) {
        throw new ExpoHttpError(
          200,
          `expo returned ${tickets.length} tickets for ${messages.length} messages`,
        );
      }
      return tickets;
    },
    receipts(ids) {
      return post<Record<string, ExpoReceipt>>('/getReceipts', { ids });
    },
  };
}
