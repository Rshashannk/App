import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { adminKey, isAuthorized as hasServerKey, serverKeys } from './auth.ts';
import { createExpoClient, type ExpoClient } from './expo.ts';

function env(name: string): string {
  const v = Deno.env.get(name);
  if (!v) throw new Error(`${name} is not set`);
  return v;
}

const get = (name: string) => Deno.env.get(name);

/** Admin database client and Expo client, from the Edge Function environment. */
export function serverDeps(): { db: SupabaseClient; expo: ExpoClient; keys: string[] } {
  const key = adminKey(get);
  if (!key) throw new Error('SUPABASE_SECRET_KEYS or SUPABASE_SERVICE_ROLE_KEY is not set');
  const db = createClient(env('SUPABASE_URL'), key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const expo = createExpoClient({
    baseUrl: Deno.env.get('EXPO_PUSH_URL') ?? undefined,
    accessToken: Deno.env.get('EXPO_ACCESS_TOKEN') ?? undefined,
  });
  return { db, expo, keys: serverKeys(get) };
}

/** Only pg_cron (with a secret key, or the legacy service role key) may trigger these functions. */
export function isAuthorized(req: Request, keys: readonly string[]): boolean {
  return hasServerKey(req, keys);
}

export function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}
