import { useState } from 'react';
import { api, supabase } from '../lib/supabase';
import { appLocale, deviceTimeZone } from '../lib/device';
import { errorMessage } from '../lib/messages';
import { Banner, Button, Card, Field, Screen } from '../ui';
import { codeStyle } from './code-style';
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
    <Screen large title={t.joinTitle} onBack={onBack}>
      <Card>
        <Field
          testID="joinCode"
          label={t.joinCode}
          value={code}
          onChangeText={(v) => setCode(v.replace(/\D/g, ''))}
          keyboardType="number-pad"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          style={codeStyle}
        />
        <Field
          testID="parentName"
          label={t.yourName}
          value={name}
          onChangeText={setName}
          maxLength={80}
          autoCapitalize="words"
        />
      </Card>
      <ConsentNotice agreed={agreed} onToggle={() => setAgreed((a) => !a)} />
      {error && (
        <Banner tone="error" testID="error">
          {error}
        </Banner>
      )}
      <Button
        testID="join"
        icon="checkmark"
        label={t.join}
        onPress={() => void join()}
        busy={busy}
        disabled={!/^\d{6}$/.test(code.trim()) || !name.trim() || !agreed}
      />
    </Screen>
  );
}
