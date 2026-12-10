// End-to-end path of slice 1 against a real local Supabase (auth, PostgREST, Postgres, Mailpit):
// family signs in with an emailed code, creates a circle and a parent code; the parent device
// signs in anonymously, redeems it and checks in through the offline queue; the family sees it.
// Run with the local stack up: `npm run db:start && npm run test:integration -w @family-checkin/core`.
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '@family-checkin/db-types';
import {
  CheckinQueue,
  DoseQueue,
  MemoryDoseStore,
  MemoryPendingStore,
  createAlertApi,
  createApi,
  createReminderApi,
  dosesForDay,
  occurrences,
  type Client,
} from '../../src';
import type { ReminderRule } from '@family-checkin/contracts';

const API_URL = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321';
const MAILPIT_URL = process.env.MAILPIT_URL ?? 'http://127.0.0.1:54324';
// The local CLI's well-known publishable key (public, same on every machine). Overridable.
const KEY =
  process.env.SUPABASE_PUBLISHABLE_KEY ?? 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH';

function newClient(): Client {
  return createClient<Database>(API_URL, KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

type Mail = { kind: 'code'; code: string } | { kind: 'no_code'; id: string } | { kind: 'none' };

async function latestMail(to: string): Promise<Mail> {
  const search = await fetch(
    `${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`,
  );
  const body = (await search.json()) as { messages: { ID: string }[] };
  const id = body.messages[0]?.ID;
  if (!id) return { kind: 'none' };
  const message = (await (await fetch(`${MAILPIT_URL}/api/v1/message/${id}`)).json()) as {
    Text: string;
  };
  const code = /\b(\d{6})\b/.exec(message.Text)?.[1];
  return code ? { kind: 'code', code } : { kind: 'no_code', id };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Signs in with the emailed 6-digit code. On a freshly started stack, Auth loads the custom
 * template (supabase/templates/otp.html) a few seconds after boot, and emails sent before that use
 * the default link-only template. Such an email is deleted and a new code is requested.
 */
async function signInFamily(client: Client): Promise<void> {
  const email = `family-${randomUUID()}@example.test`;
  for (let request = 0; request < 6; request += 1) {
    const sent = await client.auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
    expect(sent.error).toBeNull();
    for (let poll = 0; poll < 40; poll += 1) {
      const mail = await latestMail(email);
      if (mail.kind === 'code') {
        const verified = await client.auth.verifyOtp({ email, token: mail.code, type: 'email' });
        expect(verified.error).toBeNull();
        return;
      }
      if (mail.kind === 'no_code') {
        await fetch(`${MAILPIT_URL}/api/v1/messages`, {
          method: 'DELETE',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ IDs: [mail.id] }),
        });
        break;
      }
      await sleep(250);
    }
    await sleep(3000);
  }
  throw new Error(`no email with a sign-in code reached ${email}`);
}

describe('walking skeleton (local Supabase)', () => {
  const family = newClient();
  const parent = newClient();
  const outsider = newClient();
  const familyApi = createApi(family);
  const parentApi = createApi(parent);
  let circleId = '';

  beforeAll(async () => {
    await signInFamily(family);
    await signInFamily(outsider);
    await expect(
      familyApi.createCircle({ name: 'X', displayName: 'X', timeZone: 'UTC', locale: 'en' }),
    ).rejects.toMatchObject({ kind: 'consent_required' });
    await familyApi.recordConsent();
    await createApi(outsider).recordConsent();
  }, 90_000);

  it('family creates a circle and a parent code', async () => {
    circleId = await familyApi.createCircle({
      name: 'Amma',
      displayName: 'Ravi',
      timeZone: 'America/Chicago',
      locale: 'en',
    });
    expect(circleId).toMatch(/^[0-9a-f-]{36}$/);
    expect(await familyApi.myCircles()).toEqual([{ id: circleId, name: 'Amma', role: 'owner' }]);
    const today = await familyApi.today(circleId);
    expect(today.parentName).toBeNull();
  });

  it('parent device joins with the code anonymously and checks in through the queue', async () => {
    const code = await familyApi.createInvite(circleId, 'parent');
    expect(code).toMatch(/^\d{6}$/);

    const anon = await parent.auth.signInAnonymously();
    expect(anon.error).toBeNull();
    await parentApi.recordConsent(); // the parent agrees on their own phone
    const wrong = code === '000000' ? '000001' : '000000';
    expect(
      await parentApi.redeemInvite({
        code: wrong,
        displayName: 'Amma',
        timeZone: 'Asia/Kolkata',
        locale: 'te',
      }),
    ).toBeNull();
    expect(
      await parentApi.redeemInvite({
        code,
        displayName: 'Amma',
        timeZone: 'Asia/Kolkata',
        locale: 'te',
      }),
    ).toBe(circleId);

    const queue = new CheckinQueue(
      new MemoryPendingStore(),
      (item) => parentApi.checkIn(item),
      randomUUID,
    );
    await queue.enqueue({ circleId, mood: 'good', battery: 0.76 });
    await queue.enqueue({ circleId }); // second tap the same day
    const result = await queue.flush();
    expect(result.dropped).toEqual([]);
    expect(result.remaining).toBe(0);
    expect(result.sent).toHaveLength(2);
    expect(result.sent[1]?.checkinId).toBe(result.sent[0]?.checkinId);
  });

  it("family feed shows today's check-in in the parent's day", async () => {
    const today = await familyApi.today(circleId);
    expect(today.parentName).toBe('Amma');
    expect(today.parentTimeZone).toBe('Asia/Kolkata');
    expect(today.checkedInAt).not.toBeNull();
  });

  it('an outsider sees nothing and cannot create codes', async () => {
    const outsiderApi = createApi(outsider);
    expect(await outsiderApi.myCircles()).toEqual([]);
    const { data } = await outsider.from('checkins').select('id').eq('circle_id', circleId);
    expect(data).toEqual([]);
    await expect(outsiderApi.createInvite(circleId, 'family')).rejects.toMatchObject({
      kind: 'not_allowed',
    });
  });

  it('a test alert shows the family who it reached', async () => {
    const alerts = createAlertApi(family);
    await alerts.registerPushToken('ExponentPushToken[family-phone-0001]', 'android');
    const alertId = await alerts.sendTest(circleId);
    const deliveries = await alerts.deliveries(alertId);
    expect(deliveries).toEqual([{ name: 'Ravi', role: 'owner', status: 'sending' }]);
    await expect(createAlertApi(parent).deliveries(alertId)).rejects.toMatchObject({
      kind: 'not_allowed',
    });
    expect(await alerts.openAlert(circleId)).toBeNull();
  });

  it('family sets a medicine remotely; the parent ticks it offline-first; the family sees it', async () => {
    const familyReminders = createReminderApi(family);
    const parentReminders = createReminderApi(parent);
    const tz = 'Asia/Kolkata';
    const start = new Date(Date.now() - 3 * 86_400_000).toISOString().slice(0, 10);
    // Four times a day, so a dose always fell due in the last six hours.
    const rule: ReminderRule = {
      version: 1,
      times: ['00:00', '06:00', '12:00', '18:00'],
      repeat: { type: 'daily' },
      startDate: start,
      endDate: null,
    };
    const id = randomUUID();
    const save = { circleId, id, kind: 'medicine' as const, title: 'BP tablet', rule };
    await expect(familyReminders.save({ ...save, confirmed: false })).rejects.toMatchObject({
      kind: 'invalid_input',
    });
    expect(await familyReminders.save({ ...save, confirmed: true })).toBe(id);
    // A retried save with the same client id updates instead of duplicating.
    expect(await familyReminders.save({ ...save, confirmed: true })).toBe(id);

    const seen = await parentReminders.list(circleId);
    expect(seen.map((r) => r.title)).toEqual(['BP tablet']);

    const now = new Date();
    const due = occurrences(rule, tz, new Date(now.getTime() - 6 * 3_600_000), now).at(-1);
    if (!due) throw new Error('expected a due dose');
    const queue = new DoseQueue(
      new MemoryDoseStore(),
      (item) => parentReminders.recordDose(item),
      randomUUID,
    );
    await queue.enqueue(id, due);
    const flushed = await queue.flush();
    expect(flushed.remaining).toBe(0);

    const events = await familyReminders.doseEvents(circleId, new Date(now.getTime() - 86_400_000));
    expect(events).toContainEqual({
      reminderId: id,
      scheduledFor: due.toISOString(),
      status: 'taken',
    });
    const today = dosesForDay(seen, events, tz, now);
    expect(today.find((d) => d.at.getTime() === due.getTime())?.state).toBe('taken');

    await expect(createReminderApi(outsider).list(circleId)).resolves.toEqual([]);
    await familyReminders.remove(id);
    expect(await parentReminders.list(circleId)).toEqual([]);
  });

  it("the parent phone's heartbeat shows up as last seen and battery for the family", async () => {
    expect(await familyApi.parentDevice(circleId)).toBeNull();
    const before = Date.now();
    await parentApi.heartbeat({
      circleId,
      battery: 0.42,
      appVersion: '0.1.0',
      platform: 'android',
    });
    const device = await familyApi.parentDevice(circleId);
    expect(device).toMatchObject({ battery: 0.42, platform: 'android', appVersion: '0.1.0' });
    expect(Date.parse(device?.lastSeenAt ?? '')).toBeGreaterThanOrEqual(before - 5_000);

    await parentApi.heartbeat({ circleId, battery: null, appVersion: '0.1.0', platform: 'ios' });
    expect((await familyApi.parentDevice(circleId))?.battery).toBeNull();
    await expect(
      familyApi.heartbeat({ circleId, battery: 0.9, appVersion: '0.1.0', platform: 'ios' }),
    ).rejects.toMatchObject({ kind: 'not_allowed' });
    expect(await createApi(outsider).parentDevice(circleId)).toBeNull();
  });

  it('each member keeps their own language', async () => {
    await parentApi.setMyLocale('te');
    await familyApi.setMyLocale('es');
    const { data } = await parent
      .from('profiles')
      .select('locale')
      .eq('user_id', (await parent.auth.getUser()).data.user?.id ?? '');
    expect(data).toEqual([{ locale: 'te' }]);
    await expect(createApi(outsider).setMyLocale('hi')).rejects.toMatchObject({
      kind: 'not_found',
    });
  });

  it('a member exports their own data', async () => {
    const exported = await parentApi.exportMyData();
    expect(exported).toMatchObject({ format: 'family-checkin-export/1' });
    expect(JSON.stringify(exported)).toContain('Asia/Kolkata');
  });

  it('an anonymous device cannot create a circle', async () => {
    await expect(
      parentApi.createCircle({ name: 'X', displayName: 'X', timeZone: 'UTC', locale: 'en' }),
    ).rejects.toMatchObject({ kind: 'sign_in_required' });
  });

  it('deleting the account removes the person and their data', async () => {
    const goner = newClient();
    await signInFamily(goner);
    const gonerApi = createApi(goner);
    await gonerApi.recordConsent();
    const solo = await gonerApi.createCircle({
      name: 'Solo',
      displayName: 'G',
      timeZone: 'UTC',
      locale: 'en',
    });
    await gonerApi.deleteMyAccount();
    // The family owner cannot see the deleted circle, and the deleted session is gone.
    expect((await familyApi.myCircles()).map((c) => c.id)).not.toContain(solo);
    expect((await goner.auth.getSession()).data.session).toBeNull();
  }, 60_000);
});
