import { useState } from 'react';
import type { Delivery } from '@family-checkin/core';
import { alertApi } from '../lib/supabase';
import { errorMessage } from '../lib/messages';
import { View } from 'react-native';
import { Banner, Body, Button, Card, Heading, Pill, Row } from '../ui';
import { t } from '../strings';

/** Sends a real alert push to everyone who would get one, then shows who it reached. */
export function TestAlert({ circleId }: { circleId: string }) {
  const [alertId, setAlertId] = useState<string | null>(null);
  const [deliveries, setDeliveries] = useState<Delivery[] | null>(null);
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

  const send = () =>
    run(async () => {
      const id = await alertApi.sendTest(circleId);
      setAlertId(id);
      setDeliveries(await alertApi.deliveries(id));
    });
  const refresh = () =>
    run(async () => {
      if (alertId) setDeliveries(await alertApi.deliveries(alertId));
    });

  return (
    <Card>
      <Heading>{t.sendTestAlert}</Heading>
      <Body muted>{t.testAlertHint}</Body>
      {deliveries && (
        <View>
          {deliveries.map((d) => {
            const bad = d.status === 'failed' || d.status === 'notifications_off';
            const good = d.status === 'delivered';
            return (
              <Row key={`${d.name}-${d.role}`} testID="delivery">
                <Body bold>{d.name}</Body>
                <Pill
                  tone={bad ? 'error' : good ? 'ok' : 'info'}
                  icon={bad ? 'close-circle' : good ? 'checkmark-circle' : 'time-outline'}
                  label={t.deliveryStatus[d.status]}
                />
              </Row>
            );
          })}
        </View>
      )}
      <Button
        testID="sendTestAlert"
        icon="notifications-outline"
        label={t.sendTestAlert}
        kind={deliveries ? 'quiet' : 'secondary'}
        busy={busy && !alertId}
        onPress={() => void send()}
      />
      {deliveries && (
        <Button
          testID="refreshDeliveries"
          icon="refresh"
          label={t.refresh}
          kind="secondary"
          busy={busy && alertId !== null}
          onPress={() => void refresh()}
        />
      )}
      {error && <Banner tone="error">{error}</Banner>}
    </Card>
  );
}
