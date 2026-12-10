import { useState } from 'react';
import { Linking, Share, StyleSheet, View } from 'react-native';
import type { CircleSummary } from '@family-checkin/core';
import { api } from '../lib/supabase';
import { revokeAppleIfLinked } from '../lib/social-auth';
import { env } from '../lib/env';
import { errorMessage } from '../lib/messages';
import { clearLocalReminders } from '../lib/reminder-sync';
import { Banner, Body, Button, Card, Heading, Icon, Screen, Small, colors } from '../ui';
import { space } from '../theme';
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

  // An armed action turns solid red and the warning above it says to tap again.
  const look = (kind: Danger) => (armed === kind ? 'dangerSolid' : 'danger');

  return (
    <Screen title={t.privacyTitle} onBack={props.onBack} large={props.large === true}>
      <Card>
        {t.consentPoints.map((point) => (
          <View key={point} style={styles.point}>
            <Icon name="shield-checkmark" color={colors.primary} />
            <View style={styles.flex}>
              <Body>{point}</Body>
            </View>
          </View>
        ))}
        {env.privacyEmail && <Small testID="grievance">{t.grievance(env.privacyEmail)}</Small>}
        {env.privacyUrl && (
          <Button
            testID="policyLink"
            icon="open-outline"
            label={t.policyLink}
            onPress={() => void Linking.openURL(env.privacyUrl ?? '')}
            kind="quiet"
          />
        )}
      </Card>
      <Heading>{t.yourData}</Heading>
      <Button
        testID="exportData"
        icon="download-outline"
        label={t.exportData}
        busy={busy && armed === null}
        onPress={() =>
          void run(async () => {
            const data = await api.exportMyData();
            await Share.share({ title: t.exportData, message: JSON.stringify(data, null, 2) });
          })
        }
        kind="secondary"
      />
      <Heading>{t.dangerZone}</Heading>
      {armed && (
        <Banner tone="warn" testID="confirmAgain">
          {t.confirmAgain}
        </Banner>
      )}
      <Button
        testID="leaveCircle"
        icon="exit-outline"
        label={t.leaveCircle}
        onPress={() => danger('leave', () => api.leaveCircle(props.circle.id))}
        kind={look('leave')}
      />
      {props.circle.role === 'owner' && (
        <Button
          testID="deleteCircle"
          icon="trash-outline"
          label={t.deleteCircle}
          onPress={() => danger('deleteCircle', () => api.deleteCircle(props.circle.id))}
          kind={look('deleteCircle')}
        />
      )}
      <Button
        testID="deleteAccount"
        icon="person-remove-outline"
        label={t.deleteAccount}
        onPress={() =>
          danger('deleteAccount', async () => {
            await revokeAppleIfLinked();
            await api.deleteMyAccount();
          })
        }
        kind={look('deleteAccount')}
      />
      {error && (
        <Banner tone="error" testID="privacyError">
          {error}
        </Banner>
      )}
      <Small>{t.notEmergency}</Small>
    </Screen>
  );
}

const styles = StyleSheet.create({
  point: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start' },
  flex: { flex: 1 },
});
