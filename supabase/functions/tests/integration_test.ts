// dispatch-push and check-receipts against the real local database (outbox_claim / outbox_complete /
// receipts_* through PostgREST with the service role) and a fake Expo push service on localhost.
// Needs the local stack: `npm run db:start`. Skipped when it is not reachable.
import { assert, assertEquals } from '@std/assert';
import postgres from 'postgres';
import { createClient } from '@supabase/supabase-js';
import { dispatchOnce } from '../_shared/dispatch.ts';
import { checkReceiptsOnce } from '../_shared/receipts.ts';
import { outboxDeps, receiptDeps } from '../_shared/db-deps.ts';
import { createExpoClient, isVisible, type ExpoMessage } from '../_shared/expo.ts';

const API_URL = Deno.env.get('SUPABASE_URL') ?? 'http://127.0.0.1:54321';
const DB_URL =
  Deno.env.get('SUPABASE_DB_URL') ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
// The local CLI's well-known service role JWT (public demo value, same on every machine).
const SERVICE_KEY =
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ??
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU';

async function reachable(): Promise<boolean> {
  try {
    const res = await fetch(`${API_URL}/rest/v1/`, { signal: AbortSignal.timeout(2000) });
    await res.body?.cancel();
    return true;
  } catch {
    return false;
  }
}

// CI sets REQUIRE_LOCAL_STACK=1 so a missing stack fails instead of skipping.
const stackUp = await reachable();
if (!stackUp && Deno.env.get('REQUIRE_LOCAL_STACK') === '1')
  throw new Error('local Supabase is not reachable');

Deno.test({
  name: 'missed check-in reaches the family through Expo; dead tokens are found',
  ignore: !stackUp,
  sanitizeResources: false,
  sanitizeOps: false,
  async fn() {
    const sql = postgres(DB_URL, { max: 1, onnotice: () => {} });
    const id = crypto.randomUUID().slice(0, 8);
    const u = (n: string) => `00000000-0000-4000-8000-${id}${n.padStart(4, '0')}`;
    const circle = `${id}-aaaa-4aaa-8aaa-aaaaaaaaaaaa`;
    const owner = u('1'),
      family = u('2'),
      parent = u('3');
    const liveToken = `ExponentPushToken[live-${id}-xxxxxx]`;
    const deadToken = `ExponentPushToken[dead-${id}-xxxxxx]`;

    // Fake Expo: tickets for every message; the "dead" token's receipt says DeviceNotRegistered.
    const received: ExpoMessage[] = [];
    const server = Deno.serve({ port: 0, onListen: () => {} }, async (req) => {
      const url = new URL(req.url);
      const body = await req.json();
      if (url.pathname.endsWith('/send')) {
        received.push(...(body as ExpoMessage[]));
        return Response.json({
          data: (body as ExpoMessage[]).map((m) => ({ status: 'ok', id: `ticket-${m.to}` })),
        });
      }
      const ids = (body as { ids: string[] }).ids;
      return Response.json({
        data: Object.fromEntries(
          ids.map((t) => [
            t,
            t.includes('dead')
              ? { status: 'error', message: 'gone', details: { error: 'DeviceNotRegistered' } }
              : { status: 'ok' },
          ]),
        ),
      });
    });
    const expo = createExpoClient({
      baseUrl: `http://127.0.0.1:${server.addr.port}/--/api/v2/push`,
    });
    const db = createClient(API_URL, SERVICE_KEY, { auth: { persistSession: false } });

    try {
      await sql`insert into auth.users (id, email, aud, role) values
        (${owner}, ${`o-${id}@example.test`}, 'authenticated', 'authenticated'),
        (${family}, ${`f-${id}@example.test`}, 'authenticated', 'authenticated'),
        (${parent}, null, 'authenticated', 'authenticated')`;
      await sql`insert into public.profiles (user_id, display_name, time_zone) values
        (${owner}, 'Ravi', 'America/Chicago'), (${family}, 'Priya', 'America/Chicago'),
        (${parent}, 'Amma', 'Asia/Kolkata')`;
      await sql`insert into public.circles (id, name) values (${circle}, 'Amma')`;
      await sql`insert into public.circle_members (circle_id, user_id, role, joined_at) values
        (${circle}, ${owner}, 'owner', '2026-01-01'), (${circle}, ${family}, 'family', '2026-01-01'),
        (${circle}, ${parent}, 'parent', '2026-01-01')`;
      await sql`insert into public.checkin_schedules (circle_id) values (${circle})`;
      await sql`insert into public.push_tokens (user_id, token, platform) values
        (${owner}, ${liveToken}, 'ios'), (${owner}, ${deadToken}, 'android')`;

      // Deadline 12:00 IST = 06:30 UTC; family alert an hour later.
      await sql`select engine.escalation_tick('2026-12-01 06:30+00')`;
      await sql`select engine.escalation_tick('2026-12-01 07:30+00')`;
      const [alert] =
        await sql`select id from public.alerts where circle_id = ${circle} and local_date = '2026-12-01'`;
      assert(alert, 'the engine opened an alert');

      for (let i = 0; i < 20; i += 1) {
        const pass = await dispatchOnce({ ...outboxDeps(db), expo }, 500);
        if (pass.claimed === 0) break;
      }

      const rows = await sql`select p.display_name, o.event_type, o.status::text, o.last_error
        from public.notification_outbox o join public.profiles p on p.user_id = o.recipient_user_id
        where o.alert_id = ${alert.id} order by o.event_type, p.display_name`;
      assertEquals(
        rows.map((r) => `${r.event_type}:${r.display_name}:${r.status}:${r.last_error ?? ''}`),
        [
          'checkin_nudge:Amma:dead:no_token',
          'family_alert:Priya:dead:no_token',
          'family_alert:Ravi:sent:',
        ],
      );
      const mine = received.filter((m) => m.to === liveToken || m.to === deadToken);
      assertEquals(
        mine.map((m) => (isVisible(m) ? m.title : '')),
        ["Amma hasn't checked in today", "Amma hasn't checked in today"],
      );
      assertEquals(mine[0]?.priority, 'high');

      await sql`update public.push_tickets set created_at = now() - interval '20 minutes' where user_id = ${owner}`;
      await checkReceiptsOnce({ ...receiptDeps(db), expo });
      const tokens =
        await sql`select token, status::text from public.push_tokens where user_id = ${owner} order by token`;
      assertEquals(
        tokens.map((t) => `${t.token.includes('dead') ? 'dead-token' : 'live-token'}:${t.status}`),
        ['dead-token:dead', 'live-token:ok'],
      );
    } finally {
      await sql`delete from public.circles where id = ${circle}`;
      await sql`delete from auth.users where id in (${owner}, ${family}, ${parent})`;
      await sql.end();
      await server.shutdown();
    }
  },
});
