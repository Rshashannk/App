import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createExpoClient, type ExpoClient } from './expo.ts';

function env(name: string): string {
  const v = Deno.env.get(name);
  if (!v) throw new Error(`${name} is not set`);
  return v;
}

/** Service-role database client and Expo client, from the Edge Function environment. */
export function serverDeps(): { db: SupabaseClient; expo: ExpoClient; serviceKey: string } {
  const serviceKey = env('SUPABASE_SERVICE_ROLE_KEY');
  const db = createClient(env('SUPABASE_URL'), serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const expo = createExpoClient({
    baseUrl: Deno.env.get('EXPO_PUSH_URL') ?? undefined,
    accessToken: Deno.env.get('EXPO_ACCESS_TOKEN') ?? undefined,
  });
  return { db, expo, serviceKey };
}

/** Only pg_cron (with the service role key) may trigger these functions. */
export function isAuthorized(req: Request, serviceKey: string): boolean {
  return req.headers.get('authorization') === `Bearer ${serviceKey}`;
}

export function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}
