/**
 * The result of a browser sign-in (Google, or Apple on Android) as the app's deep link sees it.
 * Supabase's PKCE flow sends back `?code=...` on success and `error` / `error_description` on
 * failure, in the query or, for some providers, in the fragment.
 */
export type AuthCallback =
  { kind: 'code'; code: string } | { kind: 'error'; message: string } | { kind: 'cancel' };

export function parseAuthCallback(
  url: string | null | undefined,
  expectedPrefix: string,
): AuthCallback {
  if (!url) return { kind: 'cancel' };
  // Only accept the redirect we asked for; anything else is treated as not finished.
  if (!url.startsWith(expectedPrefix)) return { kind: 'cancel' };
  const params = new URLSearchParams();
  const q = url.indexOf('?');
  const h = url.indexOf('#');
  if (q >= 0)
    new URLSearchParams(url.slice(q + 1, h > q ? h : undefined)).forEach((v, k) =>
      params.set(k, v),
    );
  if (h >= 0) new URLSearchParams(url.slice(h + 1)).forEach((v, k) => params.set(k, v));
  const error = params.get('error_description') ?? params.get('error');
  if (error) {
    return error === 'access_denied' || /cancel/i.test(error)
      ? { kind: 'cancel' }
      : { kind: 'error', message: error };
  }
  const code = params.get('code');
  if (code && /^[A-Za-z0-9._~-]{8,512}$/.test(code)) return { kind: 'code', code };
  return { kind: 'error', message: 'missing_code' };
}

/** Which sign-in buttons to offer. Apple's guideline 4.8 needs Apple wherever Google is on iOS. */
export function socialProviders(platform: string, appleAvailable: boolean): ('google' | 'apple')[] {
  if (platform === 'ios') return appleAvailable ? ['apple', 'google'] : ['google'];
  return ['google'];
}
