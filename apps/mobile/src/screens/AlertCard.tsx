import { useState } from 'react';
import { View, StyleSheet } from 'react-native';
import type { AlertRow } from '@family-checkin/core';
import { alertApi } from '../lib/supabase';
import { errorMessage } from '../lib/messages';
import { Body, Button, colors } from '../ui';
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

  return (
    <View style={styles.card} testID="alertCard" accessibilityRole="alert">
      <Body testID="alertHeadline">{headline}</Body>
      {canClaim && (
        <Button
          testID="illCall"
          label={t.illCall}
          busy={busy === 'claim'}
          onPress={() => void act('claim', () => alertApi.claim(alert.id))}
        />
      )}
      {canResolve && (
        <>
          <Button
            testID="resolveFine"
            label={t.theyreFine(parentName)}
            kind="secondary"
            busy={busy === 'fine'}
            onPress={() => void act('fine', () => alertApi.resolve(alert.id, 'fine'))}
          />
          <Button
            testID="resolveNeedsHelp"
            label={t.needsHelp}
            kind="secondary"
            busy={busy === 'help'}
            onPress={() => void act('help', () => alertApi.resolve(alert.id, 'needs_help'))}
          />
        </>
      )}
      {error && <Body tone="error">{error}</Body>}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 2, borderColor: colors.error, borderRadius: 14, padding: 16, gap: 12 },
});
