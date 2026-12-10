// Sign in with Apple token revocation. App Store Review Guideline 5.1.1(v): an app that offers
// account deletion and Sign in with Apple must revoke the user's Apple tokens when the account
// is deleted. The phone gets a fresh authorization code from Apple, and this code exchanges it
// for a refresh token and revokes it, using a client secret signed with the team's private key.

export interface AppleConfig {
  teamId: string;
  keyId: string;
  /** The app's bundle identifier: the client_id for native Sign in with Apple. */
  clientId: string;
  /** Contents of the .p8 key file (PKCS#8 PEM). */
  privateKeyPem: string;
}

export type AppleRevokeResult = { revoked: true } | { revoked: false; reason: string };

const APPLE = 'https://appleid.apple.com';

function base64url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function pemToDer(pem: string): Uint8Array<ArrayBuffer> {
  const body = pem
    .replace(/-----BEGIN [^-]+-----/, '')
    .replace(/-----END [^-]+-----/, '')
    .replace(/\s+/g, '');
  return Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
}

/** An ES256 JWT that Apple accepts as client_secret. Valid for five minutes. */
export async function appleClientSecret(cfg: AppleConfig, nowSeconds: number): Promise<string> {
  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToDer(cfg.privateKeyPem),
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
  const enc = new TextEncoder();
  const header = base64url(enc.encode(JSON.stringify({ alg: 'ES256', kid: cfg.keyId })));
  const claims = base64url(
    enc.encode(
      JSON.stringify({
        iss: cfg.teamId,
        iat: nowSeconds,
        exp: nowSeconds + 300,
        aud: APPLE,
        sub: cfg.clientId,
      }),
    ),
  );
  const input = `${header}.${claims}`;
  // WebCrypto returns the raw r||s signature, which is what JWS ES256 expects.
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(input));
  return `${input}.${base64url(new Uint8Array(sig))}`;
}

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

function form(fields: Record<string, string>): RequestInit {
  return {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(fields).toString(),
  };
}

/** Exchanges an authorization code for a refresh token and revokes it. Never throws. */
export async function revokeAppleCode(
  code: string,
  cfg: AppleConfig,
  deps: { fetch: Fetch; nowSeconds: number },
): Promise<AppleRevokeResult> {
  try {
    const secret = await appleClientSecret(cfg, deps.nowSeconds);
    const exchange = await deps.fetch(
      `${APPLE}/auth/token`,
      form({
        client_id: cfg.clientId,
        client_secret: secret,
        code,
        grant_type: 'authorization_code',
      }),
    );
    if (!exchange.ok) return { revoked: false, reason: `token_${exchange.status}` };
    const body: unknown = await exchange.json();
    const refresh =
      typeof body === 'object' && body !== null && 'refresh_token' in body
        ? body.refresh_token
        : undefined;
    if (typeof refresh !== 'string') return { revoked: false, reason: 'no_refresh_token' };
    const revoke = await deps.fetch(
      `${APPLE}/auth/revoke`,
      form({
        client_id: cfg.clientId,
        client_secret: secret,
        token: refresh,
        token_type_hint: 'refresh_token',
      }),
    );
    return revoke.ok ? { revoked: true } : { revoked: false, reason: `revoke_${revoke.status}` };
  } catch (e) {
    return { revoked: false, reason: e instanceof Error ? e.message : 'unknown' };
  }
}

/** Apple config from the Edge Function environment, or null when it is not set up yet. */
export function appleConfigFromEnv(get: (name: string) => string | undefined): AppleConfig | null {
  const teamId = get('APPLE_TEAM_ID');
  const keyId = get('APPLE_KEY_ID');
  const clientId = get('APPLE_BUNDLE_ID');
  const privateKeyPem = get('APPLE_PRIVATE_KEY');
  if (!teamId || !keyId || !clientId || !privateKeyPem) return null;
  return { teamId, keyId, clientId, privateKeyPem: privateKeyPem.replace(/\\n/g, '\n') };
}
