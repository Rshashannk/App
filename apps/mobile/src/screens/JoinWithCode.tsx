import { useState } from 'react';
import { api, supabase } from '../lib/supabase';
import { appLocale, deviceTimeZone } from '../lib/device';
import { errorMessage } from '../lib/messages';
import { Body, Button, Field, Screen, Title } from '../ui';
import { t } from '../strings';
import { ConsentNotice } from './ConsentNotice';

/** Parent device: no account, no email. An anonymous session plus the family's 6-digit code. */
export function JoinWithCode({ onJoined, onBack }: { onJoined: () => void; onBack: () => void }) {
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function join() {
    if (!agreed) return setError(t.consentNeeded);
    setBusy(true);
    setError(null);
    try {
      const { data } = await supabase.auth.getSession();
      if (!data.session) {
        const { error: e } = await supabase.auth.signInAnonymously();
        if (e) throw e;
      }
      await api.recordConsent(); // on this person's own phone, before anything is shared
      const circleId = await api.redeemInvite({
        code: code.trim(),
        displayName: name.trim(),
        timeZone: deviceTimeZone(),
        locale: appLocale(),
      });
      if (circleId) onJoined();
      else setError(t.wrongCode);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen scroll large>
      <Title>{t.joinTitle}</Title>
      <Field
        testID="joinCode"
        label={t.joinCode}
        value={code}
        onChangeText={setCode}
        keyboardType="number-pad"
        inputMode="numeric"
        maxLength={6}
      />
      <Field
        testID="parentName"
        label={t.yourName}
        value={name}
        onChangeText={setName}
        maxLength={80}
      />
      <ConsentNotice agreed={agreed} onToggle={() => setAgreed((a) => !a)} />
      <Button
        testID="join"
        label={t.join}
        onPress={() => void join()}
        busy={busy}
        disabled={!/^\d{6}$/.test(code.trim()) || !name.trim() || !agreed}
      />
      {error && (
        <Body tone="error" testID="error">
          {error}
        </Body>
      )}
      <Button testID="back" label={t.back} onPress={onBack} kind="secondary" />
    </Screen>
  );
}
