import { assertEquals } from '@std/assert';
import {
  dispatchOnce,
  toMessages,
  type ClaimedRow,
  type OutboxResult,
} from '../_shared/dispatch.ts';
import { checkReceiptsOnce, type ReceiptResult } from '../_shared/receipts.ts';
import { LOCALES, notificationText } from '../_shared/messages.ts';
import {
  ExpoHttpError,
  isVisible,
  type ExpoClient,
  type ExpoMessage,
  type ExpoTicket,
} from '../_shared/expo.ts';

const CIRCLE = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

function row(id: string, tokens: string[], type = 'family_alert'): ClaimedRow {
  return {
    id,
    recipient_user_id: `user-${id}`,
    event_type: type,
    payload: { v: 1, type, circleId: CIRCLE, alertId: 'alert-1', parentName: 'Amma' },
    tokens,
  };
}

function fakeExpo(
  answer: (m: ExpoMessage, i: number) => ExpoTicket,
  opts: { failBatch?: number } = {},
) {
  const batches: ExpoMessage[][] = [];
  const expo: ExpoClient = {
    send(messages) {
      batches.push(messages);
      if (opts.failBatch === batches.length)
        return Promise.reject(new ExpoHttpError(503, 'unavailable'));
      return Promise.resolve(messages.map(answer));
    },
    receipts: () => Promise.resolve({}),
  };
  return { expo, batches };
}

async function run(rows: ClaimedRow[], expo: ExpoClient) {
  let completed: OutboxResult[] = [];
  const summary = await dispatchOnce({
    claim: () => Promise.resolve(rows),
    complete: (r) => {
      completed = r;
      return Promise.resolve();
    },
    expo,
  });
  return { summary, completed };
}

Deno.test('one message per token, ticket recorded per token', async () => {
  const { expo, batches } = fakeExpo((m) => ({ status: 'ok', id: `t-${m.to}` }));
  const { summary, completed } = await run([row('a', ['tok1', 'tok2'])], expo);
  assertEquals(
    batches[0]?.map((m) => m.to),
    ['tok1', 'tok2'],
  );
  assertEquals(summary, { claimed: 1, sent: 1, failed: 0 });
  assertEquals(completed, [
    {
      id: 'a',
      tickets: [
        { token: 'tok1', ticketId: 't-tok1' },
        { token: 'tok2', ticketId: 't-tok2' },
      ],
      deadTokens: [],
    },
  ]);
});

Deno.test('batches at most 100 messages per request', async () => {
  const rows = Array.from({ length: 250 }, (_, i) => row(`r${i}`, [`tok${i}`]));
  const { expo, batches } = fakeExpo((m) => ({ status: 'ok', id: m.to }));
  const { summary } = await run(rows, expo);
  assertEquals(
    batches.map((b) => b.length),
    [100, 100, 50],
  );
  assertEquals(summary.sent, 250);
});

Deno.test(
  'a recipient with no token is dead at once (notifications off), not retried',
  async () => {
    const { expo, batches } = fakeExpo(() => ({ status: 'ok', id: 'x' }));
    const { completed } = await run([row('a', [])], expo);
    assertEquals(batches.length, 0);
    assertEquals(completed, [{ id: 'a', error: 'no_token', retryable: false }]);
  },
);

Deno.test(
  'Expo down: every row in that batch is retryable, other batches still go out',
  async () => {
    const rows = Array.from({ length: 150 }, (_, i) => row(`r${i}`, [`tok${i}`]));
    const { expo } = fakeExpo((m) => ({ status: 'ok', id: m.to }), { failBatch: 1 });
    const { summary, completed } = await run(rows, expo);
    assertEquals(summary, { claimed: 150, sent: 50, failed: 100 });
    const failed = completed.filter((r) => r.retryable);
    assertEquals(failed.length, 100);
    assertEquals(failed[0]?.error, 'expo_http_503');
  },
);

Deno.test('DeviceNotRegistered marks that token dead; another token still delivers', async () => {
  const { expo } = fakeExpo((m) =>
    m.to === 'old'
      ? { status: 'error', details: { error: 'DeviceNotRegistered' } }
      : { status: 'ok', id: 'ok-1' },
  );
  const { completed } = await run([row('a', ['old', 'new'])], expo);
  assertEquals(completed[0]?.deadTokens, ['old']);
  assertEquals(completed[0]?.tickets, [{ token: 'new', ticketId: 'ok-1' }]);
});

Deno.test('all tokens dead: not retried', async () => {
  const { expo } = fakeExpo(() => ({ status: 'error', details: { error: 'DeviceNotRegistered' } }));
  const { completed } = await run([row('a', ['old'])], expo);
  assertEquals(completed[0]?.error, 'all_tokens_dead');
  assertEquals(completed[0]?.retryable, false);
});

Deno.test('rate limited by Expo: retryable', async () => {
  const { expo } = fakeExpo(() => ({ status: 'error', details: { error: 'MessageRateExceeded' } }));
  const { completed } = await run([row('a', ['tok'])], expo);
  assertEquals(completed[0]?.retryable, true);
  assertEquals(completed[0]?.error, 'MessageRateExceeded');
});

Deno.test('alerts are high priority on the alerts channel; resolved updates are not', () => {
  assertEquals(toMessages(row('a', ['t'], 'family_alert'))[0]?.priority, 'high');
  const fam = toMessages(row('a', ['t'], 'family_alert'))[0];
  assertEquals(isVisible(fam) ? fam.channelId : undefined, 'alerts');
  assertEquals(toMessages(row('a', ['t'], 'alert_resolved'))[0]?.priority, 'default');
});

Deno.test('notification text and data carry only the parent name and ids', () => {
  const [m] = toMessages(row('a', ['t'], 'family_alert'));
  assertEquals(isVisible(m) ? m.title : undefined, "Amma hasn't checked in today");
  assertEquals(Object.keys(m?.data ?? {}).sort(), [
    'alertId',
    'circleId',
    'parentName',
    'type',
    'v',
  ]);
});

Deno.test('receipts: ok, DeviceNotRegistered, and not-ready-yet', async () => {
  let completed: ReceiptResult[] = [];
  const expo: ExpoClient = {
    send: () => Promise.resolve([]),
    receipts: () =>
      Promise.resolve({
        t1: { status: 'ok' },
        t2: { status: 'error', details: { error: 'DeviceNotRegistered' } },
      }),
  };
  const summary = await checkReceiptsOnce({
    due: () => Promise.resolve(['t1', 't2', 't3']),
    complete: (r) => {
      completed = r;
      return Promise.resolve();
    },
    expo,
  });
  assertEquals(summary, { checked: 2, dead: 1 });
  assertEquals(completed, [
    { ticketId: 't1', status: 'ok' },
    { ticketId: 't2', status: 'error', error: 'DeviceNotRegistered' },
    { ticketId: 't3', status: 'pending' },
  ]);
});

Deno.test('reminder re-sync is a silent data-only push with no text', () => {
  const [m] = toMessages(row('a', ['t'], 'reminders_changed'));
  assertEquals(isVisible(m), false);
  assertEquals(m && '_contentAvailable' in m ? m._contentAvailable : undefined, true);
  assertEquals(m?.priority, 'high');
});

Deno.test(
  'each recipient gets the text in their own language; unknown falls back to English',
  () => {
    const hi = toMessages({ ...row('l1', ['t1']), locale: 'hi' })[0];
    const te = toMessages({ ...row('l2', ['t2']), locale: 'te' })[0];
    const fr = toMessages({ ...row('l3', ['t3']), locale: 'fr' })[0];
    if (!hi || !isVisible(hi) || !te || !isVisible(te) || !fr || !isVisible(fr)) {
      throw new Error('expected visible messages');
    }
    assertEquals(hi.title, 'Amma ने आज अभी तक हाल नहीं बताया');
    assertEquals(te.title, 'Amma ఈరోజు ఇంకా క్షేమం చెప్పలేదు');
    assertEquals(fr.title, "Amma hasn't checked in today");
  },
);

Deno.test('every event has text in every language', () => {
  const events = [
    'checkin_nudge',
    'family_alert',
    'alert_claimed',
    'backup_check',
    'alert_resolved',
    'test_alert',
    'reminders_changed',
    'something_new',
  ];
  for (const locale of LOCALES) {
    for (const event of events) {
      const text = notificationText(event, 'Amma', locale);
      assertEquals(
        text.title.trim().length > 0 && text.body.trim().length > 0,
        true,
        `${locale}/${event}`,
      );
    }
  }
});
