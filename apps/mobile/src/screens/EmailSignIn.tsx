import { useEffect, useState } from 'react';
import * as AppleAuthentication from 'expo-apple-authentication';
import { supabase } from '../lib/supabase';
import { errorMessage } from '../lib/messages';
import { toAppError } from '@family-checkin/core';
import { Banner, Body, Button, Card, Field, Screen } from '../ui';
import { codeStyle } from './code-style';
import { radius } from '../theme';
import { t } from '../strings';
import {
  availableProviders,
  signInWithApple,
  signInWithGoogle,
  type SocialResult,
} from '../lib/social-auth';

/**
 * Family sign-in: Apple (iPhone) or Google in one tap, or a 6-digit code sent by email (no password,
 * no link to tap).
 */
export function EmailSignIn({ onBack }: { onBack: () => void }) {
  const [email, setEmail] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [providers, setProviders] = useState<('google' | 'apple')[]>([]);
  const [social, setSocial] = useState<'google' | 'apple' | null>(null);

  useEffect(() => {
    let live = true;
    availableProviders()
      .then((p) => {
        if (live) setProviders(p);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  async function withProvider(which: 'google' | 'apple') {
    setSocial(which);
    setError(null);
    let result: SocialResult;
    try {
      result = which === 'apple' ? await signInWithApple() : await signInWithGoogle();
    } catch (e) {
      result = { ok: false, error: e };
    }
    setSocial(null);
    // Cancelling is a choice, not an error. On success the auth listener in App moves on.
    if (!result.ok && !('cancelled' in result)) setError(t.signInFailed);
  }

  async function send() {
    setBusy(true);
    setError(null);
    const address = email.trim().toLowerCase();
    const { error: e } = await supabase.auth.signInWithOtp({
      email: address,
      options: { shouldCreateUser: true },
    });
    setBusy(false);
    if (e) setError(errorMessage(toAppError(e)));
    else setSentTo(address);
  }

  async function verify() {
    if (!sentTo) return;
    setBusy(true);
    setError(null);
    const { error: e } = await supabase.auth.verifyOtp({
      email: sentTo,
      token: code.trim(),
      type: 'email',
    });
    setBusy(false);
    if (e) setError(t.wrongCode);
    // On success the auth listener in App moves on.
  }

  return (
    <Screen title={t.welcomeTitle} onBack={onBack}>
      {sentTo === null ? (
        <>
          {providers.length > 0 && (
            <Card>
              {providers.map((p) =>
                p === 'apple' ? (
                  // Apple's own button: its label is localised by iOS, as Apple's design rules ask.
                  <AppleAuthentication.AppleAuthenticationButton
                    key={p}
                    testID="continueApple"
                    buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
                    buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
                    cornerRadius={radius.md}
                    style={{ height: 56, opacity: social === null ? 1 : 0.5 }}
                    onPress={() => {
                      if (social === null) void withProvider('apple');
                    }}
                  />
                ) : (
                  <Button
                    key={p}
                    testID="continueGoogle"
                    icon="logo-google"
                    label={t.continueGoogle}
                    onPress={() => void withProvider('google')}
                    busy={social === 'google'}
                    disabled={social !== null}
                    kind="secondary"
                  />
                ),
              )}
            </Card>
          )}
          {providers.length > 0 && (
            <Body muted center>
              {t.orEmail}
            </Body>
          )}
          <Card>
            <Field
              testID="email"
              label={t.email}
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              inputMode="email"
            />
            <Button
              testID="sendCode"
              icon="mail"
              label={t.sendCode}
              onPress={() => void send()}
              busy={busy}
              disabled={!/^\S+@\S+\.\S+$/.test(email.trim())}
            />
          </Card>
        </>
      ) : (
        <Card>
          <Banner tone="info">{t.codeSent(sentTo)}</Banner>
          <Field
            testID="emailCode"
            label={t.emailCode}
            value={code}
            onChangeText={setCode}
            keyboardType="number-pad"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            style={codeStyle}
          />
          <Button
            testID="signIn"
            label={t.signIn}
            onPress={() => void verify()}
            busy={busy}
            disabled={!/^\d{6}$/.test(code.trim())}
          />
          <Button
            testID="changeEmail"
            label={t.changeEmail}
            kind="quiet"
            onPress={() => {
              setSentTo(null);
              setCode('');
              setError(null);
            }}
          />
        </Card>
      )}
      {error && (
        <Banner tone="error" testID="error">
          {error}
        </Banner>
      )}
    </Screen>
  );
}
