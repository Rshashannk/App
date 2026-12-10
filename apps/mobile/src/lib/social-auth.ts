import { Platform } from 'react-native';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { parseAuthCallback, socialProviders, toAppError } from '@family-checkin/core';
import { supabase } from './supabase';

export type SocialResult =
  { ok: true } | { ok: false; cancelled: true } | { ok: false; error: unknown };

/** The deep link Supabase sends the browser back to. Must be in Auth → URL Configuration. */
export const AUTH_REDIRECT = Linking.createURL('auth-callback');

/** Which buttons to show on this phone. */
export async function availableProviders(): Promise<('google' | 'apple')[]> {
  const apple = Platform.OS === 'ios' && (await AppleAuthentication.isAvailableAsync());
  return socialProviders(Platform.OS, apple);
}

/** Google through the system browser with PKCE; the code comes back on our deep link. */
export async function signInWithGoogle(): Promise<SocialResult> {
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: AUTH_REDIRECT, skipBrowserRedirect: true },
  });
  if (error) return { ok: false, error: toAppError(error) };
  const result = await WebBrowser.openAuthSessionAsync(data.url, AUTH_REDIRECT);
  const parsed = parseAuthCallback(result.type === 'success' ? result.url : null, AUTH_REDIRECT);
  if (parsed.kind === 'cancel') return { ok: false, cancelled: true };
  if (parsed.kind === 'error') return { ok: false, error: new Error(parsed.message) };
  const exchanged = await supabase.auth.exchangeCodeForSession(parsed.code);
  return exchanged.error ? { ok: false, error: toAppError(exchanged.error) } : { ok: true };
}

function isCancel(e: unknown): boolean {
  return typeof e === 'object' && e !== null && 'code' in e && e.code === 'ERR_REQUEST_CANCELED';
}

async function appleCredential(): Promise<
  AppleAuthentication.AppleAuthenticationCredential & { rawNonce: string }
> {
  // Apple signs a hash of the nonce into the identity token; Supabase checks it against the raw one,
  // so a stolen token cannot be replayed.
  const rawNonce = Crypto.randomUUID();
  const nonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);
  const credential = await AppleAuthentication.signInAsync({
    requestedScopes: [
      AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
      AppleAuthentication.AppleAuthenticationScope.EMAIL,
    ],
    nonce,
  });
  return { ...credential, rawNonce };
}

/** Native Sign in with Apple (iOS). */
export async function signInWithApple(): Promise<SocialResult> {
  try {
    const credential = await appleCredential();
    if (!credential.identityToken) return { ok: false, error: new Error('no_identity_token') };
    const { error } = await supabase.auth.signInWithIdToken({
      provider: 'apple',
      token: credential.identityToken,
      nonce: credential.rawNonce,
    });
    return error ? { ok: false, error: toAppError(error) } : { ok: true };
  } catch (e) {
    return isCancel(e) ? { ok: false, cancelled: true } : { ok: false, error: e };
  }
}

/**
 * Before deleting an account that signed in with Apple, revoke its Apple tokens (App Store
 * guideline 5.1.1(v)). Apple needs a fresh authorization code, so the person confirms with Face ID
 * once more. Best effort: the account is deleted even if this fails or is cancelled.
 */
export async function revokeAppleIfLinked(): Promise<'revoked' | 'skipped' | 'failed'> {
  const { data } = await supabase.auth.getUser();
  const providers = data.user?.identities?.map((i) => i.provider) ?? [];
  if (Platform.OS !== 'ios' || !providers.includes('apple')) return 'skipped';
  try {
    const credential = await appleCredential();
    if (!credential.authorizationCode) return 'failed';
    const { error } = await supabase.functions.invoke('revoke-apple', {
      body: { code: credential.authorizationCode },
    });
    return error ? 'failed' : 'revoked';
  } catch {
    return 'failed';
  }
}
