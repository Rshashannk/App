import { useState } from 'react';
import { api } from '../lib/supabase';
import { appLocale, deviceTimeZone } from '../lib/device';
import { errorMessage } from '../lib/messages';
import { Banner, Button, Card, Field, Screen } from '../ui';
import { t } from '../strings';
import { ConsentNotice } from './ConsentNotice';

export function CreateCircle({ onCreated }: { onCreated: () => void }) {
  const [name, setName] = useState('');
  const [yourName, setYourName] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create() {
    if (!agreed) return setError(t.consentNeeded);
    setBusy(true);
    setError(null);
    try {
      await api.recordConsent(); // on this person's own phone, before anything is shared
      await api.createCircle({
        name: name.trim(),
        displayName: yourName.trim(),
        timeZone: deviceTimeZone(),
        locale: appLocale(),
      });
      onCreated();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen title={t.createTitle}>
      <Card>
        <Field
          testID="circleName"
          label={t.circleName}
          value={name}
          onChangeText={setName}
          maxLength={80}
          autoCapitalize="words"
        />
        <Field
          testID="yourName"
          label={t.yourName}
          value={yourName}
          onChangeText={setYourName}
          maxLength={80}
          autoCapitalize="words"
          autoComplete="name"
        />
      </Card>
      <ConsentNotice agreed={agreed} onToggle={() => setAgreed((a) => !a)} />
      {error && (
        <Banner tone="error" testID="error">
          {error}
        </Banner>
      )}
      <Button
        testID="createCircle"
        icon="arrow-forward"
        label={t.create}
        onPress={() => void create()}
        busy={busy}
        disabled={!name.trim() || !yourName.trim() || !agreed}
      />
    </Screen>
  );
}
