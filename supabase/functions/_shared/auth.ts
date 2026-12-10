// Server-to-server authorization for the functions pg_cron calls (dispatch-push, check-receipts).
//
// Supabase is retiring the JWT-based `service_role` key (end of 2026) for secret keys
// (`sb_secret_...`). Secret keys are not JWTs, so the caller sends them on the `apikey` header and
// these functions run with verify_jwt = false and check the key here. The legacy service_role JWT
// is still accepted on either header while a project has one, so local development and CI (which
// only have the legacy key) keep working.

/** Every server key this function may be called with: secret keys first, then the legacy JWT. */
export function serverKeys(get: (name: string) => string | undefined): string[] {
  const keys: string[] = [];
  const raw = get('SUPABASE_SECRET_KEYS');
  if (raw) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed === 'object' && parsed !== null) {
        for (const value of Object.values(parsed)) {
          if (typeof value === 'string' && value.length > 0) keys.push(value);
        }
      }
    } catch {
      // A malformed value is ignored; the legacy key below may still be present.
    }
  }
  const legacy = get('SUPABASE_SERVICE_ROLE_KEY');
  if (legacy) keys.push(legacy);
  return keys;
}

/** The key the function itself uses to reach the database: the `default` secret key if set. */
export function adminKey(get: (name: string) => string | undefined): string | undefined {
  const raw = get('SUPABASE_SECRET_KEYS');
  if (raw) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed === 'object' && parsed !== null && 'default' in parsed) {
        const value = parsed.default;
        if (typeof value === 'string' && value.length > 0) return value;
      }
    } catch {
      // fall through to the legacy key
    }
  }
  return get('SUPABASE_SERVICE_ROLE_KEY') || undefined;
}

function constantTimeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

/** True when the request carries one of `keys` on `apikey` or as `Authorization: Bearer`. */
export function isAuthorized(req: Request, keys: readonly string[]): boolean {
  const presented: string[] = [];
  const apikey = req.headers.get('apikey');
  if (apikey) presented.push(apikey);
  const auth = req.headers.get('authorization');
  if (auth?.startsWith('Bearer ')) presented.push(auth.slice('Bearer '.length));
  let ok = false;
  for (const p of presented) {
    for (const k of keys) {
      if (k.length > 0 && constantTimeEqual(p, k)) ok = true;
    }
  }
  return ok;
}

/** The `default` publishable key, or the legacy anon key while the project still has one. */
export function publishableKey(get: (name: string) => string | undefined): string | undefined {
  const raw = get('SUPABASE_PUBLISHABLE_KEYS');
  if (raw) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed === 'object' && parsed !== null && 'default' in parsed) {
        const value = parsed.default;
        if (typeof value === 'string' && value.length > 0) return value;
      }
    } catch {
      // fall through to the legacy key
    }
  }
  return get('SUPABASE_ANON_KEY') || undefined;
}
