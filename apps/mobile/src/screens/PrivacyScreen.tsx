import { useState } from 'react';
import { Linking, Share } from 'react-native';
import type { CircleSummary } from '@family-checkin/core';
import { api } from '../lib/supabase';
import { revokeAppleIfLinked } from '../lib/social-auth';
import { env } from '../lib/env';
import { errorMessage } from '../lib/messages';
import { clearLocalReminders } from '../lib/reminder-sync';
import { Body, Button, Screen, Title } from '../ui';
import { t } from '../strings';

type Danger = 'leave' | 'deleteCircle' | 'deleteAccount';

/**
 * Privacy & data: the grievance contact, the full policy, a copy of one's own data, leaving,
 * and deletion. Destructive actions need a second tap (no pop-up dialogs for older users).
 */
export function PrivacyScreen(props: {
  circle: CircleSummary;
  large?: boolean;
  onBack: () => void;
  onGone: () => void;
}) {
  const [armed, setArmed] = useState<Danger | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  function danger(kind: Danger, action: () => Promise<void>) {
    if (armed !== kind) {
      setArmed(kind);
      return;
    }
    setArmed(null);
    void run(async () => {
      await action();
      await clearLocalReminders().catch(() => undefined);
      props.onGone();
    });
  }

  const label = (kind: Danger, text: string) => (armed === kind ? t.confirmAgain : text);

  return (
    <Screen scroll large={props.large === true}>
      <Title>{t.privacyTitle}</Title>
      {t.consentPoints.map((point) => (
        <Body key={point}>{`• ${point}`}</Body>
      ))}
      {env.privacyEmail && <Body testID="grievance">{t.grievance(env.privacyEmail)}</Body>}
      {env.privacyUrl && (
        <Button
          testID="policyLink"
          label={t.policyLink}
          onPress={() => void Linking.openURL(env.privacyUrl ?? '')}
          kind="secondary"
        />
      )}
      <Button
        testID="exportData"
        label={t.exportData}
        busy={busy}
        onPress={() =>
          void run(async () => {
            const data = await api.exportMyData();
            await Share.share({ title: t.exportData, message: JSON.stringify(data, null, 2) });
          })
        }
        kind="secondary"
      />
      <Button
        testID="leaveCircle"
        label={label('leave', t.leaveCircle)}
        onPress={() => danger('leave', () => api.leaveCircle(props.circle.id))}
        kind="secondary"
      />
      {props.circle.role === 'owner' && (
        <Button
          testID="deleteCircle"
          label={label('deleteCircle', t.deleteCircle)}
          onPress={() => danger('deleteCircle', () => api.deleteCircle(props.circle.id))}
          kind="secondary"
        />
      )}
      <Button
        testID="deleteAccount"
        label={label('deleteAccount', t.deleteAccount)}
        onPress={() =>
          danger('deleteAccount', async () => {
            await revokeAppleIfLinked();
            await api.deleteMyAccount();
          })
        }
        kind="secondary"
      />
      {error && (
        <Body tone="error" testID="privacyError">
          {error}
        </Body>
      )}
      <Body>{t.notEmergency}</Body>
      <Button testID="back" label={t.back} onPress={props.onBack} />
    </Screen>
  );
}
