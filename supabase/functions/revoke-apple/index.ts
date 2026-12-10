// Revokes the caller's Sign in with Apple tokens just before they delete their account.
// Called by the app with the user's own session (the gateway verifies the JWT) and a fresh
// Apple authorization code. Deletion never waits on this: the app deletes the account anyway.
import { createClient } from '@supabase/supabase-js';
import { appleConfigFromEnv, revokeAppleCode } from '../_shared/apple.ts';
import { publishableKey } from '../_shared/auth.ts';
import { json } from '../_shared/server.ts';

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });
  const cfg = appleConfigFromEnv((n) => Deno.env.get(n));
  if (!cfg) return json(503, { error: 'apple_not_configured' });

  const url = Deno.env.get('SUPABASE_URL');
  const anon = publishableKey((n) => Deno.env.get(n));
  const authHeader = req.headers.get('authorization') ?? '';
  if (!url || !anon || !authHeader.startsWith('Bearer '))
    return json(401, { error: 'unauthorized' });
  const client = createClient(url, anon, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { authorization: authHeader } },
  });
  const { data, error } = await client.auth.getUser(authHeader.slice('Bearer '.length));
  if (error || !data.user) return json(401, { error: 'unauthorized' });

  let code: unknown;
  try {
    const body: unknown = await req.json();
    code = typeof body === 'object' && body !== null && 'code' in body ? body.code : undefined;
  } catch {
    code = undefined;
  }
  if (typeof code !== 'string' || code.length === 0 || code.length > 2048) {
    return json(400, { error: 'code_required' });
  }

  const result = await revokeAppleCode(code, cfg, {
    fetch: (u, init) => fetch(u, init),
    nowSeconds: Math.floor(Date.now() / 1000),
  });
  if (!result.revoked) console.error('revoke-apple failed', result.reason);
  return json(result.revoked ? 200 : 502, result);
});
