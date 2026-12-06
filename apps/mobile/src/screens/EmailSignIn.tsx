import { useState } from 'react';
import { supabase } from '../lib/supabase';
import { errorMessage } from '../lib/messages';
import { toAppError } from '@family-checkin/core';
import { Body, Button, Field, Screen, Title } from '../ui';
import { t } from '../strings';

/** Family sign-in with a 6-digit code sent by email (no password, no link to tap). */
export function EmailSignIn({ onBack }: { onBack: () => void }) {
  const [email, setEmail] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
    <Screen>
      <Title>{t.welcomeTitle}</Title>
      {sentTo === null ? (
        <>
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
            label={t.sendCode}
            onPress={() => void send()}
            busy={busy}
            disabled={!/^\S+@\S+\.\S+$/.test(email.trim())}
          />
        </>
      ) : (
        <>
          <Body>{t.codeSent(sentTo)}</Body>
          <Field
            testID="emailCode"
            label={t.emailCode}
            value={code}
            onChangeText={setCode}
            keyboardType="number-pad"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
          />
          <Button
            testID="signIn"
            label={t.signIn}
            onPress={() => void verify()}
            busy={busy}
            disabled={!/^\d{6}$/.test(code.trim())}
          />
        </>
      )}
      {error && (
        <Body tone="error" testID="error">
          {error}
        </Body>
      )}
      <Button testID="back" label="Back" onPress={onBack} kind="secondary" />
    </Screen>
  );
}
