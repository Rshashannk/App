import { useState } from 'react';
import type { Delivery } from '@family-checkin/core';
import { alertApi } from '../lib/supabase';
import { errorMessage } from '../lib/messages';
import { Body, Button } from '../ui';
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
    <>
      <Button
        testID="sendTestAlert"
        label={t.sendTestAlert}
        kind="secondary"
        busy={busy && !alertId}
        onPress={() => void send()}
      />
      {deliveries && (
        <>
          {deliveries.map((d) => (
            <Body
              key={`${d.name}-${d.role}`}
              testID="delivery"
              tone={d.status === 'failed' || d.status === 'notifications_off' ? 'error' : undefined}
            >
              {`${d.name}: ${t.deliveryStatus[d.status]}`}
            </Body>
          ))}
          <Button
            testID="refreshDeliveries"
            label={t.refresh}
            kind="secondary"
            busy={busy}
            onPress={() => void refresh()}
          />
        </>
      )}
      {error && <Body tone="error">{error}</Body>}
    </>
  );
}
