import { assert, assertEquals } from '@std/assert';
import { appleClientSecret, appleConfigFromEnv, revokeAppleCode } from '../_shared/apple.ts';

async function testKey(): Promise<{ pem: string; publicKey: CryptoKey }> {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ]);
  const der = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey));
  let s = '';
  for (const b of der) s += String.fromCharCode(b);
  const pem = `-----BEGIN PRIVATE KEY-----\n${btoa(s)}\n-----END PRIVATE KEY-----\n`;
  return { pem, publicKey: pair.publicKey };
}

function fromB64url(s: string): Uint8Array<ArrayBuffer> {
  const b = s.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(b + '='.repeat((4 - (b.length % 4)) % 4)), (c) => c.charCodeAt(0));
}

const NOW = 1_800_000_000;

Deno.test('client secret is an ES256 JWT Apple can verify, with the right claims', async () => {
  const { pem, publicKey } = await testKey();
  const jwt = await appleClientSecret(
    {
      teamId: 'TEAM123456',
      keyId: 'KEY1234567',
      clientId: 'app.familycheckin.mobile',
      privateKeyPem: pem,
    },
    NOW,
  );
  const [h, c, sig] = jwt.split('.');
  assert(h && c && sig);
  const dec = new TextDecoder();
  assertEquals(JSON.parse(dec.decode(fromB64url(h))), { alg: 'ES256', kid: 'KEY1234567' });
  assertEquals(JSON.parse(dec.decode(fromB64url(c))), {
    iss: 'TEAM123456',
    iat: NOW,
    exp: NOW + 300,
    aud: 'https://appleid.apple.com',
    sub: 'app.familycheckin.mobile',
  });
  const ok = await crypto.subtle.verify(
    { name: 'ECDSA', hash: 'SHA-256' },
    publicKey,
    fromB64url(sig),
    new TextEncoder().encode(`${h}.${c}`),
  );
  assert(ok, 'signature must verify with the public key');
});

Deno.test('revoke exchanges the code, then revokes the refresh token', async () => {
  const { pem } = await testKey();
  const calls: { url: string; body: URLSearchParams }[] = [];
  const result = await revokeAppleCode(
    'auth-code-1',
    { teamId: 'T', keyId: 'K', clientId: 'app.familycheckin.mobile', privateKeyPem: pem },
    {
      nowSeconds: NOW,
      fetch: (url, init) => {
        calls.push({ url, body: new URLSearchParams(String(init.body)) });
        return Promise.resolve(
          url.endsWith('/auth/token')
            ? new Response(JSON.stringify({ refresh_token: 'rt-1', access_token: 'at' }))
            : new Response('', { status: 200 }),
        );
      },
    },
  );
  assertEquals(result, { revoked: true });
  assertEquals(
    calls.map((c) => c.url),
    ['https://appleid.apple.com/auth/token', 'https://appleid.apple.com/auth/revoke'],
  );
  assertEquals(calls[0]?.body.get('code'), 'auth-code-1');
  assertEquals(calls[0]?.body.get('grant_type'), 'authorization_code');
  assertEquals(calls[1]?.body.get('token'), 'rt-1');
  assertEquals(calls[1]?.body.get('token_type_hint'), 'refresh_token');
  assertEquals(calls[1]?.body.get('client_secret'), calls[0]?.body.get('client_secret'));
});

Deno.test('a rejected code is reported, not thrown, and nothing is revoked', async () => {
  const { pem } = await testKey();
  let revokeCalled = false;
  const result = await revokeAppleCode(
    'stale',
    { teamId: 'T', keyId: 'K', clientId: 'c', privateKeyPem: pem },
    {
      nowSeconds: NOW,
      fetch: (url) => {
        if (url.endsWith('/auth/revoke')) revokeCalled = true;
        return Promise.resolve(new Response('{"error":"invalid_grant"}', { status: 400 }));
      },
    },
  );
  assertEquals(result, { revoked: false, reason: 'token_400' });
  assertEquals(revokeCalled, false);
});

Deno.test('a bad private key is reported, not thrown', async () => {
  const result = await revokeAppleCode(
    'x',
    { teamId: 'T', keyId: 'K', clientId: 'c', privateKeyPem: 'not a key' },
    { nowSeconds: NOW, fetch: () => Promise.reject(new Error('must not be called')) },
  );
  assertEquals(result.revoked, false);
});

Deno.test('config is null until every Apple secret is set; escaped newlines are restored', () => {
  const env: Record<string, string> = {
    APPLE_TEAM_ID: 'T',
    APPLE_KEY_ID: 'K',
    APPLE_BUNDLE_ID: 'b',
  };
  assertEquals(
    appleConfigFromEnv((n) => env[n]),
    null,
  );
  env.APPLE_PRIVATE_KEY = 'line1\\nline2';
  assertEquals(appleConfigFromEnv((n) => env[n])?.privateKeyPem, 'line1\nline2');
});
