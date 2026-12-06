// Drains notification_outbox through the Expo push service. Invoked every minute by pg_cron.
import { dispatchOnce } from '../_shared/dispatch.ts';
import { outboxDeps } from '../_shared/db-deps.ts';
import { isAuthorized, json, serverDeps } from '../_shared/server.ts';

const BUDGET_MS = 25_000; // stay well inside the Edge Function wall-clock limit

Deno.serve(async (req: Request): Promise<Response> => {
  const { db, expo, serviceKey } = serverDeps();
  if (!isAuthorized(req, serviceKey)) return json(401, { error: 'unauthorized' });

  const started = Date.now();
  const total = { claimed: 0, sent: 0, failed: 0 };
  try {
    while (Date.now() - started < BUDGET_MS) {
      const pass = await dispatchOnce({ ...outboxDeps(db), expo });
      total.claimed += pass.claimed;
      total.sent += pass.sent;
      total.failed += pass.failed;
      if (pass.claimed === 0) break;
    }
    return json(200, total);
  } catch (e) {
    console.error('dispatch-push failed', e instanceof Error ? e.message : e);
    return json(500, { error: 'dispatch_failed', ...total });
  }
});
