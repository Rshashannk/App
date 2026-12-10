import { assert, assertEquals, assertFalse } from '@std/assert';
import { adminKey, isAuthorized, publishableKey, serverKeys } from '../_shared/auth.ts';

const LEGACY = 'eyJhbGciOiJIUzI1NiJ9.e30.legacy-service-role';
const SECRET = 'sb_secret_default_xxxxxxxxxxxx';
const OTHER = 'sb_secret_billing_yyyyyyyyyyyy';

function envOf(values: Record<string, string>) {
  return (name: string) => values[name];
}

function req(headers: Record<string, string>): Request {
  return new Request('http://localhost/functions/v1/dispatch-push', { method: 'POST', headers });
}

Deno.test('serverKeys lists every secret key, then the legacy service role key', () => {
  const get = envOf({
    SUPABASE_SECRET_KEYS: JSON.stringify({ default: SECRET, billing: OTHER }),
    SUPABASE_SERVICE_ROLE_KEY: LEGACY,
  });
  assertEquals(serverKeys(get), [SECRET, OTHER, LEGACY]);
});

Deno.test('serverKeys survives a malformed SUPABASE_SECRET_KEYS', () => {
  const get = envOf({ SUPABASE_SECRET_KEYS: 'not json', SUPABASE_SERVICE_ROLE_KEY: LEGACY });
  assertEquals(serverKeys(get), [LEGACY]);
});

Deno.test('adminKey prefers the default secret key and falls back to the legacy key', () => {
  assertEquals(
    adminKey(
      envOf({
        SUPABASE_SECRET_KEYS: JSON.stringify({ default: SECRET }),
        SUPABASE_SERVICE_ROLE_KEY: LEGACY,
      }),
    ),
    SECRET,
  );
  assertEquals(adminKey(envOf({ SUPABASE_SERVICE_ROLE_KEY: LEGACY })), LEGACY);
  assertEquals(adminKey(envOf({})), undefined);
});

Deno.test('publishableKey prefers the default publishable key over the legacy anon key', () => {
  assertEquals(
    publishableKey(
      envOf({
        SUPABASE_PUBLISHABLE_KEYS: JSON.stringify({ default: 'sb_publishable_a' }),
        SUPABASE_ANON_KEY: 'anon',
      }),
    ),
    'sb_publishable_a',
  );
  assertEquals(publishableKey(envOf({ SUPABASE_ANON_KEY: 'anon' })), 'anon');
});

Deno.test('a secret key on the apikey header is accepted (how pg_cron calls now)', () => {
  assert(isAuthorized(req({ apikey: SECRET }), [SECRET, LEGACY]));
});

Deno.test('the legacy service role JWT as a Bearer token is still accepted', () => {
  assert(isAuthorized(req({ authorization: `Bearer ${LEGACY}` }), [SECRET, LEGACY]));
});

Deno.test('wrong, missing, prefixed or empty keys are rejected', () => {
  const keys = [SECRET, LEGACY];
  assertFalse(isAuthorized(req({}), keys));
  assertFalse(isAuthorized(req({ apikey: 'sb_secret_wrong' }), keys));
  assertFalse(isAuthorized(req({ apikey: SECRET.slice(0, -1) }), keys));
  assertFalse(isAuthorized(req({ apikey: `${SECRET}x` }), keys));
  assertFalse(isAuthorized(req({ authorization: SECRET }), keys)); // no "Bearer "
  assertFalse(isAuthorized(req({ apikey: '' }), ['']));
  assertFalse(isAuthorized(req({ apikey: SECRET }), []));
});
