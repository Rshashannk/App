import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { AlertRow } from '@family-checkin/core';
import { alertApi } from '../lib/supabase';
import { errorMessage } from '../lib/messages';
import { Banner, Body, Button, Card, Icon, Small, colors, type IconName } from '../ui';
import { iconSize, space } from '../theme';
import { t } from '../strings';

/** The open missed-check-in alert: "I'll call", then "they're fine" or "they need help". */
export function AlertCard(props: {
  alert: AlertRow;
  parentName: string;
  myUserId: string;
  onChange: () => void;
}) {
  const { alert, parentName, myUserId, onChange } = props;
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function act(name: string, fn: () => Promise<void>) {
    setBusy(name);
    setError(null);
    try {
      await fn();
      onChange();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  const claimedByMe = alert.state === 'claimed' && alert.claimed_by === myUserId;
  const canClaim = alert.state === 'family_alerted' || alert.state === 'backup_alerted';
  const canResolve = canClaim || alert.state === 'claimed';

  let headline = t.alertNudged(parentName);
  if (alert.state === 'family_alerted' || alert.state === 'backup_alerted')
    headline = t.alertMissed(parentName);
  if (alert.state === 'claimed')
    headline = claimedByMe ? t.alertYouCalling(parentName) : t.alertSomeoneCalling(parentName);

  const icon: IconName = alert.state === 'claimed' ? 'call' : 'alert-circle';
  return (
    <Card tone="error" testID="alertCard" role="alert">
      <View style={styles.head}>
        <View style={styles.disc}>
          <Icon name={icon} color={colors.onPrimary} size={iconSize.md} />
        </View>
        <View style={styles.flex}>
          <Small>{t.alertTitle}</Small>
          <Body testID="alertHeadline" bold>
            {headline}
          </Body>
        </View>
      </View>
      {canClaim && (
        <Button
          testID="illCall"
          icon="call"
          label={t.illCall}
          busy={busy === 'claim'}
          onPress={() => void act('claim', () => alertApi.claim(alert.id))}
        />
      )}
      {canResolve && (
        <>
          <Button
            testID="resolveFine"
            icon="happy-outline"
            label={t.theyreFine(parentName)}
            kind="secondary"
            busy={busy === 'fine'}
            onPress={() => void act('fine', () => alertApi.resolve(alert.id, 'fine'))}
          />
          <Button
            testID="resolveNeedsHelp"
            icon="medkit-outline"
            label={t.needsHelp}
            kind="danger"
            busy={busy === 'help'}
            onPress={() => void act('help', () => alertApi.resolve(alert.id, 'needs_help'))}
          />
        </>
      )}
      {error && <Banner tone="error">{error}</Banner>}
    </Card>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  disc: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.error,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flex: { flex: 1, gap: 2 },
});
